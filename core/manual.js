'use strict';
// Busca manual, sem IA e sem gastar nada: monta os links de pesquisa e lê um anúncio colado (regras simples).
const L = require('./logic');

const VERBO = {
  quer_vender: 'vendo', quer_comprar: 'procuro comprar', quer_alugar: 'procuro alugar',
  oferece_aluguel: 'aluga-se', quer_avaliar: 'vendo',
};
const NOME_IMOVEL = { sitio: 'sítio', fazenda: 'fazenda', chacara: 'chácara', casa: 'casa', apartamento: 'apartamento', terreno: 'terreno', comercial: 'ponto comercial', qualquer: 'imóvel' };

function linksBusca({ tipo, imovel, cidade, extra } = {}) {
  const verbo = VERBO[tipo] || 'vendo';
  const q = [verbo, NOME_IMOVEL[imovel] || 'imóvel', String(cidade || '').trim(), String(extra || '').trim()].filter(Boolean).join(' ');
  const e = encodeURIComponent, slug = L.norm(q).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return {
    consulta: q,
    links: [
      { rede: 'Google', url: 'https://www.google.com/search?q=' + e(q) },
      { rede: 'Facebook (posts e grupos públicos)', url: 'https://www.google.com/search?q=' + e(q + ' site:facebook.com') },
      { rede: 'Facebook Marketplace', url: 'https://www.facebook.com/marketplace/search/?query=' + e(q) },
      { rede: 'Instagram', url: 'https://www.google.com/search?q=' + e(q + ' site:instagram.com') },
      { rede: 'OLX', url: 'https://www.olx.com.br/imoveis?q=' + e(q) },
      { rede: 'Mercado Livre', url: 'https://lista.mercadolivre.com.br/' + slug },
      { rede: 'YouTube', url: 'https://www.youtube.com/results?search_query=' + e(q) },
      { rede: 'TikTok', url: 'https://www.tiktok.com/search?q=' + e(q) },
    ],
  };
}

function numBR(s) { const n = Number(String(s).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; }

function lerAnuncio(texto) {
  const t = String(texto || '').slice(0, 5000), n = L.norm(t);
  const avisos = [];
  let contato = '';
  const tel = /(?:\+?55[\s.-]?)?\(?\b(\d{2})\)?[\s.-]?(9?\d{4})[\s.-]?(\d{4})\b/.exec(t);
  if (tel) contato = tel[1] + ' ' + tel[2] + '-' + tel[3]; else avisos.push('não achei telefone');
  let tipo = 'quer_vender';
  if (/\b(procuro|preciso comprar|quero comprar|procura se|procura-se|compro)\b/.test(n)) tipo = /\balugar\b/.test(n) ? 'quer_alugar' : 'quer_comprar';
  else if (/\b(aluga se|alugo|para alugar|locacao|a locar)\b/.test(n)) tipo = 'oferece_aluguel';
  else if (/\b(quero alugar|preciso alugar)\b/.test(n)) tipo = 'quer_alugar';
  else if (!/\b(vendo|venda|vende se|a venda)\b/.test(n)) avisos.push('não ficou claro se é venda, compra ou aluguel');
  const mapa = [['sitio', /\bsitio\b/], ['fazenda', /\bfazenda\b/], ['chacara', /\bchacara\b/], ['apartamento', /\b(apartamento|apto)\b/], ['casa', /\bcasa\b/], ['terreno', /\b(terreno|lote)\b/], ['comercial', /\b(comercial|sala comercial|ponto comercial|galpao)\b/]];
  const imovel = (mapa.find(([, re]) => re.test(n)) || ['qualquer'])[0];
  if (imovel === 'qualquer') avisos.push('não identifiquei o tipo de imóvel');
  let preco = null;
  const pm = /R\$\s?([\d.]+(?:,\d{1,2})?)\s?(mil|milh[aã]o|milhoes|k)?/i.exec(t) || /\b([\d.,]+)\s?(mil|milh[aã]o|milhoes)\b/i.exec(t);
  if (pm) { let v = numBR(pm[1]); const u = (pm[2] || '').toLowerCase(); if (v != null) { if (u === 'mil' || u === 'k') v *= 1000; else if (u.startsWith('milh')) v *= 1e6; preco = Math.round(v); } }
  if (preco == null) avisos.push('não achei o preço');
  let areaMin = null, areaTxt = '';
  const am = /(\d+(?:[.,]\d+)?)\s?(alqueires?|alq\b|hectares?|ha\b|m²|m2)/i.exec(t);
  if (am) { areaTxt = am[0]; if (/alq/i.test(am[2])) areaMin = numBR(am[1]); }
  const c = L.findCity(t);
  const cidade = c ? c[0] + ' ' + c[1] : '';
  if (!cidade) avisos.push('não achei a cidade');
  const obs = ((areaTxt ? 'Área: ' + areaTxt + '. ' : '') + t.replace(/\s+/g, ' ').trim()).slice(0, 400);
  return { tipo, imovel, cidade, preco, areaMin, contato, obs, avisos };
}

module.exports = { linksBusca, lerAnuncio };
