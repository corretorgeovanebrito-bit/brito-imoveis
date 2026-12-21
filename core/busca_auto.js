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
const IMOBI = /(creci|imobiliaria|imobiliarias|imoveis ltda|nossa equipe|corretor(a)? (de )?imoveis|consultor(a)? imobiliari|agende (a |sua )?visita|incorporadora|construtora|lancamento)/;
const PARTIC = /(proprietario|direto com (o )?(dono|proprietario)|particular|vendo (meu|minha)|vende-se por motivo|dono vende|sem corretor|nao aceito corretor|trato direto|motivo de (viagem|mudanca|doenca))/;
function perfil(x, texto) { // quem está falando: pessoa física (dono/comprador) ou imobiliária/corretor
  const t = L.norm((x.titulo || '') + ' ' + (x.resumo || '') + ' ' + (texto || '')).slice(0, 6000); const h = host(x.url);
  if (PARTIC.test(t) && !/creci/.test(t)) return 'particular';
  if (IMOBI.test(t) || /imobili|imoveis|corretor|creci/.test(h)) return 'imobiliaria';
  if (/facebook|instagram|tiktok|youtube|kwai/.test(h)) return 'particular';
  if (/olx|mercadolivre|marketplace/.test(h)) return /(profissional|loja|anunciante profissional)/.test(t) ? 'imobiliaria' : 'particular';
  return 'portal';
}

