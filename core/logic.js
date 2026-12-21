'use strict';
// Regras puras do Brito Imóveis: cidades, distância, nota do lead e cruzamento.

const ETAPAS = ['novo', 'contatado', 'visita', 'proposta', 'fechado', 'perdido'];
const TIPOS = {
  quer_comprar: 'Quer comprar',
  quer_vender: 'Quer vender',
  quer_alugar: 'Quer alugar',
  oferece_aluguel: 'Oferece aluguel',
  quer_avaliar: 'Quer avaliar imóvel',
};
const IMOVEIS = ['qualquer', 'sitio', 'fazenda', 'chacara', 'casa', 'apartamento', 'terreno', 'comercial'];

// [nome, UF, latitude, longitude]. Cidades fora da lista são localizadas pela IA (aproximado).
const CITIES = [
  ['Guaranésia', 'MG', -21.2989, -46.7195], ['Guaxupé', 'MG', -21.3056, -46.7125],
  ['Muzambinho', 'MG', -21.3714, -46.5256], ['Nova Resende', 'MG', -21.1328, -46.4297],
  ['Juruaia', 'MG', -21.2492, -46.5736], ['Monte Santo de Minas', 'MG', -21.1853, -46.9803],
  ['São Sebastião do Paraíso', 'MG', -20.9175, -46.9917], ['Jacuí', 'MG', -21.0153, -46.7414],
  ['Arceburgo', 'MG', -21.3625, -46.9392], ['Cabo Verde', 'MG', -21.4725, -46.3917],
  ['Areado', 'MG', -21.3564, -46.1411], ['Alfenas', 'MG', -21.4289, -45.9472],
  ['Machado', 'MG', -21.6772, -45.9197], ['Poços de Caldas', 'MG', -21.7878, -46.5614],
  ['Passos', 'MG', -20.7189, -46.6094], ['Varginha', 'MG', -21.5514, -45.4306],
  ['Três Corações', 'MG', -21.6933, -45.2547], ['Lavras', 'MG', -21.2453, -45.0],
  ['Pouso Alegre', 'MG', -22.23, -45.9364], ['Divinópolis', 'MG', -20.1389, -44.8839],
  ['Araxá', 'MG', -19.5903, -46.9439], ['Uberaba', 'MG', -19.7472, -47.9319],
  ['Uberlândia', 'MG', -18.9186, -48.2772], ['Patos de Minas', 'MG', -18.5789, -46.5181],
  ['Belo Horizonte', 'MG', -19.9167, -43.9345], ['Mococa', 'SP', -21.4678, -47.0036],
  ['São João da Boa Vista', 'SP', -21.9694, -46.7978], ['Ribeirão Preto', 'SP', -21.1775, -47.8103],
  ['Franca', 'SP', -20.5386, -47.4008], ['Campinas', 'SP', -22.9056, -47.0608],
  ['São Paulo', 'SP', -23.5505, -46.6333], ['Rio de Janeiro', 'RJ', -22.9068, -43.1729],
  ['Curitiba', 'PR', -25.4284, -49.2733], ['Goiânia', 'GO', -16.6869, -49.2648],
  ['Brasília', 'DF', -15.7939, -47.8828],
];

const norm = (s) =>
  String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const CIDADES_BASE = new Set(CITIES.map((c) => c[0])); // as do uso diário: só nelas vale corrigir erro de digitação
(() => { const tem = new Set(CITIES.map((c) => norm(c[0]) + c[1])); for (const c of require('./cidades')) if (!tem.has(norm(c[0]) + c[1])) CITIES.push(c); })(); // cidades extras (Grande São Paulo etc.)
function findCity(txt) {
  const n = norm(txt);
  if (!n) return null;
  let best = null, bl = 0;
  for (const c of CITIES) {
    const cn = norm(c[0]);
    if (cn.length > bl && (n === cn || (n.includes(cn) && (cn.length > 8 || new RegExp('(^|[^a-z0-9])' + cn.replace(/[^a-z0-9 ]/g, '.') + '([^a-z0-9]|$)').test(n))))) { best = c; bl = cn.length; } // palavra inteira (evita "itu" dentro de "situado")
  }
  return best;
}

function dist(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371, t = (x) => (x * Math.PI) / 180;
  const dl = t(b.lat - a.lat), dn = t(b.lng - a.lng);
  const q = Math.sin(dl / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(q));
}

function ageDays(d, now = Date.now()) {
  if (!d) return null;
  const t = Date.parse(d);
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((now - t) / 864e5));
}

