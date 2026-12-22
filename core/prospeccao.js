'use strict';
// Prospecção: Busca de Compra (quem quer comprar), temperatura dos leads, Combinações (venda x compra),
// pesquisas salvas/monitoramento. Só pesquisa e organiza: nunca envia mensagem, comenta, segue ou contata ninguém.
const crypto = require('crypto');
const L = require('./logic'); const W = require('./web'); const M = require('./manual'); const yt = require('./youtube'); const IL = require('./interesse'); const VT = require('./video_tipo');
const norm = L.norm;
const HA_ALQ = 4.84; // alqueire mineiro (Guaranésia é MG). Paulista seria 2,42.
const hash = (s) => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 12);
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').replace(/^m\./, ''); } catch (e) { return ''; } };
const plataformaDe = (u) => { const h = host(u); return /youtube|youtu\.be/.test(h) ? 'YouTube' : /facebook|fb\./.test(h) ? 'Facebook' : /instagram/.test(h) ? 'Instagram' : /tiktok/.test(h) ? 'TikTok' : /kwai/.test(h) ? 'Kwai' : /olx/.test(h) ? 'OLX' : /reddit|forum|foro|quora/.test(h) ? 'Fórum' : h || 'Web'; };

// ---------- entendimento de texto ----------
const TIPOS = [['fazenda', /(fazenda)/], ['sitio', /(sitio)/], ['chacara', /(chacara)/], ['rural', /(terras?\b|propriedade rural|area rural|imovel rural|gleba|roca)/], ['terreno', /(terreno|lote)/], ['casa', /(\bcasa)/], ['apartamento', /(apartamento|\bapto?\b)/], ['galpao', /(galpao|barracao)/], ['comercial', /(comercial|sala comercial|ponto comercial|loja)/]];
const RURAIS = new Set(['fazenda', 'sitio', 'chacara', 'rural']);
function tipoDe(t) { const n = norm(t); for (const [k, re] of TIPOS) if (re.test(n)) return k; return null; }
// área em hectares: aceita "120 hectares", "50 ha", "30 alqueires", "mais de 100 hectares"
function faixaHa(t) { const n = norm(t).replace(/\./g, '').replace(/,/g, '.'); const m = /(?:de )?(\d+(?:\.\d+)?)\s?(?:a|ate|-)\s?(\d+(?:\.\d+)?)\s?(alqueires?|alq\b|hectares?|ha\b)/.exec(n); if (!m) return null; const f = /alq/.test(m[3]) ? HA_ALQ : 1; return { min: Math.round(parseFloat(m[1]) * f * 10) / 10, max: Math.round(parseFloat(m[2]) * f * 10) / 10 }; }
function finalidadeDe(t) { const n = norm(t); const f = []; if (/(pecuaria|gado|criacao|pasto)/.test(n)) f.push('pecuária'); if (/(lavoura|agricultura|plantio|producao agricola|cafe|soja|cana)/.test(n)) f.push('agricultura'); if (/(invest|agronegocio)/.test(n)) f.push('investimento'); if (/(expandir|area maior|aumentar)/.test(n)) f.push('expansão'); if (/(morar|moradia|residir|lazer|recreio)/.test(n)) f.push('moradia/lazer'); return f; }
function caracteristicasDe(t) { const n = norm(t); const c = []; for (const [re, nm] of [[/represa|lago/, 'represa/lago'], [/nascente|agua|rio\b|corrego/, 'água'], [/casa sede|sede/, 'casa sede'], [/curral|pasto/, 'curral/pasto'], [/cafe|cafezal/, 'café'], [/porteira fechada/, 'porteira fechada'], [/asfalto|estrada/, 'acesso/estrada'], [/energia|luz/, 'energia']]) if (re.test(n)) c.push(nm); return c; }
function areaHa(t) {
  const n = norm(t).replace(/\./g, '').replace(/,/g, '.'); const m = /(mais de |acima de |a partir de |ate |no minimo |minimo de )?(\d+(?:\.\d+)?)\s?(alqueires?|alq\b|hectares?|ha\b)/.exec(n); if (!m) return null;
  const v = parseFloat(m[2]); const ha = /alq/.test(m[3]) ? v * HA_ALQ : v; return { ha: Math.round(ha * 10) / 10, min: /mais de|acima|a partir|minimo/.test(m[1] || ''), max: /^ate/.test((m[1] || '').trim()) };
}
function valorBR(t) { const n = norm(String(t).replace(/(\d)\.(\d{3})/g, '$1$2')).replace(/,/g, '.'); const re = /(r\$\s?)?(\d+(?:\.\d+)?)\s?(milhoes|milhao|mi\b|mil\b|k\b|reais)?(?!\s?(hectares?|ha\b|alq|km|quilom))/g; let m, melhor = null; while ((m = re.exec(n))) { const un = m[3] || ''; if (!m[1] && !un) continue; if (/^(hectares?|ha|alq)/.test(n.slice(m.index + m[0].length).trim())) continue; let v = parseFloat(m[2]); if (/milh|^mi/.test(un)) v *= 1e6; else if (/^mil$|^k/.test(un)) v *= 1e3; if (v >= 1000) melhor = melhor || v; } return melhor; }
const NUM_EXT = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, duzentos: 200, trezentos: 300, quinhentos: 500 };
function raioDe(t) {
  const raw = String(t).replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2'); let m = /(\d+(?:[.,]\d+)?)\s?(km|quil[oô]metros?)/i.exec(raw); if (m) return Number(m[1].replace(',', '.'));
  const n = norm(raw);
  if ((m = /(\d+(?:\.\d+)?)\s?(km|quilometros?|quilometro)\b/.exec(n))) return Number(m[1]);
  if ((m = /(\d+(?:\.\d+)?)\s?(m|metros?)\b/.exec(n)) && /raio|perto|ate|dentro/.test(n)) return Math.round(Number(m[1]) / 10) / 100;
  if ((m = /\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|quinze|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|duzentos|trezentos|quinhentos)\s+(km|quilometros?|quilometro)\b/.exec(n))) return NUM_EXT[m[1]];
  if ((m = /\braio\s*(?:de|do|:|=|em)?\s*(\d+(?:\.\d+)?)\b/.exec(n))) return Number(m[1]);
  if (/mil (km|quilometros?)/.test(n)) return 1000; return null;
}
// aceita 5, "5", "5 km", "cinco km", "raio 5"
function kmDe(v, padrao) { if (typeof v === 'number' && isFinite(v)) return v; if (v == null || v === '') return padrao; const s = String(v).trim(); if (/^\d+(?:[.,]\d+)?$/.test(s)) return Number(s.replace(',', '.')); const r = raioDe(/km|quilom|raio/i.test(s) ? s : s + ' km'); return r == null ? padrao : r; }