// ---- pente fino de localização: de que cidade/estado é DE VERDADE o anúncio ----
const UFS = 'AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO';
function ufDe(url, titulo) { // estado que o próprio anúncio declara: no endereço (sp.olx.com.br, /estado-sp/) ou no título ("- SP", "/SP", "(SP)")
  let u = ''; try { const x = new URL(url); u = x.hostname + x.pathname; } catch (e) { u = String(url || ''); }
  let m = /^([a-z]{2})\.olx\.com\.br/i.exec(u) || /\/estado-([a-z]{2})(?:\/|$)/i.exec(u); if (m && new RegExp('^(' + UFS + ')$', 'i').test(m[1])) return m[1].toUpperCase();
  m = new RegExp('[-–,/·(|]\\s*(' + UFS + ')\\s*(?=[\\s)|,\\-–·/.]|$)').exec(String(titulo || '')); return m ? m[1] : '';
}
function paginaGenerica(x) { // página de listagem/busca do portal, não é um anúncio
  const t = String(x.titulo || ''); let u = ''; try { u = new URL(x.url).pathname; } catch (e) { /* ok */ }
  return /^["“]/.test(t.trim()) || /(s[ií]tios e fazendas|terrenos, s[ií]tios|im[óo]veis (rurais )?(à|a) venda|classificados)\b.*\b(no brasil|em todo o brasil)/i.test(t) || /\bno brasil\b\s*[-–|]\s*(olx|mercado)/i.test(t) || /\/(busca|search|resultados?|pesquisa)(\/|$)/i.test(u);
}
function resolverLocal(x, texto, d) { // devolve {cidade, uf, conf: 'alta'|'media'|'estado'|'baixa'|'nenhuma'}
  const uf = ufDe(x.url, (x.titulo || '') + ' ' + (x.resumo || ''));
  let slug = ''; try { slug = decodeURIComponent(new URL(x.url).pathname).replace(/[-_/.]+/g, ' '); } catch (e) { /* ok */ }
  const ct = L.findCity((x.titulo || '') + ' ' + (x.resumo || '')) || L.findCity(slug); // título e resumo valem mais que o endereço
  if (ct && (!uf || ct[1] === uf)) return { cidade: ct[0] + ' ' + ct[1], uf: ct[1], conf: 'alta' };
  const corpo = L.norm(texto || ''); let melhor = null, nm = 0;
  if (corpo && uf) for (const c of L.CITIES) { if (c[1] !== uf) continue; const cn = L.norm(c[0]); if (cn.length < 4) continue; let n = 0, i = -1; while ((i = corpo.indexOf(cn, i + 1)) >= 0 && n < 50) n++; if (n > nm) { nm = n; melhor = c; } }
  if (melhor && nm >= 2) return { cidade: melhor[0] + ' ' + melhor[1], uf, conf: 'media' };
  if (uf) return { cidade: '', uf, conf: 'estado' };
  const cd = d && d.cidade ? L.findCity(d.cidade) : null; // sem estado declarado: cidade tirada do texto da página, pouco confiável
  return cd ? { cidade: cd[0] + ' ' + cd[1], uf: cd[1], conf: 'baixa' } : { cidade: '', uf: '', conf: 'nenhuma' };
}
function foraDaRegiao(loc, orig, raio) { // true = descartar. orig = [nome, uf, lat, lng] da cidade pedida
  if (!orig) return null;
  const lim = (raio > 0 ? raio : 150) * (raio > 0 ? 1.25 : 1); const c1 = loc.cidade ? L.findCity(loc.cidade) : null;
  const km = c1 ? Math.round(L.dist({ lat: orig[2], lng: orig[3] }, { lat: c1[2], lng: c1[3] })) : null;
  if (km != null) return { fora: km > lim && loc.conf !== 'baixa' ? true : (km > lim && loc.conf === 'baixa' ? 'duvida' : false), km };
  if (loc.uf && loc.uf !== orig[1] && lim < 300) return { fora: true, km: null };
  return { fora: false, km: null };
}
function consultas(b) {
  if (b.nivel === 'avancada') b = { ...b, fino: true };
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
  // perfis pessoais: quem vende ou procura direto (sem imobiliária)
  if (alvoCli) out.push({ q: '("procuro" OR "estou procurando" OR "quero comprar" OR "alguém sabe de") ' + nome + ' ' + L0[0] + ' site:facebook.com', fonte: 'Perfis pessoais · Facebook' }, { q: '("procuro" OR "quero comprar") ' + nome + ' ' + L0[0] + ' site:instagram.com', fonte: 'Perfis pessoais · Instagram' });
  else out.push({ q: '("vendo meu" OR "vendo minha" OR "direto com o proprietário" OR "sem corretor" OR "trato direto") ' + nome + ' ' + L0[0] + ' site:facebook.com', fonte: 'Perfis pessoais · Facebook' }, { q: '("vendo" OR "proprietário" OR "particular") ' + nome + ' ' + L0[0] + ' site:olx.com.br', fonte: 'Particulares · OLX' }, { q: '("vendo meu" OR "vendo minha" OR "direto com o dono") ' + nome + ' ' + L0[0] + ' site:instagram.com', fonte: 'Perfis pessoais · Instagram' });
  const rural = ['sitio', 'fazenda', 'chacara'].includes(b.imovel); const urbano = ['casa', 'apartamento', 'terreno', 'lote', 'comercial'].includes(b.imovel);
  if (!alvoCli) {
    const alvo = base(L0[0]);
    if (!rural) out.push({ q: alvo + ' (site:zapimoveis.com.br OR site:vivareal.com.br OR site:imovelweb.com.br OR site:chavesnamao.com.br OR site:quintoandar.com.br)', fonte: 'Portais urbanos' });
    if (!urbano) out.push({ q: alvo + ' (site:lugarcerto.com.br OR site:mfrural.com.br OR site:canalrural.com.br OR site:mercadolivre.com.br)', fonte: 'Portais rurais' });
    out.push({ q: 'imobiliária ' + nome + (venda ? ' à venda ' : ' para alugar ') + L0[0], fonte: 'Imobiliárias' });
  }
  for (const c of L0.slice(1)) out.push({ q: base(c), fonte: 'Google · ' + c });
  if (b.fino) { // pente fino: outras palavras, cada portal sozinho, cada cidade nas redes, mais páginas
    const SIN = { sitio: ['chácara', 'propriedade rural', 'pequena propriedade', 'sítio porteira fechada'], fazenda: ['propriedade rural', 'terras', 'fazenda porteira fechada', 'área rural'], chacara: ['sítio', 'chácara de lazer', 'propriedade rural'], casa: ['residência', 'casa térrea', 'sobrado'], apartamento: ['apto', 'apartamento aluguel'], terreno: ['lote', 'área para construir'], lote: ['terreno', 'loteamento'], comercial: ['sala comercial', 'ponto comercial', 'galpão'] }[b.imovel] || ['propriedade', 'oportunidade'];
    const qv = (alvoCli ? ['procuro comprar', 'quero comprar', 'alguém tem para vender'] : ['vendo', 'oportunidade', 'aceito proposta', 'abaixo do valor de mercado']);
    for (const sn of SIN.slice(0, 3)) out.push({ q: (alvoCli ? 'procuro ' : '') + sn + (venda ? ' à venda ' : ' para alugar ') + L0[0], fonte: 'Google · "' + sn + '"' });
    for (const f of qv.slice(0, 3)) out.push({ q: f + ' ' + nome + ' ' + L0[0] + (extra ? ' ' + extra : ''), fonte: 'Google · "' + f + '"' });
    if (!alvoCli) for (const [dom, nm] of [['zapimoveis.com.br', 'ZAP Imóveis'], ['vivareal.com.br', 'VivaReal'], ['olx.com.br', 'OLX'], ['lugarcerto.com.br', 'Lugar Certo'], ['mfrural.com.br', 'MF Rural'], ['imovelweb.com.br', 'Imovelweb'], ['chavesnamao.com.br', 'Chaves na Mão'], ['mercadolivre.com.br', 'Mercado Livre']]) out.push({ q: base(L0[0]) + ' site:' + dom, fonte: nm });
    for (const c of L0.slice(1, 6)) { out.push({ q: base(c) + ' site:facebook.com', fonte: 'Facebook · ' + c }); if (!alvoCli) out.push({ q: base(c) + ' olx', fonte: 'OLX · ' + c }); }
    for (const w of String(b.extra || '').split(/[,;]| e /).map((x) => x.trim()).filter((x) => x.length > 2).slice(0, 3)) out.push({ q: base(L0[0]) + ' ' + w, fonte: 'Google · ' + w });
    for (const q of out.slice(0, 5).map((x) => ({ ...x, pagina: 2, fonte: x.fonte + ' (pág. 2)' }))) out.push(q);
  }
  if (b.parceiros && !alvoCli) out.push({ q: 'corretor de imóveis ' + L0[0], fonte: 'Corretores' });
  return out;
}

const UM = { sitio: 'um sítio', fazenda: 'uma fazenda', chacara: 'uma chácara', casa: 'uma casa', apartamento: 'um apartamento', terreno: 'um terreno', lote: 'um lote', comercial: 'um imóvel comercial' };
const nomeImo = (i) => NOME[i] || 'imóvel';
function assinatura(act) { const c = act.store.config || {}; const n = (c.aparencia && c.aparencia.nome) || (c.empresa && c.empresa.resp) || ''; const e = c.nomeImobiliaria || ''; return [n, e].filter(Boolean).join(' · '); }
const loc = (c) => (c ? ' em ' + c : '');
function msgAnunciante(act, it, alug) { const t = nomeImo(it.tipoImovel || (it.rascunho || {}).imovel); const c = it.cidadeAn || (it.rascunho || {}).cidade || '';
  return 'Olá! Vi o seu anúncio de ' + t + loc(c) + (it.fonte ? ' (' + it.fonte + ')' : '') + ' e gostaria de saber mais sobre ele. Ele ainda está ' + (alug ? 'disponível para alugar' : 'à venda') + '? Se puder, favor retornar o meu contato.' + (it.url ? '\nLink onde vi: ' + it.url : '') + (assinatura(act) ? '\n— ' + assinatura(act) : ''); }
function msgInteressado(act, it, alug) { const k = it.tipoImovel || (it.rascunho || {}).imovel; const c = it.cidadeAn || (it.rascunho || {}).cidade || '';
  return 'Olá! Vi que você ' + (it.fonte && /coment/i.test(it.fonte) ? 'comentou' : 'postou') + ' que está procurando ' + (UM[k] || 'um imóvel') + loc(c) + (alug ? ' para alugar' : '') + '. Tenho algumas opções que podem te interessar. Posso te enviar os detalhes?' + (it.url ? '\nFoi aqui que vi: ' + it.url : '') + (assinatura(act) ? '\n— ' + assinatura(act) : ''); }
function msgClienteSobreAnuncio(act, it, c) { const k = it.tipoImovel || (it.rascunho || {}).imovel; const cid = it.cidadeAn || (it.rascunho || {}).cidade || '';
  return 'Olá, ' + String(c.nome || '').trim().split(/\s+/)[0] + '! Aqui é ' + (assinatura(act) || 'o seu corretor') + '. Encontrei ' + (UM[k] || 'um imóvel') + loc(cid) + (it.preco ? ' por R$ ' + Number(it.preco).toLocaleString('pt-BR') : '') + ' que combina com o que você procura. Posso te enviar os detalhes e as fotos?'; }
function msgInteressadoSobreImovel(act, it, c) { return 'Olá! Vi que você está procurando ' + (UM[it.tipoImovel] || 'um imóvel') + loc(it.cidadeAn) + '. Tenho ' + (c.nome ? '"' + c.nome + '"' : 'uma opção') + loc(c.cidade) + ' que pode combinar com o que você busca. Quer que eu te envie os detalhes?' + (assinatura(act) ? '\n— ' + assinatura(act) : ''); }
const wa = (tel, texto) => { const d = String(tel || '').replace(/\D/g, ''); return d.length >= 10 ? 'https://wa.me/' + (d.length <= 11 ? '55' : '') + d + '?text=' + encodeURIComponent(texto) : ''; };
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
      const q = pont(imovel, c.imovel, preco, c.preco, c.cidade); if (q && q.pontos >= 40) out.push({ id: c.id, nome: c.nome, contato: c.contato || '', cidade: c.cidade || '', msg: msgClienteSobreAnuncio(act, it, c), waUrl: wa(c.contato, msgClienteSobreAnuncio(act, it, c)), link: /^https?:/.test(c.link || '') ? c.link : '', procura: [c.imovel && c.imovel !== 'qualquer' ? NOME[c.imovel] || c.imovel : '', c.preco ? 'até ' + brl(c.preco) : ''].filter(Boolean).join(' '), ...q, papel: 'cliente' });
    }
  } else {
    const { Imoveis } = require('./imoveis'); const lista = new Imoveis(act.store, act.store.dir).list();
    for (const i of lista) { if (['vendido', 'suspenso'].includes(i.status)) continue; const q = pont(i.tipo, imovel, i.preco, preco, i.cidade); if (q && q.pontos >= 40) out.push({ id: i.id, nome: i.titulo, contato: '', cidade: i.cidade || '', msg: msgInteressadoSobreImovel(act, it, { nome: i.titulo, cidade: i.cidade }), ...q, papel: 'imovel' }); }
  }
  return out.sort((x, y) => y.pontos - x.pontos).slice(0, 5);
}

