'use strict';
// Busca sem IA que trabalha sozinha: pesquisa na internet (Google e redes), lê os anúncios e monta um relatório.
const L = require('./logic'); const W = require('./web'); const M = require('./manual');
const NOME = { sitio: 'sítio', fazenda: 'fazenda', chacara: 'chácara', casa: 'casa', apartamento: 'apartamento', terreno: 'terreno', lote: 'lote', comercial: 'imóvel comercial' };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').replace(/^m\./, ''); } catch (e) { return ''; } };
const PORTAIS = [[/zapimoveis/, 'ZAP Imóveis'], [/vivareal/, 'VivaReal'], [/imovelweb/, 'Imovelweb'], [/chavesnamao/, 'Chaves na Mão'], [/quintoandar/, 'QuintoAndar'], [/netimoveis/, 'Netimóveis'], [/lugarcerto/, 'Lugar Certo (rural)'], [/mfrural/, 'MF Rural'], [/canalrural/, 'Canal Rural'], [/mercadolivre|mercadolibre/, 'Mercado Livre'], [/olx/, 'OLX'], [/wimoveis/, 'Wimóveis'], [/mitula|nuroa|trovit/, 'Mitula']];
const fonteDe = (u) => { const h = host(u); if (/facebook|fb\./.test(h)) { return /\/marketplace/.test(u) ? 'Facebook Marketplace' : /\/groups/.test(u) ? 'Facebook (grupo)' : /\/(reel|watch|videos)/.test(u) ? 'Facebook (vídeo)' : 'Facebook (post)'; } for (const [re, nm] of PORTAIS) if (re.test(h)) return nm; if (/imobili|imoveis|corretor|creci/.test(h)) return 'Imobiliária (' + h + ')'; return /facebook|fb\./.test(h) ? 'Facebook' : /instagram/.test(h) ? 'Instagram' : /olx/.test(h) ? 'OLX' : /mercadolivre/.test(h) ? 'Mercado Livre' : /tiktok/.test(h) ? 'TikTok' : /youtube|youtu\.be/.test(h) ? 'YouTube' : /linkedin/.test(h) ? 'LinkedIn' : h || 'Internet'; };
const brl = (n) => 'R$ ' + Math.round(n).toLocaleString('pt-BR');

