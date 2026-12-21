'use strict';
// Ponte online: o programa liga (conexão de SAÍDA) no site da Brito Imóveis e fica esperando pedidos da IA (Claude etc.).
// Protocolo: ver LEIA-ME / prompt do site. Sem dependências: WebSocket mínimo escrito aqui.
const fs = require('fs');
const path = require('path');
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');
const { URL } = require('url');

const SITE_PADRAO = 'https://www.britoimoveisminas.com.br';
const GRUPOS = { // o que a IA online pode fazer (cada grupo liga/desliga sozinho)
  consultar: { rotulo: 'Ver clientes, imóveis, agenda, avisos e caixa', obs: 'Só consulta, não muda nada.', tools: ['bm_listar', 'bm_cruzamentos', 'bm_avisos', 'bm_agenda', 'bm_imoveis', 'bm_caixa_fluxo'] },
  cadastrar: { rotulo: 'Cadastrar e mudar clientes, imóveis e parceiros', obs: 'Inclui mudar etapa e descartar.', tools: ['bm_cadastrar', 'bm_mudar_etapa', 'bm_parceiro', 'bm_descartar', 'bm_imovel_cadastrar'] },
  agenda: { rotulo: 'Criar compromissos na agenda', obs: '', tools: ['bm_agenda_criar'] },
  busca: { rotulo: 'Fazer busca e varredura de oportunidades', obs: 'Pesquisa em fontes públicas.', tools: ['bm_varredura'] },
  contratos: { rotulo: 'Gerar contratos e mensagens', obs: 'Mensagens só são preparadas; você é quem envia.', tools: ['bm_contrato', 'bm_mensagem'] },
  divulgar: { rotulo: 'Divulgar imóveis', obs: 'Publicar para o público sempre pede a sua permissão no programa.', tools: ['bm_divulgar'] },
  caixa: { rotulo: 'Lançar no caixa (finanças)', obs: '', tools: ['bm_caixa_lancar'] },
};
const LEITURA = GRUPOS.consultar.tools;
const ESPERAS = [2000, 5000, 10000, 30000];

// ---- WebSocket cliente mínimo (RFC 6455): texto, ping/pong, fechamento, fragmentação ----
class WS {
  constructor(url, headers, ev) {
    this.ev = ev; this.buf = Buffer.alloc(0); this.frag = null; this.fechado = false;
    const u = new URL(url); const seguro = u.protocol === 'wss:' || u.protocol === 'https:';
    const porta = Number(u.port) || (seguro ? 443 : 80); const chave = crypto.randomBytes(16).toString('base64');
    const onConectou = () => {
      const h = { Host: u.host, Upgrade: 'websocket', Connection: 'Upgrade', 'Sec-WebSocket-Key': chave, 'Sec-WebSocket-Version': '13', ...headers };
      this.sock.write('GET ' + (u.pathname || '/') + (u.search || '') + ' HTTP/1.1\r\n' + Object.entries(h).map(([k, v]) => k + ': ' + v).join('\r\n') + '\r\n\r\n');
    };
    this.sock = seguro ? tls.connect({ host: u.hostname, port: porta, servername: u.hostname }, onConectou) : net.connect({ host: u.hostname, port: porta }, onConectou);
    this.sock.setNoDelay(true); this.aperto = true; this.chave = chave;
    this.sock.on('data', (d) => { try { this._dados(d); } catch (e) { this._fim(1006, e.message); } });
    this.sock.on('error', (e) => this._fim(1006, e.message));
    this.sock.on('close', () => this._fim(1006, 'conexão encerrada'));
    this.sock.setTimeout(20000, () => { if (this.aperto) { this.sock.destroy(); this._fim(1006, 'o site não respondeu'); } });
  }
  _dados(d) {
    this.buf = Buffer.concat([this.buf, d]);
    if (this.aperto) {
      const i = this.buf.indexOf('\r\n\r\n'); if (i < 0) return;
      const cab = this.buf.slice(0, i).toString('latin1'); this.buf = this.buf.slice(i + 4);
      const st = /^HTTP\/1\.1 (\d+)/.exec(cab);
      const esperado = crypto.createHash('sha1').update(this.chave + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      if (!st || st[1] !== '101' || !new RegExp('sec-websocket-accept:\\s*' + esperado.replace(/[+/=]/g, '\\$&'), 'i').test(cab)) {
        const code = st ? Number(st[1]) : 0; this.sock.destroy(); return this._fim(code === 401 || code === 403 ? 4401 : 1006, 'o site recusou a conexão' + (code ? ' (' + code + ')' : ''));
      }
      this.aperto = false; this.sock.setTimeout(0); this.ev.open && this.ev.open();
    }
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1]; let len = b1 & 127, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = this.buf.readUInt32BE(6); off = 10; }
      const mascara = b1 & 128; if (mascara) off += 4;
      if (len > 8 * 1024 * 1024) throw new Error('mensagem grande demais');
      if (this.buf.length < off + len) return;
      let dados = Buffer.from(this.buf.slice(off, off + len));
      if (mascara) { const m = this.buf.slice(off - 4, off); for (let i = 0; i < dados.length; i++) dados[i] ^= m[i & 3]; }
      this.buf = this.buf.slice(off + len);
      const op = b0 & 15, fim = b0 & 128;
      if (op === 8) { const code = dados.length >= 2 ? dados.readUInt16BE(0) : 1005; try { this._quadro(8, dados.slice(0, 2)); } catch (e) { /* já fechou */ } this.sock.end(); return this._fim(code, dados.slice(2).toString()); }
      if (op === 9) { this._quadro(10, dados); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 2) this.frag = { op, partes: [dados] }; else if (op === 0 && this.frag) this.frag.partes.push(dados); else continue;
      if (fim) { const t = Buffer.concat(this.frag.partes); const op0 = this.frag.op; this.frag = null; if (op0 === 1) this.ev.message && this.ev.message(t.toString('utf8')); }
    }
  }
  _quadro(op, dados) {
    if (this.fechado || !this.sock.writable) return;
    const n = dados.length; const m = crypto.randomBytes(4);
    const cab = n < 126 ? Buffer.from([128 | op, 128 | n]) : n < 65536 ? Buffer.from([128 | op, 128 | 126, n >> 8, n & 255]) : (() => { const h = Buffer.alloc(10); h[0] = 128 | op; h[1] = 128 | 127; h.writeUInt32BE(n, 6); return h; })();
    const c = Buffer.from(dados); for (let i = 0; i < c.length; i++) c[i] ^= m[i & 3];
    this.sock.write(Buffer.concat([cab, m, c]));
  }
  enviar(obj) { this._quadro(1, Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj))); }
  fechar(code = 1000) { try { const b = Buffer.alloc(2); b.writeUInt16BE(code); this._quadro(8, b); this.sock.end(); } catch (e) { /* ok */ } setTimeout(() => this.sock.destroy(), 500).unref(); this._fim(code, 'fechado por aqui'); }
  _fim(code, motivo) { if (this.fechado) return; this.fechado = true; this.ev.close && this.ev.close(code, motivo); }
}

