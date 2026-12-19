'use strict';
// Conversa geral SEM modelo de IA conectado: o programa pesquisa na internet de verdade e mostra o que as fontes dizem.
// Não finge raciocinar: avisa que isso é pesquisa, não uma IA pensando, e orienta a conectar uma IA gratuita.
const W = require('./web'); const L = require('./logic');
const PRECISA_ATUAL = /\b(atual|atuais|hoje|agora|recente|recentes|ultim[oa]s?|tendencias?|noticias?|preco|precos|valor|valores|cotacao|lei|leis|legislacao|regulament\w+|mercado|202\d|este ano|esse ano)\b/;
const SAUDACAO = /^(oi|ola|bom dia|boa tarde|boa noite|e ai|tudo bem|opa|hey|hello)\b[\s!?.,]*(tudo bem)?[\s!?.,]*$/;
function consulta(msg) { return String(msg || '').replace(/^(gostaria que voc[eê]|por favor|poderia|pode|me d[êe]|me ajud[ae]|me explique|explique|como posso|qual seria)\s+/i, '').replace(/[?!]+$/, '').slice(0, 160); }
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
  return { estado: 'concluida', pesquisaSemIA: true, fontes: r.map((x) => ({ titulo: x.titulo, url: x.url })), resposta: '🔎 Pesquisei na internet sobre "' + consulta(msg) + '". Sem IA conectada eu não interpreto: abaixo está o que as fontes dizem (trechos), para você conferir.\n\n' + lista + '\n\n⚠️ Isto é resultado de pesquisa, não análise minha. Confirme nas fontes.' + guia, acoes };
}
module.exports = { responder, contexto, PRECISA_ATUAL };