class BuscaAuto {
  constructor(act) { this.act = act; this.jobs = new Map(); this.n = 0; }
  iniciar(b = {}) {
    try { const d = this.act.store.data; d.habitos = d.habitos || {}; const k = [b.imovel, b.cidade, b.raio ? b.raio + 'km' : '', b.tipo === 'quer_comprar' ? 'compradores' : ''].filter(Boolean).join(' '); if (k) { d.habitos[k] = (d.habitos[k] || 0) + 1; const ks = Object.keys(d.habitos); if (ks.length > 40) delete d.habitos[ks[0]]; this.act.store.save(); } } catch (e) { /* hábito é opcional */ }
    this.ultimo = null; const id = 'ba' + (++this.n) + '-' + Date.now().toString(36); const qs = consultas(b);
    const job = { id, pct: 0, etapa: 'Começando…', fim: false, cancelado: false, erro: '', params: b, resultados: [], relatorio: null, avisos: [], t0: Date.now() };
    this.jobs.set(id, job); this.ultimo = id; if (this.jobs.size > 20) this.jobs.delete(this.jobs.keys().next().value);
    this._rodar(job, qs).catch((e) => { job.erro = e.message; job.fim = true; job.etapa = 'Não deu certo'; });
    return { id };
  }
  estado(id) { const j = this.jobs.get(id); if (!j) return null; const { pct, etapa, fim, erro, relatorio, avisos } = j; const val = j.resultados.length; return { id, pct, etapa, fim, erro, relatorio, avisos, cancelado: j.cancelado, parcial: val, contadores: { encontrados: Math.max(j.achados || 0, val), analisados: Math.max(j.analisados || 0, val), validados: val }, parciais: j.resultados.slice(0, 40).map((r) => ({ titulo: r.titulo, url: r.url, fonte: r.fonte, preco: r.preco, perfil: r.perfil })) }; }
  cancelar(id) { const j = this.jobs.get(id); if (j) { j.cancelado = true; } return !!j; }
  async _rodar(job, qs) {
    const act = this.act, nav = act.navegador, b = job.params; const vistos = new Map(); let falhas = 0;
    const nivel = b.nivel || (b.fino ? 'avancada' : 'media'); const capQ = { rapida: 6, media: 16, avancada: 42 }[nivel] || 16, capL = { rapida: 6, media: 16, avancada: 36 }[nivel] || 16; qs = qs.slice(0, capQ); let feito = 0;
    for (const q of qs) {
      if (job.cancelado) break; job.etapa = 'Pesquisando: ' + q.fonte + '…';
      try { const r = await W.buscar(act.fetch, q.q, 10, nav, q.pagina || 1); job.achados = (job.achados || 0) + r.length; for (const x of r) { const k = x.url.split('#')[0].split('?')[0]; if (!vistos.has(k)) vistos.set(k, { ...x, fonte: fonteDe(x.url) }); } }
      catch (e) { falhas++; if (falhas <= 3) job.avisos.push(q.fonte + ': ' + e.message); }
      feito++; job.pct = Math.min(50, Math.round(feito / qs.length * 50));
    }
    const todos = [...vistos.values()]; const lista = todos.filter(relevante); job.descartados = todos.length - lista.length; job.acimaValor = 0;
    const ler = lista.slice(0, capL); const evitar = String(b.evitar || '').split(/[,;]/).map((w) => L.norm(w).trim()).filter(Boolean);
    const maxP = Number(b.preco) || 0; const palavras = String(b.extra || '').split(/[,;\s]+/).map((w) => L.norm(w)).filter((w) => w.length > 3 && !/^(ate|reais|mil|milhoes)$/.test(w));
    const origem = b.cidade ? L.findCity(b.cidade) : null;
    const finalizar = (x, d, texto) => { job.analisados = (job.analisados || 0) + 1;
      if (paginaGenerica(x)) { job.descartados++; job.genericas = (job.genericas || 0) + 1; return; }
      const loc = resolverLocal(x, texto, d); d.cidade = loc.cidade; x.localConf = loc.conf; x.ufAn = loc.uf;
      Object.assign(x, { preco: d.preco || null, telefone: d.contato || '', cidadeAn: loc.cidade, tipoImovel: d.imovel, tipoNeg: d.tipo, obs: d.obs || '', rascunho: d });
      const reg = foraDaRegiao(loc, origem, Number(b.raio) || 0);
      if (reg && reg.fora === true) { job.foraRegiao = (job.foraRegiao || 0) + 1; (job.foraExemplos = job.foraExemplos || []).length < 3 && job.foraExemplos.push((loc.cidade || loc.uf) + (reg.km != null ? ' (' + reg.km + ' km)' : '')); return; }
      const tn = L.norm((x.titulo || '') + ' ' + (x.resumo || '') + ' ' + (texto || ''));
      if (evitar.some((w) => tn.includes(w))) { job.descartados++; return; }
      if (x.tipoImovel === 'qualquer' && !x.preco && !x.telefone && !/(imove|sitio|fazenda|chacara|terreno)/i.test(L.norm((x.titulo || '') + x.url))) { job.descartados++; return; }
      if (maxP && x.preco && x.preco > maxP * 1.15) { job.acimaValor++; return; }
      // aderência: quanto o anúncio parece com o que foi pedido
      let ad = 30; const mot = [];
      if (b.imovel && x.tipoImovel === b.imovel) { ad += 20; mot.push('tipo certo'); } else if (b.imovel && x.tipoImovel && x.tipoImovel !== 'qualquer') ad -= 15;
      if (maxP && x.preco) { ad += x.preco <= maxP ? 20 : 5; if (x.preco <= maxP) mot.push('dentro do valor'); }
      const hit = palavras.filter((w) => tn.includes(w)); if (hit.length) { ad += Math.min(20, hit.length * 10); mot.push('tem ' + hit.join(', ')); }
      if (origem && ['baixa', 'nenhuma', 'estado'].includes(x.localConf)) { ad -= 12; mot.push('local não confirmado'); } else if (origem && x.localConf) mot.push('local conferido');
      if (x.telefone) { ad += 5; mot.push('com telefone'); } if (x.preco) ad += 5;
      x.perfil = perfil(x, texto); if (x.perfil === 'particular') { ad += 15; mot.push('pessoa física / proprietário'); } else if (x.perfil === 'imobiliaria') mot.push('imobiliária/corretor');
      x.aderencia = Math.max(5, Math.min(100, ad)); x.motivoAd = mot.join(' · '); job.resultados.push(x);
    };
    for (let i = 0; i < ler.length; i++) {
      if (job.cancelado) break; const x = ler[i]; job.etapa = 'Lendo anúncio ' + (i + 1) + ' de ' + ler.length + '…';
      let d = null, tx = ''; try { const pg = await W.lerPagina(act.fetch, x.url, nav); tx = pg.texto; d = M.lerAnuncio(pg.texto); x.titulo = x.titulo || pg.titulo; } catch (e) { d = M.lerAnuncio((x.titulo || '') + '. ' + (x.resumo || '')); }
      finalizar(x, d, tx); job.pct = 50 + Math.min(45, Math.round((i + 1) / ler.length * 45));
    }
    for (const x of lista.slice(ler.length)) finalizar(x, M.lerAnuncio((x.titulo || '') + '. ' + (x.resumo || '')), '');
    if (!job.cancelado && job.resultados.filter((r) => r.perfil === 'particular').length < 3 && !b.livre) { // poucos perfis pessoais: reforça com imobiliárias e corretores
      job.etapa = 'Poucos perfis pessoais. Reforçando com imobiliárias e corretores…'; const c0 = String(b.cidade || '').trim() || 'Minas Gerais'; const nm = NOME[b.imovel] || 'imóvel'; const extraQ = [{ q: 'corretor de imóveis ' + nm + ' ' + c0, f: 'Corretores' }, { q: 'imobiliária ' + nm + ' à venda ' + c0 + ' site:instagram.com', f: 'Imobiliárias · Instagram' }, { q: 'imobiliária ' + nm + ' ' + c0 + ' site:facebook.com', f: 'Imobiliárias · Facebook' }, { q: 'imobiliária em ' + c0 + ' ' + nm + ' à venda', f: 'Sites de imobiliárias' }]; const novos = [];
      for (const q of extraQ) { if (job.cancelado) break; try { const r = await W.buscar(act.fetch, q.q, 8, nav); for (const x of r) { const k = x.url.split('#')[0].split('?')[0]; if (!vistos.has(k)) { const v = { ...x, fonte: fonteDe(x.url) }; vistos.set(k, v); if (relevante(v)) novos.push(v); } } } catch (e) { /* segue */ } }
      for (const x of novos.slice(0, 10)) { if (job.cancelado) break; job.etapa = 'Lendo imobiliárias/corretores…'; let d, tx = ''; try { const pg = await W.lerPagina(act.fetch, x.url, nav); tx = pg.texto; d = M.lerAnuncio(pg.texto); x.titulo = x.titulo || pg.titulo; } catch (e) { d = M.lerAnuncio((x.titulo || '') + '. ' + (x.resumo || '')); } finalizar(x, d, tx); }
      job.reforco = true;
    }
    job.resultados.sort((p1, p2) => (p2.aderencia || 0) - (p1.aderencia || 0));
    job.relatorio = this._relatorio(job); try { if (b.alvo !== 'clientes') this.act.prospeccao.guardarVenda(job.resultados, b); } catch (e) { /* não atrapalha a busca */ }
    job.pct = 100; job.fim = true; job.etapa = job.cancelado ? 'Busca cancelada' : 'Pronto!';
  }
  _relatorio(job) {
    const b = job.params; const rs = job.resultados; const util = rs.filter((r) => r.preco || r.telefone || (r.tipoImovel && r.tipoImovel !== 'qualquer'));
    const precos = util.map((r) => r.preco).filter(Boolean).sort((a, c) => a - c); const porFonte = {};
    for (const r of rs) porFonte[r.fonte] = (porFonte[r.fonte] || 0) + 1;
    const orig = b.cidade ? L.findCity(b.cidade) : null;
    for (const r of rs) { const c = r.cidadeAn && L.findCity(r.cidadeAn); r.km = orig && c ? Math.round(L.dist({ lat: orig[2], lng: orig[3] }, { lat: c[2], lng: c[3] })) : null; }
    const nPart = rs.filter((r) => r.perfil === 'particular').length, nImo = rs.filter((r) => r.perfil === 'imobiliaria').length;
    const resumo = [];
    resumo.push('Encontrei ' + rs.length + ' publicação(ões) na internet' + (b.cidade ? ' sobre ' + (NOME[b.imovel] || 'imóveis') + ' em ' + b.cidade + (b.raio > 0 ? ' e num raio de ' + b.raio + ' km' : '') : '') + '.');
    if (precos.length) resumo.push('Preços achados: de ' + brl(precos[0]) + ' a ' + brl(precos[precos.length - 1]) + ' (média ' + brl(precos.reduce((a, c) => a + c, 0) / precos.length) + ').');
    const tel = rs.filter((r) => r.telefone).length; if (tel) resumo.push(tel + ' com telefone para contato.');
    const nc = rs.filter((r) => combinarItem(this.act, r, b.raio > 0 ? Math.max(b.raio, 100) : 200, b.cidade).length).length; if (nc) resumo.push('👥 ' + nc + ' anúncio(s) combinam com ' + (b.alvo === 'clientes' ? 'imóveis seus' : 'clientes seus') + ' (veja em cada cartão).');
    resumo.push('🙋 ' + nPart + ' de pessoas físicas / proprietários (perfis pessoais, grupos, Marketplace) · 🏢 ' + nImo + ' de imobiliárias e corretores · ' + (rs.length - nPart - nImo) + ' de portais.' + (job.reforco ? ' Como apareceram poucos perfis pessoais, reforcei com imobiliárias e corretores.' : ''));
    if (job.descartados) resumo.push('Deixei de fora ' + job.descartados + ' resultado(s) que não pareciam anúncio de imóvel ou tinham algo que você pediu para ignorar.');
    if (job.acimaValor) resumo.push(job.acimaValor + ' anúncio(s) estavam acima do valor máximo e ficaram de fora.');
    resumo.push('Tipo de pesquisa: ' + ({ rapida: '⚡ rápida', media: '🔎 média', avancada: '🔍 avançada (pente fino)' }[b.nivel || (b.fino ? 'avancada' : 'media')]) + '.');
    if (b.fino || b.nivel === 'avancada') resumo.push('🔍 Pente fino: pesquisei com várias palavras, em cada portal, nas cidades vizinhas e nas redes, e li ' + rs.length + ' anúncio(s) um por um. Ordenei pelos que mais se parecem com o seu pedido.');
    if (orig && (job.foraRegiao || job.genericas)) resumo.push('🧭 Conferi a localização de cada anúncio: ' + (job.foraRegiao ? 'descartei ' + job.foraRegiao + ' que estavam fora da região' + (job.foraExemplos && job.foraExemplos.length ? ' (ex.: ' + job.foraExemplos.join(', ') + ')' : '') : '') + (job.genericas ? (job.foraRegiao ? ' e ' : 'descartei ') + job.genericas + ' página(s) de listagem que não eram anúncio' : '') + '. Os de local não confirmado aparecem com essa marca.');
    if (!rs.length) resumo.push('Nada apareceu desta vez. Tente outra cidade, aumente o raio ou use os botões de cada rede.');
    return { resumo, porFonte, total: rs.length, comTelefone: tel, precoMin: precos[0] || null, precoMax: precos[precos.length - 1] || null, itens: rs.map((r) => { const alug = ['quer_alugar', 'oferece_aluguel'].includes(r.tipoNeg); const compr = r.tipoNeg === 'quer_comprar'; const msg = compr ? msgInteressado(this.act, r, alug) : msgAnunciante(this.act, r, alug); return ({ msg, waUrl: wa(r.telefone, msg), eComprador: compr, perfil: r.perfil, aderencia: r.aderencia, motivoAd: r.motivoAd, combina: combinarItem(this.act, r, b.raio > 0 ? Math.max(b.raio, 100) : 200, b.cidade), titulo: String(r.titulo || '').slice(0, 110), url: r.url, fonte: r.fonte, preco: r.preco, telefone: r.telefone, cidade: r.cidadeAn, imovel: r.tipoImovel, km: r.km, resumo: String(r.resumo || '').slice(0, 160), rascunho: r.rascunho }); }) };
  }
}
module.exports = { BuscaAuto, consultas, combinarItem, ufDe, paginaGenerica, resolverLocal, foraDaRegiao };
