'use strict';
// Testes do GBI Studio (motor): importar, projeto, exportar MP4 de verdade e conferir o resultado.
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http'); const { spawnSync } = require('child_process');
const { start } = require('../core/server'); const { montarComando, tamanhoQuadro } = require('../core/studio');
const MED = process.env.STUDIO_MEDIA || '/tmp/st';
const ff = (a) => spawnSync('ffmpeg', ['-hide_banner', ...a], { encoding: 'utf8' });
(async () => {
  if (!fs.existsSync(MED + '/vid.mp4')) {
    fs.mkdirSync(MED, { recursive: true });
    ff(['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=s=640x360:r=25:d=4', '-f', 'lavfi', '-i', 'sine=f=440:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', MED + '/vid.mp4']);
    ff(['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=800x600:d=1', '-frames:v', '1', MED + '/foto.jpg']);
    ff(['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=f=880:d=6', MED + '/musica.mp3']);
    spawnSync('python3', ['-c', "from PIL import Image, ImageDraw\nim=Image.new('RGBA',(1080,1920),(0,0,0,0));ImageDraw.Draw(im).rectangle([100,1500,980,1700],fill=(255,255,0,255));im.save('" + MED + "/texto.png')"]);
  }
  // tamanhos
  assert.deepStrictEqual(tamanhoQuadro({ aspecto: '9:16', res: 1080 }), { w: 1080, h: 1920 });
  assert.deepStrictEqual(tamanhoQuadro({ aspecto: '16:9', res: 720 }), { w: 1280, h: 720 });
  assert.deepStrictEqual(tamanhoQuadro({ aspecto: '1:1', res: 1080 }), { w: 1080, h: 1080 });
  assert.deepStrictEqual(tamanhoQuadro({ aspecto: '4:5', res: 1080 }), { w: 1080, h: 1350 });
  assert.deepStrictEqual(tamanhoQuadro({ aspecto: 'x', pw: 21, ph: 9, res: 1080 }), { w: 2520, h: 1080 });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-'));
  const r = await start({ dataDir: dir, port: 48960 });
  const tok = r.store.token; const B = 'http://127.0.0.1:48960';
  const api = async (m, p, b) => { const x = await fetch(B + p, { method: m, headers: { 'x-bm-token': tok, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { s: x.status, j: await x.json().catch(() => ({})) }; };
  const up = async (arq, nome, efemero) => { const x = await fetch(B + '/api/studio/upload?nome=' + encodeURIComponent(nome) + (efemero ? '&efemero=1' : ''), { method: 'POST', headers: { 'x-bm-token': tok }, body: fs.readFileSync(arq) }); return x.json(); };
  try {
    assert.ok((await api('GET', '/api/studio/estado')).j.ok, 'ffmpeg ok');
    assert.strictEqual((await fetch(B + '/api/studio/projetos')).status, 401, 'sem token = 401');
    const html = await (await fetch(B + '/studio')).text(); assert.ok(/GBI Studio/.test(html) && !/__BM_TOKEN__/.test(html), 'página /studio serve com token');
    // importar
    const v = (await up(MED + '/vid.mp4', 'casa fachada.mp4')).midia; const f = (await up(MED + '/foto.jpg', 'foto.jpg')).midia; const mu = (await up(MED + '/musica.mp3', 'musica.mp3')).midia;
    assert.strictEqual(v.tipo, 'video'); assert.strictEqual(v.w, 640); assert.strictEqual(v.h, 360); assert.ok(Math.abs(v.dur - 4) < 0.3); assert.ok(v.temAudio);
    assert.strictEqual(f.tipo, 'imagem'); assert.strictEqual(f.w, 800); assert.strictEqual(mu.tipo, 'audio'); assert.ok(Math.abs(mu.dur - 6) < 0.3);
    const orig = fs.statSync(MED + '/vid.mp4').size; assert.strictEqual(fs.statSync(r.act.studio.arquivoDe(v.id)).size, orig, 'cópia idêntica; original intacto');
    // arquivo com Range
    const rg = await fetch(B + '/api/studio/arquivo/' + v.id + '?t=' + tok, { headers: { range: 'bytes=0-99' } }); assert.strictEqual(rg.status, 206); assert.strictEqual((await rg.arrayBuffer()).byteLength, 100);
    assert.strictEqual((await fetch(B + '/api/studio/arquivo/' + v.id)).status, 401);
    // arquivo inválido
    const mal = fs.mkdtempSync(path.join(os.tmpdir(), 'x-')) + '/lixo.mp4'; fs.writeFileSync(mal, 'isto nao e video'); const bad = await up(mal, 'lixo.mp4'); assert.ok(!bad.midia, 'lixo não entra');
    // projeto
    const p = (await api('POST', '/api/studio/projeto', { nome: 'Casa teste' })).j.projeto; assert.ok(p.id && p.faixas.length === 4);
    const png = await up(MED + '/texto.png', 'texto.png', true);
    p.formato = { aspecto: '9:16', res: 720, fps: 25 };
    p.midias = [v, f, mu];
    p.clipes = [
      { id: 'c1', faixa: 'vd1', midia: f.id, ini: 0, dur: 2, corte: 0, escala: 100, x: 0, y: 0, rot: 0, op: 100, ajuste: 'cobrir', fadeIn: 0.5 },
      { id: 'c2', faixa: 'vd1', midia: v.id, ini: 2, dur: 2, corte: 1, vel: 1, vol: 100, escala: 100, ajuste: 'conter', brilho: 10, contraste: 10, saturacao: 15, fadeOut: 0.3 },
      { id: 't1', faixa: 'tx1', ini: 1, dur: 2, op: 100, fadeIn: 0.2 },
      { id: 'm1', faixa: 'mu1', midia: mu.id, ini: 0, dur: 4, corte: 0, vol: 50, fadeOut: 1 },
    ];
    assert.strictEqual((await api('PUT', '/api/studio/projeto/' + p.id, p)).j.ok, true);
    assert.strictEqual((await api('GET', '/api/studio/projeto/' + p.id)).j.projeto.clipes.length, 4);
    assert.strictEqual((await api('PUT', '/api/studio/projeto/' + p.id, { id: 'outro', clipes: [], faixas: [] })).s, 400, 'projeto inválido não grava');
    assert.ok((await api('GET', '/api/studio/projetos')).j.projetos.some((x) => x.id === p.id));
    // exportar
    const ex = (await api('POST', '/api/studio/exportar', { projeto: p, opcoes: { pngs: { t1: png.id }, qualidade: 'rapida', nome: 'Casa teste' } })).j.job; assert.ok(ex.id, JSON.stringify(ex));
    let job; for (let i = 0; i < 120; i++) { job = (await api('GET', '/api/studio/exportacao/' + ex.id)).j.job; if (job.estado !== 'rodando') break; await new Promise((k) => setTimeout(k, 500)); }
    assert.strictEqual(job.estado, 'pronto', JSON.stringify(job)); assert.strictEqual(job.w, 720); assert.strictEqual(job.h, 1280);
    const mp4 = r.act.studio.arquivoExportado(ex.id); assert.ok(fs.existsSync(mp4) && fs.statSync(mp4).size > 2000);
    const inf = require('../core/studio').lerInfo(ff(['-i', mp4]).stderr, '.mp4');
    assert.strictEqual(inf.w, 720); assert.strictEqual(inf.h, 1280); assert.ok(Math.abs(inf.dur - 4) < 0.25, 'duração ' + inf.dur); assert.ok(inf.temAudio, 'tem áudio'); assert.ok(Math.abs(inf.fps - 25) < 0.5);
    // confere imagens: t=0.1 (foto vermelha), t=1.5 (foto + texto amarelo no rodapé), t=3.5 (vídeo, barras coloridas) e fade
    const quadro = (t) => { const o = path.join(dir, 'q' + t + '.png'); ff(['-y', '-loglevel', 'error', '-ss', String(t), '-i', mp4, '-frames:v', '1', o]); return o; };
    const pix = (arq, x, y) => { const o = spawnSync('ffmpeg', ['-v', 'error', '-i', arq, '-vf', `crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout; return [o[0], o[1], o[2]]; };
    const q15 = quadro(1.5); const c15 = pix(q15, 360, 640); assert.ok(c15[0] > 180 && c15[1] < 60 && c15[2] < 60, 'foto vermelha ocupa o quadro: ' + c15);
    const txt = pix(q15, 360, 1060); // texto amarelo desenhado a 1500/1920 → 1000/1280
    assert.ok(txt[0] > 180 && txt[1] > 180 && txt[2] < 80, 'texto amarelo por cima: ' + txt);
    const q05 = quadro(0.05); const p05 = pix(q05, 360, 640); assert.ok(p05[0] < 120, 'fade-in começa escuro: ' + p05);
    const q35 = quadro(3.4); const c35 = pix(q35, 360, 640); assert.ok(!(c35[0] > 180 && c35[1] < 60), 'agora é vídeo, não a foto: ' + c35);
    const q36 = pix(q35, 360, 20); assert.ok(q36[0] < 40 && q36[1] < 40 && q36[2] < 40, 'faixa preta acima do vídeo "conter": ' + q36);
    // download
    const dl = await fetch(B + '/api/studio/exportado/' + ex.id + '?t=' + tok); assert.strictEqual(dl.status, 200); assert.ok(/attachment/.test(dl.headers.get('content-disposition')));
    // cancelar
    const ex2 = (await api('POST', '/api/studio/exportar', { projeto: p, opcoes: { pngs: { t1: png.id }, qualidade: 'maxima' } })).j.job; const c = (await api('DELETE', '/api/studio/exportacao/' + ex2.id)).j.job; assert.ok(['cancelado', 'pronto'].includes(c.estado));
    // projeto vazio / mídia sumida
    const vazio = (await api('POST', '/api/studio/projeto', { nome: 'vazio' })).j.projeto;
    assert.strictEqual((await api('POST', '/api/studio/exportar', { projeto: vazio })).s, 400);
    const sumido = { ...p, clipes: [{ id: 'z', faixa: 'vd1', midia: 'abcdefabcdefabcd', ini: 0, dur: 1 }] }; const rs = await api('POST', '/api/studio/exportar', { projeto: sumido }); assert.strictEqual(rs.s, 400); assert.ok(/não está mais/.test(rs.j.erro), rs.j.erro);
    // duplicar, versões e lixeira (nada é apagado de vez)
    const d = (await api('POST', '/api/studio/projeto/' + p.id + '/duplicar')).j.projeto; assert.ok(d.id !== p.id && d.clipes.length === 4);
    assert.ok((await api('GET', '/api/studio/projeto/' + p.id + '/versoes')).j.versoes.length >= 1);
    assert.ok((await api('DELETE', '/api/studio/projeto/' + d.id)).j.ok); assert.ok(fs.readdirSync(path.join(dir, 'studio/projetos/_lixeira')).length === 1);
    // proxy
    assert.ok((await api('POST', '/api/studio/proxy/' + v.id)).j.ok); assert.strictEqual((await fetch(B + '/api/studio/arquivo/' + v.id + '?proxy=1&t=' + tok)).status, 200);
    // velocidade 2x + áudio de vídeo + comando muito longo
    const pv = { ...p, clipes: [{ id: 'v', faixa: 'vd1', midia: v.id, ini: 0, dur: 2, corte: 0, vel: 2, vol: 100, ajuste: 'cobrir', rot: 15, escala: 120, x: 5, y: -5, op: 80 }] };
    const e3 = (await api('POST', '/api/studio/exportar', { projeto: pv, opcoes: { qualidade: 'rapida' } })).j.job; for (let i = 0; i < 100; i++) { job = (await api('GET', '/api/studio/exportacao/' + e3.id)).j.job; if (job.estado !== 'rodando') break; await new Promise((k) => setTimeout(k, 300)); }
    assert.strictEqual(job.estado, 'pronto', JSON.stringify(job));
    const grande = { ...p, clipes: Array.from({ length: 70 }, (_, i) => ({ id: 'g' + i, faixa: 'vd1', midia: f.id, ini: i * 0.2, dur: 0.2, ajuste: 'cobrir', brilho: 5, contraste: 5 })) };
    const e4 = (await api('POST', '/api/studio/exportar', { projeto: grande, opcoes: { qualidade: 'rapida', formato: { res: 720, fps: 24 } } })).j.job; for (let i = 0; i < 200; i++) { job = (await api('GET', '/api/studio/exportacao/' + e4.id)).j.job; if (job.estado !== 'rodando') break; await new Promise((k) => setTimeout(k, 300)); }
    assert.strictEqual(job.estado, 'pronto', 'projeto com 70 clipes: ' + JSON.stringify(job));
    // montarComando é puro
    const mc = montarComando(p, { midias: { [v.id]: { arquivo: 'a.mp4', info: v }, [f.id]: { arquivo: 'b.jpg', info: f }, [mu.id]: { arquivo: 'c.mp3', info: mu } }, pngs: { t1: 't.png' }, fps: 30, W: 1080, H: 1920 });
    assert.ok(mc.temAudio && /overlay=/.test(mc.filtros.join('')) && mc.total === 4);
    console.log('Testes do GBI Studio PASSARAM');
  } finally { r.server.close(); try { r.act.studio.jobs.forEach((j) => { try { j._p.kill(); } catch (e) {} }); } catch (e) {} }
})().catch((e) => { console.error('FALHOU:', e && e.stack || e); process.exit(1); });