const REL = /(imove|imovel|sitio|fazenda|chacara|terreno|lote|casa|apartament|alqueire|hectare|venda|vendo|aluguel|alugar|corretor|creci|imobili|r\$)/i;
const HOST_RUIM = /(^|\.)(bing|google|duckduckgo|yahoo|microsoft|youtube-nocookie|dicio|priberam|wikipedia|portuguesaletra|letras|reverso|linguee|translate)\./i;
const relevante = (x) => { let h = ''; try { h = new URL(x.url).hostname; } catch (e) { return false; } if (HOST_RUIM.test(h)) return false; return REL.test(L.norm((x.titulo || '') + ' ' + (x.resumo || '') + ' ' + x.url)); };
function consultas(b) {
  if (b.livre) { const t = String(b.livre).trim(); return [{ q: t, fonte: 'Google' }, { q: t + ' olx', fonte: 'OLX' }, { q: t + ' site:facebook.com', fonte: 'Facebook' }, { q: t + ' site:instagram.com', fonte: 'Instagram' }, { q: t + ' (site:zapimoveis.com.br OR site:vivareal.com.br OR site:imovelweb.com.br OR site:chavesnamao.com.br)', fonte: 'Portais urbanos' }, { q: t + ' (site:lugarcerto.com.br OR site:mfrural.com.br OR site:canalrural.com.br)', fonte: 'Portais rurais' }, { q: 'imobiliária ' + t, fonte: 'Imobiliárias' }]; }
  const alvoCli = b.alvo === 'clientes'; const nome = NOME[b.imovel] || 'imóvel';
  const venda = !['quer_alugar', 'oferece_aluguel'].includes(b.tipo); const cid = String(b.cidade || '').trim();
  const prox = cid && b.raio > 0 ? L.cidadesProximas(cid, b.raio, 5).filter((x) => L.norm(x) !== L.norm(cid)).slice(0, 4) : [];
  const locais = [cid, ...prox].filter(Boolean); const extra = [String(b.extra || '').trim(), b.preco ? 'até R$ ' + Number(b.preco).toLocaleString('pt-BR') : ''].filter(Boolean).join(' '); const out = [];
  const base = (c) => alvoCli ? ('procuro ' + (venda ? 'comprar ' : 'alugar ') + nome + ' ' + c) : (nome + (venda ? ' à venda ' : ' para alugar ') + c);
  const L0 = locais.length ? locais : ['Minas Gerais'];
  out.push({ q: base(L0[0]) + (extra ? ' ' + extra : ''), fonte: 'Google' });
  if (!alvoCli) out.push({ q: base(L0[0]) + ' olx', fonte: 'OLX' });
  out.push({ q: base(L0[0]) + ' site:facebook.com', fonte: 'Facebook · posts' }, { q: base(L0[0]) + ' site:facebook.com/marketplace', fonte: 'Facebook · Marketplace' }, { q: base(L0[0]) + ' site:facebook.com/groups', fonte: 'Facebook · grupos públicos' });
  out.push({ q: (alvoCli ? '("procuro" OR "quero comprar" OR "alguém vende" OR "alguem tem") ' : '("vendo" OR "à venda" OR "aceito proposta" OR "interessados") ') + nome + ' ' + L0[0] + ' site:facebook.com', fonte: 'Facebook · comentários e publicações' });
  out.push({ q: base(L0[0]) + ' site:instagram.com', fonte: 'Instagram' });
  const rural = ['sitio', 'fazenda', 'chacara'].includes(b.imovel); const urbano = ['casa', 'apartamento', 'terreno', 'lote', 'comercial'].includes(b.imovel);
  if (!alvoCli) {
    const alvo = base(L0[0]);
    if (!rural) out.push({ q: alvo + ' (site:zapimoveis.com.br OR site:vivareal.com.br OR site:imovelweb.com.br OR site:chavesnamao.com.br OR site:quintoandar.com.br)', fonte: 'Portais urbanos' });
    if (!urbano) out.push({ q: alvo + ' (site:lugarcerto.com.br OR site:mfrural.com.br OR site:canalrural.com.br OR site:mercadolivre.com.br)', fonte: 'Portais rurais' });
    out.push({ q: 'imobiliária ' + nome + (venda ? ' à venda ' : ' para alugar ') + L0[0], fonte: 'Imobiliárias' });
  }
  for (const c of L0.slice(1)) out.push({ q: base(c), fonte: 'Google · ' + c });
  if (b.parceiros && !alvoCli) out.push({ q: 'corretor de imóveis ' + L0[0], fonte: 'Corretores' });
  return out;
}

// Cruza um anúncio achado na internet com os clientes cadastrados (ou, se for alguém querendo comprar, com os imóveis captados).
function combinarItem(act, it, raio = 200, cidadeBase = '') {
  const r = it.rascunho || {}; const imovel = it.imovel || r.imovel || 'qualquer'; const preco = it.preco || r.preco || null;
  const cidade = it.cidade || r.cidade || cidadeBase; const c0 = cidade ? L.findCity(cidade) : null; const a = c0 ? { lat: c0[2], lng: c0[3] } : null;
  const comprador = (it.tipoNeg || r.tipo) === 'quer_comprar'; const out = [];
  const pont = (tipoA, tipoB, precoVende, precoCompra, cidB) => {
    let sc = 20, mot = [];
    if (tipoA && tipoA !== 'qualquer' && tipoB && tipoB !== 'qualquer') { if (tipoA !== tipoB) return null; sc += 30; mot.push('mesmo tipo (' + (NOME[tipoA] || tipoA) + ')'); } else sc += 8;
    if (precoVende && precoCompra) { if (precoVende > precoCompra * 1.1) return null; sc += 25; mot.push('cabe no valor'); } else sc += 5;
    let km = null; const c1 = cidB ? L.findCity(cidB) : null; if (a && c1) { km = Math.round(L.dist(a, { lat: c1[2], lng: c1[3] })); if (km > raio) return null; sc += Math.round(25 * Math.max(0, 1 - km / (raio * 2))); mot.push(km === 0 ? 'mesma cidade' : 'a ' + km + ' km'); } else sc += 5;
    return { pontos: Math.min(100, sc), km, motivo: mot.join(', ') };
  };
  if (!comprador) {
    for (const c of act.store.records) {
      if (c.tipo !== 'quer_comprar' || c.descartado || c.categoria === 'parceiro' || ['perdido', 'fechado'].includes(c.etapa)) continue;
      const q = pont(imovel, c.imovel, preco, c.preco, c.cidade); if (q && q.pontos >= 40) out.push({ id: c.id, nome: c.nome, contato: c.contato || '', cidade: c.cidade || '', ...q, papel: 'cliente' });
    }
  } else {
    const { Imoveis } = require('./imoveis'); const lista = new Imoveis(act.store, act.store.dir).list();
    for (const i of lista) { if (['vendido', 'suspenso'].includes(i.status)) continue; const q = pont(i.tipo, imovel, i.preco, preco, i.cidade); if (q && q.pontos >= 40) out.push({ id: i.id, nome: i.titulo, contato: '', cidade: i.cidade || '', ...q, papel: 'imovel' }); }
  }
  return out.sort((x, y) => y.pontos - x.pontos).slice(0, 5);
}

