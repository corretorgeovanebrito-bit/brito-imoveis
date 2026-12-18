'use strict';
// Contrato assistido do robozinho: escolhe o modelo, puxa os dados que o programa já tem
// (imóvel, dono, cliente), pergunta o que falta UM dado por vez e entrega o contrato preenchido.
const C = require('./contratos');
const { Imoveis } = require('./imoveis');
const n = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const MODELOS = [ // palavras -> id do modelo (as mais específicas primeiro)
  ['distrato de locacao|distrato do aluguel|distrato de aluguel', 'distrato_locacao'], ['distrato', 'distrato_compra'],
  ['recibo de sinal|arras|sinal', 'recibo_sinal'], ['recibo de aluguel', 'recibo_aluguel'], ['recibo de comissao', 'recibo_comissao'],
  ['aditivo', 'aditivo_locacao'], ['temporada', 'locacao_temporada'], ['nao residencial|comercial', 'locacao_nres'],
  ['administracao', 'adm_locacao'], ['exclusividade|exclusiva', 'exclusividade'], ['autorizacao', 'autorizacao'],
  ['avaliacao', 'avaliacao'], ['proposta', 'proposta_compra'], ['vistoria', 'vistoria'], ['parceria', 'parceria_corretores'],
  ['arrendamento', 'arrendamento_rural'], ['comodato', 'comodato'], ['permuta', 'permuta'], ['cessao', 'cessao_direitos'],
  ['ficha de visita', 'ficha_visita'], ['locacao|aluguel|alugar', 'locacao_res'], ['compra e venda|promessa|venda|compra', 'compra_venda'],
];
const INTENCAO = /\b(contrato|distrato|aditivo|arrendamento|comodato|permuta|autorizacao de venda|proposta de compra|ficha de visita|termo de vistoria)\b/;
const PEDIDO = /\b(fazer|faz|gera\w*|mont\w+|cri\w+|prepar\w+|preench\w+|preciso|quero|novo|nova|redig\w+|elabor\w+)\b/;
const OPCIONAL = /^(t1|t2)_|^emp_/; // testemunhas e dados da empresa não travam a conversa

const ehContrato = (txt) => { const s = n(txt); return INTENCAO.test(s) && PEDIDO.test(s); };
function modeloDe(s) { for (const [ks, id] of MODELOS) if (ks.split('|').some((k) => s.includes(k))) return id; return ''; }
const prefixos = (id) => [...new Set(C.MODELOS[id].campos.filter((k) => /_nome$/.test(k) && !/^(t1|t2|fia)_/.test(k)).map((k) => k.replace('_nome', '')))];
const tem = (id, k) => C.MODELOS[id].campos.includes(k);
const brl = (v) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function achar(act, s) {
  const imv = new Imoveis(act.store, act.store.dir).list();
  const pal = (x) => n(x).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !['dos', 'das', 'sitio', 'casa', 'fazenda', 'terreno', 'imovel', 'com', 'para', 'sao', 'chacara', 'apartamento'].includes(w));
  const palavras = new Set(s.split(/[^a-z0-9]+/).filter((w) => w.length >= 3));
  const pontua = (txt) => pal(txt).filter((w) => palavras.has(w)).length;
  let imovel = null, mi = 0;
  for (const i of imv) { const p = pontua((i.proprietario || {}).nome) * 3 + pontua(i.titulo) + pontua(i.cidade); if (p > mi) { mi = p; imovel = i; } }
  const pessoas = (act.store.records || []).filter((r) => !r.descartado).map((r) => ({ r, p: pontua(r.nome) })).filter((x) => x.p > 0).sort((a, b) => b.p - a.p).map((x) => x.r);
  return { imovel, pessoas };
}

function iniciar(act, orig, s, precoDe) {
  const id = modeloDe(s);
  if (!id) return { pergunta: 'Qual contrato você quer fazer? Escreva, por exemplo: "contrato de compra e venda", "locação", "autorização de venda", "recibo de sinal", "permuta", "arrendamento rural" ou "comodato".' };
  const { imovel, pessoas } = achar(act, s);
  const dados = {}; const usou = [];
  const pre = prefixos(id), [ladoDono, ladoOutro] = [pre[0], pre[1]];
  const put = (k, v) => { if (v != null && String(v).trim() !== '' && tem(id, k) && !dados[k]) dados[k] = String(v).trim(); };
  if (imovel) {
    usou.push('do imóvel "' + imovel.titulo + '"');
    const d = imovel.proprietario || {};
    put(ladoDono + '_nome', d.nome); put(ladoDono + '_telefone', d.telefone); put(ladoDono + '_email', d.email);
    put('imovel_desc', [imovel.titulo, imovel.area ? imovel.area + ' ' + ({ m2: 'm²', alqueire: 'alqueires', hectare: 'ha' }[imovel.areaUnidade] || '') : '', imovel.descricao].filter(Boolean).join(', ').slice(0, 400));
    put('imovel_end', [imovel.endereco, imovel.bairro, imovel.cidade].filter(Boolean).join(', '));
    put('imovel_matricula', imovel.matricula);
    if (imovel.comissaoPct != null) put('comissao', String(imovel.comissaoPct));
    if (imovel.preco != null) put(tem(id, 'aluguel') && !tem(id, 'valor') ? 'aluguel' : 'valor', brl(imovel.preco));
  }
  const pa = pessoas.find((p) => !imovel || n((imovel.proprietario || {}).nome) !== n(p.nome)) || (!ladoOutro ? pessoas[0] : null);
  const alvo = ladoOutro || ladoDono;
  if (pa) { usou.push('do cadastro de ' + pa.nome); put(alvo + '_nome', pa.nome); put(alvo + '_telefone', pa.contato); }
  const v = precoDe ? precoDe(orig) : null; if (v) { const k = tem(id, 'valor') ? 'valor' : tem(id, 'aluguel') ? 'aluguel' : ''; if (k) dados[k] = brl(v); }
  const cpfs = orig.match(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g) || []; if (cpfs[0] && alvo) put(alvo + '_cpf', cpfs[0]);
  return { rasc: { id, dados, pula: new Set(), atual: null, total: 0 }, usou };
}

