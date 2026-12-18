'use strict';
// Busca sem IA que trabalha sozinha: pesquisa na internet (Google e redes), lê os anúncios e monta um relatório.
const L = require('./logic'); const W = require('./web'); const M = require('./manual');
const NOME = { sitio: 'sítio', fazenda: 'fazenda', chacara: 'chácara', casa: 'casa', apartamento: 'apartamento', terreno: 'terreno', lote: 'lote', comercial: 'imóvel comercial' };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').replace(/^m\./, ''); } catch (e) { return ''; } };
const fonteDe = (u) => { const h = host(u); return /facebook|fb\./.test(h) ? 'Facebook' : /instagram/.test(h) ? 'Instagram' : /olx/.test(h) ? 'OLX' : /mercadolivre/.test(h) ? 'Mercado Livre' : /tiktok/.test(h) ? 'TikTok' : /youtube|youtu\.be/.test(h) ? 'YouTube' : /linkedin/.test(h) ? 'LinkedIn' : h || 'Internet'; };
const brl = (n) => 'R$ ' + Math.round(n).toLocaleString('pt-BR');

function consultas(b) {
  if (b.livre) { const t = String(b.livre).trim(); return [{ q: t, fonte: 'Google' }, { q: t + ' olx', fonte: 'OLX' }, { q: t + ' site:facebook.com', fonte: 'Facebook' }, { q: t + ' site:instagram.com', fonte: 'Instagram' }]; }
  const alvoCli = b.alvo === 'clientes'; const nome = NOME[b.imovel] || 'imóvel';
  const venda = !['quer_alugar', 'oferece_aluguel'].includes(b.tipo); const cid = String(b.cidade || '').trim();
  const prox = cid && b.raio > 0 ? L.cidadesProximas(cid, b.raio, 5).filter((x) => L.norm(x) !== L.norm(cid)).slice(0, 4) : [];
  const locais = [cid, ...prox].filter(Boolean); const extra = [String(b.extra || '').trim(), b.preco ? 'até R$ ' + Number(b.preco).toLocaleString('pt-BR') : ''].filter(Boolean).join(' '); const out = [];
  const base = (c) => alvoCli ? ('procuro ' + (venda ? 'comprar ' : 'alugar ') + nome + ' ' + c) : (nome + (venda ? ' à venda ' : ' para alugar ') + c);
  const L0 = locais.length ? locais : ['Minas Gerais'];
  out.push({ q: base(L0[0]) + (extra ? ' ' + extra : ''), fonte: 'Google' });
  if (!alvoCli) out.push({ q: base(L0[0]) + ' olx', fonte: 'OLX' });
  out.push({ q: base(L0[0]) + ' site:facebook.com', fonte: 'Facebook' }, { q: base(L0[0]) + ' site:instagram.com', fonte: 'Instagram' });
  for (const c of L0.slice(1)) out.push({ q: base(c), fonte: 'Google · ' + c });
  if (b.parceiros && !alvoCli) out.push({ q: 'corretor de imóveis ' + L0[0], fonte: 'Corretores' });
  return out;
}

