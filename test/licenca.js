'use strict';
// Testes da licença por chave (rodar: node test/licenca.js). Também é chamado por test/test.js.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Licenca, gerarChaves, assinar, codigoMaquina } = require('../core/licenca');
const { start } = require('../core/server');

module.exports = async function testarLicenca() {
  const mk = () => fs.mkdtempSync(path.join(os.tmpdir(), 'brito-lic-'));
  const adm = gerarChaves();
  assert.ok(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(codigoMaquina()));

  // sem chave pública embutida: programa livre
  assert.strictEqual(new Licenca(mk(), { publica: '' }).status().livre, true);

  // administrador gera a chave; parceiro valida
  const dA = mk(); const A = new Licenca(dA, { publica: adm.publica, maquina: 'AAAA-BBBB-CCCC' });
  fs.writeFileSync(A.arqAdmin, JSON.stringify(adm));
  assert.strictEqual(A.ehAdmin(), true);
  const dP = mk(); const P = new Licenca(dP, { publica: adm.publica, maquina: 'AAAA-BBBB-CCCC' });
  assert.strictEqual(P.ehAdmin(), false);
  assert.strictEqual(P.status().motivo, 'sem_licenca');
  const em = A.emitir({ email: 'Parceiro@Email.com', maquina: 'aaaa-bbbb-cccc', dias: 30 });
  assert.throws(() => P.emitir({ email: 'x@y.com', maquina: 'AAAA-BBBB-CCCC', dias: 30 }), /administrador/);
  assert.throws(() => P.ativar('outro@email.com', em.chave), /e-mail/);
  assert.strictEqual(P.ativar('parceiro@email.com', em.chave).ok, true);
  assert.strictEqual(P.status().email, 'parceiro@email.com');
  assert.ok(P.status().diasRestantes >= 29);

  // outro computador não aceita
  const O = new Licenca(mk(), { publica: adm.publica, maquina: 'ZZZZ-YYYY-XXXX' });
  assert.throws(() => O.ativar('parceiro@email.com', em.chave), /outro computador/);
  // chave adulterada ou assinada por outro
  assert.throws(() => P.ativar('parceiro@email.com', em.chave.slice(0, -4) + 'AAAA'), /inválida/);
  const falso = gerarChaves();
  const falsa = assinar({ ...em.registro }, falso.privada);
  assert.throws(() => P.ativar('parceiro@email.com', falsa), /inválida/);
  // parceiro não vira admin com chave própria
  const fa = mk(); const F = new Licenca(fa, { publica: adm.publica, maquina: 'AAAA-BBBB-CCCC' });
  fs.writeFileSync(F.arqAdmin, JSON.stringify(falso));
  assert.strictEqual(F.ehAdmin(), false);
  // vencimento
  const venc = A.emitir({ email: 'a@b.com', maquina: 'AAAA-BBBB-CCCC', dias: 1 });
  assert.strictEqual(P.validar(venc.chave, null, Date.now() + 3 * 864e5).motivo, 'expirada');
  // bloqueio e tolerância sem internet
  let lista = { bloqueadas: [] }, online = true;
  const fakeFetch = async () => { if (!online) throw new Error('offline'); return { ok: true, json: async () => lista }; };
  const P2 = new Licenca(dP, { publica: adm.publica, maquina: 'AAAA-BBBB-CCCC', fetchImpl: fakeFetch });
  await P2.atualizarBloqueio();
  assert.strictEqual(P2.status().ok, true);
  lista = { bloqueadas: [em.registro.id] };
  await P2.atualizarBloqueio();
  assert.strictEqual(P2.status().motivo, 'bloqueada');
  lista = { bloqueadas: [] }; await P2.atualizarBloqueio();
  assert.strictEqual(P2.status().ok, true, 'desbloqueada');
  online = false; await P2.atualizarBloqueio();
  assert.strictEqual(P2.status(Date.now() + 3 * 864e5).ok, true, 'tolerância de 7 dias sem internet');
  assert.strictEqual(P2.status(Date.now() + 9 * 864e5).motivo, 'internet');
  // publicar bloqueio no GitHub
  const chamadas = [];
  const gh = new Licenca(mk(), { publica: adm.publica, fetchImpl: async (u, o) => { chamadas.push([u, o && o.method]); return { ok: true, json: async () => ({ sha: 'abc' }) }; } });
  await gh.publicarBloqueio(['x1'], 'tk');
  assert.ok(chamadas[1][1] === 'PUT' && chamadas[1][0].includes('licencas-bloqueadas.json'));

  // servidor: trava as rotas até ativar; admin emite e bloqueia
  const dirS = mk();
  fs.writeFileSync(path.join(dirS, 'chave-admin.json'), JSON.stringify(adm));
  const sA = await start({ dataDir: dirS, port: 48400, licenca: { publica: adm.publica, maquina: 'AAAA-BBBB-CCCC' } });
  const cA = async (m, p, b) => { const r = await fetch(`http://127.0.0.1:${sA.port}${p}`, { method: m, headers: { 'x-bm-token': sA.store.token, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, j: await r.json() }; };
  assert.strictEqual((await cA('GET', '/api/estado')).status, 200, 'admin entra sem chave');
  assert.strictEqual((await cA('GET', '/api/licenca')).j.admin, true);
  const e1 = (await cA('POST', '/api/licenca/admin/emitir', { email: 'p@x.com', maquina: 'QQQQ-WWWW-EEEE', dias: 30 })).j;
  assert.ok(e1.chave && (await cA('GET', '/api/licenca/admin')).j.emitidas.length === 1);
  assert.strictEqual((await cA('POST', '/api/licenca/admin/emitir', { email: 'ruim', maquina: 'QQQQ-WWWW-EEEE', dias: 30 })).status, 400);
  const bl = (await cA('POST', '/api/licenca/admin/bloquear', { id: e1.registro.id, bloqueada: true })).j;
  assert.deepStrictEqual(bl.ids, [e1.registro.id]); assert.strictEqual(bl.publicado, false);
  sA.server.close();
  const dirP = mk();
  const sP = await start({ dataDir: dirP, port: 48410, licenca: { publica: adm.publica, maquina: 'QQQQ-WWWW-EEEE' } });
  const cP = async (m, p, b) => { const r = await fetch(`http://127.0.0.1:${sP.port}${p}`, { method: m, headers: { 'x-bm-token': sP.store.token, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, j: await r.json() }; };
  assert.strictEqual((await cP('GET', '/api/estado')).status, 402);
  assert.strictEqual((await cP('GET', '/api/imoveis')).status, 402);
  assert.strictEqual((await cP('GET', '/api/licenca')).j.maquina, 'QQQQ-WWWW-EEEE');
  assert.strictEqual((await cP('GET', '/api/licenca/admin')).status, 403);
  assert.strictEqual((await cP('POST', '/api/licenca/ativar', { email: 'p@x.com', chave: e1.chave })).status, 200);
  assert.strictEqual((await cP('GET', '/api/estado')).status, 200);
  sP.server.close();
};
