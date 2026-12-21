'use strict';
const { PREAMBULO, PREAMBULO_GERAL, FICHA, MENSAGEM } = require('./escopo');
// Camada de IA: o resto do programa só chama ask()/askJson(). Troque de IA em Configurações.
// Claude e OpenAI são chamados direto pela API, com a chave do próprio usuário.

class AI {
  constructor(store, fetchImpl) {
    this.store = store;
    this.fetch = fetchImpl || globalThis.fetch;
  }

  _cfg() { return this.store.config; }

  limiteAtingido() {
    const c = this._cfg();
    return c.limiteMensalUSD > 0 && this.store.usage().usd >= c.limiteMensalUSD;
  }

  _prices(provider) { return this._cfg().precos[provider] || { in: 0, out: 0, search: 0 }; }

  // opts: { search: bool, quick: bool, maxTokens: number }
  async ask(prompt, opts = {}) {
    if (opts.modo === 'geral') return this._ask(PREAMBULO_GERAL + prompt, opts);
    const out = await this._ask(PREAMBULO + prompt, opts);
    if (String(out).includes(FICHA)) { const e = new Error(MENSAGEM); e.escopo = true; throw e; }
    return out;
  }

  async _ask(prompt, opts = {}) {
    const cfg = this._cfg().ai;
    if (this.limiteAtingido()) {
      throw new Error(`Limite mensal de gasto com IA atingido (US$ ${this._cfg().limiteMensalUSD}). Aumente em Configurações para continuar.`);
    }
    const provider = cfg.provider;
    if (provider === 'claude') return this._claude(cfg, prompt, opts);
    if (provider === 'openai') return this._compat('openai', 'https://api.openai.com/v1', cfg.openaiKey, cfg.openaiModel, cfg.openaiQuickModel, prompt, opts);
    // Muse (Meta Model API) fala o mesmo formato da OpenAI, em outro endereço.
    if (provider === 'meta') return this._compat('meta', 'https://api.meta.ai/v1', cfg.metaKey, cfg.metaModel, cfg.metaQuickModel, prompt, opts);
    if (provider === 'gemini') return this._chat('Gemini (Google)', 'https://generativelanguage.googleapis.com/v1beta/openai', provider, cfg.geminiKey, cfg.geminiModel, cfg.geminiQuickModel, prompt, opts);
    if (provider === 'groq') return this._chat('Groq', 'https://api.groq.com/openai/v1', provider, cfg.groqKey, cfg.groqModel, cfg.groqQuickModel, prompt, opts);
    throw new Error('IA não configurada.');
  }

