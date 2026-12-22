'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { start } = require('../core/server');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ytl-'));
  let quotaOn = false, calls = 0, ct = 0;
  const fake = async (url) => {
    const u = new URL(url); const p = u.pathname.replace('/youtube/v3', ''); const q = Object.fromEntries(u.searchParams); calls++;
    const ok = (j) => ({ ok: true, status: 200, json: async () => j }); const err = (reason, st = 403) => ({ ok: false, status: st, json: async () => ({ error: { message: reason, errors: [{ reason }] } }) });
    if (p === '/channels') { if (q.forHandle === '@semcanal' || q.id === 'UCnaoexiste0000000000000') return ok({ items: [] }); const id = q.id || 'UC' + (q.forHandle || q.forUsername || 'x').replace(/\W/g, '').padEnd(22, '0'); return ok({ items: [{ id, snippet: { title: 'Canal ' + id }, contentDetails: { relatedPlaylists: { uploads: 'UU' + id } } }] }); }
    if (p === '/search') return ok({ items: [] });
    if (p === '/playlistItems') { const pg = q.pageToken ? 2 : 1; const mk = (n) => ({ snippet: { title: 'Fazenda à venda em Guaranésia ' + n, publishedAt: '2026-01-01T00:00:00Z', resourceId: { videoId: (q.playlistId.slice(-6) + n).padEnd(11, 'v').slice(0, 11) } } }); return ok({ items: pg === 1 ? [mk('a'), mk('b')] : [mk('c')], nextPageToken: pg === 1 ? 'P2' : undefined }); }
    if (p === '/commentThreads') { if (quotaOn && ++ct >= 3) return err('quotaExceeded');
      return ok({ items: [
        { id: 'k1' + q.videoId, snippet: { totalReplyCount: 1, topLevelComment: { snippet: { authorDisplayName: 'Maria', textDisplay: 'Tenho interesse nessa fazenda, qual o valor? Quero comprar', publishedAt: '2026-12-01T10:00:00Z', authorChannelUrl: 'http://yt/maria' + q.videoId } } }, replies: { comments: [{ id: 'r1' + q.videoId, snippet: { authorDisplayName: 'João', textDisplay: 'Eu também procuro uma chácara para comprar, aceita financiamento?', publishedAt: '2026-12-02T10:00:00Z', authorChannelUrl: 'http://yt/joao' + q.videoId } }] } },
        { id: 'k2' + q.videoId, snippet: { totalReplyCount: 0, topLevelComment: { snippet: { authorDisplayName: 'Ana', textDisplay: 'Que lindo, parabéns!', publishedAt: '2026-12-01T10:00:00Z', authorChannelUrl: 'http://yt/ana' + q.videoId } } } }] }); }
    return err('notFound', 404);
  };
  const r = await start({ dataDir: dir, port: 47931, fetchImpl: fake });
  const cfg = r.store.config.youtube; assert(cfg.canais.length >= 80, 'semente cadastrada: ' + cfg.canais.length); assert.strictEqual(cfg.videosPorCanal, 99999);
  const n0 = cfg.canais.length; require('../core/yt_semente').aplicar(r.store.config); assert.strictEqual(r.store.config.youtube.canais.length, n0, 'sem duplicar');
  // corretor apaga um canal e acrescenta outro; reabrir não desfaz
  r.store.setConfig({ youtube: { canais: ['https://www.youtube.com/@semcanal', 'https://www.youtube.com/@umcanal', 'nomeinvalido com espaco', 'https://www.youtube.com/watch?v=4z_M9LEirmM'], apiKey: 'AIzaFAKE' } });
  const r2 = new (require('../core/store').Store)(dir); assert.strictEqual(r2.config.youtube.canais.length, 4, 'não desfaz minhas mudanças'); assert.strictEqual(r2.config.youtube.apiKey, 'AIzaFAKE');
  const pr = r.act.prospeccao; const job = pr.iniciarYoutube({ forcar: true });
  while (!job.fim) await new Promise((x) => setTimeout(x, 20));
  assert.strictEqual(job.canais, 2, 'canais lidos ' + job.canais); assert(job.falhas.length === 2, JSON.stringify(job.falhas)); assert(job.videos >= 4, 'videos ' + job.videos);
  assert(job.respostas >= 3 && job.comentarios > job.respostas, 'respostas'); assert(job.leads >= 6, 'leads ' + job.leads);
  const maria = r.store.data || null; const comp = pr.d.compradores; assert(!comp.some((c) => /lindo/i.test(c.comentario)), 'elogio ignorado'); assert(comp.some((c) => c.nome === 'João'), 'resposta lida');
  // segunda rodada: não relê
  const j2 = pr.iniciarYoutube({ forcar: true }); while (!j2.fim) await new Promise((x) => setTimeout(x, 20)); assert.strictEqual(j2.videos, 0, 'nada novo'); assert(j2.videosPulados >= 4);
  // cota acaba no meio e retoma depois
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'ytl-')); quotaOn = true; const r3 = await start({ dataDir: dir3, port: 47932, fetchImpl: fake });
  r3.store.setConfig({ youtube: { canais: ['https://www.youtube.com/@umcanal'], apiKey: 'AIzaFAKE' } }); const j3 = r3.act.prospeccao.iniciarYoutube({ forcar: true }); while (!j3.fim) await new Promise((x) => setTimeout(x, 20));
  assert(j3.cota && r3.act.prospeccao.yl.retomaEm, 'cota detectada'); assert(j3.videos >= 1 && j3.videos < 3, 'leu parte'); assert.throws(() => r3.act.prospeccao.iniciarYoutube(), /cota/);
  quotaOn = false; ct = 0; const lidos3 = Object.keys(r3.act.prospeccao.yl.lidos).length; const j4 = r3.act.prospeccao.iniciarYoutube({ forcar: true }); while (!j4.fim) await new Promise((x) => setTimeout(x, 20));
  assert.strictEqual(j4.videosPulados, lidos3, 'continuou de onde parou'); assert.strictEqual(Object.keys(r3.act.prospeccao.yl.lidos).length, 3);
  // a busca de compradores também lê os canais cadastrados
  const dir5 = fs.mkdtempSync(path.join(os.tmpdir(), 'ytl-')); const r5 = await start({ dataDir: dir5, port: 47933, fetchImpl: fake });
  r5.store.setConfig({ youtube: { canais: ['https://www.youtube.com/@umcanal'], apiKey: 'AIzaFAKE' } }); const jb = r5.act.prospeccao.iniciar({ cidade: 'Guaranésia MG', tipo: 'fazenda', nivel: 'rapida' });
  for (let i = 0; i < 400 && !r5.act.prospeccao.jobs.get(jb.id).fim; i++) await new Promise((x) => setTimeout(x, 50));
  const jj = r5.act.prospeccao.jobs.get(jb.id); assert(jj.ytCanais && jj.ytCanais.videos >= 3, 'busca leu os canais'); assert(jj.relatorio.resumo.some((t) => /Canais do YouTube cadastrados/.test(t)), 'relatório cita os canais');
  console.log('canais', job.canais, 'videos', job.videos, 'comentarios', job.comentarios, 'respostas', job.respostas, 'leads', job.leads);
  console.log('YOUTUBE LEITURA: TODOS OS TESTES PASSARAM'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