const R_OFERTA = /(vendo|tenho (uma |um |varias |varios )?[a-z ]{0,25}(a venda|para vender|disponivel)|aceito proposta|oferta|oportunidade unica|entre em contato comigo para (comprar|adquirir)|sou corretor|sou da imobiliaria|creci)/;
const R_NEGA = /(nao (tenho|tem|há|ha) interesse|sem interesse|nao quero|nao compro|ja vendi|nao e (para mim|pra mim)|deixa pra la|nao me interessa)/;
// [regex, nível, tipo de sinal, rótulo]
const SINAIS = [
  [/(tenho interesse em (comprar|adquirir)|quero comprar|gostaria de comprar|vou comprar|pretendo comprar|quero adquirir|quero investir em (terra|fazenda|sitio|imove|propriedade)|estou (procurando|buscando) (para comprar|comprar))/, 92, 'compra', 'declara que quer comprar'],
  [/(me (liga|chama|ligue|chame)|entre em contato|entra em contato|pode (me )?(chamar|ligar|contatar)|poderia (entrar em contato|me chamar|me ligar|entrar em contato comigo)|chama (no|pelo) (zap|whats)|meu (whats|zap|telefone|numero|contato|email)|passa (o |seu )?(contato|whats|zap|telefone)|segue meu (contato|whats)|\b\(?\d{2}\)?\s?9?\d{4}[- ]?\d{4}\b)/, 88, 'contato', 'pede ou deixa contato'],
  [/(quero (visitar|conhecer)|gostaria de (visitar|conhecer)|agendar (uma )?visita|posso visitar|como (faco|fazer) (para|pra) (visitar|conhecer)|quando posso (ir|visitar))/, 86, 'visita', 'quer visitar/conhecer'],
  [/(procuro|estou procurando|estou buscando|busco|preciso de|alguem (tem|vende|sabe de)|algu[eé]m (tem|vende)|quem (tem|vende)|procurando) .{0,40}(fazenda|sitio|chacara|terra|propriedade|imovel|area rural|terreno|casa|apartamento)/, 84, 'procura', 'está procurando um imóvel'],
  [/(qual (o |e o )?(valor|preco|vlr)|(quanto|qto|qnto|quant) (custa|e|esta|ta|sai|pedem|querem|pedem)|\b(valor|preco|vlr)\b ?\??$|por quanto|qual o investimento|valor da (fazenda|propriedade|area|terra))/, 78, 'valor', 'pergunta o valor'],
  [/(ainda (esta |ta )?(disponivel|a venda|vendendo)|continua (a venda|disponivel)|esta disponivel|ja foi vendid)/, 74, 'disponibilidade', 'pergunta se está disponível'],
  [/(aceita (financiamento|troca|permuta|proposta|parcelamento|carro)|condicoes|forma de pagamento|parcela|entrada|financia)/, 72, 'pagamento', 'pergunta condições de pagamento'],
  [/(tenho interesse|me interessei|interessad[oa]|interessou|fiquei interessad)/, 70, 'interesse', 'declara interesse'],
  [/(mais (informacoes|informacao|info|detalhes|fotos|videos)|pode (me )?(passar|mandar|enviar) (mais )?(info|detalhe|foto|video)|poderia (me )?(passar|informar|mandar)|me (passa|manda|envia|informa))/, 66, 'informacoes', 'pede mais informações'],
  [/(onde (fica|e)|qual a localizacao|localizacao|como chego|qual (a )?cidade|qual regiao|que regiao)/, 58, 'localizacao', 'pergunta a localização'],
  [/(documentacao|escritura|matricula|car\b|ccir|itr|esta regularizad|registrad[ao])/, 62, 'documentacao', 'pergunta sobre documentação'],
  [/(tem (mais )?(area|hectare|alqueire|represa|agua|nascente|casa sede|curral|pasto|plantacao|cafe)|quantos (hectares|alqueires))/, 52, 'caracteristicas', 'pergunta sobre características'],
];
// Intenção de compra de UM texto (interpreta o conjunto, não palavras soltas).
function intencao(texto) {
  const t = norm(texto).replace(/\s+/g, ' ').trim(); if (!t) return { nivel: 0, tipo: 'nenhuma', sinais: [], rotulo: 'sem texto' };
  const sinais = []; for (const [re, nv, tp, rot] of SINAIS) if (re.test(t)) sinais.push({ nivel: nv, tipo: tp, rotulo: rot });
  if (R_NEGA.test(t)) return { nivel: 0, tipo: 'recusa', sinais: [], rotulo: 'disse que não tem interesse' };
  const ofertante = R_OFERTA.test(t) && !sinais.some((s) => ['compra', 'procura', 'valor', 'visita'].includes(s.tipo));
  if (ofertante) return { nivel: 0, tipo: 'oferta', sinais: [], rotulo: 'parece ser um anúncio/oferta de venda, não um comprador' };
  const indiretos = []; for (const [re, nv, tp, rot] of INDIRETOS) if (re.test(t)) indiretos.push({ nivel: nv, tipo: tp, rotulo: rot, indireto: true });
  if (!sinais.length && !indiretos.length) return { nivel: 0, tipo: 'nenhuma', sinais: [], rotulo: 'comentário sem intenção comercial identificável' };
  if (!sinais.length) { indiretos.sort((a, b) => b.nivel - a.nivel); return { nivel: indiretos[0].nivel, tipo: 'indireta', direta: false, sinais: indiretos, rotulo: indiretos.map((x) => x.rotulo).join(' + ') + ' (intenção INDIRETA: confirme antes de tratar como comprador)' }; }
  sinais.sort((a, b) => b.nivel - a.nivel); let nivel = sinais[0].nivel; if (sinais.length > 1) nivel = Math.min(98, nivel + Math.min(8, (sinais.length - 1) * 3)); // vários sinais = mais forte
  if (/\?$/.test(t) && nivel < 60) nivel += 2;
  return { nivel, tipo: sinais[0].tipo, direta: true, sinais, rotulo: sinais.map((s) => s.rotulo).join(' + ') };
}
const INDIRETOS = [
  [/(expandir (a |minha |nossa )?(propriedade|criacao|fazenda|area|lavoura|producao)|aumentar (minha |a )?(propriedade|criacao|area))/, 62, 'expansao', 'quer expandir a propriedade/criação'],
  [/(procuro|busco|estou procurando|preciso de) (uma )?(area|propriedade|terra)s? (maior|para (pecuaria|producao|plantio|lavoura|agricultura|gado|criar))/, 66, 'area_maior', 'procura área maior/para produção'],
  [/(investir|investimento) (no |em )?(agronegocio|agro\b|pecuaria|agricultura|terras|fazendas?)/, 60, 'investimento', 'quer investir no agronegócio/terras'],
  [/(pretendo|quero|vou) (entrar|comecar|iniciar) (no )?(agronegocio|agro\b|pecuaria|criacao de gado)/, 56, 'iniciar_agro', 'pretende começar no agro'],
  [/(interesse|interessad[oa]) (em )?(terras?|areas?) (na|da|nessa) regiao/, 58, 'regiao', 'interesse em terras na região'],
  [/(quero|preciso) (de )?(terra|pasto|area) para (o )?(meu )?(gado|criacao|plantio|lavoura)/, 64, 'producao', 'precisa de terra para produzir'],
];
const NIVEIS = (n) => (n >= 80 ? 'alta' : n >= 55 ? 'média' : n > 0 ? 'baixa' : 'nenhuma');
function idadeDias(dataISO, agora) { if (!dataISO) return null; const d = Date.parse(dataISO); if (!Number.isFinite(d)) return null; return Math.max(0, Math.floor(((agora || Date.now()) - d) / 864e5)); }
// Temperatura = recência + intensidade. Sem data confiável: não inventa (fica "Data desconhecida").
// Classificação dos compradores (regra do corretor): 🔥 muito quente = recente + interesse + deixou telefone/e-mail;
// quente = recente + interesse forte; morno = só perguntou valor/informação; frio = comentário fraco, reclamou, "sem dinheiro", sem contato.
const R_FRIO = /(nao tenho (dinheiro|condicoes|como)|sem dinheiro|sem condicoes|nao tenho grana|muito caro|caro demais|ta caro|esta caro|absurd|abusiv|roubo|nao vale|nao compensa|so (olhando|curiosidade|sonhando)|quem dera|sonhar nao custa|longe demais|feio|horrivel|lixo|nada a ver)/;
const FORTES = new Set(['compra', 'procura', 'visita', 'interesse', 'contato']);
function classificarComprador({ texto, intencao: nivel, dataISO, contato, agora, forteLex, familias }) {
  const t = norm(texto || ''); const dias = idadeDias(dataISO, agora); const tel = !!(contato && ((contato.telefones || []).length || (contato.emails || []).length));
  const it = intencao(texto || ''); const tipos = new Set((it.sinais || []).map((x) => x.tipo)); const forte = (([...tipos].some((x) => FORTES.has(x)) && it.direta !== false) || !!forteLex) && nivel >= 55;
  const pediuContato = tipos.has('contato') || !!(familias && familias.includes('contato')); const frioTxt = R_FRIO.test(t);
  const R = (temp, j) => ({ temp, dias, justificativa: j });
  if (nivel <= 0) return R('sem_intencao', 'Sem intenção comercial identificável.');
  if (frioTxt && !tel && !forte) return R('frio', 'Comentário fraco: reclamou do preço/imóvel ou disse que não tem dinheiro, e não deixou contato.');
  if (dias == null) return tel && forte ? R('muito_quente', 'Demonstrou interesse e deixou contato (data do comentário desconhecida — confira o link).') : R('desconhecida', 'Data desconhecida: sem a data não dá para dizer o quão recente é.');
  if ((tel || pediuContato) && forte) { if (dias <= 60) return R('muito_quente', 'Recente (' + dias + ' dia(s)), demonstrou interesse' + (tel ? ' e deixou telefone/e-mail.' : ' e pediu contato.')); if (dias <= 180) return R('quente', 'Demonstrou interesse e deixou contato, mas o comentário tem ' + dias + ' dias.'); return R('morno', 'Deixou contato, mas o comentário é antigo (' + dias + ' dias).'); }
  if (forte) { if (dias <= 45) return R('quente', 'Recente (' + dias + ' dia(s)) e demonstrou interesse claro, sem deixar contato.'); if (dias <= 180) return R('morno', 'Demonstrou interesse, mas há ' + dias + ' dias.'); return R('frio', 'Interesse antigo (' + dias + ' dias).'); }
  if (nivel < 40 || frioTxt) return R('frio', 'Comentário pouco relevante, sem contato.');
  if (dias <= 180) return R('morno', 'Só perguntou (valor/informação), sem declarar interesse' + (dias <= 7 ? ', mas é recente.' : ' (há ' + dias + ' dias).'));
  return R('frio', 'Só perguntou e o comentário é antigo (' + dias + ' dias).');
}
function temperatura(nivel, dataISO, agora) {
  const dias = idadeDias(dataISO, agora); const intn = NIVEIS(nivel);
  if (nivel <= 0) return { temp: 'sem_intencao', dias, justificativa: 'Sem intenção comercial identificável.' };
  if (dias == null) return { temp: 'desconhecida', dias: null, justificativa: 'Data desconhecida: intenção ' + intn + ', mas sem a data não dá para dizer o quão recente é.' };
  let temp;
  if (nivel < 40) temp = 'frio';
  else if (dias <= 7) temp = nivel >= 70 ? 'muito_quente' : 'quente';
  else if (dias <= 35) temp = 'quente';
  else if (dias <= 60 && nivel >= 70) temp = 'quente';
  else if (dias <= 180) temp = 'morno';
  else temp = nivel >= 75 ? 'morno' : 'frio';
  const j = { muito_quente: 'recente (' + dias + ' dia(s)) e com sinal forte', quente: dias <= 35 ? 'há ' + dias + ' dia(s) com intenção comercial ' + intn : 'sinal forte, há ' + dias + ' dias', morno: 'há ' + dias + ' dias (interesse que ainda pode render)' + (nivel >= 75 ? ', mas a intenção foi forte' : ''), frio: nivel < 40 ? 'intenção fraca/curiosidade' : 'manifestação antiga (' + dias + ' dias) e intenção ' + intn };
  return { temp, dias, justificativa: j[temp] + '.' };
}
const ROT_TEMP = { muito_quente: 'Muito quente', quente: 'Quente', morno: 'Morno', frio: 'Frio', desconhecida: 'Data desconhecida', sem_intencao: 'Sem intenção' };
const ORD_TEMP = { muito_quente: 0, quente: 1, morno: 2, frio: 3, desconhecida: 4, sem_intencao: 5 };

// ---------- compatibilidade imóvel x interessado ----------
function compat(im, lead, raioKm) {
  let p = 0; const mot = [], av = [];
  const tI = im.tipo || null, tL = lead.tipo || null;
  if (tI && tL) { if (tI === tL) { p += 38; mot.push('mesmo tipo (' + tI + ')'); } else if (RURAIS.has(tI) && RURAIS.has(tL)) { p += 28; mot.push('ambos propriedade rural (' + tL + ' x ' + tI + ')'); } else return null; }
  else if (tL == null && im.tipo && RURAIS.has(im.tipo) && lead.rural) { p += 20; mot.push('interesse genérico em imóvel rural'); }
  else if (tL == null) { p += 10; av.push('tipo de interesse não identificado'); } else p += 8;
  if (lead.haFaixa && im.ha != null) { const f = lead.haFaixa; if (im.ha >= f.min && im.ha <= f.max) { p += 22; mot.push('área ' + im.ha + ' ha dentro da faixa citada (' + f.min + ' a ' + f.max + ' ha)'); } else if (im.ha >= f.min * 0.7 && im.ha <= f.max * 1.3) { p += 11; mot.push('área ' + im.ha + ' ha perto da faixa citada (' + f.min + ' a ' + f.max + ' ha)'); } else { p += 2; av.push('área fora da faixa citada (' + f.min + ' a ' + f.max + ' ha)'); } }
  else if (lead.ha != null && im.ha != null) { if (lead.haMin) { if (im.ha >= lead.ha) { p += 22; mot.push('área ' + im.ha + ' ha atende o mínimo de ' + lead.ha + ' ha'); } else { p += 4; av.push('área menor que o mínimo citado (' + lead.ha + ' ha)'); } } else { const r = Math.min(im.ha, lead.ha) / Math.max(im.ha, lead.ha); p += Math.round(22 * r); mot.push('área parecida (' + im.ha + ' ha x ' + lead.ha + ' ha)'); } }
  else { p += 6; av.push(lead.ha == null ? 'área desejada não informada' : 'área do imóvel desconhecida'); }
  if (lead.preco && im.preco) { if (im.preco <= lead.preco * 1.1) { p += 15; mot.push('cabe no valor citado'); } else { p += 2; av.push('valor acima do citado'); } } else av.push('orçamento não informado');
  let km = null, dentro = null; if (im.cidade && lead.cidade) { const a = L.findCity(im.cidade), b = L.findCity(lead.cidade); if (a && b) { km = Math.round(L.dist({ lat: a[2], lng: a[3] }, { lat: b[2], lng: b[3] })); dentro = raioKm ? km <= raioKm : null; if (raioKm && km > raioKm) return null; p += Math.round(15 * Math.max(0, 1 - km / (raioKm ? raioKm * 2 : 800))); mot.push(km + ' km entre o imóvel e a localização ' + (lead.localTipo === 'declarada' ? 'declarada' : 'da publicação')); } }
  else av.push('localização do interessado desconhecida');
  if (im.uf && lead.uf && im.uf === lead.uf) { p += 5; mot.push('mesmo estado'); }
  p = Math.min(100, p); if (p < 25) return null;
  return { pontos: p, nivel: p >= 70 ? 'alta' : p >= 45 ? 'moderada' : 'baixa', grau: p >= 85 ? 'Muito alto' : p >= 70 ? 'Alto' : p >= 45 ? 'Moderado' : 'Baixo', motivos: mot, avisos: av, km, dentroDoRaio: dentro };
}