  async _claude(cfg, prompt, opts) {
    if (!cfg.claudeKey) throw new Error('Cole a chave da API da Anthropic em Configurações.');
    const body = {
      model: (opts.quick && cfg.claudeQuickModel) || cfg.claudeModel,
      max_tokens: opts.maxTokens || 4096,
      messages: [{ role: 'user', content: opts.images && opts.images.length
        ? [...opts.images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mediaType, data: im.data } })), { type: 'text', text: prompt }]
        : prompt }],
    };
    if (opts.search) body.tools = [{ type: cfg.claudeSearchTool, name: 'web_search', max_uses: opts.maxSearches || 5 }];
    const res = await this.fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.claudeKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error('Claude: ' + ((j.error && j.error.message) || res.status));
    const text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    const u = j.usage || {};
    const searches = (u.server_tool_use && u.server_tool_use.web_search_requests) || 0;
    this._count('claude', u.input_tokens || 0, u.output_tokens || 0, searches);
    return text;
  }

  // Provedores no formato "chat/completions" (Gemini e Groq têm camada gratuita). Sem ferramenta de busca própria: a pesquisa é feita pelo Gbizinho e entregue no texto.
  async _chat(nome, base, provider, key, modelMain, modelQuick, prompt, opts) {
    if (!key) throw new Error(`Cole a chave da API do ${nome} em Configurações.`);
    const model = (opts.quick && modelQuick) || modelMain; if (!model) throw new Error(`Informe o nome do modelo do ${nome} em Configurações.`);
    const content = opts.images && opts.images.length ? [{ type: 'text', text: prompt }, ...opts.images.map((im) => ({ type: 'image_url', image_url: { url: `data:${im.mediaType};base64,${im.data}` } }))] : prompt;
    let res, j, err; const espera = this.esperaRetry == null ? 2500 : this.esperaRetry;
    for (let t = 0; t < 4; t++) { // alta demanda (503) ou limite momentâneo (429): tenta de novo antes de desistir
      res = await this.fetch(base + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify({ model, messages: [{ role: 'user', content }], max_tokens: opts.maxTokens || 2000 }) });
      j = await res.json().catch(() => ({})); err = Array.isArray(j) ? j[0] : j;
      if (res.ok || ![429, 500, 502, 503, 504].includes(res.status) || t === 3) break; await new Promise((ok) => setTimeout(ok, espera * (t + 1)));
    }
    if (!res.ok) throw new Error(`${nome}: ` + ((err && err.error && err.error.message) || res.status) + (res.status === 404 ? ' (confira o nome do modelo em Configurações)' : '') + (res.status === 503 || res.status === 429 ? ' — o serviço está cheio agora; tente de novo em alguns minutos (não é problema da sua chave)' : ''));
    const text = (((j.choices || [])[0] || {}).message || {}).content || ''; const u = j.usage || {}; this._count(provider, u.prompt_tokens || 0, u.completion_tokens || 0, 0); return String(text);
  }

  async _compat(provider, base, key, modelMain, modelQuick, prompt, opts) {
    const nome = provider === 'meta' ? 'Muse (Meta)' : 'OpenAI';
    if (!key) throw new Error(`Cole a chave da API do ${nome} em Configurações.`);
    const model = (opts.quick && modelQuick) || modelMain;
    if (!model) throw new Error(`Informe o nome do modelo do ${nome} em Configurações.`);
    const call = async (withSearch) => {
      const body = { model, input: opts.images && opts.images.length
        ? [{ role: 'user', content: [{ type: 'input_text', text: prompt }, ...opts.images.map((im) => ({ type: 'input_image', image_url: `data:${im.mediaType};base64,${im.data}` }))] }]
        : prompt };
      if (withSearch) body.tools = [{ type: 'web_search' }];
      const res = await this.fetch(base + '/responses', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
        body: JSON.stringify(body),
      });
      const j = await res.json().catch(() => ({}));
      return { res, j };
    };
    let { res, j } = await call(!!opts.search);
    // A busca da Muse pode usar outro formato: se recusar a ferramenta, tenta sem ela (e avisa).
    if (!res.ok && opts.search && provider === 'meta') {
      const again = await call(false);
      if (again.res.ok) { res = again.res; j = again.j; this.aviso = 'A Muse não aceitou a busca na web neste formato; a resposta veio sem busca.'; }
    }
    if (!res.ok) throw new Error(`${nome}: ` + ((j.error && j.error.message) || res.status));
    let text = j.output_text || '';
    if (!text) {
      for (const o of j.output || []) for (const c of o.content || []) if (c.type === 'output_text' || c.text) text += (c.text || '') + '\n';
    }
    const u = j.usage || {};
    const searches = (j.output || []).filter((o) => o.type === 'web_search_call').length;
    this._count(provider, u.input_tokens || 0, u.output_tokens || 0, searches);
    return text;
  }

  _count(provider, inTok, outTok, searches) {
    const p = this._prices(provider);
    const usd = (inTok * p.in + outTok * p.out) / 1e6 + searches * p.search;
    this.store.addUsage({ usd, calls: 1, searches, inTok, outTok });
  }

  // Pede JSON e extrai o primeiro objeto/array válido da resposta.
  async askJson(prompt, opts = {}) {
    const text = await this.ask(prompt, opts);
    return extractJson(text);
  }
}

function extractJson(text) {
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch !== '{' && ch !== '[') continue;
    const close = ch === '{' ? '}' : ']';
    let depth = 0, inStr = false, esc = false;
    for (let k = i; k < s.length; k++) {
      const c = s[k];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === ch) depth++;
      else if (c === close && --depth === 0) {
        try { return JSON.parse(s.slice(i, k + 1)); } catch (e) { break; }
      }
    }
  }
  return null;
}

module.exports = { AI, extractJson };
