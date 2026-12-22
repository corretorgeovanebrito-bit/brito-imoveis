'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { start } = require('../core/server'); const V = require('../core/video_tipo');
(async () => {
  // classificação
  const c = (t, d) => V.classificar({ titulo: t, descricao: d || '' });
  assert.strictEqual(c('Fazenda 120 alqueires em Guaranésia MG').tipo, 'fazenda'); assert.strictEqual(c('Sítio com casa sede em Muzambinho MG').tipo, 'sitio'); assert.strictEqual(c('Chácara em Poços de Caldas').tipo, 'chacara');
  assert.strictEqual(c('Casa à venda em Belo Horizonte').tipo, 'casa'); assert.strictEqual(c('Fazenda com casa e terreno em Alfenas').tipo, 'fazenda', '"casa" dentro de fazenda não é anúncio de casa');
  assert.strictEqual(c('Linda propriedade', '').tipo, null, 'sem tipo: fica de fora'); assert.strictEqual(c('Imóvel rural', 'Sítio de 20 hectares em Alfenas MG').tipo, 'sitio');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vt-'));
  const VIDEOS = [['aaaaaaaaaa1', 'Fazenda 100 alqueires à venda em Guaranésia MG'], ['aaaaaaaaaa2', 'Sítio à venda em Muzambinho MG'], ['aaaaaaaaaa3', 'Chácara à venda em Poços de Caldas MG'], ['aaaaaaaaaa4', 'Casa à venda em Belo Horizonte MG'], ['aaaaaaaaaa5', 'Fazenda à venda em Ribeirão Preto SP'], ['aaaaaaaaaa6', 'Linda propriedade à venda'], ['aaaaaaaaaa7', 'Fazenda com casa sede em Alfenas MG']];
  const lidos = [];
  const fake = async (url) => {
    const u = new URL(url); const p = u.pathname.replace('/youtube/v3', ''); const q = Object.fromEntries(u.searchParams); const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    if (p === '/channels') return ok({ items: [{ id: 'UCx', snippet: { title: 'Canal' }, contentDetails: { relatedPlaylists: { uploads: 'UUx' } } }] });
    if (p === '/playlistItems') return ok({ items: VIDEOS.map(([id, t]) => ({ snippet: { title: t, publishedAt: '2026-01-01T00:00:00Z', resourceId: { videoId: id } } })) });
    if (p === '/videos') { const v = VIDEOS.find((x) => x[0] === q.id); return ok({ items: [{ snippet: { title: v ? v[1] : '', description: '', channelTitle: 'Canal' } }] }); }
    if (p === '/commentThreads') { lidos.push(q.videoId); return ok({ items: [{ id: 'k' + q.videoId, snippet: { totalReplyCount: 0, topLevelComment: { snippet: { authorDisplayName: 'Maria ' + q.videoId, textDisplay: 'Tenho interesse em comprar, qual o valor?', publishedAt: '2026-12-15T10:00:00Z', authorChannelUrl: 'http://yt/' + q.videoId } } } }] }); }
    return { ok: false, status: 404, json: async () => ({}) };
  };
  const r = await start({ dataDir: dir, port: 47951, fetchImpl: fake }); r.store.setConfig({ youtube: { canais: ['https://www.youtube.com/@canalteste'], apiKey: 'AIzaFAKE' } });
  const PR = r.act.prospeccao; const job = PR.iniciarYoutube({ forcar: true, params: { imovel: 'fazenda', cidade: '', estado: 'MG' } }); while (!job.fim) await new Promise((x) => setTimeout(x, 20));
  assert.deepStrictEqual(lidos.sort(), ['aaaaaaaaaa1', 'aaaaaaaaaa7'], 'só fazendas de MG: ' + lidos); assert.strictEqual(job.vt.lidos, 2); assert.strictEqual(job.vt.tipo, 3 + 0); assert.ok(job.vt.semtipo === 1, 'sem tipo ficou de fora');
  const ls = PR.listarLeads({}); assert.ok(ls.length === 2 && ls.every((l) => l.tipoVideo === 'fazenda' && l.tituloVideo && /MG/.test(l.cidadeVideo)), JSON.stringify(ls.map((l) => [l.tipoVideo, l.cidadeVideo])));
  assert.ok(!ls.some((l) => /Muzambinho|Poços|Belo|Ribeirão/.test(l.tituloVideo)), 'sem sítio, chácara, casa nem outro estado');
  // sítio pedido: só o sítio
  lidos.length = 0; PR.yl.lidos = {}; const j2 = PR.iniciarYoutube({ forcar: true, params: { imovel: 'sitio', estado: 'MG' } }); while (!j2.fim) await new Promise((x) => setTimeout(x, 20)); assert.deepStrictEqual(lidos, ['aaaaaaaaaa2']);
  // raio: Guaranésia 40 km, fazenda
  lidos.length = 0; PR.yl.lidos = {}; const j3 = PR.iniciarYoutube({ forcar: true, params: { imovel: 'fazenda', cidade: 'Guaranésia MG', raio: 60 } }); while (!j3.fim) await new Promise((x) => setTimeout(x, 20)); assert.deepStrictEqual(lidos, ['aaaaaaaaaa1'], 'raio respeitado: ' + lidos);
  console.log('VÍDEO POR TIPO/REGIÃO: TODOS OS TESTES PASSARAM'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