// Pontuação 0-100: intenção (40) + compatibilidade (30) + recência (20) + contato público (10). Contato NÃO prova intenção.
function pontuar(l, melhorCompat) {
  const i = Math.round(Math.min(100, l.intencao || 0) * 0.4); const c = Math.round(Math.min(100, melhorCompat || 0) * 0.3); const dias = l.dataConhecida ? idadeDias(l.data) : null;
  const r = dias == null ? 0 : dias <= 7 ? 20 : dias <= 30 ? 15 : dias <= 60 ? 10 : dias <= 180 ? 5 : 2; const ct = l.contato && (l.contato.telefones.length || l.contato.emails.length) ? 10 : l.perfil ? 3 : 0; const total = Math.min(100, i + c + r + ct);
  const faixa = total >= 80 ? 'muito_quente' : total >= 60 ? 'quente' : total >= 35 ? 'morno' : 'frio';
  return { total, faixa, partes: { intencao: i, compatibilidade: c, recencia: r, contato: ct }, explicacao: 'Intenção ' + i + '/40' + (l.intencaoDireta === false ? ' (indireta)' : '') + ' + compatibilidade ' + c + '/30' + (melhorCompat ? '' : ' (sem imóvel comparável ainda)') + ' + recência ' + r + '/20' + (dias == null ? ' (data desconhecida)' : ' (' + dias + ' dia(s))') + ' + contato público ' + ct + '/10 = ' + total };
}
// ---------- comando em linguagem natural ----------
function interpretar(texto, ctx = {}) {
  const n = norm(texto); const out = { acao: null, params: {}, entendi: [] };
  const tp = tipoDe(texto); const raio = raioDe(texto); const ar = areaHa(texto); const pr = /r\$|reais|milhoes|milhao|\bmil\b/.test(n) ? valorBR(texto) : null;
  const m = /(?:em|na regiao de|perto de|proximo a|proximo de|ao redor de|de) ([A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wáéíóúâêôãõç]+(?: (?:de |do |da )?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][\wáéíóúâêôãõç]+)*)/.exec(String(texto).replace(/^\s*(gbizinho|gbi|ia gbizinho)[,:]?\s*/i, ''));
  let cidade = ''; const cs = L.CITIES.map((c) => c[0] + ' ' + c[1]).filter((c) => n.includes(norm(c.split(' ').slice(0, -1).join(' ')))).sort((a, b) => b.length - a.length)[0]; if (cs) cidade = cs; else if (m && L.findCity(m[1])) cidade = m[1];
  const estado = VT.ufPorNome(n);
  if (/(salv|guard|monitor).*(radar|pesquisa)|radar de compradores|monitorar/.test(n)) { out.acao = 'radar'; }
  else if (/(cruz|combin|combinac)/.test(n)) { out.acao = 'combinar'; if (/muito quente/.test(n)) out.params.temp = ['muito_quente']; }
  else if (/(mostre|mostra|liste|lista|filtre|ver|veja) .*(leads|interessados|compradores)|primeiro os leads/.test(n) && !/(procur|encontr|pesquis|busc)/.test(n)) { out.acao = 'mostrar_leads'; if (/muito quente/.test(n)) out.params.temp = ['muito_quente']; else if (/quentes?\b/.test(n)) out.params.temp = ['muito_quente', 'quente']; }
  else if (/(contatos? publicos?|telefone|achar contato|encontre contato)/.test(n) && /(dessas|desses|deles|delas|pessoas|interessad)/.test(n)) out.acao = 'contatos';
  else if (/(vendedor\w*|quem (esta |ta )?(vendendo|quer vender|vende)|esta vendendo|estao vendendo|\bvendendo\b)/.test(n) && !/(comprador|interessad|quem (quer|procura) compr|quer comprar)/.test(n)) out.acao = 'busca_venda';
  else if (/(interessad|comprador|quem (quer|procura)|pessoas? (que )?(procura|interessad|demonstr|coment|pergunt)|pessoas? .{0,25}(procurando|buscando|querendo|interessad|comprar)|comentaram|comentarios?|perguntaram)/.test(n)) out.acao = 'busca_compra';
  else if (/(a venda|a vend|anunciad|fazendas?|sitios?|chacaras?|imove|terrenos?|casas?|apartamentos?|procure|encontre|pesquise)/.test(n)) out.acao = 'busca_venda';
  if (!out.acao) return out;
  if (tp) { out.params.imovel = tp === 'rural' ? 'fazenda' : tp; out.entendi.push('tipo: ' + tp); }
  if (cidade) { out.params.cidade = cidade; out.entendi.push('região: ' + cidade); } else if (estado) { out.params.cidade = ''; out.params.estado = estado; out.entendi.push('estado: ' + estado); }
  if (raio) { out.params.raio = raio; out.entendi.push('raio: ' + raio + ' km'); }
  if (ar) { out.params.area = ar.ha; out.params.areaMin = ar.min; out.entendi.push('área: ' + (ar.min ? 'mais de ' : '') + ar.ha + ' ha'); }
  if (pr) { out.params.preco = pr; out.entendi.push('valor: R$ ' + pr.toLocaleString('pt-BR')); }
  if (/(grande porte|propriedades? grandes?)/.test(n)) { out.params.grande = true; out.entendi.push('grande porte'); }
  if (/(semelhante|parecid|desse tipo|dessas|desse imovel|que voce encontrou|que encontramos|encontrad)/.test(n) && out.acao === 'busca_compra') { out.params.usarReferencia = true; out.entendi.push('usar os imóveis já encontrados como referência'); }
  if (/(a fundo|pente fino|avancad)/.test(n)) out.params.nivel = 'avancada'; else if (/rapid/.test(n)) out.params.nivel = 'rapida';
  if (/(video|videos)/.test(n)) out.params.videos = true;
  void ctx; return out;
}

// ---------- extração de contato público ----------
const R_TEL = /(?:\+?55\s?)?\(?\b([1-9]{2})\)?\s?(9?\d{4})[-\s.]?(\d{4})\b/g;
function contatosNoTexto(t) { const s = String(t || ''); const tel = [], em = []; let m; R_TEL.lastIndex = 0; while ((m = R_TEL.exec(s))) tel.push('(' + m[1] + ') ' + m[2] + '-' + m[3]); const re = /[\w.+-]+@[\w-]+\.[\w.-]+/g; while ((m = re.exec(s))) em.push(m[0]); return { telefones: [...new Set(tel)], emails: [...new Set(em)] }; }

