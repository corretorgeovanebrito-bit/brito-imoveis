'use strict';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { start } = require('../core/server');
const DDG = (it) => '<html><body>' + it.map((i) => `<div class="result"><a class="result__a" href="${i.url}">${i.t}</a><a class="result__snippet">${i.r}</a></div>`).join('') + '</body></html>';
(async () => {
  let buscaOff = false; const chamadas = []; const prompts = [];
  const fetchImpl = async (u, o) => { u = String(u);
    if (/duckduckgo|bing|google\.com\/search/.test(u)) { if (buscaOff) throw new Error('sem rede'); chamadas.push(u); return { ok: true, status: 200, text: async () => DDG([{ url: 'https://www.gov.br/saude/guia-alimentar', t: 'Guia alimentar para a população brasileira', r: 'Prefira alimentos in natura, reduza ultraprocessados e faça as refeições com calma.' }, { url: 'https://exemplo.com/mercado-imobiliario-2026', t: 'Mercado imobiliário 2026: tendências', r: 'Juros altos desaceleram financiamentos; imóveis rurais seguem valorizados.' }]) }; }
    if (/generativelanguage\.googleapis\.com/.test(u)) { const b = JSON.parse(o.body); prompts.push(b.messages[0].content); assert.ok(/Bearer CHAVE-TESTE/.test(o.headers.authorization)); const pr = b.messages[0].content; if (/Responda SOMENTE JSON/.test(pr)) { const ja = /Resultados das consultas já feitas/.test(pr); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(ja ? { resposta: 'Análise: juros altos desaceleram o financiamento; rural segue firme. Fontes consultadas pela ferramenta.', consultas: [], propostas: [] } : /tendências/.test(pr) ? { resposta: '', consultas: [{ ferramenta: 'pesquisar_mercado', args: { consulta: 'tendências mercado imobiliário brasileiro' } }], propostas: [] } : { resposta: 'Resposta operacional de teste.', consultas: [], propostas: [] }) } }], usage: {} }) }; } const ctx = /Pessoa: E como/.test(pr); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: ctx ? 'Para colocar em prática: comece planejando as compras da semana.' : 'Resposta da IA de teste.' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }) }; }
    throw new Error('rede indisponível: ' + u); };
  const s = await start({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'gbi-ia-')), port: 48730, fetchImpl });
  const call = async (m, p, b) => { const r = await fetch('http://127.0.0.1:' + s.port + p, { method: m, headers: { 'x-bm-token': s.store.token, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const ask = async (mensagem, chatId = '') => (await call('POST', '/api/assistente', { mensagem, chatId })).j;
  // SEM IA: pesquisa de verdade, sem beco sem saída
  assert.ok(!s.act.temIA());
  const t1 = await ask('Gostaria que você me desse uma dica sobre como ter uma alimentação melhor.'); assert.ok(!/preciso da IA conectada/.test(t1.resposta), t1.resposta); assert.ok(/Guia alimentar/.test(t1.resposta) && /https:\/\/www\.gov\.br/.test(t1.resposta), 'mostra fontes reais'); assert.ok(/não interpreto|não é análise minha|sem IA/i.test(t1.resposta), 'avisa que não é IA'); assert.ok(chamadas.length >= 1, 'pesquisou de fato');
  buscaOff = true; const t2 = await ask('Explique como funciona a inteligência artificial'); assert.ok(/Não consegui pesquisar/.test(t2.resposta) && /Não vou inventar/.test(t2.resposta), 'não finge consulta: ' + t2.resposta); buscaOff = false;
  // consulta interna continua na base (sem IA)
  await call('POST', '/api/registros', { nome: 'Carlos Fazendeiro', tipo: 'quer_comprar', imovel: 'fazenda', cidade: 'Guaxupé MG' }); const t3 = await ask('Quais compradores de fazendas estão cadastrados no meu sistema?'); assert.ok(/Carlos Fazendeiro/.test(t3.resposta), 'consulta interna: ' + t3.resposta);
  // COM IA (Gemini, camada gratuita) via chat/completions
  await call('POST', '/api/config', { ai: { provider: 'gemini', geminiKey: 'CHAVE-TESTE', geminiModel: 'gemini-2.0-flash' } }); assert.ok(s.act.temIA(), 'Gemini reconhecido como IA conectada'); const cfg = (await call('GET', '/api/config')).j; assert.ok(!JSON.stringify(cfg).includes('CHAVE-TESTE'), 'chave não vai para o navegador');
  const c1 = await ask('Como posso ter uma alimentação mais saudável?'); assert.strictEqual(c1.resposta, 'Resposta da IA de teste.'); assert.ok(c1.chatId); assert.ok(!/IA conectada/.test(c1.resposta));
  const c2 = await ask('E como posso colocar isso em prática?', c1.chatId); assert.ok(/colocar em prática|planejando/.test(c2.resposta), 'contexto'); assert.ok(/alimentação mais saudável/.test(prompts[prompts.length - 1]) && /Resposta da IA de teste/.test(prompts[prompts.length - 1]), 'a conversa anterior foi enviada ao modelo');
  const n0 = chamadas.length; const tr = await ask('Quais são as tendências atuais do mercado imobiliário brasileiro?'); assert.ok(chamadas.length > n0, 'pergunta atual dispara pesquisa de verdade'); assert.ok(/Análise:/.test(tr.resposta), 'o modelo recebeu os resultados e respondeu: ' + tr.resposta);
  const n1 = chamadas.length; await ask('Explique como funciona a inteligência artificial'); assert.strictEqual(chamadas.length, n1, 'conhecimento geral não pesquisa à toa');
  // consulta interna com IA também usa a base
  const c5 = await ask('Quais compradores de fazendas estão cadastrados no meu sistema?'); assert.ok(typeof c5.resposta === 'string' && c5.resposta.length > 0 && !/IA conectada/.test(c5.resposta));
  console.log('IA GERAL: TODOS OS TESTES PASSARAM'); process.exit(0);
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
