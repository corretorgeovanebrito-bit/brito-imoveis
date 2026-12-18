'use strict';
// Controle financeiro do corretor: entradas (comissões), saídas, imposto estimado,
// divisão sugerida (reserva, contas, investir, metas, lazer) e metas.
// Tudo fica só no computador dele. As contas de imposto são ESTIMATIVAS: confirmar com o contador.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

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
const p2 = (n) => String(n).padStart(2, '0');
// data e hora vêm do relógio do computador
const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const horaAgora = () => { const d = new Date(); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const EXT = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', xml: 'text/xml', txt: 'text/plain' };
const MAX_ANEXO = 8 * 1024 * 1024;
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
    const hora = /^\d{2}:\d{2}$/.test(x.hora || '') ? x.hora : horaAgora();
    const l = { id: id(), data, hora, anexos: [], tipo, conta: x.conta === 'pessoal' ? 'pessoal' : 'empresa', valor: r2(valor),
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
    try { fs.rmSync(path.join(this.store.dir, 'notas', String(i).replace(/[^\w-]/g, '')), { recursive: true, force: true }); } catch (e) {}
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

  // ---- notas fiscais e recibos (arquivos ficam só no computador, na pasta "notas") ----
  anexoAdd(lancId, nome, dadosB64) {
    const l = this.get(lancId); if (!l) throw new Error('Lançamento não encontrado.');
    const ext = (String(nome || '').split('.').pop() || '').toLowerCase();
    if (!EXT[ext]) throw new Error('Tipo de arquivo não aceito. Use PDF, foto (JPG, PNG), XML ou TXT.');
    const buf = Buffer.from(String(dadosB64 || '').replace(/^data:[^,]*,/, ''), 'base64');
    if (!buf.length) throw new Error('Arquivo vazio.');
    if (buf.length > MAX_ANEXO) throw new Error('Arquivo grande demais (máximo 8 MB).');
    l.anexos = l.anexos || [];
    if (l.anexos.length >= 10) throw new Error('Máximo de 10 arquivos por lançamento.');
    const aid = id() + '.' + ext;
    const dir = path.join(this.store.dir, 'notas', l.id); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, aid), buf);
    const a = { id: aid, nome: txt(String(nome).replace(/[\\/]/g, '_'), 80), tam: buf.length, em: Date.now() };
    l.anexos.push(a); this.store.save();
    return a;
  }
  anexoPath(lancId, aid) {
    const l = this.get(lancId); const a = l && (l.anexos || []).find((x) => x.id === aid); if (!a) return null;
    const fp = path.join(this.store.dir, 'notas', l.id, a.id);
    return fs.existsSync(fp) ? { fp, nome: a.nome, tipo: EXT[a.id.split('.').pop()] || 'application/octet-stream' } : null;
  }
  anexoRemove(lancId, aid) {
    const l = this.get(lancId); if (!l) return false;
    const n = (l.anexos || []).length; l.anexos = (l.anexos || []).filter((x) => x.id !== aid);
    try { fs.unlinkSync(path.join(this.store.dir, 'notas', l.id, String(aid).replace(/[^\w.-]/g, ''))); } catch (e) {}
    this.store.save(); return l.anexos.length < n;
  }

  // ---- fluxo de caixa por período ----
  fluxo(de, ate, conta) {
    const ok = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
    if (!ok(ate)) ate = hoje();
    if (!ok(de)) de = ate.slice(0, 8) + '01';
    if (de > ate) [de, ate] = [ate, de];
    conta = this.cfg.modo === 'junto' ? 'todas' : (['empresa', 'pessoal'].includes(conta) ? conta : 'todas');
    const f = (l) => conta === 'todas' || l.conta === conta;
    const todos = this.d.lancamentos.filter(f);
    const antes = todos.filter((l) => l.data < de);
    const saldoInicial = r2(antes.reduce((s, l) => s + (l.tipo === 'entrada' ? l.valor : -l.valor), 0));
    const periodo = todos.filter((l) => l.data >= de && l.data <= ate).sort((a, b) => (a.data + (a.hora || '') + a.criado).localeCompare(b.data + (b.hora || '') + b.criado));
    const entradas = r2(periodo.filter((l) => l.tipo === 'entrada').reduce((s, l) => s + l.valor, 0));
    const saidas = r2(periodo.filter((l) => l.tipo === 'saida').reduce((s, l) => s + l.valor, 0));
    const dias = []; let acc = saldoInicial;
    for (const l of periodo) {
      let d = dias[dias.length - 1]; if (!d || d.data !== l.data) { d = { data: l.data, entrou: 0, saiu: 0, saldo: 0 }; dias.push(d); }
      if (l.tipo === 'entrada') d.entrou = r2(d.entrou + l.valor); else d.saiu = r2(d.saiu + l.valor);
      acc = r2(acc + (l.tipo === 'entrada' ? l.valor : -l.valor)); d.saldo = acc;
    }
    const cat = (t) => { const o = {}; for (const l of periodo.filter((x) => x.tipo === t)) o[l.categoria] = r2((o[l.categoria] || 0) + l.valor); return o; };
    return { de, ate, conta, saldoInicial, entradas, saidas, resultado: r2(entradas - saidas), saldoFinal: r2(saldoInicial + entradas - saidas), dias,
      entradasPorCategoria: cat('entrada'), saidasPorCategoria: cat('saida'), lancamentos: periodo.map((l) => this.view(l)) };
  }
  csv(de, ate, conta) {
    const fx = this.fluxo(de, ate, conta); const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const linhas = [['Data', 'Hora', 'Tipo', 'Conta', 'Categoria', 'Valor', 'Descrição', 'Arquivos'].map(q).join(';')];
    for (const l of fx.lancamentos) linhas.push([l.data, l.hora || '', l.tipo === 'entrada' ? 'Entrada' : 'Saída', l.conta === 'pessoal' ? 'Pessoal' : 'Imobiliária', l.categoria, l.valor.toFixed(2).replace('.', ','), l.descricao, (l.anexos || []).length].map(q).join(';'));
    return '\ufeff' + linhas.join('\r\n');
  }

  contextoIA(de, ate) {
    const r = this.resumo(null, 'todas');
    const c = this.cfg;
    return { mes: r.mes, entradasMes: r.entradas, saidasMes: r.saidas, impostoEstimadoMes: r.impostoMes, regime: (REGIMES[c.regime] || {}).nome, aliquotaEstimada: c.aliquota,
      reserva: r.baldes.reserva, investido: r.baldes.investir, impostoGuardado: r.baldes.imposto, mediaDespesaMensal: r.mediaDespesa, mesesDeReserva: r.mesesReserva, metaReservaMeses: r.alvoMeses,
      divisaoPadraoPct: c.divisao, metas: r.metas.map((m) => ({ nome: m.nome, alvo: m.alvo, guardado: m.guardado, prazo: m.prazo })), gastosPorCategoria: r.porCategoria,
      ...(de || ate ? { periodo: (() => { const x = this.fluxo(de, ate, 'todas'); return { de: x.de, ate: x.ate, saldoInicial: x.saldoInicial, entrou: x.entradas, saiu: x.saidas, saldoFinal: x.saldoFinal, entradasPorCategoria: x.entradasPorCategoria, saidasPorCategoria: x.saidasPorCategoria }; })() } : {}) };
  }
}

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const brl = (n) => 'R$ ' + (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fd = (d) => d.split('-').reverse().join('/');
function relatorioHtml(fx, cfg) {
  const nome = esc((cfg.aparencia && cfg.aparencia.nome) || cfg.empresa || 'GBI IMOB');
  const cat = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${brl(v)}</td></tr>`).join('') || '<tr><td colspan="2">—</td></tr>';
  const agora = new Date().toLocaleString('pt-BR');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Fluxo de caixa ${fd(fx.de)} a ${fd(fx.ate)}</title><style>
body{font:14px system-ui,Segoe UI,Arial;margin:28px;color:#111}h1{font-size:22px;margin:0}h2{font-size:15px;margin:22px 0 6px}.mu{color:#555}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:5px 6px;text-align:left}th{background:#f2f2f2}.n{text-align:right;white-space:nowrap}
.kp{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}.kp div{flex:1;min-width:130px;border:1px solid #ccc;border-radius:8px;padding:8px 10px}.kp b{display:block;font-size:17px}
.e{color:#0a7d33}.s{color:#b3261e}button{padding:8px 16px;margin-bottom:14px}@media print{button{display:none}body{margin:12px}}</style></head><body>
<button onclick="print()">Imprimir / salvar em PDF</button>
<h1>Fluxo de caixa</h1><div class="mu">${nome} · período de ${fd(fx.de)} a ${fd(fx.ate)} · ${fx.conta === 'todas' ? 'todas as contas' : fx.conta === 'pessoal' ? 'conta pessoal' : 'conta da imobiliária'} · gerado em ${agora}</div>
<div class="kp"><div>Saldo inicial<b>${brl(fx.saldoInicial)}</b></div><div>Entrou<b class="e">${brl(fx.entradas)}</b></div><div>Saiu<b class="s">${brl(fx.saidas)}</b></div><div>Resultado<b>${brl(fx.resultado)}</b></div><div>Saldo final<b>${brl(fx.saldoFinal)}</b></div></div>
<h2>Dia a dia</h2><table><tr><th>Data</th><th class="n">Entrou</th><th class="n">Saiu</th><th class="n">Saldo</th></tr>${fx.dias.map((d) => `<tr><td>${fd(d.data)}</td><td class="n">${brl(d.entrou)}</td><td class="n">${brl(d.saiu)}</td><td class="n">${brl(d.saldo)}</td></tr>`).join('') || '<tr><td colspan="4">Sem lançamentos no período.</td></tr>'}</table>
<h2>Entradas por categoria</h2><table>${cat(fx.entradasPorCategoria)}</table>
<h2>Saídas por categoria</h2><table>${cat(fx.saidasPorCategoria)}</table>
<h2>Lançamentos</h2><table><tr><th>Data</th><th>Hora</th><th>Tipo</th><th>Categoria</th><th>Descrição</th><th class="n">Valor</th><th>Notas</th></tr>${fx.lancamentos.map((l) => `<tr><td>${fd(l.data)}</td><td>${esc(l.hora || '')}</td><td>${l.tipo === 'entrada' ? 'Entrada' : 'Saída'}</td><td>${esc(l.categoria)}</td><td>${esc(l.descricao)}</td><td class="n ${l.tipo === 'entrada' ? 'e' : 's'}">${brl(l.valor)}</td><td>${(l.anexos || []).length ? (l.anexos || []).length + ' arquivo(s)' : ''}</td></tr>`).join('')}</table>
<p class="mu">Valores de imposto são estimativas. Confirme com o seu contador.</p></body></html>`;
}

module.exports = { relatorioHtml, hoje, horaAgora, Financas, REGIMES, CATEGORIAS };