// ---------- Prospecção ----------
class Prospeccao {
  constructor(act) { this.act = act; this.jobs = new Map(); this.n = 0; this.timer = null; setTimeout(() => { try { this.reclassificar(); if (!this.d.arquivoV1) { this.d.arquivoV1 = 1; this.arquivarAntigas({ dias: 7, max: 600 }); } else if (this.d.compradores.length > 1500) this.arquivarAntigas({ dias: 3650, max: 1200 }); } catch (e) { /* ok */ } }, 2500).unref(); }
  get store() { return this.act.store; }
  get d() { const d = this.store.data; d.compradores = d.compradores || []; d.vendaResultados = d.vendaResultados || []; d.pesquisasSalvas = d.pesquisasSalvas || []; return d; }
  _podarJobs() { if (this.jobs.size <= 25) return; const ids = [...this.jobs.keys()]; for (const id of ids.slice(0, ids.length - 25)) { const j = this.jobs.get(id); if (j && j.fim) this.jobs.delete(id); } }
  // ----- arquivo: tira da tela/dados (sem apagar) as pesquisas antigas que ninguém trabalhou -----
  _pastaArquivo() { const p = require('path').join(this.store.dir, 'pesquisas-arquivadas'); require('fs').mkdirSync(p, { recursive: true }); return p; }
  limparTudoBusca() { try { if (this._ytJob && !this._ytJob.fim) this._ytJob.cancelado = true; for (const j of this.jobs.values()) if (!j.fim) j.cancelado = true; } catch (e) { /* ok */ } const a = this.arquivarAntigas({ dias: 0, max: 0, todosVenda: true, tudo: true }); let op = { removidas: 0 }; try { op = this.act.oport.limparTudo(); } catch (e) { /* ok */ } this._save(); return { ...a, combinacoes: op.removidas }; }
  arquivarAntigas({ dias = 7, max = 0, todosVenda = false, tudo = false } = {}) {
    const mexido = (l) => l.favorito || (!tudo && l.carteiraId) || l.obs || (l.status && l.status !== 'novo'); const corte = Date.now() - dias * 864e5;
    const ts = (l) => Date.parse(l.consultadoEm || l.primeiraVez || l.data || 0) || 0;
    let sai = this.d.compradores.filter((l) => !mexido(l) && ts(l) < corte);
    if (max > 0) { const ficam = this.d.compradores.length - sai.length; if (ficam > max) { const extra = this.d.compradores.filter((l) => !mexido(l) && !sai.includes(l)).sort((a, b) => (ORD_TEMP[b.temp] - ORD_TEMP[a.temp]) || (ts(a) - ts(b))).slice(0, ficam - max); sai = sai.concat(extra); } }
    const vr = todosVenda ? this.d.vendaResultados.slice() : (this.d.vendaResultados.length > 100 ? this.d.vendaResultados.slice(100) : []);
    if (!sai.length && !vr.length) return { arquivados: 0, vendedores: 0, restam: this.d.compradores.length };
    const ids = new Set(sai.map((l) => l.id)); const arq = require('path').join(this._pastaArquivo(), 'pesquisa-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.json');
    require('fs').writeFileSync(arq, JSON.stringify({ arquivadoEm: new Date().toISOString(), compradores: sai, vendaResultados: vr })); // grava ANTES de tirar dos dados
    this.d.compradores = this.d.compradores.filter((l) => !ids.has(l.id)); if (vr.length) this.d.vendaResultados = todosVenda ? [] : this.d.vendaResultados.slice(0, 100); this._save();
    return { arquivados: sai.length, vendedores: vr.length, restam: this.d.compradores.length, arquivo: arq };
  }
  restaurarArquivadas() {
    const fs = require('fs'), path = require('path'), pasta = this._pastaArquivo(); let n = 0; const tem = new Set(this.d.compradores.map((l) => l.id));
    for (const f of fs.readdirSync(pasta).filter((x) => /^pesquisa-.*\.json$/.test(x))) { try { const j = JSON.parse(fs.readFileSync(path.join(pasta, f), 'utf8')); for (const l of j.compradores || []) if (!tem.has(l.id)) { this.d.compradores.push(l); tem.add(l.id); n++; } fs.renameSync(path.join(pasta, f), path.join(pasta, f.replace(/\.json$/, '.restaurado'))); } catch (e) { /* pula arquivo ruim */ } }
    this.reclassificar(); this._save(); return { restaurados: n };
  }
  _save() { try { if (this.store.saveSoon) this.store.saveSoon(); else this.store.save && this.store.save(); } catch (e) { /* ignora */ } }
  // ----- imóveis encontrados na busca de venda (base das combinações) -----
  guardarVenda(itens, params = {}) {
    let novos = 0; const agora = new Date().toISOString();
    for (const r of itens) {
      if (!r.url) continue; const id = 'v' + hash(r.url.split('#')[0].split('?')[0]); const rs = r.rascunho || {}; const a = areaHa((r.titulo || '') + ' ' + (r.resumo || '') + ' ' + (rs.obs || '')) || (rs.areaMin ? { ha: Math.round(rs.areaMin * HA_ALQ * 10) / 10 } : null);
      const it = { id, titulo: r.titulo || '', url: r.url, fonte: r.fonte || '', perfil: r.perfil || '', tipo: (r.tipoImovel && r.tipoImovel !== 'qualquer') ? r.tipoImovel : (tipoDe(r.titulo) || null), preco: r.preco || null, cidade: r.cidadeAn || '', uf: ((L.findCity(r.cidadeAn || '') || [])[1]) || '', ha: a ? a.ha : null, telefone: r.telefone || '', consultadoEm: agora, confianca: r.preco && r.cidadeAn ? 'média' : 'baixa', origemBusca: params.cidade || '' };
      const ex = this.d.vendaResultados.find((x) => x.id === id); if (ex) Object.assign(ex, it, { primeira: ex.primeira }); else { this.d.vendaResultados.unshift({ ...it, primeira: agora }); novos++; }
    }
    this.d.vendaResultados = this.d.vendaResultados.slice(0, 400); this._save();
    try { for (const it of this.d.vendaResultados) { if (it.naCarteira !== undefined) continue; const im = this.act.oport.jaCadastrado(it); it.naCarteira = !!im; if (im) it.carteiraImovelId = im.id; } } catch (e) { /* ok */ }
    try { for (const it of this.d.vendaResultados.filter((x) => x.primeira === agora)) this.act.oport.aoMudar('anuncio', it.id); } catch (e) { /* ok */ }
    return novos;
  }
  imoveisParaCombinar() { // busca de venda + carteira cadastrada
    const v = this.d.vendaResultados.map((x) => ({ ...x, origem: 'Busca de Venda' }));
    let car = []; try { const { Imoveis } = require('./imoveis'); car = new Imoveis(this.store, this.store.dir).list().filter((i) => !['vendido', 'suspenso'].includes(i.status)).map((i) => ({ id: 'c' + i.id, titulo: i.titulo, url: '', fonte: 'Carteira', perfil: 'carteira', tipo: i.tipo || null, preco: i.preco || null, cidade: i.cidade || '', uf: ((L.findCity(i.cidade || '') || [])[1]) || '', ha: (areaHa(String(i.area || '') + ' ' + String(i.areaTxt || '')) || {}).ha || null, telefone: '', origem: 'Carteira' })); } catch (e) { /* sem carteira */ }
    return [...car, ...v];
  }
  // ----- leads -----
  _montarLead({ nome, perfil, texto, dataISO, plataforma, link, fonteUrl, origem, contexto, confianca, publicacao, avisos, cidadePub }) {
    const it0 = intencao(texto); const gi = IL.avaliar(texto); if (!gi.ok) return { descartado: { ...it0, nivel: 0, rotulo: gi.motivo } }; const it = { ...it0, nivel: Math.max(it0.nivel, gi.nivel), rotulo: it0.nivel > 0 ? it0.rotulo : gi.rotulo, direta: it0.nivel > 0 ? it0.direta : true }; const ctxTxt = (contexto || '') + ' ' + (texto || '');
    const tipoTxt = tipoDe(texto); const tipo = tipoTxt || tipoDe(contexto || '') || null; const a = areaHa(texto) || null; const fx = faixaHa(texto); const valor = (/r\$|reais|milh|mil\b/i.test(texto) ? valorBR(texto) : null); const cid = (L.findCity(String(texto)) || null);
    const pubCid = cidadePub || L.findCity(String(contexto || '')); const cidade = cid ? cid[0] + ' ' + cid[1] : (pubCid ? pubCid[0] + ' ' + pubCid[1] : ''); const localTipo = cid ? 'declarada' : pubCid ? 'publicacao' : 'desconhecida';
    const cont = contatosNoTexto(texto); const tmp = classificarComprador({ texto, intencao: it.nivel, dataISO, contato: cont, forteLex: gi.forte, familias: gi.familias });
    return { id: 'c' + hash(plataforma + '|' + (perfil || nome || '') + '|' + norm(texto).slice(0, 160)), nome: nome || 'Perfil sem nome público', perfil: perfil || '', plataforma, link: link || '', fonteUrl: fonteUrl || link || '', publicacao: publicacao || '', comentario: String(texto).slice(0, 600), data: dataISO || '', dataConhecida: !!dataISO, tipo, rural: RURAIS.has(tipo) || /(terra|rural|fazenda|sitio|chacara)/.test(norm(ctxTxt)), ha: fx ? fx.min : (a ? a.ha : null), haMin: a ? !!a.min : false, haFaixa: fx || null, finalidade: finalidadeDe(texto), caracteristicas: caracteristicasDe(texto), intencaoDireta: it.direta !== false, confirmado: it.direta !== false && it.nivel >= 55, campos: { tipo: tipoTxt ? 'dita pela própria pessoa' : tipo ? 'inferido pela IA (do título da publicação)' : 'não identificado', area: a || fx ? 'dita pela própria pessoa' : 'não identificado', local: cid ? 'dita pela própria pessoa' : pubCid ? 'inferido (local da publicação)' : 'não identificado', preco: valor ? 'dito pela própria pessoa' : 'não identificado', contato: cont.telefones.length || cont.emails.length ? 'encontrado em fonte pública' : 'não identificado' }, historico: [], preco: valor, cidade, uf: cidade ? cidade.split(' ').pop() : '', localTipo, intencao: it.nivel, intencaoNivel: NIVEIS(it.nivel), sinais: it.rotulo, temp: tmp.temp, justificativa: tmp.justificativa + ' Sinais: ' + it.rotulo + '.', contato: { telefones: cont.telefones, emails: cont.emails, origem: cont.telefones.length || cont.emails.length ? 'escrito pela própria pessoa no comentário' : '', status: cont.telefones.length || cont.emails.length ? 'encontrado' : 'não encontrado — use o link da publicação para conferir' }, origem: origem || '', confianca: confianca || 'média', consultadoEm: new Date().toISOString(), status: 'novo', favorito: false, obs: '', avisos: avisos || [] };
  }
  adicionarLeads(lista) { // evita duplicidade da mesma pessoa/manifestação; mesma pessoa em outra manifestação = histórico
    let novos = 0, repetidos = 0; const vistos = [];
    for (const l of lista) {
      if (!l || l.descartado) continue; const ex = this.d.compradores.find((x) => x.id === l.id);
      if (ex) { repetidos++; Object.assign(ex, { consultadoEm: l.consultadoEm }); continue; }
      const mesma = l.perfil ? this.d.compradores.find((x) => x.perfil === l.perfil && x.plataforma === l.plataforma) : null;
      if (mesma) { mesma.historico = mesma.historico || []; mesma.historico.push({ data: l.data, comentario: l.comentario, link: l.link, intencao: l.intencao }); if (l.intencao > mesma.intencao || (l.data && (!mesma.data || l.data > mesma.data))) { Object.assign(mesma, { comentario: l.comentario, data: l.data, dataConhecida: l.dataConhecida, link: l.link, intencao: l.intencao, intencaoNivel: l.intencaoNivel, sinais: l.sinais, temp: l.temp, justificativa: l.justificativa, publicacao: l.publicacao }); } repetidos++; continue; }
      try { const rel = this.act.oport.relacionarLead(l); if (rel) { if (rel.forca === 'forte') { l.carteiraId = rel.id; l.vinculo = rel; } else l.possivelDuplicidade = rel; } } catch (e) { /* ok */ }
      l.historico = [{ data: l.data, comentario: l.comentario, link: l.link, intencao: l.intencao, registradoEm: l.consultadoEm }]; l.primeiraVez = l.consultadoEm; this.d.compradores.unshift(l); novos++; vistos.push(l.id);
    }
    this.reclassificar(); if (this.d.compradores.length > 1500) { try { this.arquivarAntigas({ dias: 3650, max: 1200 }); } catch (e) { /* ok */ } } this._save(); try { for (const id of vistos) this.act.oport.aoMudar('lead', id); } catch (e) { /* ok */ } return { novos, repetidos, ids: vistos };
  }
  reclassificar(agora) { for (const l of this.d.compradores) { const g = IL.avaliar(l.comentario); l.forteLex = g.forte; l.familias = g.familias; const mexido = l.favorito || (l.status && l.status !== 'novo'); l.ruido = !g.ok && !mexido; l.motivoRuido = l.ruido ? g.motivo : ''; const t = classificarComprador({ texto: l.comentario, intencao: l.intencao, dataISO: l.dataConhecida ? l.data : null, contato: l.contato, agora, forteLex: g.forte, familias: g.familias }); l.temp = t.temp; l.justificativa = t.justificativa + ' Sinais: ' + l.sinais + '.'; } }
  importarComentarios({ texto, link = '', plataforma = '', data = '', publicacao = '', tipoImovel = '', cidade = '' }) {
    // um comentário por linha: "Nome: comentário" ou "Nome | 12/03/2026 | comentário"
    const plat = plataforma || plataformaDe(link); const linhas = String(texto || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean); const out = []; let lidos = 0; const sem = [];
    for (const ln of linhas) {
      let nome = '', d = data || '', tx = ln; const p = ln.split('|').map((s) => s.trim());
      if (p.length >= 3) { nome = p[0]; const dd = this._data(p[1]); d = dd || d; tx = p.slice(2).join(' | '); } else if (p.length === 2) { nome = p[0]; tx = p[1]; } else { const m = /^([^:]{2,40}):\s+(.+)$/.exec(ln); if (m) { nome = m[1]; tx = m[2]; } }
      lidos++; const l = this._montarLead({ nome, texto: tx, dataISO: this._data(d), plataforma: plat, link, fonteUrl: link, origem: 'comentário colado pelo corretor', contexto: [publicacao, tipoImovel, cidade].filter(Boolean).join(' '), confianca: 'alta', publicacao }); if (l.descartado) sem.push({ nome, comentario: tx, motivo: l.descartado.rotulo }); else out.push(l);
    }
    const r = this.adicionarLeads(out); return { lidos, interessados: out.length, ...r, semIntencao: sem };
  }
  _data(s) { if (!s) return ''; const t = String(s).trim(); let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t); if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], 12)).toISOString(); m = /^\d{4}-\d{2}-\d{2}/.exec(t); if (m) { const d = Date.parse(t); return Number.isFinite(d) ? new Date(d).toISOString() : ''; } return ''; }
  listarLeads(f = {}) {
    let r = this.d.compradores.filter((x) => f.incluirRuido || !x.ruido); const has = (a) => Array.isArray(a) && a.length;
    if (has(f.temp)) r = r.filter((x) => f.temp.includes(x.temp)); if (f.tipo) r = r.filter((x) => x.tipo === f.tipo); if (f.plataforma) r = r.filter((x) => x.plataforma === f.plataforma);
    if (f.cidade) r = r.filter((x) => norm(x.cidade).includes(norm(f.cidade))); if (f.origem) r = r.filter((x) => norm(x.origem).includes(norm(f.origem))); if (f.favorito) r = r.filter((x) => x.favorito); if (f.status) r = r.filter((x) => x.status === f.status);
    if (f.desde) r = r.filter((x) => x.data && x.data >= f.desde); if (f.q) r = r.filter((x) => norm(x.nome + ' ' + x.comentario + ' ' + x.publicacao).includes(norm(f.q)));
    r.sort((a, b) => (ORD_TEMP[a.temp] - ORD_TEMP[b.temp]) || (b.intencao - a.intencao) || String(b.data).localeCompare(String(a.data)));
    const ims = this.imoveisParaCombinar(); const agora = Date.now(); if (!this._pcC || agora - this._pcC.t > 60000 || this._pcC.n !== ims.length) this._pcC = { t: agora, n: ims.length, m: new Map() };
    return r.map((x) => { const ck = x.id + '|' + (x.intencao || 0) + '|' + (x.cidade || ''); let best = this._pcC.m.get(ck); if (best === undefined) { best = 0; for (const im of ims) { const c = compat(im, x, 0); if (c && c.pontos > best) best = c.pontos; } this._pcC.m.set(ck, best); } const pt = pontuar(x, best); return { ...x, tempRotulo: ROT_TEMP[x.temp], pontuacao: pt.total, faixaPontuacao: pt.faixa, explicacaoPontuacao: pt.explicacao, partesPontuacao: pt.partes, melhorCompat: best }; });
  }
  atualizarLead(id, p = {}) { const l = this.d.compradores.find((x) => x.id === id); if (!l) return null; for (const k of ['status', 'favorito', 'obs']) if (p[k] !== undefined) l[k] = k === 'favorito' ? !!p[k] : String(p[k]).slice(0, 1000); this._save(); return l; }
  async salvarNaCarteira(id, forcar) {
    const l = this.d.compradores.find((x) => x.id === id); if (!l) throw new Error('Lead não encontrado'); const ja = l.carteiraId && this.store.records.find((r) => r.id === l.carteiraId); if (ja) return { registro: ja, jaExistia: true };
    if (l.possivelDuplicidade && !forcar) return { possivelDuplicidade: l.possivelDuplicidade, aviso: 'Já existe na carteira "' + l.possivelDuplicidade.nome + '" (' + l.possivelDuplicidade.motivo + '). Confira antes de criar outro cadastro.' };
    const alq = l.haFaixa ? [l.haFaixa.min / HA_ALQ, l.haFaixa.max / HA_ALQ] : l.ha ? [l.ha / HA_ALQ, l.haMin ? null : l.ha / HA_ALQ] : [null, null]; const tp = l.tipo === 'rural' ? 'fazenda' : (L.IMOVEIS.includes(l.tipo) ? l.tipo : 'qualquer');
    const obs = ['Veio da Busca de Compradores (' + l.plataforma + ', ' + (l.dataConhecida ? new Date(l.data).toLocaleDateString('pt-BR') : 'data desconhecida') + ').', 'Comentário: ' + l.comentario, l.link ? 'Link: ' + l.link : '', l.perfil ? 'Perfil: ' + l.perfil : '', (l.finalidade || []).length ? 'Finalidade: ' + l.finalidade.join(', ') : ''].filter(Boolean).join('\n').slice(0, 600);
    const r = await this.act.save({ nome: l.nome && !/sem nome/i.test(l.nome) ? l.nome : 'Comprador ' + l.plataforma + ' ' + l.id.slice(-4), tipo: 'quer_comprar', contato: (l.contato.telefones[0] || l.contato.emails[0] || ''), imovel: tp, cidade: l.cidade || '', areaMin: alq[0] != null ? Math.round(alq[0] * 10) / 10 : undefined, areaMax: alq[1] != null ? Math.round(alq[1] * 10) / 10 : undefined, preco: l.preco || undefined, obs, origem: 'busca_compradores' });
    l.carteiraId = r.id; l.vinculo = { id: r.id, nome: r.nome, forca: 'forte', motivo: 'salvo na carteira' }; this._save(); return { registro: r };
  }
  excluirLead(id) { const n = this.d.compradores.length; this.d.compradores = this.d.compradores.filter((x) => x.id !== id); this._save(); return n !== this.d.compradores.length; }
  exportarLeads(f) { const rs = this.listarLeads(f); const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; const cab = ['Nome', 'Plataforma', 'Temperatura', 'Data do comentário', 'Tipo', 'Comentário', 'Link da publicação', 'Perfil', 'Telefone público', 'E-mail público', 'Justificativa', 'Status']; return [cab.join(';'), ...rs.map((x) => [x.nome, x.plataforma, x.tempRotulo, x.dataConhecida ? x.data.slice(0, 10) : 'Data desconhecida', x.tipo || '', x.comentario, x.link, x.perfil, x.contato.telefones.join(' / '), x.contato.emails.join(' / '), x.justificativa, x.status].map(esc).join(';'))].join('\n'); }
  // ----- contato público (só a partir de página pública do perfil; nunca inventa) -----
  async investigarContato(id) {
    const l = this.d.compradores.find((x) => x.id === id); if (!l) throw new Error('Lead não encontrado'); const alvos = [l.perfil].filter(Boolean); const achou = { telefones: [...l.contato.telefones], emails: [...l.contato.emails] }; let origem = l.contato.origem; const tent = [];
    for (const u of alvos) { try { const pg = await W.lerPagina(this.act.fetch, u, this.act.navegador); const c = contatosNoTexto(pg.texto); tent.push(u); if (c.telefones.length || c.emails.length) { achou.telefones.push(...c.telefones); achou.emails.push(...c.emails); origem = 'página pública do perfil: ' + u; } } catch (e) { tent.push(u + ' (não abriu: ' + String(e.message).slice(0, 60) + ')'); } }
    l.contato = { telefones: [...new Set(achou.telefones)], emails: [...new Set(achou.emails)], origem, status: (achou.telefones.length || achou.emails.length) ? 'encontrado' : 'não encontrado — use o link da publicação/comentário para conferir', verificadoEm: new Date().toISOString(), tentativas: tent };
    if (!alvos.length) l.contato.status = 'sem perfil público para consultar — use o link da publicação para conferir'; this._save(); return l.contato;
  }
  // ----- combinações -----
  combinar(f = {}) {
    const raio = Number(f.raio) || 0; const leads = this.listarLeads({ temp: f.temp, tipo: f.tipoLead }).filter((l) => l.temp !== 'sem_intencao'); let ims = this.imoveisParaCombinar();
    if (f.imovelId) ims = ims.filter((i) => i.id === f.imovelId); if (f.tipoImovel) ims = ims.filter((i) => i.tipo === f.tipoImovel);
    const minimo = { alta: 70, moderada: 45, baixa: 25 }[f.compat] || 25; const out = [];
    for (const im of ims) {
      const lista = []; for (const l of leads) { const c = compat(im, l, raio); if (c && c.pontos >= minimo) lista.push({ lead: { id: l.id, nome: l.nome, perfil: l.perfil, plataforma: l.plataforma, temp: l.temp, tempRotulo: l.tempRotulo, comentario: l.comentario, data: l.dataConhecida ? l.data : '', link: l.link, contato: l.contato, justificativa: l.justificativa, localTipo: l.localTipo, cidade: l.cidade }, ...c }); }
      lista.sort((a, b) => b.pontos - a.pontos || ORD_TEMP[a.lead.temp] - ORD_TEMP[b.lead.temp]); if (lista.length || f.todos) out.push({ imovel: im, interessados: lista });
    }
    out.sort((a, b) => b.interessados.length - a.interessados.length);
    return { combinacoes: out, totalImoveis: ims.length, totalLeads: leads.length, raioKm: raio || null, aviso: !leads.length ? 'Ainda não há potenciais compradores. Faça a Busca de Compra ou cole comentários.' : !ims.length ? 'Ainda não há imóveis. Faça a Busca de Venda.' : '' };
  }
  // ----- Busca de Compra -----
  consultas(p) {
    const tp = p.imovel || 'fazenda'; const nome = { fazenda: 'fazenda', sitio: 'sítio', chacara: 'chácara', casa: 'casa', apartamento: 'apartamento', terreno: 'terreno', comercial: 'imóvel comercial', rural: 'propriedade rural' }[tp] || tp; const rural = RURAIS.has(tp) || tp === 'rural';
    const cid = String(p.cidade || '').trim(); const raio = Number(p.raio) || 0; const prox = cid && raio > 0 ? L.cidadesProximas(cid, raio, 12).filter((x) => norm(x) !== norm(cid)) : []; const passo = Math.max(1, Math.floor(prox.length / 4)); const locais = [cid || p.estado === 'MG' ? (cid || 'Minas Gerais') : (cid || p.estado || 'Minas Gerais'), ...prox.filter((_, i) => i % passo === 0).slice(0, 4)];
    const sin = rural ? ['fazenda', 'sítio', 'propriedade rural', 'terras', 'área rural'] : [nome]; const out = []; const L0 = locais[0];
    const frases = ['procuro', 'quero comprar', 'tenho interesse em comprar', 'estou procurando', 'alguém tem ' + nome + ' à venda', 'alguém vende', 'alguém indica', 'preciso comprar', 'busco', 'quem vende', 'aceito sugestões de', 'indicação de ' + nome, 'quero investir em', 'procurando ' + nome + ' para comprar'];
    for (const f of frases) out.push({ q: '"' + f + '" ' + sin[0] + ' ' + L0, fonte: 'Google · "' + f + '"', foco: 'procura' });
    for (const s of sin.slice(1, 4)) out.push({ q: '"procuro" OR "quero comprar" ' + s + ' ' + L0, fonte: 'Google · ' + s, foco: 'procura' });
    out.push({ q: '"qual o valor" OR "tenho interesse" ' + nome + ' à venda ' + L0 + ' site:youtube.com', fonte: 'YouTube · vídeos com perguntas', foco: 'video' }, { q: nome + ' à venda ' + L0 + ' site:youtube.com', fonte: 'YouTube · vídeos de ' + nome + ' à venda', foco: 'video' }, { q: nome + ' à venda ' + L0 + ' vídeo comentários', fonte: 'Vídeos públicos', foco: 'video' });
    out.push({ q: '("procuro" OR "quero comprar") ' + sin[0] + ' ' + L0 + ' site:facebook.com', fonte: 'Facebook · posts públicos', foco: 'procura' }, { q: '("procuro" OR "alguém vende") ' + sin[0] + ' ' + L0 + ' site:instagram.com', fonte: 'Instagram · posts públicos', foco: 'procura' }, { q: 'procuro ' + sin[0] + ' para comprar ' + L0 + ' (forum OR comunidade OR grupo)', fonte: 'Fóruns e comunidades', foco: 'procura' });
    out.push({ q: '("procuro" OR "quero comprar") ' + sin[0] + ' ' + L0 + ' site:olx.com.br', fonte: 'Classificados · OLX (procura)', foco: 'procura' }, { q: '("procuro" OR "alguém vende" OR "quero comprar") ' + sin[0] + ' ' + L0 + ' site:reddit.com', fonte: 'Fóruns · Reddit', foco: 'procura' }, { q: '("procuro" OR "quero comprar") ' + sin[0] + ' ' + L0 + ' site:linkedin.com/posts', fonte: 'Google · LinkedIn (posts públicos)', foco: 'procura' }, { q: '("procuro" OR "quero comprar") ' + sin[0] + ' ' + L0 + ' (site:x.com OR site:twitter.com)', fonte: 'Google · X (posts públicos)', foco: 'procura' }, { q: '("procuro" OR "quero comprar") ' + sin[0] + ' ' + L0 + ' site:tiktok.com', fonte: 'Google · TikTok (públicos)', foco: 'procura' });
    out.push({ q: '("procuro" OR "quero comprar" OR "tenho interesse") ' + sin[0] + ' ' + L0 + ' (site:mercadolivre.com.br OR site:imoveis.mercadolivre.com.br OR site:vivareal.com.br OR site:zapimoveis.com.br)', fonte: 'Classificados · Mercado Livre e portais (procura)', foco: 'procura' }, { q: '("tenho interesse" OR "quero participar" OR "alguém arrematou") ' + sin[0] + ' ' + L0 + ' leilão (site:facebook.com OR site:youtube.com OR site:reddit.com)', fonte: 'Leilão · interessados em leilões', foco: 'procura' }, { q: '("grupo" OR "compra e venda") ' + sin[0] + ' ' + L0 + ' ("procuro" OR "quero comprar") site:facebook.com/groups', fonte: 'Facebook · grupos públicos (2)', foco: 'procura' });
    out.push({ q: '("quero comprar" OR "alguém vende" OR "alguém indica") ' + sin[0] + ' ' + L0 + ' site:facebook.com', fonte: 'Facebook · posts públicos (2)', foco: 'procura' }, { q: '("quero comprar" OR "estou procurando") ' + sin[0] + ' ' + L0 + ' site:instagram.com', fonte: 'Instagram · posts públicos (2)', foco: 'procura' });
    for (const c of locais.slice(1, 4)) out.push({ q: nome + ' à venda ' + c + ' site:youtube.com', fonte: 'YouTube · vídeos de ' + nome + ' à venda em ' + c, foco: 'video' });
    out.push({ q: (rural ? 'fazenda OR sítio OR chácara OR terreno rural' : nome) + ' à venda ' + L0 + ' site:youtube.com/shorts', fonte: 'YouTube · Shorts de imóveis à venda', foco: 'video' });
    if (rural) out.push({ q: '"procuro terras para investimento" OR "quero investir em terras" ' + L0, fonte: 'Google · investidores em terras', foco: 'procura' });
    if (p.area) out.push({ q: '"procuro" ' + sin[0] + ' ' + (p.areaMin ? 'mais de ' : '') + Math.round(p.area) + ' hectares ' + L0, fonte: 'Google · área desejada', foco: 'procura' });
    if (p.grande) out.push({ q: 'interessado em propriedades rurais de grande porte ' + L0, fonte: 'Google · grande porte', foco: 'procura' });
    for (const c of locais.slice(1)) out.push({ q: '"procuro" ' + sin[0] + ' ' + c, fonte: 'Google · ' + c, foco: 'procura' });
    if (p.extra) out.push({ q: '"procuro" ' + sin[0] + ' ' + p.extra + ' ' + L0, fonte: 'Google · ' + p.extra, foco: 'procura' });
    if (p.referencia) { const rf = p.referencia; if (rf.titulo) out.push({ q: '"valor" OR "interesse" ' + rf.titulo.slice(0, 60), fonte: 'Google · o próprio anúncio de referência', foco: 'video' }); }
    return out;
  }
  iniciar(p = {}) {
    const ref = p.referenciaId ? this.imoveisParaCombinar().find((i) => i.id === p.referenciaId) : null;
    if (ref) { p = { ...p, referencia: ref, imovel: p.imovel || ref.tipo || 'fazenda', cidade: p.cidade || ref.cidade, area: p.area || ref.ha, areaMin: p.areaMin !== undefined ? p.areaMin : true }; }
    else if (p.usarReferencia) { const v = this.d.vendaResultados; if (v.length) { const tipos = {}; for (const i of v) if (i.tipo) tipos[i.tipo] = (tipos[i.tipo] || 0) + 1; const tp = Object.keys(tipos).sort((a, b) => tipos[b] - tipos[a])[0]; const has = v.map((i) => i.ha).filter(Boolean); p = { ...p, imovel: p.imovel || tp || 'fazenda', cidade: p.cidade || (v.find((i) => i.cidade) || {}).cidade || '', area: p.area || (has.length ? Math.min(...has) : undefined), areaMin: true }; } }
    this.ultimoParams = { ...p, chatId: undefined, referencia: undefined }; const id = 'bc' + (++this.n) + '-' + Date.now().toString(36); const qs = this.consultas(p); const job = { id, tipo: 'compra', chatId: p.chatId || '', pct: 0, etapa: 'Começando…', fim: false, cancelado: false, erro: '', params: p, paginas: [], videos: [], leads: 0, repetidos: 0, avisos: [], cobertura: [], contadores: { encontrados: 0, analisados: 0, validados: 0 }, etapas: [], parciais: [], t0: Date.now(), relatorio: null, titulo: 'Busca de compra: ' + (p.imovel || 'imóveis') + (p.cidade ? ' · ' + p.cidade : '') + (p.raio ? ' · ' + p.raio + ' km' : '') };
    if (!p._radar) { try { this._radarAuto(p); } catch (e) { /* radar é extra */ } }
    this.jobs.set(id, job); this._podarJobs(); this.ultimo = id; if (this.jobs.size > 20) this.jobs.delete(this.jobs.keys().next().value);
    this._rodar(job, qs).catch((e) => { job.erro = e.message; job.fim = true; job.etapa = 'Não deu certo'; }); return { id, consultas: qs.length };
  }
  estado(id) { const j = this.jobs.get(id || this.ultimo); if (!j) return null; const { pct, etapa, fim, erro, relatorio, avisos, cancelado, titulo, chatId } = j; const c = j.contadores || { encontrados: 0, analisados: 0, validados: 0 }; return { id: j.id, pct, etapa, fim, erro, relatorio, avisos, cancelado, titulo, chatId, leads: j.leads, contadores: { ...c, validados: fim ? j.leads : c.validados }, etapas: j.etapas || [], parciais: (j.parciais || []).slice(0, 40) }; }
  cancelar(id) { const j = this.jobs.get(id); if (j) j.cancelado = true; return !!j; }
  async _rodar(job, qs) {
    const act = this.act, p = job.params; const nivel = p.nivel || 'avancada'; const capQ = { rapida: 6, media: 14, avancada: 48 }[nivel] || 14, capV = { rapida: 3, media: 8, avancada: 40 }[nivel] || 8; qs = qs.slice(0, capQ);
    const vistos = new Map(); let falhas = 0, feito = 0; const novosLeads = [];
    try { const yc0 = act.store.config.youtube || {}; if (yc0.apiKey && (yc0.canais || []).length) { if (this._ytJob && !this._ytJob.fim) this._ytJob.cancelado = true; job.ytCanais = this.iniciarYoutube({ forcar: false, params: p }); } } catch (e) { job.ytAviso = e.message; }
    for (const q of qs) {
      if (job.cancelado) break; const fid0 = /YouTube/.test(q.fonte) ? 'youtube' : /Facebook/.test(q.fonte) ? 'facebook' : /Instagram/.test(q.fonte) ? 'instagram' : /Fóruns/.test(q.fonte) ? 'foruns' : 'web'; if (!act.fontes.ativa(fid0)) { job.avisos.push(q.fonte + ': fonte desativada em Fontes de Pesquisa — não consultada.'); continue; } job.etapa = 'Pesquisando: ' + q.fonte + '…'; if (!job.etapas.includes('Pesquisar nas fontes')) job.etapas.push('Pesquisar nas fontes');
      try { const r = await W.buscar(act.fetch, q.q, 10, act.navegador, q.pagina || 1); job.cobertura.push({ fonte: q.fonte, achou: r.length }); job.contadores.encontrados += r.length; { const por = {}; for (const x of r) { const id = act.fontes.idPorUrl(x.url) || fid0; por[id] = (por[id] || 0) + 1; } this._disp(fid0, true, { encontrados: por[fid0] || 0 }); for (const [id, n] of Object.entries(por)) if (id !== fid0) this._disp(id, true, { encontrados: n }); }
        for (const x of r) { const k = x.url.split('#')[0].split('?')[0]; if (vistos.has(k)) continue; const plat = plataformaDe(x.url); vistos.set(k, x); job.contadores.analisados++;
          const txt = (x.titulo || '') + '. ' + (x.resumo || ''); const isVid = /youtube\.com\/watch|youtu\.be\/|\/shorts\//.test(x.url);
          if (isVid) { job.videos.push({ url: x.url, titulo: x.titulo || '', plataforma: plat }); continue; }
          const s = intencao(x.resumo || ''); // trecho público onde a PRÓPRIA pessoa diz que procura imóvel
          if (s.sinais.some((z) => ['procura', 'compra'].includes(z.tipo)) && /(facebook|instagram|tiktok|kwai|forum|reddit|quora|olx|grupo|comunidade|mercadolivre|vivareal|zapimoveis|leilao|leil)/i.test(plat + ' ' + x.url + ' ' + q.fonte)) { const l = this._montarLead({ nome: '', texto: x.resumo, dataISO: this._dataSnippet(x.resumo), plataforma: plat, link: x.url, fonteUrl: x.url, origem: 'publicação da própria pessoa (trecho de resultado de busca)', contexto: x.titulo, confianca: 'baixa', publicacao: x.titulo, avisos: ['Veio de um trecho de busca, não da página completa: confira abrindo o link.'] }); if (!l.descartado) { novosLeads.push(l); job.contadores.validados++; job.parciais.unshift({ nome: l.nome, plataforma: l.plataforma, comentario: l.comentario.slice(0, 120), temp: l.temp, link: l.link }); continue; } }
          job.paginas.push({ titulo: x.titulo || '', url: x.url, plataforma: plat, resumo: String(x.resumo || '').slice(0, 220), tipo: 'página/publicação (não é comentário)' }); }
      } catch (e) { falhas++; this._disp(fid0, false, { erro: e.message }); if (falhas <= 3) job.avisos.push(q.fonte + ': ' + e.message); }
      feito++; job.pct = Math.min(60, Math.round(feito / qs.length * 60));
    }
    // vídeos: comentários REAIS só pela API oficial do YouTube
    const ytc = act.store.config.youtube || {}; const vids = [...new Map(job.videos.map((v) => [v.url, v])).values()].slice(0, capV * 3); let lidos = 0, vLidos = 0, semChave = false, leadsYt = 0; job.vt = { tipo: 0, semtipo: 0, local: 0, semlocal: 0, lidos: 0 };
    for (let i = 0; i < vids.length; i++) {
      if (job.cancelado) break; if (vLidos > 0 && leadsYt >= 10) break; const v = vids[i]; if (!job.etapas.includes('Ler comentários dos vídeos')) job.etapas.push('Ler comentários dos vídeos'); job.etapa = 'Conferindo o vídeo ' + (i + 1) + ' de ' + vids.length + ' (' + vLidos + ' lidos)…'; const ent = yt.parseEntrada(v.url);
      if (!ent || !ent.video) continue; if (!ytc.apiKey) { semChave = true; break; }
      let cidV = null, ctxV = v.titulo || '', dv = { titulo: v.titulo || '', descricao: '' };
      try { dv = await yt.detalhesVideo(act.fetch, ytc.apiKey, ent.video); dv.titulo = dv.titulo || v.titulo || ''; } catch (e) { /* segue só com o título */ }
      const info = VT.classificar({ titulo: dv.titulo, descricao: dv.descricao }); cidV = info.cidadeObj; ctxV = dv.titulo + '. ' + String(dv.descricao || '').slice(0, 600);
      const sv = VT.serve(p, info); if (!sv.ok) { job.vt[sv.porque] = (job.vt[sv.porque] || 0) + 1; continue; }
      try { const cs = await yt.comentariosDoVideo(act.fetch, ytc.apiKey, { id: ent.video, titulo: v.titulo }, nivel === 'avancada' ? 200 : 100); vLidos++; job.vt.lidos++; this._disp('youtube', true); lidos += cs.length; for (const c of cs) { job.contadores.analisados++; const l = this._montarLead({ nome: c.autor, perfil: c.canalUrl || '', texto: c.texto, dataISO: c.quando, plataforma: 'YouTube', link: c.link, fonteUrl: v.url, origem: 'comentário em vídeo: ' + (dv.titulo || v.url) + (cidV ? ' · região do vídeo: ' + cidV[0] + ' ' + cidV[1] : ''), contexto: ctxV, cidadePub: cidV, confianca: 'alta', publicacao: dv.titulo }); if (!l.descartado) { l.tituloVideo = dv.titulo; l.tipoVideo = info.tipo; l.cidadeVideo = info.cidade ? info.cidade + ' ' + info.uf : ''; if (info.tipo) l.tipo = info.tipo; novosLeads.push(l); leadsYt++; job.contadores.validados++; job.parciais.unshift({ nome: l.nome, plataforma: l.plataforma, comentario: l.comentario.slice(0, 120), temp: l.temp, link: l.link }); } } }
      catch (e) { this._disp('youtube', false); job.avisos.push('YouTube: ' + String(e.message).slice(0, 120)); }
      job.pct = 60 + Math.round((i + 1) / Math.max(1, vids.length) * 35);
    }
    if (job.ytCanais) { job.etapa = 'Aguardando a leitura dos seus canais do YouTube…'; const lim = Date.now() + 90000; while (!job.ytCanais.fim && !job.cancelado && Date.now() < lim) await new Promise((r) => setTimeout(r, 1500)); }
    job.etapas.push('Validar, evitar duplicidade e cruzar com a carteira'); job.pct = 96; job.etapa = 'Validando e cruzando com a carteira…'; const r = this.adicionarLeads(novosLeads); job.leads = r.novos; job.repetidos = r.repetidos; job.pct = 100; job.fim = true; job.etapa = job.cancelado ? 'Busca cancelada' : 'Pronto!';
    job.relatorio = this._relatorio(job, { lidos, vLidos, semChave, vids: vids.length, totalVideos: job.videos.length });
    if (r.novos) { try { this.store.addAviso && this.store.addAviso('Busca de compra: ' + r.novos + ' novo(s) potencial(is) comprador(es) encontrado(s).', 'lead'); } catch (e) { /* ok */ } }
    this._historico(job, r); this._save();
  }
  _historico(job, r) { const h = this.d.historicoPesquisas = this.d.historicoPesquisas || []; h.unshift({ id: job.id, tipo: 'compra', titulo: job.titulo, quando: new Date(job.t0).toISOString(), duracaoS: Math.round((Date.now() - job.t0) / 1000), novos: r.novos, repetidos: r.repetidos, paginas: job.paginas.length, videos: job.videos.length, cancelado: !!job.cancelado, erro: job.erro || '', chatId: job.chatId || '', radar: job.radarId || '' }); this.d.historicoPesquisas = h.slice(0, 150); }
  _dataSnippet(t) { const m = /\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/.exec(String(t || '')); return m ? this._data(m[0]) : ''; }
  _relatorio(job, c) {
    const p = job.params; const resumo = [];
    if (job.cobertura.length) resumo.push('Pesquisei ' + job.cobertura.length + ' combinação(ões) de palavras em ' + [...new Set(job.cobertura.map((x) => x.fonte.split(' · ')[0]))].join(', ') + '.');
    else resumo.push('⚠️ Não consegui fazer nenhuma pesquisa' + (job.avisos.length ? ': ' + job.avisos[0] : '') + '. Confira a internet e tente de novo.');
    resumo.push(job.leads + ' potencial(is) comprador(es) novo(s) registrado(s)' + (job.repetidos ? ' (' + job.repetidos + ' já existiam e não foram duplicados)' : '') + '.');
    if (c.vLidos) resumo.push('✅ Comentários REAIS lidos: ' + c.lidos + ' em ' + c.vLidos + ' vídeo(s) do YouTube (API oficial), com data e link de cada um.');
    if (job.vt && (c.vids || job.vt.lidos)) { const tp = VT.tiposPedidos(p.imovel); const nome = tp ? [...tp].map((x) => VT.ROT[x].toLowerCase()).join('/') : 'qualquer tipo'; const ig = job.vt.tipo + job.vt.semtipo, lo = job.vt.local + job.vt.semlocal; resumo.push('🎬 Filtro por tipo e região dos vídeos (' + nome + (p.estado ? ' em ' + p.estado : p.cidade ? ' · ' + p.cidade + (p.raio ? ' · ' + p.raio + ' km' : '') : '') + '): li ' + job.vt.lidos + ' vídeo(s) do tipo pedido; deixei de fora ' + job.vt.tipo + ' de outro tipo, ' + job.vt.semtipo + ' sem tipo claro e ' + lo + ' fora da região/sem localização. Não completei com outro tipo.' + (!job.leads && job.vt.lidos ? ' Nenhum comprador nesses ' + job.vt.lidos + ' vídeo(s).' : '')); }
    if (job.foraRaio) resumo.push('📍 Ignorei ' + job.foraRaio + ' comentário(s) de vídeos de imóveis fora do raio pedido (a região vem do título e da descrição do vídeo).');
    if (c.semChave && c.totalVideos) resumo.push('⚠️ Achei ' + c.totalVideos + ' vídeo(s), mas não li os comentários porque falta a chave do YouTube em Configurações. Os vídeos estão listados para você conferir.');
    else if (c.totalVideos > c.vids) resumo.push('Achei ' + c.totalVideos + ' vídeos e li os comentários de ' + c.vids + ' (mais no nível avançado).');
    if (job.ytCanais) { const y = job.ytCanais; resumo.push('▶ Canais do YouTube cadastrados: ' + (y.fim ? 'li ' + y.canais + ' canal(is), ' + y.videos + ' vídeo(s) novo(s) e ' + y.comentarios + ' comentário(s) (' + y.respostas + ' respostas) → ' + y.leads + ' possível(is) comprador(es).' : 'a leitura continua em segundo plano (' + y.videos + ' vídeos, ' + y.comentarios + ' comentários até agora); os compradores entram na lista sozinhos.') + (y.cota ? ' ⏳ A cota diária do Google acabou; continuo amanhã de onde parei.' : '') + (y.params ? ' Filtro por tipo/região: li ' + y.vt.lidos + ' vídeo(s) do tipo pedido; deixei de fora ' + (y.vt.tipo + y.vt.semtipo) + ' de outro tipo ou sem tipo claro e ' + (y.vt.local + y.vt.semlocal) + ' fora da região/sem localização.' : '') + (y.falhas.length ? ' ' + y.falhas.length + ' link(s) falharam (veja em Configurações › YouTube).' : '')); } else if (job.ytAviso) resumo.push('▶ Canais do YouTube cadastrados não foram lidos: ' + job.ytAviso);
    resumo.push('Facebook, Instagram e TikTok não liberam os comentários sem login/API oficial: nessas redes só uso trechos públicos que aparecem no Google (confiança baixa, confira o link). Isto NÃO é uma varredura completa.');
    if (p.raio) resumo.push('Raio de ' + p.raio + ' km aplicado às cidades pesquisadas e nas combinações (quando a localização é conhecida).');
    if (!job.leads && !job.paginas.length) resumo.push('Nada apareceu desta vez. Tente outro tipo/região, um raio maior, o nível avançado ou cole comentários que você viu.');
    return { resumo, paginas: job.paginas.slice(0, 60), videos: job.videos.slice(0, 40), cobertura: job.cobertura, comentariosLidos: c.lidos, consultadoEm: new Date().toISOString() };
  }
  // ----- conectores (fontes) e painel -----
  conectores() { return this.act.fontes.lista(); }
  _disp(id, ok, extra) { this.act.fontes.registrar(id, { ok, ...(extra || {}) }); }
  painel() {
    const ls = this.listarLeads({}); const por = {}; for (const l of ls) por[l.temp] = (por[l.temp] || 0) + 1; const ims = this.imoveisParaCombinar(); const cb = this.combinar({ compat: 'alta' }); const hoje = Date.now() - 864e5 * 7; const novos = ls.filter((l) => Date.parse(l.primeiraVez || l.consultadoEm) >= hoje).length;
    const h = this.d.historicoPesquisas || []; const total = this.combinar({}).combinacoes.reduce((a, c) => a + c.interessados.length, 0);
    const op = this.act.oport.resumo(); const reg = this.store.records; const sv = this.d.vendaResultados || []; const sem = Date.now() - 7 * 864e5;
    return { oportunidades: op, carteira: { imoveis: (this.store.data.imoveis || []).length, compradores: reg.filter((r) => r.tipo === 'quer_comprar' && !r.descartado).length, vendedores: reg.filter((r) => r.tipo === 'quer_vender' && !r.descartado).length }, novosVendedores: sv.filter((x) => Date.parse(x.primeira || 0) >= sem).length, imoveis: ims.length, compradores: ls.length, muitoQuentes: por.muito_quente || 0, quentes: por.quente || 0, mornos: por.morno || 0, frios: por.frio || 0, semData: por.desconhecida || 0, combinacoes: total, altaCompatibilidade: cb.combinacoes.reduce((a, c) => a + c.interessados.length, 0), novosNaSemana: novos, ultimaAtualizacao: (h[0] && h[0].quando) || '', historico: h.slice(0, 30), conectores: this.conectores() };
  }
  // ----- tarefas / pesquisas salvas / monitoramento -----
  tarefas() {
    const t = []; for (const j of this.jobs.values()) t.push({ id: j.id, tipo: 'compra', titulo: j.titulo, chatId: j.chatId, pct: j.pct, etapa: j.etapa, fim: j.fim, erro: j.erro, cancelado: j.cancelado, inicio: j.t0, resultado: j.fim ? (j.leads + ' novo(s) comprador(es), ' + j.paginas.length + ' página(s), ' + j.videos.length + ' vídeo(s)') : '' });
    const ba = this.act.buscaAuto; for (const j of ba.jobs.values()) t.push({ id: j.id, tipo: 'venda', titulo: 'Busca de vendedores: ' + [j.params.imovel, j.params.cidade, j.params.raio ? j.params.raio + ' km' : ''].filter(Boolean).join(' · '), chatId: (j.params || {}).chatId || '', pct: j.pct, etapa: j.etapa, fim: j.fim, erro: j.erro, cancelado: j.cancelado, inicio: j.t0, resultado: j.fim ? (j.resultados.length + ' anúncio(s) encontrado(s)') : '' });
    return t.sort((a, b) => b.inicio - a.inicio);
  }
  // Toda busca de compradores vira um RADAR diário (programa aberto), a menos que o corretor desligue. Só pesquisa e avisa; não contata ninguém.
  _radarAuto(p) {
    if (this.act.store.config && this.act.store.config.radarAuto === false) return; if (p.semRadar) return;
    const k = (x) => [x.imovel || '', String(x.cidade || '').toLowerCase(), x.estado || '', Number(x.raio) || 0].join('|'); const jaTem = (this.d.pesquisasSalvas || []).some((s) => s.tipo === 'compra' && k(s.params || {}) === k(p)); if (jaTem) return;
    if ((this.d.pesquisasSalvas || []).filter((s) => s.auto && s.estado === 'ativo').length >= 12) return;
    const { chatId, referencia, _radar, ...par } = p; this.salvarPesquisa({ nome: 'Radar: ' + [p.imovel || 'imóvel', p.cidade || p.estado, p.raio ? p.raio + ' km' : ''].filter(Boolean).join(' · '), tipo: 'compra', params: par, auto: true, intervaloH: 24 });
  }
  salvarPesquisa({ nome, tipo, params, auto = false, intervaloH = 24 }) { const s = { estado: 'ativo', execucoes: [], novosTotal: 0, id: 'ps' + Date.now().toString(36), nome: nome || (tipo === 'compra' ? 'Busca de compra' : 'Busca de venda'), tipo: tipo === 'compra' ? 'compra' : 'venda', params: { ...params, chatId: undefined }, criada: new Date().toISOString(), ultimaVerificacao: '', auto: !!auto, intervaloH: Math.max(1, Number(intervaloH) || 24), ultimoResultado: '' }; this.d.pesquisasSalvas.unshift(s); this._save(); return s; }
  configPesquisa(id, p) { const s = this.d.pesquisasSalvas.find((x) => x.id === id); if (!s) return null; if (p.auto !== undefined) s.auto = !!p.auto; if (['ativo', 'pausado', 'encerrado'].includes(p.estado)) { s.estado = p.estado; if (p.estado !== 'ativo') s.auto = false; } if (p.intervaloH) s.intervaloH = Math.max(1, Number(p.intervaloH)); if (p.nome) s.nome = String(p.nome).slice(0, 80); this._save(); return s; }
  apagarPesquisa(id) { this.d.pesquisasSalvas = this.d.pesquisasSalvas.filter((x) => x.id !== id); this._save(); }
  verificar(id) { // roda de novo; compra: só entram leads novos (sem duplicar) e as temperaturas são recalculadas pela data real
    const s = this.d.pesquisasSalvas.find((x) => x.id === id); if (!s) return null; if (s.estado === 'encerrado') throw new Error('Este radar foi encerrado.'); s.ultimaVerificacao = new Date().toISOString();
    if (s.tipo === 'compra') { const antes = new Set(this.d.compradores.map((x) => x.id)); const j = this.iniciar({ ...s.params, _radar: true }); this.jobs.get(j.id).radarId = id; s.ultimoResultado = j.id; this._save(); const fim = () => { const jb = this.jobs.get(j.id); if (jb && jb.fim) { const novos = this.d.compradores.filter((x) => !antes.has(x.id)); s.novosTotal = (s.novosTotal || 0) + novos.length; s.execucoes = [{ quando: new Date().toISOString(), novos: novos.length, ids: novos.map((x) => x.id).slice(0, 50) }, ...(s.execucoes || [])].slice(0, 30); if (novos.length) this.store.addAviso('Radar "' + s.nome + '": ' + novos.length + ' comprador(es) novo(s).', 'lead'); this._save(); } else setTimeout(fim, 2000).unref(); }; setTimeout(fim, 2000).unref(); return { ...j, tipo: 'compra' }; }
    const j = this.act.buscaAuto.iniciar({ ...s.params }); s.ultimoResultado = j.id; this._save();
    const jb = this.act.buscaAuto.jobs.get(j.id); const fim = () => { if (jb && jb.fim) { try { const n = this.guardarVenda(jb.resultados, s.params); if (n) this.store.addAviso && this.store.addAviso('Pesquisa salva "' + s.nome + '": ' + n + ' imóvel(is) novo(s).', 'busca'); } catch (e) { /* ok */ } } else setTimeout(fim, 3000).unref(); }; setTimeout(fim, 3000).unref(); return { ...j, tipo: 'venda' };
  }
  // ----- leitura contínua dos canais/vídeos cadastrados em Configurações (YouTube, API oficial) -----
  get yl() { const d = this.d; d.ytLeitura = d.ytLeitura || { lidos: {}, canais: {}, ultimo: null, retomaEm: '' }; return d.ytLeitura; }
  statusYoutube() { const st = this.yl; return { rodando: !!this._ytJob && !this._ytJob.fim, job: this._ytJob || null, ultimo: st.ultimo, videosGuardados: Object.keys(st.lidos).length, retomaEm: st.retomaEm || '' }; }
  _proxCota() { const n = new Date(); const r = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 8, 5)); if (r <= n) r.setUTCDate(r.getUTCDate() + 1); return r.toISOString(); }
  iniciarYoutube({ forcar = false, params = null } = {}) {
    if (this._ytJob && !this._ytJob.fim && !params) return this._ytJob; const y = this.act.store.config.youtube || {};
    if (!y.apiKey) throw new Error('Conecte a chave do YouTube em Configurações primeiro.'); if (!(y.canais || []).length) throw new Error('Cadastre canais ou vídeos em Configurações › YouTube.');
    const st = this.yl; if (!forcar && st.retomaEm && Date.now() < Date.parse(st.retomaEm)) throw new Error('A cota diária do YouTube acabou. Continuo sozinho depois de ' + new Date(st.retomaEm).toLocaleString('pt-BR') + '.');
    const job = this._ytJob = { id: 'yt' + Date.now().toString(36), t0: Date.now(), fim: false, pct: 0, etapa: 'Começando…', canais: 0, canaisTotal: (y.canais || []).length, videos: 0, videosPulados: 0, comentarios: 0, respostas: 0, leads: 0, repetidos: 0, falhas: [], cota: false, cancelado: false, params, vt: { tipo: 0, semtipo: 0, local: 0, semlocal: 0, lidos: 0 } };
    this._ytRodar(job, y).catch((e) => { job.erro = e.message; job.etapa = 'Erro: ' + e.message; }).finally(() => { job.fim = true; job.pct = 100; try { st.ultimo = { quando: new Date().toISOString(), canais: job.canais, canaisTotal: job.canaisTotal, videos: job.videos, comentarios: job.comentarios, respostas: job.respostas, leads: job.leads, falhas: job.falhas, cota: job.cota, erro: job.erro || '' }; this._save(); } catch (e) { /* ok */ } if (job.leads) { try { this.store.addAviso && this.store.addAviso('YouTube: ' + job.leads + ' novo(s) potencial(is) comprador(es) nos comentários.', 'lead'); } catch (e) { /* ok */ } } });
    return job;
  }
  async _ytRodar(job, y) {
    const act = this.act, st = this.yl, key = y.apiKey, f = act.fetch, max = Number(y.videosPorCanal) || 99999; const novos = [];
    const AD = /(chama|chame|fale|whats|zap|sou corretor|creci|meu contato|nosso contato|link na bio|siga[- ]?(me|nos)|me segue|inscreva|parab[eé]ns|lindo|maravilh|top demais|show de bola)/i;
    const lista = [...new Set(y.canais.map((x) => String(x).trim()).filter(Boolean))];
    for (let i = 0; i < lista.length && !job.cota && !job.cancelado; i++) {
      const e = lista[i], ent = yt.parseEntrada(e); job.pct = Math.round(i / lista.length * 95); job.etapa = 'Canal ' + (i + 1) + ' de ' + lista.length + '…';
      if (!ent) { job.falhas.push({ link: e, motivo: 'não entendi este link' }); continue; }
      try {
        let vids;
        if (ent.video) vids = [{ id: ent.video, titulo: '' }];
        else { const k = yt.chave(e); let c = st.canais[k]; if (!c) { c = st.canais[k] = await yt.resolverCanal(f, key, ent); } vids = await yt.listarVideos(f, key, c.uploads, max); }
        job.canais++;
        for (const v of vids) {
          if (job.cancelado) break; if (st.lidos[v.id]) { job.videosPulados++; continue; }
          let info = VT.classificar({ titulo: v.titulo, descricao: '' }); if (!info.tipo || !info.cidadeObj) { try { const dv = await yt.detalhesVideo(f, key, v.id); info = VT.classificar({ titulo: dv.titulo || v.titulo, descricao: dv.descricao }); } catch (er2) { if (er2.cota) throw er2; } }
          if (job.params) { const sv = VT.serve(job.params, info); if (!sv.ok) { job.vt[sv.porque] = (job.vt[sv.porque] || 0) + 1; continue; } }
          job.etapa = 'Canal ' + (i + 1) + '/' + lista.length + ' · lendo vídeo ' + (job.videos + 1) + '…'; let cs;
          try { cs = await yt.comentariosDoVideo(f, key, v, Infinity); } catch (er) { if (er.cota) throw er; if (er.semComentarios) { st.lidos[v.id] = 1; continue; } job.falhas.push({ link: 'https://www.youtube.com/watch?v=' + v.id, motivo: String(er.message).slice(0, 100) }); continue; }
          job.videos++; job.vt.lidos++; const cid = info.cidadeObj || L.findCity(v.titulo || '');
          for (const c of cs) { job.comentarios++; if (c.resposta) job.respostas++; if (AD.test(c.texto) && !/(compr|procur|interess|quanto|valor|aceita|visita)/i.test(c.texto)) continue; const l = this._montarLead({ nome: c.autor, perfil: c.canalUrl || '', texto: c.texto, dataISO: c.quando, plataforma: 'YouTube', link: c.link, fonteUrl: 'https://www.youtube.com/watch?v=' + v.id, origem: 'comentário em vídeo: ' + (v.titulo || v.id) + (cid ? ' · região do vídeo: ' + cid[0] + ' ' + cid[1] : ''), contexto: v.titulo || '', cidadePub: cid, confianca: 'alta', publicacao: v.titulo || '' }); if (!l.descartado) { l.tituloVideo = v.titulo || ''; l.tipoVideo = info.tipo; l.cidadeVideo = info.cidade ? info.cidade + ' ' + info.uf : ''; if (info.tipo) l.tipo = info.tipo; novos.push(l); } }
          st.lidos[v.id] = 1; if (novos.length >= 40) { const r = this.adicionarLeads(novos.splice(0)); job.leads += r.novos; job.repetidos += r.repetidos; } this._save();
        }
      } catch (er) {
        if (er.cota) { job.cota = true; st.retomaEm = this._proxCota(); job.etapa = 'Cota diária do YouTube acabou — continuo amanhã de onde parei.'; break; }
        job.falhas.push({ link: e, motivo: String(er.message).replace(/^YouTube: /, '').slice(0, 120) });
      }
    }
    if (!job.cota) st.retomaEm = '';
    const r = this.adicionarLeads(novos); job.leads += r.novos; job.repetidos += r.repetidos; if (!job.cota) job.etapa = job.cancelado ? 'Cancelado' : 'Pronto!'; this._disp('youtube', true);
  }
  agendar() { if (this.timer) return; this.timer = setInterval(() => { for (const s of this.d.pesquisasSalvas) { if (!s.auto || s.estado !== 'ativo') continue; const ult = s.ultimaVerificacao ? Date.parse(s.ultimaVerificacao) : 0; if (Date.now() - ult >= s.intervaloH * 36e5) { try { this.verificar(s.id); } catch (e) { /* tenta depois */ } } } try { const yc = this.act.store.config.youtube || {}; const u = this.yl.ultimo; if (yc.apiKey && (yc.canais || []).length && (!u || u.cota || Date.now() - Date.parse(u.quando) >= 12 * 36e5) && !(this.yl.retomaEm && Date.now() < Date.parse(this.yl.retomaEm))) this.iniciarYoutube(); } catch (e) { /* tenta depois */ } }, 30 * 60 * 1000); if (this.timer.unref) this.timer.unref(); }
}
module.exports = { classificarComprador, interesse: IL, kmDe, pontuar, faixaHa, finalidadeDe, Prospeccao, intencao, temperatura, compat, interpretar, areaHa, tipoDe, raioDe, contatosNoTexto, ROT_TEMP, HA_ALQ };