class BuscaAuto {
  constructor(act) { this.act = act; this.jobs = new Map(); this.n = 0; }
  iniciar(b = {}) {
    this.ultimo = null; const id = 'ba' + (++this.n) + '-' + Date.now().toString(36); const qs = consultas(b);
    const job = { id, pct: 0, etapa: 'Começando…', fim: false, cancelado: false, erro: '', params: b, resultados: [], relatorio: null, avisos: [], t0: Date.now() };
    this.jobs.set(id, job); this.ultimo = id; if (this.jobs.size > 20) this.jobs.delete(this.jobs.keys().next().value);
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
    const todos = [...vistos.values()]; const lista = todos.filter(relevante); job.descartados = todos.length - lista.length;
    const ler = lista.slice(0, 10); feito = qs.length;
    for (let i = 0; i < ler.length; i++) {
      if (job.cancelado) break; const x = ler[i]; job.etapa = 'Lendo anúncio ' + (i + 1) + ' de ' + ler.length + '…';
      let d = null; try { const pg = await W.lerPagina(act.fetch, x.url, nav); d = M.lerAnuncio(pg.texto); x.titulo = x.titulo || pg.titulo; } catch (e) { d = M.lerAnuncio((x.titulo || '') + '. ' + (x.resumo || '')); }
      Object.assign(x, { preco: d.preco || null, telefone: d.contato || '', cidadeAn: d.cidade || '', tipoImovel: d.imovel, tipoNeg: d.tipo, obs: d.obs || '', rascunho: d });
      if (x.tipoImovel === 'qualquer' && !x.preco && !x.telefone && !/(imove|sitio|fazenda|chacara|terreno)/i.test(L.norm((x.titulo || '') + x.url))) { job.descartados++; } else job.resultados.push(x); feito = qs.length + i + 1; job.pct = Math.min(95, Math.round(feito / (qs.length + ler.length) * 95));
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
    const nc = rs.filter((r) => combinarItem(this.act, r, b.raio > 0 ? Math.max(b.raio, 100) : 200, b.cidade).length).length; if (nc) resumo.push('👥 ' + nc + ' anúncio(s) combinam com ' + (b.alvo === 'clientes' ? 'imóveis seus' : 'clientes seus') + ' (veja em cada cartão).');
    if (job.descartados) resumo.push('Deixei de fora ' + job.descartados + ' resultado(s) que não pareciam anúncio de imóvel.');
    if (!rs.length) resumo.push('Nada apareceu desta vez. Tente outra cidade, aumente o raio ou use os botões de cada rede.');
    return { resumo, porFonte, total: rs.length, comTelefone: tel, precoMin: precos[0] || null, precoMax: precos[precos.length - 1] || null, itens: rs.map((r) => ({ combina: combinarItem(this.act, r, b.raio > 0 ? Math.max(b.raio, 100) : 200, b.cidade), titulo: String(r.titulo || '').slice(0, 110), url: r.url, fonte: r.fonte, preco: r.preco, telefone: r.telefone, cidade: r.cidadeAn, imovel: r.tipoImovel, km: r.km, resumo: String(r.resumo || '').slice(0, 160), rascunho: r.rascunho })) };
  }
}
module.exports = { BuscaAuto, consultas, combinarItem };
