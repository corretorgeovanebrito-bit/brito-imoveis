'use strict';
// Conversa geral SEM modelo de IA conectado: o programa pesquisa na internet de verdade e mostra o que as fontes dizem.
// Não finge raciocinar: avisa que isso é pesquisa, não uma IA pensando, e orienta a conectar uma IA gratuita.
const W = require('./web'); const L = require('./logic');
const PRECISA_ATUAL = /\b(atual|atuais|hoje|agora|recente|recentes|ultim[oa]s?|tendencias?|noticias?|preco|precos|valor|valores|cotacao|lei|leis|legislacao|regulament\w+|mercado|202\d|este ano|esse ano)\b/;
const SAUDACAO = /^(oi|ola|bom dia|boa tarde|boa noite|e ai|tudo bem|opa|hey|hello)\b[\s!?.,]*(tudo bem)?[\s!?.,]*$/;
function consulta(msg) { // limpa o jeito de falar por áudio ("né", "aí", "eu gostaria que você me desse uma dica sobre...") para sobrar só o assunto
  const P = '(?<![\\p{L}])', Q = '(?![\\p{L}])'; let t = ' ' + String(msg || '') + ' ';
  t = t.replace(new RegExp(P + '(né|ne|então|entao|aí|ai|tipo|assim|ó|olha|sabe|cara|bom|ah|hm+|eh+|uhm+|tá|ta|vamos lá)' + Q + '[,.]?', 'giu'), ' ');
  t = t.replace(new RegExp('^\\s*' + '(eu\\s+)?(gostaria|queria|quero|preciso|precisava|estou querendo|tô querendo|to querendo)\\s+(de\\s+)?(que\\s+(você|voce|vc|tu)\\s+)?(me\\s+)?(desse|dê|de|dar|ajude|ajudasse|ajudar|explique|explicasse|explicar|fale|falasse|falar|conte|contasse|mostre|mostrasse|indique|sugira|sugerir|saber|entender|pesquisar|pesquise)?\\s*(uma?\\s+)?(dicas?|ideias?|sugestão|sugestões|informações|informação|ajuda)?\\s*(a respeito d[eao]s?|sobre|de|do|da|para)?\\s+', 'iu'), '');
  t = t.replace(/^\s*(por favor|poderia|pode|me d[êe]|me ajud[ae]|me explique|explique|qual seria)\s+/iu, '').replace(/\s+/g, ' ').replace(/[?!.,\s]+$/, '').trim();
  return t.slice(0, 160); }
async function pesquisar(act, msg, max = 5) { const r = await W.buscar(act.fetch, consulta(msg) || msg, max, act.navegador, 1); return r.slice(0, max); }
// contexto para provedores sem busca embutida (Gemini/Groq): só quando a pergunta depende de informação atual
async function contexto(act, msg) {
  if (!act.perm('pesquisaWeb') || !PRECISA_ATUAL.test(L.norm(msg))) return { texto: '', fontes: [], falhou: false };
  try { const r = await pesquisar(act, msg, 6); act.fontes.registrar('web', { ok: true, encontrados: r.length }); return { texto: r.length ? 'Resultados de pesquisa na internet (use-os, compare, diga se divergem e cite os links; não invente fontes):\n' + r.map((x, i) => `[${i + 1}] ${x.titulo} — ${x.url}\n${(x.resumo || '').slice(0, 300)}`).join('\n') + '\n' : '', fontes: r, falhou: false }; }
  catch (e) { act.fontes.registrar('web', { ok: false, erro: e.message }); return { texto: '', fontes: [], falhou: true }; }
}
async function responder(act, msg) {
  const n = L.norm(msg); const acoes = [{ texto: '🔑 Conectar uma IA grátis', tab: 'cfg' }];
  const guia = '\n\n💡 Para eu conversar de verdade (raciocinar, criar ideias, analisar e lembrar do contexto) é preciso um modelo de IA. Dá para usar uma chave GRÁTIS do Google Gemini ou do Groq: Configurações › Meus dados e chaves › "IA em uso". Eu não invento essa inteligência sem o modelo.';
  if (SAUDACAO.test(n.trim())) return { estado: 'concluida', resposta: 'Olá! Sou o Gbizinho. Sobre imóveis, clientes, agenda, finanças e contratos eu já ajudo agora. Para papo livre e raciocínio, conecte uma IA (grátis, é rápido).', acoes };
  if (!act.perm('pesquisaWeb')) return { estado: 'nao_concluida', resposta: 'A pesquisa na internet está desligada (Configurações › Permissões) e não há IA conectada, então não consigo responder isso agora.' + guia, acoes };
  let r = []; try { r = await pesquisar(act, msg, 5); act.fontes.registrar('web', { ok: true, encontrados: r.length }); } catch (e) { act.fontes.registrar('web', { ok: false, erro: e.message }); return { estado: 'nao_concluida', resposta: 'Não consegui pesquisar na internet agora (' + String(e.message).slice(0, 80) + '). Não vou inventar resposta.' + guia, acoes }; }
  if (!r.length) return { estado: 'nao_concluida', resposta: 'Pesquisei e não achei nada útil sobre isso.' + guia, acoes };
  const lista = r.map((x, i) => `${i + 1}. ${x.titulo}${x.resumo ? '\n   ' + String(x.resumo).replace(/\s+/g, ' ').slice(0, 220) : ''}\n   🔗 ${x.url}`).join('\n');
  return { estado: 'concluida', pesquisaSemIA: true, fontes: r.map((x) => ({ titulo: x.titulo, url: x.url })), resposta: '🔎 Olha o que eu encontrei! Pesquisei na internet sobre "' + consulta(msg) + '" e separei isto para você dar uma olhada. Sem IA conectada eu não interpreto nem dou opinião: abaixo está o que as fontes dizem (trechos), para você conferir.\n\n' + lista + '\n\n⚠️ Isto é resultado de pesquisa, não análise minha. Confirme nas fontes.' + guia, acoes };
}
module.exports = { responder, contexto, PRECISA_ATUAL, consulta };