function faltas(act, rasc) {
  const c = C.montar(rasc.id, rasc.dados, act.store.config);
  return c.faltando.filter((f) => !OPCIONAL.test(f.k) && !rasc.pula.has(f.k));
}
function perguntar(act, rasc) {
  const f = faltas(act, rasc);
  if (!f.length) return null;
  if (!rasc.total) rasc.total = f.length;
  rasc.atual = f[0].k;
  const feitos = Math.max(0, rasc.total - f.length);
  return 'Falta: ' + f[0].rotulo + '.\nQual é? (' + (feitos + 1) + ' de ' + Math.max(rasc.total, feitos + 1) + ')\nDigite "pular" se não souber agora, ou "gerar assim mesmo" para ver o contrato com lacunas.';
}
function normaliza(k, txt) {
  const t = String(txt).trim();
  if (/cpf$/.test(k)) { const d = t.replace(/\D/g, ''); if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4'); }
  if (C.CAMPOS[k] && C.CAMPOS[k].tipo === 'moeda') { const v = C.numero(t.replace(/mil\b/i, '000')); if (Number.isFinite(v)) return brl(/mil\b/i.test(t) && v < 1000 ? v * 1000 : v); }
  return t;
}
function entregar(act, rasc, out) {
  const c = C.montar(rasc.id, rasc.dados, act.store.config);
  const sobra = c.faltando.filter((f) => !/^emp_/.test(f.k));
  out.acoes.push({ texto: 'Ver o contrato pronto', tab: 'ctr', auto: true, contrato: { modelo: rasc.id, dados: rasc.dados } });
  act._ctr = null;
  return 'Pronto! Preenchi o "' + c.titulo + '" e abri na tela Contratos.' + (sobra.length ? '\nFicaram ' + sobra.length + ' dados em branco (aparecem em amarelo): ' + sobra.slice(0, 6).map((f) => f.rotulo).join('; ') + (sobra.length > 6 ? '…' : '') + '.' : '\nTodos os dados foram preenchidos.') + '\nLeia com calma antes de assinar. Modelos de contrato devem ser revisados uma vez por um advogado.';
}

// Devolve texto de resposta ou null (quando a mensagem não é do fluxo de contrato).
function tratar(act, orig, s, out, precoDe) {
  const r = act._ctr;
  if (r) {
    if (/^(cancela\w*|parar|deixa pra la|esquece|desisti\w*)\b/.test(s)) { act._ctr = null; return 'Certo, cancelei o contrato.'; }
    if (/^(gera|gerar|pode gerar|mostra|mostrar|finaliza|finalizar)\b/.test(s)) return entregar(act, r, out);
    const comando = s.length > 90 || /^(marca|cadastra|pesquisa|procura|quanto|quais|abre|como|onde|lista|resumo|mensagem|publica)\b/.test(s);
    if (comando && !ehContrato(orig)) return null; // outro assunto: o rascunho fica guardado
    if (ehContrato(orig)) { act._ctr = null; return undefined; } // pedido de outro contrato: recomeça
    if (/^(pular|pula|nao sei|depois|deixa em branco)\b/.test(s)) r.pula.add(r.atual);
    else r.dados[r.atual] = normaliza(r.atual, orig);
    const p = perguntar(act, r);
    return p ? 'Anotado.\n' + p : entregar(act, r, out);
  }
  return undefined;
}
function comecar(act, orig, s, out, precoDe) {
  const x = iniciar(act, orig, s, precoDe);
  if (!x.rasc) return x.pergunta;
  act._ctr = x.rasc;
  const m = C.MODELOS[x.rasc.id];
  const base = 'Vou preparar: ' + m.titulo + '.' + (x.usou.length ? '\nJá puxei os dados ' + x.usou.join(' e ') + '.' : '\nNão achei o imóvel nem o cliente pelo nome; vou perguntar os dados.');
  const p = perguntar(act, x.rasc);
  return p ? base + '\n\n' + p : entregar(act, x.rasc, out);
}
function retomar(act, out) { if (!act._ctr) return 'Não tem nenhum contrato em andamento.'; return 'Vamos continuar o contrato.\n' + (perguntar(act, act._ctr) || entregar(act, act._ctr, out)); }
module.exports = { ehContrato, tratar, comecar, retomar };