class BuscaAuto {
  constructor(act) { this.act = act; this.jobs = new Map(); this.n = 0; }
  iniciar(b = {}) {
    const id = 'ba' + (++this.n) + '-' + Date.now().toString(36); const qs = consultas(b);
    const job = { id, pct: 0, etapa: 'Começando…', fim: false, cancelado: false, erro: '', params: b, resultados: [], relatorio: null, avisos: [], t0: Date.now() };
    this.jobs.set(id, job); if (this.jobs.size > 20) this.jobs.delete(this.jobs.keys().next().value);
    this._rodar(job, qs).catch((e) => { job.erro = e.message; job.fim = true; job.etapa = 'Não deu certo'; });
    return { id };
  }
  estado(id) { const j = this.jobs.get(id); if (!j) return null; const { pct, etapa, fim, erro, relatorio, avisos } = j; return { id, pct, etapa, fim, erro, relatorio, avisos, cancelado: j.cancelado, parcial: j.resultados.length }; }
  cancelar(id) { const j = this.jobs.get(id); if (j) { j.cancelado = true; } return !!j; }
  async _rodar(job, qs) {
    const act = this.act, nav = act.navegador, b = job.params; const vistos = new Map(); let falhas = 0;
    const total = qs.length + 10; let feito = 0; const passo = (t) => { feito++; job.pct = Math.min(95, Math.round(feito / total * 95)); if (t) job.etapa = t; };
    for (const q of qs) {
      if (job.cancelado) break; job.etapa = 'Pesquisando no ' + q.fonte + '…';
      try { const r = await W.buscar(act.fetch, q.q, 8, nav); for (const x of r) { const k = x.url.split('#')[0].split('?')[0]; if (!vistos.has(k)) vistos.set(k, { ...x, fonte: fonteDe(x.url) }); } }
      catch (e) { falhas++; if (falhas <= 2) job.avisos.push(q.fonte + ': ' + e.message); }
      passo();
    }
    const lista = [...vistos.values()]; const ler = lista.slice(0, 10); feito = qs.length;
    for (let i = 0; i < ler.length; i++) {
      if (job.cancelado) break; const x = ler[i]; job.etapa = 'Lendo anúncio ' + (i + 1) + ' de ' + ler.length + '…';
      let d = null; try { const pg = await W.lerPagina(act.fetch, x.url, nav); d = M.lerAnuncio(pg.texto); x.titulo = x.titulo || pg.titulo; } catch (e) { d = M.lerAnuncio((x.titulo || '') + '. ' + (x.resumo || '')); }
      Object.assign(x, { preco: d.preco || null, telefone: d.contato || '', cidadeAn: d.cidade || '', tipoImovel: d.imovel, tipoNeg: d.tipo, obs: d.obs || '', rascunho: d });
      job.resultados.push(x); feito = qs.length + i + 1; job.pct = Math.min(95, Math.round(feito / (qs.length + ler.length) * 95));
    }
    for (const x of lista.slice(ler.length)) { const d = M.lerAnuncio((x.titulo || '') + '. ' + (x.resumo || '')); Object.assign(x, { preco: d.preco || null, telefone: d.contato || '', cidadeAn: d.cidade || '', tipoImovel: d.imovel, tipoNeg: d.tipo, obs: '', rascunho: d }); job.resultados.push(x); }
    job.relatorio = this._relatorio(job); job.pct = 100; job.fim = true; job.etapa = job.cancelado ? 'Busca cancelada' : 'Pronto!';
  }
  _relatorio(job) {
    const b = job.params; const rs = job.resultados; const util = rs.filter((r) => r.preco || r.telefone || (r.tipoImovel && r.tipoImovel !== 'qualquer'));
    const precos = util.map((r) => r.preco).filter(Boolean).sort((a, c) => a - c); const porFonte = {};
    for (const r of rs) porFonte[r.fonte] = (porFonte[r.fonte] || 0) + 1;
    const orig = b.cidade ? L.findCity(b.cidade) : null;
    for (const r of rs) { const c = r.cidadeAn && L.findCity(r.cidadeAn); r.km = orig && c ? Math.round(L.dist({ lat: orig[2], lng: orig[3] }, { lat: c[2], lng: c[3] })) : null; }
    const resumo = [];
    resumo.push('Encontrei ' + rs.length + ' publicação(ões) na internet' + (b.cidade ? ' sobre ' + (NOME[b.imovel] || 'imóveis') + ' em ' + b.cidade + (b.raio > 0 ? ' e num raio de ' + b.raio + ' km' : '') : '') + '.');
    if (precos.length) resumo.push('Preços achados: de ' + brl(precos[0]) + ' a ' + brl(precos[precos.length - 1]) + ' (média ' + brl(precos.reduce((a, c) => a + c, 0) / precos.length) + ').');
    const tel = rs.filter((r) => r.telefone).length; if (tel) resumo.push(tel + ' com telefone para contato.');
    if (!rs.length) resumo.push('Nada apareceu desta vez. Tente outra cidade, aumente o raio ou use os botões de cada rede.');
    return { resumo, porFonte, total: rs.length, comTelefone: tel, precoMin: precos[0] || null, precoMax: precos[precos.length - 1] || null, itens: rs.map((r) => ({ titulo: String(r.titulo || '').slice(0, 110), url: r.url, fonte: r.fonte, preco: r.preco, telefone: r.telefone, cidade: r.cidadeAn, imovel: r.tipoImovel, km: r.km, resumo: String(r.resumo || '').slice(0, 160), rascunho: r.rascunho })) };
  }
}
module.exports = { BuscaAuto, consultas };
