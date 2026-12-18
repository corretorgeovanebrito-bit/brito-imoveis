'use strict';
// Controle financeiro do corretor: entradas (comissões), saídas, imposto estimado,
// divisão sugerida (reserva, contas, investir, metas, lazer) e metas.
// Tudo fica só no computador dele. As contas de imposto são ESTIMATIVAS: confirmar com o contador.
const crypto = require('crypto');

const REGIMES = {
  mei: { nome: 'MEI (guia fixa mensal)', aliquota: 0, nota: 'MEI paga uma guia fixa por mês (DAS), sem % sobre a comissão. Lance a guia como despesa.' },
  simples: { nome: 'Simples Nacional', aliquota: 6, nota: 'Estimativa de faixa inicial. A alíquota real depende do seu faturamento dos últimos 12 meses.' },
  presumido: { nome: 'Lucro presumido', aliquota: 14, nota: 'Estimativa (PIS, COFINS, ISS, IRPJ e CSLL). Varia por cidade.' },
  autonomo: { nome: 'Autônomo (pessoa física)', aliquota: 15, nota: 'Estimativa para carnê-leão e INSS. Depende da sua faixa.' },
  nenhum: { nome: 'Não calcular imposto', aliquota: 0, nota: '' },
};
const CATEGORIAS = {
  entrada: ['comissao', 'aluguel_recebido', 'salario', 'outros'],
  saida: ['moradia', 'alimentacao', 'transporte', 'saude', 'educacao', 'lazer', 'anuncios', 'combustivel', 'taxas_creci', 'contador', 'impostos', 'outros'],
};
const BALDES = ['imposto', 'reserva', 'investir', 'meta'];
const r2 = (n) => Math.round(n * 100) / 100;
const num = (v) => { if (v == null || String(v).trim() === '') return null; const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const id = () => crypto.randomBytes(5).toString('hex');
const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

class Financas {
  constructor(store) { this.store = store; if (!store.data.financas) store.data.financas = { lancamentos: [], metas: [], guardados: [] }; }
  get d() { return this.store.data.financas; }
  get cfg() { return this.store.config.financas; }

  imposto(valor, d) {
    if (!d.comissao || d.tipo !== 'entrada') return 0;
    return r2(valor * (num(this.cfg.aliquota) || 0) / 100);
  }
  sugestao(liquido) {
    const dv = this.cfg.divisao, ks = ['reserva', 'contas', 'investir', 'metas', 'lazer'];
    const out = {}; let soma = 0;
    for (const k of ks) { out[k] = r2(liquido * (num(dv[k]) || 0) / 100); soma += out[k]; }
    out.contas = r2(out.contas + (liquido - soma)); // sobra de centavos vai para as contas
    return out;
  }

  add(x) {
    const tipo = x.tipo === 'saida' ? 'saida' : 'entrada';
    const valor = num(x.valor);
    if (valor == null || valor <= 0) throw new Error('Informe um valor maior que zero.');
    const data = /^\d{4}-\d{2}-\d{2}$/.test(x.data || '') ? x.data : hoje();
    const l = { id: id(), data, tipo, conta: x.conta === 'pessoal' ? 'pessoal' : 'empresa', valor: r2(valor),
      categoria: txt(x.categoria, 30) || (tipo === 'entrada' ? 'comissao' : 'outros'), descricao: txt(x.descricao, 120),
      comissao: tipo === 'entrada' && (x.comissao === true || (x.comissao == null && (x.categoria || 'comissao') === 'comissao')), imovelId: txt(x.imovelId, 40), aplicado: false, criado: Date.now() };
    l.imposto = this.imposto(l.valor, l);
    this.d.lancamentos.push(l);
    this.store.save();
    return this.view(l);
  }
  view(l) {
    const v = { ...l };
    if (l.tipo === 'entrada' && !l.aplicado) v.sugestao = { imposto: l.imposto, liquido: r2(l.valor - l.imposto), ...this.sugestao(r2(l.valor - l.imposto)) };
    return v;
  }
  get(i) { return this.d.lancamentos.find((x) => x.id === i) || null; }
  remove(i) {
    const n = this.d.lancamentos.length;
    this.d.lancamentos = this.d.lancamentos.filter((x) => x.id !== i);
    this.d.guardados = this.d.guardados.filter((g) => g.lancId !== i);
    this.store.save();
    return this.d.lancamentos.length < n;
  }

  // guarda de verdade (nos "baldes") a divisão sugerida de uma entrada
  aplicar(i, ajuste) {
    const l = this.get(i);
    if (!l || l.tipo !== 'entrada') throw new Error('Entrada não encontrada.');
    if (l.aplicado) throw new Error('Essa divisão já foi aplicada.');
    const s = this.sugestao(r2(l.valor - l.imposto));
    if (ajuste && typeof ajuste === 'object') for (const k of ['reserva', 'investir', 'metas']) { const n = num(ajuste[k]); if (n != null && n >= 0) s[k] = r2(n); }
    const mv = (balde, valor, metaId) => { if (valor > 0) this.d.guardados.push({ id: id(), lancId: l.id, data: l.data, balde, metaId: metaId || '', valor: r2(valor) }); };
    mv('imposto', l.imposto); mv('reserva', s.reserva); mv('investir', s.investir);
    const ms = this.d.metas;
    if (ms.length) { const parte = r2(s.metas / ms.length); ms.forEach((m, k) => mv('meta', k === ms.length - 1 ? r2(s.metas - parte * (ms.length - 1)) : parte, m.id)); }
    else mv('reserva', s.metas); // sem metas ainda: vai para a reserva
    l.aplicado = true;
    this.store.save();
    return this.resumo();
  }
  guardar({ balde, valor, metaId, data }) {
    if (!BALDES.includes(balde)) throw new Error('Balde inválido.');
    const v = num(valor); if (v == null || v === 0) throw new Error('Informe um valor.');
    if (balde === 'meta' && !this.d.metas.some((m) => m.id === metaId)) throw new Error('Escolha uma meta.');
    this.d.guardados.push({ id: id(), lancId: '', data: /^\d{4}-\d{2}-\d{2}$/.test(data || '') ? data : hoje(), balde, metaId: balde === 'meta' ? metaId : '', valor: r2(v) });
    this.store.save();
    return this.resumo();
  }

  metaSalvar(x) {
    const nome = txt(x.nome, 60), alvo = num(x.alvo);
    if (!nome || alvo == null || alvo <= 0) throw new Error('Dê um nome e um valor para a meta.');
    const m = { id: id(), nome, alvo: r2(alvo), prazo: /^\d{4}-\d{2}-\d{2}$/.test(x.prazo || '') ? x.prazo : '' };
    this.d.metas.push(m); this.store.save(); return m;
  }
  metaRemover(i) {
    const n = this.d.metas.length;
    this.d.metas = this.d.metas.filter((m) => m.id !== i);
    for (const g of this.d.guardados) if (g.metaId === i) { g.balde = 'reserva'; g.metaId = ''; } // o dinheiro guardado não some
    this.store.save(); return this.d.metas.length < n;
  }

  lista(mes, conta) {
    return this.d.lancamentos.filter((l) => (!mes || l.data.startsWith(mes)) && (!conta || conta === 'todas' || l.conta === conta))
      .sort((a, b) => (b.data + b.criado).localeCompare(a.data + a.criado)).map((l) => this.view(l));
  }
  resumo(mes, conta) {
    mes = /^\d{4}-\d{2}$/.test(mes || '') ? mes : hoje().slice(0, 7);
    conta = this.cfg.modo === 'junto' ? 'todas' : (['empresa', 'pessoal'].includes(conta) ? conta : 'todas');
    const f = (l) => conta === 'todas' || l.conta === conta;
    const doMes = this.d.lancamentos.filter((l) => l.data.startsWith(mes) && f(l));
    const soma = (a) => r2(a.reduce((s, x) => s + x.valor, 0));
    const entradas = soma(doMes.filter((l) => l.tipo === 'entrada')), saidas = soma(doMes.filter((l) => l.tipo === 'saida'));
    const impostoMes = r2(doMes.reduce((s, l) => s + (l.imposto || 0), 0));
    const baldes = { imposto: 0, reserva: 0, investir: 0 };
    for (const g of this.d.guardados) { if (g.balde === 'meta') continue; baldes[g.balde] = r2(baldes[g.balde] + g.valor); }
    const metas = this.d.metas.map((m) => { const g = r2(this.d.guardados.filter((x) => x.metaId === m.id).reduce((s, x) => s + x.valor, 0)); return { ...m, guardado: g, pct: Math.min(100, Math.round(g / m.alvo * 100)), falta: r2(Math.max(0, m.alvo - g)) }; });
    // média mensal de despesas dos últimos 3 meses que tiveram saída
    const porMes = {};
    for (const l of this.d.lancamentos) if (l.tipo === 'saida') porMes[l.data.slice(0, 7)] = (porMes[l.data.slice(0, 7)] || 0) + l.valor;
    const ult = Object.keys(porMes).sort().slice(-3);
    const media = ult.length ? r2(ult.reduce((s, k) => s + porMes[k], 0) / ult.length) : 0;
    const mesesReserva = media > 0 ? Math.round(baldes.reserva / media * 10) / 10 : null;
    const alvoMeses = num(this.cfg.reservaMeses) || 6;
    const porCat = {};
    for (const l of doMes.filter((x) => x.tipo === 'saida')) porCat[l.categoria] = r2((porCat[l.categoria] || 0) + l.valor);
    const alertas = [];
    const pend = this.d.lancamentos.filter((l) => l.tipo === 'entrada' && !l.aplicado && f(l)).length;
    if (pend) alertas.push(`Você tem ${pend} entrada(s) com a divisão ainda não aplicada. Aplique para guardar imposto e reserva.`);
    if (saidas > entradas && doMes.length) alertas.push('Neste mês você gastou mais do que recebeu. Vale rever as despesas.');
    if (media > 0 && mesesReserva != null && mesesReserva < alvoMeses) alertas.push(`Sua reserva cobre ${mesesReserva} mês(es). A meta é ${alvoMeses}.`);
    if (!this.d.lancamentos.some((l) => l.tipo === 'saida')) alertas.push('Lance suas despesas fixas para eu calcular quantos meses de reserva você precisa.');
    return { mes, conta, modo: this.cfg.modo, entradas, saidas, saldo: r2(entradas - saidas), impostoMes, baldes, metas, mediaDespesa: media, mesesReserva, alvoMeses, porCategoria: porCat, alertas };
  }

  contextoIA() {
    const r = this.resumo(null, 'todas');
    const c = this.cfg;
    return { mes: r.mes, entradasMes: r.entradas, saidasMes: r.saidas, impostoEstimadoMes: r.impostoMes, regime: (REGIMES[c.regime] || {}).nome, aliquotaEstimada: c.aliquota,
      reserva: r.baldes.reserva, investido: r.baldes.investir, impostoGuardado: r.baldes.imposto, mediaDespesaMensal: r.mediaDespesa, mesesDeReserva: r.mesesReserva, metaReservaMeses: r.alvoMeses,
      divisaoPadraoPct: c.divisao, metas: r.metas.map((m) => ({ nome: m.nome, alvo: m.alvo, guardado: m.guardado, prazo: m.prazo })), gastosPorCategoria: r.porCategoria };
  }
}

module.exports = { Financas, REGIMES, CATEGORIAS };
