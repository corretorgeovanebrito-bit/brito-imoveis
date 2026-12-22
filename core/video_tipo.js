'use strict';
// Classifica um vídeo de imóvel (título + descrição + tamanho) e diz se ele serve para a busca pedida (tipo, estado, cidade, raio).
const L = require('./logic');
const norm = L.norm;
const ROT = { fazenda: 'Fazenda', sitio: 'Sítio', chacara: 'Chácara', terreno: 'Terreno', casa: 'Casa', apartamento: 'Apartamento' };
const RE = {
  fazenda: /\bfazenda(s|zinha|inha|o)?\b|\bhotel fazenda\b/, sitio: /\bsitio(s)?\b|\bsitinho\b|\bsitio\b/, chacara: /\bchacara(s)?\b|\bchacrinha\b/,
  terreno: /\bterreno(s)?\b|\blote(s)?\b|\bloteamento\b|\bgleba\b/, casa: /\bcasa(s)?\b|\bsobrado\b|\bcasarao\b/, apartamento: /\bapartamento(s)?\b|\bapto?s?\b|\bcobertura\b|\bkitnet\b|\bflat\b/,
};
const RURAIS = ['fazenda', 'sitio', 'chacara'];
const UFS = { AC: 'acre', AL: 'alagoas', AP: 'amapa', AM: 'amazonas', BA: 'bahia', CE: 'ceara', DF: 'distrito federal', ES: 'espirito santo', GO: 'goias', MA: 'maranhao', MT: 'mato grosso', MS: 'mato grosso do sul', MG: 'minas gerais', PA: 'para', PB: 'paraiba', PR: 'parana', PE: 'pernambuco', PI: 'piaui', RJ: 'rio de janeiro', RN: 'rio grande do norte', RS: 'rio grande do sul', RO: 'rondonia', RR: 'roraima', SC: 'santa catarina', SP: 'sao paulo', SE: 'sergipe', TO: 'tocantins' };
function ufDe(txt) { const n = norm(txt); if (!n) return ''; const ord = Object.entries(UFS).sort((a, b) => b[1].length - a[1].length); for (const [uf, nm] of ord) if (new RegExp('(^| )' + nm + '( |$)').test(n)) return uf; const m = /(?:^| )(ac|al|ap|am|ba|ce|df|es|go|ma|mt|ms|mg|pa|pb|pr|pe|pi|rj|rn|rs|ro|rr|sc|sp|se|to)$/.exec(n.trim()); return m ? m[1].toUpperCase() : ''; }
function ufPorNome(txt) { const n = norm(txt); const ord = Object.entries(UFS).sort((a, b) => b[1].length - a[1].length); for (const [uf, nm] of ord) if (new RegExp('(^| )' + nm + '( |$)').test(n)) return uf; return ''; }
const ha = (t) => { const n = String(t || '').toLowerCase().replace(/\./g, '').replace(/,/g, '.'); const m = /(\d+(?:\.\d+)?)\s?(alqueires?|alq\b|hectares?|ha\b)/.exec(n.normalize('NFD').replace(/[\u0300-\u036f]/g, '')); if (!m) return null; const v = parseFloat(m[1]); return /alq/.test(m[2]) ? v * 4.84 : v; };
function tiposEm(texto) {
  const n = norm(texto); const t = new Set(); for (const k of Object.keys(RE)) if (RE[k].test(n)) t.add(k);
  if ([...t].some((x) => RURAIS.includes(x))) { t.delete('casa'); t.delete('terreno'); } // "casa sede"/"terreno" dentro de sítio/fazenda não faz do vídeo um anúncio de casa/terreno
  if (t.has('apartamento')) { /* apartamento fica */ }
  return t;
}
function classificar({ titulo = '', descricao = '' } = {}) {
  const tt = tiposEm(titulo); const desc = String(descricao || '').slice(0, 500); const area = ha(titulo) || ha(desc); let tipo = null, motivo = '';
  const decide = (set) => { if (set.size === 1) return [...set][0]; const rs = [...set].filter((x) => RURAIS.includes(x)); if (rs.length > 1 && area) { if (area >= 100 && rs.includes('fazenda')) return 'fazenda'; if (area <= 8 && rs.includes('chacara') && !rs.includes('sitio')) return 'chacara'; if (area <= 8 && rs.includes('sitio') && !rs.includes('chacara')) return 'sitio'; } return null; };
  if (tt.size) { tipo = decide(tt); motivo = tipo ? 'pelo título' : 'título cita mais de um tipo'; }
  else { const td = tiposEm(desc); if (td.size) { tipo = decide(td); motivo = tipo ? 'pela descrição' : 'descrição cita mais de um tipo'; } else motivo = 'não diz o tipo do imóvel'; }
  const c = L.findCity(titulo) || L.findCity(String(descricao || '').slice(0, 800)); const uf = c ? c[1] : (ufDe(titulo) || ufDe(String(descricao || '').slice(0, 300)));
  return { tipo, rotulo: tipo ? ROT[tipo] : '', cidade: c ? c[0] : '', uf: uf || '', ha: area ? Math.round(area) : null, cidadeObj: c || null, motivo };
}
// pedido da busca → conjunto de tipos aceitos (null = sem filtro)
function tiposPedidos(imovel) { const k = norm(imovel); if (!k || /^(qualquer|todos|imovel)$/.test(k)) return null; if (/^(rural|terra|terras)$/.test(k)) return new Set(RURAIS); const m = { fazenda: 'fazenda', sitio: 'sitio', chacara: 'chacara', terreno: 'terreno', lote: 'terreno', casa: 'casa', apartamento: 'apartamento', apto: 'apartamento' }[k]; return m ? new Set([m]) : null; }
function serve(p, info) {
  const ok = tiposPedidos(p.imovel);
  if (ok && !(info.tipo && ok.has(info.tipo))) return { ok: false, porque: info.tipo ? 'tipo' : 'semtipo' };
  const cen = L.findCity(String(p.cidade || '')); const uf = String(p.estado || '').toUpperCase() || (cen ? '' : ufDe(p.cidade || ''));
  if (uf && info.uf !== uf) return { ok: false, porque: info.uf ? 'local' : 'semlocal' };
  const rr = Number(p.raio) || 0;
  if (cen && rr > 0) { if (!info.cidadeObj) return { ok: false, porque: 'semlocal' }; const d = L.dist({ lat: cen[2], lng: cen[3] }, { lat: info.cidadeObj[2], lng: info.cidadeObj[3] }); if (d !== null && d > rr) return { ok: false, porque: 'local' }; }
  else if (cen && !rr && info.uf && cen[1] !== info.uf) return { ok: false, porque: 'local' };
  return { ok: true };
}
module.exports = { ufPorNome, classificar, serve, tiposPedidos, ufDe, ROT };
