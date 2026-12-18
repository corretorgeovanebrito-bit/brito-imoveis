'use strict';
// Postagem organizada: a pessoa manda a descrição do imóvel (mesmo bagunçada), o robô arruma,
// põe 3 hashtags, pergunta se está ok e só publica depois do "sim" (e do Permitir).
const n = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const brl = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const NOMES = { sitio: 'Sítio', chacara: 'Chácara', fazenda: 'Fazenda', casa: 'Casa', apartamento: 'Apartamento', terreno: 'Terreno', comercial: 'Imóvel comercial' };
const RURAL = ['sitio', 'chacara', 'fazenda'];

const CARAC = [['represa', 'Represa'], ['casa sede', 'Casa sede'], ['casa de caseiro|caseiro', 'Casa de caseiro'], ['curral', 'Curral'], ['nascente', 'Nascente de água'], ['agua(?! de nascente)', 'Água'], ['energia|luz eletrica', 'Energia elétrica'], ['poco|artesiano', 'Poço'], ['pomar', 'Pomar'], ['cafe|cafezal', 'Café formado'], ['pasto|pastagem', 'Pastagem'], ['piscina', 'Piscina'], ['churrasqueira', 'Churrasqueira'], ['galpao|barracao', 'Galpão'], ['tulha|terreiro', 'Tulha e terreiro'], ['mata|reserva', 'Mata/reserva'], ['lago|lagoa', 'Lago'], ['porteira fechada', 'Porteira fechada'], ['asfalto|asfaltad', 'Acesso asfaltado'], ['escritura', 'Escriturado'], ['documentacao', 'Documentação em dia'], ['cercad', 'Cercado'], ['mobiliad', 'Mobiliado'], ['garagem', 'Garagem'], ['quintal', 'Quintal'], ['suite', 'Suíte'], ['(\\d+)\\s*quartos?', null], ['(\\d+)\\s*banheiros?', null], ['(\\d+)\\s*vagas?', null]];
function extrair(orig, H) {
  const s = n(orig); const tipo = H.imovelDe(s) || ''; const cidade = H.cidadeDe(orig); const preco = H.precoDe(orig);
  const ar = /(\d+[.,]?\d*)\s*(alqueires?|hectares?|ha\b|m2|m²|metros)/.exec(s); const area = ar ? ar[1].replace('.', ',') + ' ' + (/alq/.test(ar[2]) ? 'alqueires' : /^h/.test(ar[2]) ? 'hectares' : 'm²') : '';
  let resto = orig.replace(/\b(post\w*|publica\w*|divulg\w+|organiz\w+|arrum\w+|mont\w+|legenda|anuncio|anuncia\w*|esse|este|esta|esse|texto|descricao|para|pra|no|na|facebook|instagram|redes?|sociais|imovel)\b[:,]?/gi, ' ');
  const pedacos = resto.split(/[,;.\n]| e (?=\w)| com (?=\w)| tem (?=\w)/i).map((x) => x.trim().replace(/^(tem|com|e|possui|conta com)\s+/i, '')).filter((x) => x.length >= 4 && x.length <= 70);
  const itens = []; const vistos = new Set();
  for (const [re, nome] of CARAC) { const mm = new RegExp(re).exec(s); if (!mm) continue; const nm = nome || (mm[1] + ' ' + (/quarto/.test(mm[0]) ? 'quartos' : /banh/.test(mm[0]) ? 'banheiros' : 'vagas')); if (!vistos.has(n(nm))) { vistos.add(n(nm)); itens.push(nm); } }
  const cobre = (k) => CARAC.some(([re]) => new RegExp(re).test(k));
  for (const p of pedacos) {
    const k = n(p); if (/\d+\s*(mil|milh)|r\$|\breais\b|^(vendo|vende|vendese|venda)\b|\bpor\b.*\bmil\b/.test(k)) continue;
    if (cidade && k.includes(n(cidade))) continue; if (ar && k.includes(ar[1]) && /alq|hect|m2/.test(k)) continue;
    if (/^(quero|preciso|favor|por favor)/.test(k) || (tipo && k === tipo)) continue;
    if (cobre(k) || vistos.has(k)) continue; vistos.add(k); itens.push(cap(p.replace(/\s+/g, ' ')));
  }
  const rural = RURAL.includes(tipo);
  const sem = (t) => n(t).replace(/[^a-z0-9]/g, '');
  const hash = [tipo ? '#' + cap(sem(NOMES[tipo] || tipo)) + 'AVenda' : '#ImoveisAVenda', cidade ? '#' + cidade.split(' ').map((w) => cap(sem(w))).join('').replace(/MG$/, '') : '#MinasGerais', rural ? '#ImoveisRurais' : '#CorretorDeImoveis'];
  return { tipo, cidade: cidade.replace(/\s+[A-Z]{2}$/, ''), area, preco, itens: itens.slice(0, 8), hash, mostrarPreco: true, curto: false, semEmoji: false };
}
function montar(d, cfg, L) {
  const e = (x) => (d.semEmoji ? '' : x + ' ');
  const wa = L.soDigitos(cfg.whatsappImobiliaria);
  const itens = d.curto ? d.itens.slice(0, 3) : d.itens;
  const l = [e('🏡') + (d.titulo || (NOMES[d.tipo] || 'Imóvel') + ' à venda' + (d.cidade ? ' em ' + d.cidade : '')), ''];
  if (d.area) l.push(e('📐') + d.area);
  for (const i of itens) l.push(e('✅') + i);
  if (d.preco && d.mostrarPreco) l.push('', e('💰') + brl(d.preco));
  if (wa.length >= 10) l.push('', e('📲') + 'Fale comigo: https://wa.me/' + (wa.length <= 11 ? '55' + wa : wa));
  if (cfg.nomeImobiliaria) l.push((wa.length >= 10 ? '' : '') + cfg.nomeImobiliaria);
  l.push('', d.hash.join(' '));
  return l.join('\n');
}
function acoesTexto(texto, out) {
  out.acoes.push({ texto: 'Copiar o texto', copiar: texto });
  out.acoes.push({ texto: 'Abrir o Instagram', url: 'https://www.instagram.com/' });
  out.acoes.push({ texto: 'Abrir o TikTok', url: 'https://www.tiktok.com/upload' });
}
const PERGUNTA = '\n\nEstá ok para postar? Responda:\n• "sim" para eu preparar a publicação (Facebook, você libera no Permitir)\n• uma mudança, por exemplo: "tira o preço", "mais curto", "sem emoji", "adiciona hashtag #represa", "troca hashtag #X por #Y", "título: Sítio com represa"\n• "cancelar"';