class Ponte {
  constructor({ dataDir, versao, tools }) {
    this.arq = path.join(dataDir, 'ponte.json'); this.versao = versao || ''; this.dataDir = dataDir;
    this.tools = tools; if (tools.setDir) tools.setDir(dataDir);
    this.cfg = { site: SITE_PADRAO, token: '', ativa: false, perm: { consultar: true } };
    try { this.cfg = { ...this.cfg, ...JSON.parse(fs.readFileSync(this.arq, 'utf8')) }; } catch (e) { /* primeira vez */ }
    if (this.cfg.site === 'https://britoimoveisminas.com.br') this.cfg.site = SITE_PADRAO; // endereço antigo (sem www)
    if (!this.cfg.perm || typeof this.cfg.perm !== 'object') this.cfg.perm = { consultar: true };
    if (this.cfg.alterar === true) { for (const g of Object.keys(GRUPOS)) this.cfg.perm[g] = true; delete this.cfg.alterar; } // versão 0.51.0 tinha uma chave só
    this.clientes = new Map();
    this.estado_ = 'desconectado'; this.erro = ''; this.chamadas = 0; this.ultima = ''; this.tentativa = 0; this.ws = null; this.timers = {};
    this.esperas = ESPERAS; this.tempoMax = 55000;
  }
  _salvar() { fs.writeFileSync(this.arq, JSON.stringify(this.cfg), { mode: 0o600 }); }
  _base() { return String(this.cfg.site || SITE_PADRAO).replace(/\/+$/, ''); }
  enderecoConector() { return this._base() + '/mcp'; }
  enderecoPonte() { return this._base().replace(/^http/i, 'ws') + '/bridge'; }
  estado() {
    return { site: this._base(), conector: this.enderecoConector(), ativa: !!this.cfg.ativa, permissoes: Object.fromEntries(Object.keys(GRUPOS).map((g) => [g, !!this.cfg.perm[g]])), grupos: Object.entries(GRUPOS).map(([id, g]) => ({ id, rotulo: g.rotulo, obs: g.obs })), ias: [...this.clientes.entries()].map(([nome, v]) => ({ nome, ...v })).sort((a, b) => (b.ultimo || '').localeCompare(a.ultimo || '')), tokenSalvo: !!this.cfg.token, estado: this.estado_, erro: this.erro, chamadas: this.chamadas, ultimaChamada: this.ultima };
  }
  config(b) {
    if (typeof b.site === 'string' && b.site.trim()) { if (!/^https?:\/\/[^\s]+$/i.test(b.site.trim())) throw new Error('O endereço do site precisa começar com https://'); this.cfg.site = b.site.trim(); }
    if (typeof b.token === 'string' && b.token.trim() && !b.token.startsWith('••••')) this.cfg.token = b.token.trim();
    if (b.permissoes && typeof b.permissoes === 'object') for (const g of Object.keys(GRUPOS)) if (typeof b.permissoes[g] === 'boolean') this.cfg.perm[g] = b.permissoes[g];
    if (typeof b.ativa === 'boolean') { if (b.ativa && !this.cfg.token) throw new Error('Cole primeiro o token que o site gerou para você.'); this.cfg.ativa = b.ativa; }
    this._salvar(); this.parar(); this.erro = '';
    if (this.cfg.ativa && this.cfg.token) this.conectar();
    return this.estado();
  }
  remover() { this.cfg.token = ''; this.cfg.ativa = false; this._salvar(); this.parar(); this.erro = ''; return this.estado(); }
  _ferramentas() { const ok = new Set(); for (const [g, d] of Object.entries(GRUPOS)) if (this.cfg.perm[g]) d.tools.forEach((n) => ok.add(n)); return this.tools.TOOLS.filter((t) => ok.has(t.name)); }
  conectar() {
    if (!this.cfg.ativa || !this.cfg.token || this.ws) return;
    this.estado_ = 'conectando'; let ws;
    try {
      ws = new WS(this.enderecoPonte(), { Authorization: 'Bearer ' + this.cfg.token }, {
        open: () => { ws.enviar({ type: 'hello', app: 'gbi-imob', versao: this.versao, tools: this._ferramentas().map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) }); },
        message: (t) => this._msg(ws, t),
        close: (code, motivo) => this._caiu(ws, code, motivo),
      });
    } catch (e) { this.estado_ = 'erro'; this.erro = 'Endereço do site inválido.'; return; }
    this.ws = ws;
  }
  _msg(ws, t) {
    let m; try { m = JSON.parse(t); } catch (e) { return; }
    if (m.type === 'ready') { this.estado_ = 'conectado'; this.erro = ''; this.tentativa = 0; clearInterval(this.timers.ping); this.timers.ping = setInterval(() => { try { ws.enviar({ type: 'ping' }); } catch (e) { /* cai e reconecta */ } }, 25000); this.timers.ping.unref && this.timers.ping.unref(); }
    else if (m.type === 'call') this._chamar(ws, m);
    else if (m.type === 'clientes' && Array.isArray(m.lista)) { for (const c of m.lista.slice(0, 20)) this._viuCliente(c && (c.nome || c.name), false, c && c.desde); }
    else if (m.type === 'error') { this.erro = String(m.message || m.code || 'erro do site').slice(0, 200); }
  }
  _viuCliente(nome, chamada, desde) {
    nome = String(nome || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 40); if (!nome) return;
    const v = this.clientes.get(nome) || { desde: desde || new Date().toISOString(), chamadas: 0, ultimo: '' };
    if (chamada) { v.chamadas++; v.ultimo = new Date().toISOString(); } this.clientes.set(nome, v);
  }
  async _chamar(ws, m) {
    const id = m.id; const resp = (o) => { try { ws.enviar({ type: 'result', id, ...o }); } catch (e) { /* conexão caiu */ } };
    const t = this._ferramentas().find((x) => x.name === m.tool);
    if (!t) { const existe = this.tools.TOOLS.some((x) => x.name === m.tool); return resp({ ok: false, error: existe ? 'Esta ação está desligada para a IA online. Ligue em Conexões com IA, no GBI IMOB.' : 'Ferramenta desconhecida.' }); }
    this.chamadas++; this.ultima = new Date().toISOString(); this._viuCliente(m.cliente, true);
    try {
      const r = await Promise.race([t.run(m.args && typeof m.args === 'object' ? m.args : {}), new Promise((_, no) => setTimeout(() => no(new Error('O programa demorou para responder.')), this.tempoMax))]);
      resp({ ok: true, content: [{ type: 'text', text: JSON.stringify(r, null, 1) }] });
    } catch (e) { resp({ ok: false, error: String(e.message || e).slice(0, 500) }); }
  }
  _caiu(ws, code, motivo) {
    if (this.ws !== ws) return; this.ws = null; clearInterval(this.timers.ping);
    if (code === 4401) { this.estado_ = 'erro'; this.erro = 'O site não aceitou o token (inválido ou revogado). Gere outro token no painel do site.'; return; }
    if (code === 4409) { this.estado_ = 'erro'; this.erro = 'Outro computador conectou com esta mesma conta e derrubou este.'; this.cfg.ativa = false; this._salvar(); return; }
    if (!this.cfg.ativa) { this.estado_ = 'desconectado'; return; }
    this.estado_ = 'conectando'; this.erro = 'Sem conexão com o site (' + (motivo || code) + '). Tentando de novo…';
    const espera = this.esperas[Math.min(this.tentativa++, this.esperas.length - 1)];
    this.timers.re = setTimeout(() => this.conectar(), espera); this.timers.re.unref && this.timers.re.unref();
  }
  parar() {
    clearTimeout(this.timers.re); clearInterval(this.timers.ping);
    const ws = this.ws; this.ws = null; if (ws) { try { ws.fechar(1000); } catch (e) { /* ok */ } }
    this.estado_ = 'desconectado'; this.tentativa = 0;
  }
  iniciar() { if (this.cfg.ativa && this.cfg.token) this.conectar(); }
}

module.exports = { Ponte, WS, LEITURA, GRUPOS, SITE_PADRAO };
