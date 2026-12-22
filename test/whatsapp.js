const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { start } = require('../core/server');
(async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-')); const enviados = [];
  const r = await start({ dataDir: d, port: 0, whatsapp: { enviar: async ({ telefone, texto }) => { enviados.push({ telefone, texto }); return { estado: 'enviada' }; }, ler: async ({ telefone }) => ({ mensagens: [{ de: 'cliente', texto: 'Oi, quanto custa?' }] }) } });
  const act = r.act; const W = act.wpp;
  for (const [id, nome, c] of [['p1', 'Maria Souza', '(35) 99999-1111'], ['p2', 'Maria Santos', '35 98888-2222'], ['p3', 'João Pereira', '+55 35 97777-3333'], ['p4', 'Sem Fone', 'só email']]) act.store.upsert({ id, nome, contato: c, tipo: 'quer_comprar', etapa: 'novo', criadoEm: new Date().toISOString() });
  // buscar
  assert.strictEqual(W.buscarContato('maria').length, 2); assert.strictEqual(W.buscarContato('joao pereira')[0].telefone, '5535977773333'); assert.strictEqual(W.buscarContato('sem fone').length, 0);
  // Gbizinho por texto: nome repetido pede escolha
  let o = await act.robo('mande para Maria: Olá, tudo bem?'); assert.ok(/mais de um contato/.test(o.resposta), o.resposta); assert.strictEqual(W.pendentes().length, 0);
  // contato único: prepara mas NÃO envia
  o = await act.robo('mande para João Pereira: Olá João, posso te ligar amanhã?'); assert.ok(/NÃO foi enviada/.test(o.resposta), o.resposta); assert.strictEqual(enviados.length, 0); const pend = W.pendentes(); assert.strictEqual(pend.length, 1); assert.strictEqual(pend[0].telefone, '+55 (35) 97777-3333');
  // editar e aprovar (só o corretor)
  W.editar(pend[0].id, 'Olá João, posso ligar amanhã às 9h?'); const ap = await W.aprovar(pend[0].id); assert.strictEqual(ap.estado, 'enviada'); assert.deepStrictEqual(enviados, [{ telefone: '5535977773333', texto: 'Olá João, posso ligar amanhã às 9h?' }]);
  await assert.rejects(() => W.aprovar(pend[0].id), /já foi/);
  // preparar por tool (IA) com contato_id; cancelar
  const p2 = W.preparar({ contato_id: 'r:p1', texto: 'Oi Maria', ia: 'Claude' }); assert.strictEqual(p2.estado, 'aguardando'); assert.strictEqual(p2.ia, 'Claude'); W.cancelar(p2.id); assert.strictEqual(W.status(p2.id).estado, 'cancelada'); await assert.rejects(() => W.aprovar(p2.id), /já foi/);
  // número informado direto e inválido
  assert.throws(() => W.preparar({ telefone: '123', texto: 'x' }), /inválido/); const p3 = W.preparar({ telefone: '(35) 91234-5678', contato: 'Eu mesmo', texto: 'Teste' }); assert.strictEqual(p3.telefone, '+55 (35) 91234-5678');
  // HTTP: aprovar pela API local
  const base = 'http://127.0.0.1:' + r.port; const tok = r.token || ''; // rotas aceitam o token da sessão
  assert.ok(typeof W.lerConversa === 'function'); const lc = await W.lerConversa({ contato: 'João Pereira' }); assert.strictEqual(lc.mensagens[0].texto, 'Oi, quanto custa?');
  // limite por hora
  W.itens.filter((i) => i.enviadoEm).length; for (let i = 0; i < 25; i++) W.itens.push({ id: 'x' + i, estado: 'enviada', enviadoEm: new Date().toISOString(), telefone: '5535900000000', texto: 'x', contato: 'x' }); await assert.rejects(() => W.aprovar(p3.id), /Limite/);
  // histórico guarda quem pediu
  assert.ok(W.historico(5).length && W.itens.some((i) => i.ia === 'Claude'));
  console.log('Testes do WHATSAPP PASSARAM'); process.exit(0);
})().catch((e) => { console.error('FALHOU:', e); process.exit(1); });