// devolve texto de resposta, ou undefined se a mensagem não é deste fluxo
async function tratar(robo, orig, s, out, H, L) {
  const act = robo.act, d = act._post;
  if (!d) return undefined;
  if (/^(cancela\w*|deixa|esquece|nao quero|desisti\w*)\b/.test(s)) { act._post = null; return 'Certo, cancelei a postagem.'; }
  if (/^(sim|ok|pode|pode postar|posta|postar|publica|publicar|esta ok|tudo certo|isso|manda ver)\b/.test(s) && s.length < 40) {
    const texto = montar(d, act.store.config, L);
    robo._propor(out, 'publicar_facebook', { imovelId: '', texto, comFotos: false }, 'Publicar na página do Facebook (texto organizado)');
    acoesTexto(texto, out); act._post = null;
    return 'Preparei a publicação do Facebook. Ela aparece para o público, então só sai quando você tocar em Permitir.\nPara Instagram e TikTok o programa não posta sozinho: copie o texto e cole lá (botões abaixo). Fotos: coloque na hora de postar.';
  }
  let mudou = false, m;
  if (/\b(tira|tire|remove|sem|nao (coloca|poe|mostra))\b.*\b(preco|valor)\b/.test(s)) { d.mostrarPreco = false; mudou = true; }
  if (/\b(poe|coloca|inclui|mostra)\b.*\b(preco|valor)\b/.test(s) && d.preco) { d.mostrarPreco = true; mudou = true; }
  if (/\b(mais curto|resum\w+|menor|enxuto)\b/.test(s)) { d.curto = true; mudou = true; }
  if (/\b(mais completo|completo|longo|detalh\w+)\b/.test(s)) { d.curto = false; mudou = true; }
  if (/\b(sem emoji\w*|tira (os )?emoji\w*|tire (os )?emoji\w*)\b/.test(s)) { d.semEmoji = true; mudou = true; }
  if (/\bcom emoji\w*\b/.test(s)) { d.semEmoji = false; mudou = true; }
  if ((m = /troc\w+\s+(?:a\s+)?hashtag\s+#?(\w+)\s+por\s+#?(\w+)/i.exec(orig))) { const i = d.hash.findIndex((h) => n(h) === n('#' + m[1])); if (i >= 0) { d.hash[i] = '#' + m[2]; mudou = true; } }
  else if ((m = /(?:adiciona\w*|poe|coloca|inclui\w*|mais uma)\s+(?:a\s+)?hashtag\s+#?(\w+)/i.exec(orig))) { d.hash.push('#' + m[1]); mudou = true; }
  else if ((m = /(?:tira|tire|remove\w*)\s+(?:a\s+)?hashtag\s+#?(\w+)/i.exec(orig))) { d.hash = d.hash.filter((h) => n(h) !== n('#' + m[1])); mudou = true; }
  if ((m = /^titulo\s*[:\-]\s*(.+)$/i.exec(n(orig).length ? orig.replace(/^título/i, 'titulo') : orig))) { d.titulo = m[1].trim(); mudou = true; }
  if ((m = /(?:adiciona\w*|inclui\w*|poe|coloca|acrescenta\w*)\s*[:\-]?\s+(.{4,70})$/i.exec(orig)) && !/hashtag|preco|valor|emoji/i.test(orig)) { d.itens.push(cap(m[1].trim())); mudou = true; }
  if (!mudou) { if (orig.length >= 60) { act._post = null; return undefined; } return 'Não entendi a mudança. Tente: "tira o preço", "mais curto", "sem emoji", "adiciona hashtag #represa", "título: ...". Ou responda "sim" para postar, ou "cancelar".'; }
  return 'Pronto, ajustei:\n\n' + montar(d, act.store.config, L) + PERGUNTA;
}
function comecar(robo, orig, s, out, H, L) {
  const d = extrair(orig, H); robo.act._post = d;
  return 'Organizei a descrição para postar:\n\n' + montar(d, robo.act.store.config, L) + PERGUNTA;
}
const ehDescricao = (orig, s) => /\b(post\w*|publica\w*|divulg\w+|legenda|organiz\w+|arrum\w+|anuncio|anuncia\w*)\b/.test(s) && s.replace(/\b(post\w*|publica\w*|divulg\w+|legenda|organiz\w+|arrum\w+|anuncio|anuncia\w*)\b/g, '').trim().length >= 60;
module.exports = { tratar, comecar, ehDescricao };
