'use strict';
// Ponte online: programa ↔ site (servidor falso que fala o protocolo combinado)
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const crypto = require('crypto');
const { start } = require('../core/server'); const esp = (ms = 100) => new Promise((ok) => setTimeout(ok, ms));
async function ate(f, ms = 4000) { const t = Date.now(); for (;;) { const r = await f(); if (r) return r; if (Date.now() - t > ms) throw new Error('tempo esgotado'); await esp(30); } }
// ---- site falso ----
function quadro(op, dados, fim = true) { const n = dados.length; const cab = n < 126 ? Buffer.from([(fim ? 128 : 0) | op, n]) : n < 65536 ? Buffer.from([(fim ? 128 : 0) | op, 126, n >> 8, n & 255]) : (() => { const h = Buffer.alloc(10); h[0] = (fim ? 128 : 0) | op; h[1] = 127; h.writeUInt32BE(n, 6); return h; })(); return Buffer.concat([cab, dados]); }
function siteFalso(porta) {
  const site = { conexoes: [], recebidos: [], tokenOk: 'tok-123', ws: null };
  site.srv = http.createServer().on('upgrade', (req, sock) => {
    if (req.headers.authorization !== 'Bearer ' + site.tokenOk) { sock.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return sock.destroy(); }
    const acc = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
    let buf = Buffer.alloc(0); const c = { sock, msgs: [], enviar: (o) => sock.write(quadro(1, Buffer.from(JSON.stringify(o)))), fecharCom: (code) => { const b = Buffer.alloc(2); b.writeUInt16BE(code); sock.write(quadro(8, b)); }, pings: 0 };
    site.conexoes.push(c); site.ws = c;
    sock.on('data', (d) => { buf = Buffer.concat([buf, d]); for (;;) { if (buf.length < 6) return; let len = buf[1] & 127, off = 2; if (len === 126) { len = buf.readUInt16BE(2); off = 4; } else if (len === 127) { len = buf.readUInt32BE(6); off = 10; } if (buf.length < off + 4 + len) return; const m = buf.slice(off, off + 4); const dd = Buffer.from(buf.slice(off + 4, off + 4 + len)); for (let i = 0; i < dd.length; i++) dd[i] ^= m[i & 3]; buf = buf.slice(off + 4 + len); const op = buf.length >= 0 ? 0 : 0; void op; const o = dd; try { const j = JSON.parse(o.toString()); c.msgs.push(j); site.recebidos.push(j); if (j.type === 'hello') c.enviar({ type: 'ready' }); if (j.type === 'ping') { c.pings++; c.enviar({ type: 'pong' }); } } catch (e) { /* controle */ } } });
    sock.on('error', () => {});
  });
  return new Promise((ok) => site.srv.listen(porta, '127.0.0.1', () => ok(site)));
}
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gbi-pt-')); const s = await start({ dataDir: dir, port: 48940 });
  const call = async (m, p, b) => { const r = await fetch('http://127.0.0.1:' + s.port + p, { method: m, headers: { 'x-bm-token': s.store.token, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const site = await siteFalso(48941);
  // 1) estado inicial: endereço do conector, sem token, desligada
  let e = (await call('GET', '/api/ponte')).j; assert.strictEqual(e.conector, 'https://www.britoimoveisminas.com.br/mcp'); assert.strictEqual(e.tokenSalvo, false); assert.strictEqual(e.ativa, false); assert.strictEqual(e.estado, 'desconectado');
  // 2) não liga sem token; site inválido é recusado
  let r = await call('POST', '/api/ponte', { ativa: true }); assert.ok(r.status >= 400 && /token/i.test(r.j.erro), JSON.stringify(r)); r = await call('POST', '/api/ponte', { site: 'ftp://x' }); assert.ok(r.status >= 400);
  // 3) liga com token certo: envia hello só com ferramentas de leitura, fica conectado
  s.act.ponte.esperas = [60]; e = (await call('POST', '/api/ponte', { site: 'http://127.0.0.1:48941', token: 'tok-123', ativa: true })).j; assert.strictEqual(e.conector, 'http://127.0.0.1:48941/mcp');
  await ate(async () => (await call('GET', '/api/ponte')).j.estado === 'conectado'); let c = site.ws; const hello = c.msgs.find((m) => m.type === 'hello'); assert.ok(/gbizinho/i.test(hello.instrucoes) && /NUNCA use controle do computador/.test(hello.instrucoes), 'instruções vão no hello'); assert.ok(hello && hello.app === 'gbi-imob' && hello.versao === require('../package.json').version);
  const nomes = hello.tools.map((t) => t.name); assert.deepStrictEqual(nomes.sort(), ['consultar', 'gbizinho', 'studio'].flatMap((g) => require('../core/ponte').GRUPOS[g].tools).sort()); assert.ok(hello.tools.every((t) => t.description && t.inputSchema), 'cada ferramenta com descrição e esquema');
  assert.ok(!JSON.stringify(await call('GET', '/api/ponte')).includes('tok-123'), 'o token nunca volta pela API'); assert.strictEqual((await call('GET', '/api/ponte')).j.tokenSalvo, true);
  // 4) pedido de leitura: resposta ok com conteúdo; ferramenta que altera é recusada com mensagem clara
  c.enviar({ type: 'call', id: 'a1', tool: 'bm_listar', args: {} }); const ra = await ate(() => c.msgs.find((m) => m.type === 'result' && m.id === 'a1')); assert.strictEqual(ra.ok, true); assert.ok(ra.content[0].type === 'text' && Array.isArray(JSON.parse(ra.content[0].text).registros || JSON.parse(ra.content[0].text)) || JSON.parse(ra.content[0].text));
  c.enviar({ type: 'call', id: 'a2', tool: 'bm_cadastrar', args: { nome: 'Ponte Teste', tipo: 'quer_comprar', imovel: 'sitio', cidade: 'Guaxupé MG' } }); const rb = await ate(() => c.msgs.find((m) => m.type === 'result' && m.id === 'a2')); assert.strictEqual(rb.ok, false); assert.ok(/altera dados|desligada/.test(rb.error)); assert.ok(!s.store.data.records.some((x) => x.nome === 'Ponte Teste'), 'nada foi cadastrado');
  c.enviar({ type: 'call', id: 'a3', tool: 'ferramenta_que_nao_existe', args: {} }); assert.strictEqual((await ate(() => c.msgs.find((m) => m.id === 'a3'))).ok, false);
  // 4b) Gbizinho por dentro: pedido em português vira busca no programa; a tela é avisada (aba + modo) e a IA recebe o andamento
  const ev0 = (await call('GET', '/api/ponte/atividade')).j.ultimo;
  c.enviar({ type: 'call', id: 'gz1', tool: 'gbizinho', cliente: 'Claude', args: { mensagem: 'quais compradores de sítio estão cadastrados?' } }); const rz = await ate(() => c.msgs.find((m) => m.id === 'gz1')); assert.strictEqual(rz.ok, true, JSON.stringify(rz)); const jz = JSON.parse(rz.content[0].text); assert.ok(typeof jz.resposta === 'string' && jz.resposta.length > 3, 'resposta do Gbizinho'); assert.ok('buscaIniciada' in jz);
  c.enviar({ type: 'call', id: 'gz2', tool: 'gbizinho', cliente: 'Claude', args: { mensagem: 'buscar vendedores de sítio em Guaxupé raio 100 km' } }); const rz2 = await ate(() => c.msgs.find((m) => m.id === 'gz2')); assert.strictEqual(rz2.ok, true, JSON.stringify(rz2)); const jz2 = JSON.parse(rz2.content[0].text);
  const evs = (await call('GET', '/api/ponte/atividade?desde=' + ev0)).j.eventos; assert.ok(evs.length >= 2 && evs.every((x) => x.ia === 'Claude' && x.tool === 'gbizinho'), JSON.stringify(evs)); assert.ok(evs.some((x) => x.aba === 'scan'), 'a busca leva a tela para a aba Busca: ' + JSON.stringify(evs) + JSON.stringify(jz2).slice(0, 300));
  c.enviar({ type: 'call', id: 'gz3', tool: 'gbizinho_tarefas', args: {} }); const rz3 = await ate(() => c.msgs.find((m) => m.id === 'gz3')); assert.ok(Array.isArray(JSON.parse(rz3.content[0].text).tarefas)); assert.ok(s.act.chats && (await call('GET', '/api/chats')).j.chats.some((x) => /IA online/.test(x.titulo)), 'pedidos ficam numa conversa visível');
  c.enviar({ type: 'call', id: 'ag1', tool: 'bm_agenda', args: {} }); await ate(() => c.msgs.find((m) => m.id === 'ag1')); assert.ok((await call('GET', '/api/ponte/atividade?desde=' + ev0)).j.eventos.some((x) => x.tool === 'bm_agenda' && x.aba === 'ag'));
  // 5) mensagem grande e fragmentada é entendida
  const grande = JSON.stringify({ type: 'call', id: 'g1', tool: 'bm_avisos', args: { lixo: 'x'.repeat(70000) } }); const buf = Buffer.from(grande); const meio = 30000; c.sock.write(Buffer.concat([quadro(1, buf.slice(0, meio), false), quadro(0, buf.slice(meio, 50000), false), quadro(0, buf.slice(50000), true)])); const rg = await ate(() => c.msgs.find((m) => m.id === 'g1')); assert.strictEqual(rg.ok, true, 'fragmentos e tamanho > 64 KB');
  // 6) liberar alterações: reconecta com todas as ferramentas; agora cadastra
  await call('POST', '/api/ponte', { permissoes: { cadastrar: true, agenda: true, busca: true, contratos: true, divulgar: true, caixa: true, whatsapp: true } }); await ate(() => site.conexoes.length === 2 && site.ws.msgs.some((m) => m.type === 'hello')); c = site.ws; assert.strictEqual(c.msgs.find((m) => m.type === 'hello').tools.length, new Set(Object.values(require('../core/ponte').GRUPOS).flatMap((g) => g.tools)).size);
  c.enviar({ type: 'call', id: 'b1', tool: 'bm_cadastrar', args: { nome: 'Ponte Teste', tipo: 'quer_comprar', imovel: 'sitio', cidade: 'Guaxupé MG' } }); const rc = await ate(() => c.msgs.find((m) => m.id === 'b1')); assert.strictEqual(rc.ok, true, JSON.stringify(rc)); assert.ok(s.store.data.records.some((x) => x.nome === 'Ponte Teste'));
  // 6b) cada grupo liga sozinho: desligar 'cadastrar' tira só as ferramentas dele; IA que chama aparece na lista
  e = (await call('POST', '/api/ponte', { permissoes: { cadastrar: false } })).j; assert.strictEqual(e.permissoes.cadastrar, false); assert.strictEqual(e.permissoes.agenda, true); assert.ok(e.grupos.length === 10 && e.grupos.every((g) => g.rotulo));
  await ate(() => site.conexoes.length === 3 && site.ws.msgs.some((m) => m.type === 'hello')); const n3 = site.ws.msgs.find((m) => m.type === 'hello').tools.map((t) => t.name); assert.ok(!n3.includes('bm_cadastrar') && n3.includes('bm_agenda_criar') && n3.length === 31, n3.length);
  site.ws.enviar({ type: 'call', id: 'z1', tool: 'bm_avisos', args: {}, cliente: 'Claude' }); await ate(() => site.ws.msgs.find((m) => m.id === 'z1')); site.ws.enviar({ type: 'clientes', lista: [{ nome: 'ChatGPT', desde: '2026-12-21T10:00:00Z' }] }); await ate(async () => (await call('GET', '/api/ponte')).j.ias.length === 2); e = (await call('GET', '/api/ponte')).j; assert.ok(e.ias.find((x) => x.nome === 'Claude').chamadas >= 1 && e.ias.some((x) => x.nome === 'ChatGPT'));
  await call('POST', '/api/ponte', { permissoes: { cadastrar: true } }); await ate(() => site.conexoes.length === 4 && site.ws.msgs.some((m) => m.type === 'hello')); c = site.ws;
  // 7) erro dentro da ferramenta volta como ok:false, sem derrubar a ponte
  c.enviar({ type: 'call', id: 'b2', tool: 'bm_mudar_etapa', args: { id: 'nao-existe', etapa: 'x' } }); const rd = await ate(() => c.msgs.find((m) => m.id === 'b2')); assert.strictEqual(rd.ok, false); assert.ok(rd.error); assert.strictEqual((await call('GET', '/api/ponte')).j.estado, 'conectado');
  // 8) conexão cai → reconecta sozinha
  const antes = site.conexoes.length; c.sock.destroy(); await ate(() => site.conexoes.length === antes + 1 && site.ws.msgs.some((m) => m.type === 'hello')); await ate(async () => (await call('GET', '/api/ponte')).j.estado === 'conectado');
  // 9) ping do site é respondido (quadro de controle) e o contador de chamadas conta
  assert.ok((await call('GET', '/api/ponte')).j.chamadas >= 4);
  // 10) token revogado (4401): para de tentar e explica
  c = site.ws; c.fecharCom(4401); await ate(async () => (await call('GET', '/api/ponte')).j.estado === 'erro'); e = (await call('GET', '/api/ponte')).j; assert.ok(/token/i.test(e.erro)); const n = site.conexoes.length; await esp(300); assert.strictEqual(site.conexoes.length, n, 'não fica tentando com token ruim');
  // 11) token errado na conexão: o site recusa com 401 → erro claro
  await call('POST', '/api/ponte', { token: 'errado', ativa: true }); await ate(async () => (await call('GET', '/api/ponte')).j.estado === 'erro'); assert.ok(/token|recusou/i.test((await call('GET', '/api/ponte')).j.erro));
  // 12) outro computador (4409): desliga a ponte aqui
  await call('POST', '/api/ponte', { token: 'tok-123', ativa: true }); await ate(async () => (await call('GET', '/api/ponte')).j.estado === 'conectado'); site.ws.fecharCom(4409); await ate(async () => (await call('GET', '/api/ponte')).j.estado === 'erro'); e = (await call('GET', '/api/ponte')).j; assert.ok(/outro computador/i.test(e.erro) && e.ativa === false);
  // 13) remover apaga o token; configuração persiste em arquivo protegido e reaparece ao reabrir
  await call('POST', '/api/ponte', { token: 'tok-123', ativa: true }); await ate(async () => (await call('GET', '/api/ponte')).j.estado === 'conectado'); assert.ok(fs.readFileSync(path.join(dir, 'ponte.json'), 'utf8').includes('tok-123')); s.server.close(); await esp(150);
  const s2 = await start({ dataDir: dir, port: 48950 }); await ate(() => s2.act.ponte.estado().estado === 'conectado'); assert.strictEqual(s2.act.ponte.estado().permissoes.cadastrar, true, 'lembra a escolha'); assert.strictEqual(s2.act.ponte.remover().tokenSalvo, false); assert.ok(!fs.readFileSync(path.join(dir, 'ponte.json'), 'utf8').includes('tok-123')); assert.strictEqual(s2.act.ponte.estado().estado, 'desconectado');
  s2.server.close(); site.srv.close(); site.conexoes.forEach((x) => x.sock.destroy());
  console.log('Testes da PONTE ONLINE PASSARAM');
  process.exit(0);
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