// Nota do lead: recência + clareza do interesse + contato + link.
function scoreOf(r, now = Date.now()) {
  if (r.origem !== 'varredura') return { s: 100, f: 'Carteira', a: null };
  const a = ageDays(r.dataPub, now);
  let s = a === null ? 5 : a <= 7 ? 40 : a <= 30 ? 30 : a <= 90 ? 15 : 5;
  s += r.intencao === 'alta' ? 30 : r.intencao === 'media' ? 15 : 5;
  if (r.contato) s += 20;
  if (r.link) s += 10;
  let f = s >= 75 ? 'Quente' : s >= 55 ? 'Bom' : s >= 35 ? 'Morno' : 'Incerto';
  if (a === null) f = 'Incerto'; // sem data confirmada
  return { s, f, a };
}

// Cidades da lista dentro do raio de uma região (para a busca incluir as vizinhas).
function cidadesProximas(regiao, raio = 100, max = 10) {
  const c = findCity(regiao);
  if (!c) return [];
  const o = { lat: c[2], lng: c[3] };
  return CITIES.map((x) => ({ n: x[0] + ' ' + x[1], d: dist(o, { lat: x[2], lng: x[3] }) }))
    .filter((x) => x.d <= raio).sort((a, b) => a.d - b.d).slice(0, max).map((x) => x.n);
}

const soDigitos = (c) => String(c || '').replace(/\D/g, '');

function waLink(contato, texto) {
  const d = String(contato || '').replace(/\D/g, '');
  const n = d.length >= 10 ? (d.length <= 11 ? '55' + d : d) : '';
  return 'https://wa.me/' + n + (texto ? '?text=' + encodeURIComponent(texto) : '');
}

// Cruzamento comprador x vendedor (e inquilino x proprietário) dentro de um raio.
function buildMatches(recs, { base, raio = 200, dias = 180, usarCarteira = true, usarLeads = true, now = Date.now() }) {
  const c = findCity(base);
  if (!c) return { erro: 'Cidade-base não encontrada na lista: ' + base };
  const bp = { lat: c[2], lng: c[3] };
  const pool = recs.filter((r) => {
    if (r.categoria === 'parceiro' || r.descartado) return false;
    if (r.etapa === 'perdido' || r.etapa === 'fechado') return false;
    if (r.lat == null || dist(bp, r) > raio) return false;
    if (r.origem === 'varredura') {
      const a = ageDays(r.dataPub, now);
      return usarLeads && a !== null && a <= dias;
    }
    return usarCarteira;
  });
  const out = [];
  for (const [pa, pb] of [['quer_comprar', 'quer_vender'], ['quer_alugar', 'oferece_aluguel']]) {
    for (const a of pool.filter((r) => r.tipo === pa)) {
      for (const b of pool.filter((r) => r.tipo === pb)) {
        let sc = 20;
        if (a.imovel && b.imovel && a.imovel !== 'qualquer' && b.imovel !== 'qualquer') {
          if (a.imovel !== b.imovel) continue;
          sc += 25;
        } else sc += 10;
        const bArea = b.areaMax || b.areaMin;
        if (bArea && (a.areaMin || a.areaMax)) {
          if ((a.areaMax && bArea > a.areaMax) || (a.areaMin && bArea < a.areaMin)) continue;
          sc += 25;
        }
        if (a.preco && b.preco) {
          if (b.preco > a.preco * 1.1) continue;
          sc += 20;
        }
        const d = dist(a, b);
        sc += Math.round(20 * Math.max(0, 1 - d / (raio * 2)));
        out.push({ comprador: a, vendedor: b, tipoPar: pa, kmEntreOsDois: Math.round(d), pontos: Math.min(100, sc) });
      }
    }
  }
  return { pares: out.sort((x, y) => y.pontos - x.pontos) };
}

function detalhes(r) {
  const sc = scoreOf(r);
  const a = ageDays(r.dataPub);
  const idade = a === null ? 'data não encontrada' : a === 0 ? 'hoje' : `há ${a} dias`;
  return [
    `${TIPOS[r.tipo] || r.tipo} (${sc.f})`, r.nome || 'sem nome',
    r.contato ? 'Contato: ' + r.contato : '',
    [r.imovel && r.imovel !== 'qualquer' ? r.imovel : '', r.cidade].filter(Boolean).join(' · '),
    r.areaMin || r.areaMax ? `Área: ${r.areaMin || '?'} a ${r.areaMax || '?'} alqueires` : '',
    r.preco ? 'Valor: R$ ' + Number(r.preco).toLocaleString('pt-BR') : '',
    r.resumo || '', r.sinal ? 'Sinal: ' + r.sinal : '', r.link ? 'Link: ' + r.link : '',
    'Publicado: ' + idade, r.rede ? 'Origem: ' + r.rede : '',
  ].filter(Boolean).join('\n');
}

module.exports = { CIDADES_BASE, cidadesProximas, soDigitos, ETAPAS, TIPOS, IMOVEIS, CITIES, norm, findCity, dist, ageDays, scoreOf, waLink, buildMatches, detalhes };
