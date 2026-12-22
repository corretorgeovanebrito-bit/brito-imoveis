'use strict';
// GBI Studio — motor do editor de vídeo (Etapa 1): mídia, projetos, prévia leve (proxy) e exportação MP4 com FFmpeg.
// Os arquivos originais do corretor nunca são alterados: a mídia importada é COPIADA para a pasta do Studio.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');
const CMD = require('./studio_cmd');

const EXT_IMG = ['.jpg', '.jpeg', '.png', '.webp', '.bmp'];
const EXT_AUD = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.wma', '.opus'];
const rid = () => crypto.randomBytes(8).toString('hex');
const seguro = (n) => String(n || 'arquivo').normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'arquivo';
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const lim = (v, a, b, d) => Math.min(b, Math.max(a, num(v, d)));
const f3 = (n) => (Math.round(n * 1000) / 1000).toString();

// ---- onde está o FFmpeg: variável de ambiente > pacote ffmpeg-static (embutido no instalador) > PATH ----
function achaFfmpeg() {
  const cand = [];
  if (process.env.GBI_FFMPEG) cand.push(process.env.GBI_FFMPEG);
  try { const p = require('ffmpeg-static'); if (p) cand.push(String(p).replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep).replace('app.asar/', 'app.asar.unpacked/')); } catch (e) { /* não embutido */ }
  cand.push('ffmpeg');
  for (const c of cand) {
    try {
      const r = spawnSync(c, ['-version'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
      if (r.status === 0 && /ffmpeg version/i.test(r.stdout || '')) {
        const v = /ffmpeg version (\S+)/i.exec(r.stdout)[1];
        const mj = parseInt(String(v).replace(/^n/, ''), 10) || 0;
        return { caminho: c, versao: v, novo: mj >= 7 };
      }
    } catch (e) { /* tenta o próximo */ }
  }
  return null;
}

// ---- lê o que o FFmpeg diz do arquivo (sem precisar do ffprobe) ----
function lerInfo(saida, ext) {
  const info = { tipo: 'video', dur: 0, w: 0, h: 0, fps: 0, temAudio: false, temVideo: false };
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(saida);
  if (d) info.dur = Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]);
  const linhas = saida.split(/\r?\n/);
  for (const l of linhas) {
    if (/Stream #\d+:\d+.*Audio:/.test(l)) info.temAudio = true;
    if (/Stream #\d+:\d+.*Video:/.test(l) && !/attached pic/.test(l) && !info.temVideo) {
      info.temVideo = true;
      const sz = /,\s*(\d{2,5})x(\d{2,5})[\s,\[]/.exec(l); if (sz) { info.w = Number(sz[1]); info.h = Number(sz[2]); }
      const fp = /(\d+(?:\.\d+)?)\s*fps/.exec(l); if (fp) info.fps = Number(fp[1]);
    }
  }
  const rot = /rotation of (-?\d+(?:\.\d+)?) degrees/.exec(saida);
  if (rot && Math.abs(Math.round(Number(rot[1]) / 90)) % 2 === 1) { const t = info.w; info.w = info.h; info.h = t; }
  if (EXT_IMG.includes(ext)) info.tipo = 'imagem';
  else if (!info.temVideo) info.tipo = 'audio';
  if (info.tipo === 'imagem') info.dur = 0;
  return info;
}

// ---- tamanho final do quadro ----
function tamanhoQuadro(formato) {
  const f = formato || {};
  const res = [720, 1080, 1440, 2160].includes(Number(f.res)) ? Number(f.res) : 1080; // lado menor
  const par = { '9:16': [9, 16], '16:9': [16, 9], '1:1': [1, 1], '4:5': [4, 5] }[f.aspecto];
  let a, b;
  if (par) [a, b] = par; else { a = lim(f.pw, 1, 100, 16); b = lim(f.ph, 1, 100, 9); }
  let w, h;
  if (a >= b) { h = res; w = Math.round(res * a / b); } else { w = res; h = Math.round(res * b / a); }
  return { w: Math.max(2, Math.round(w / 2) * 2), h: Math.max(2, Math.round(h / 2) * 2) };
}

const tempoTotal = (p) => {
  let t = 0;
  for (const c of p.clipes || []) { const fa = (p.faixas || []).find((f) => f.id === c.faixa); if (!fa) continue; t = Math.max(t, num(c.ini) + num(c.dur)); }
  return t;
};

// ---- encadeia atempo para velocidades fora de 0.5–2 ----
function atempo(v) {
  const o = []; let x = v;
  while (x > 2.0001) { o.push('atempo=2'); x /= 2; }
  while (x < 0.4999) { o.push('atempo=0.5'); x /= 0.5; }
  if (Math.abs(x - 1) > 0.0001) o.push('atempo=' + f3(x));
  return o;
}

// ---- monta o comando do FFmpeg a partir do projeto (função pura: dá para testar sem rodar) ----
function montarComando(proj, op) {
  const { midias, pngs, fps, W, H } = op; // midias: id -> {arquivo, info}; pngs: clipId -> arquivo png
  const faixas = proj.faixas || [];
  const ordem = faixas.map((f) => f.id);
  const total = tempoTotal(proj);
  if (total <= 0) throw new Error('A linha do tempo está vazia. Coloque ao menos um clipe antes de exportar.');
  const entradas = []; const filtros = []; const rotulosAudio = [];
  const clipes = (proj.clipes || []).slice().sort((a, b) => num(a.ini) - num(b.ini));
  // visuais: faixa mais embaixo da lista fica por baixo (a primeira da lista fica por cima)
  const visuais = clipes.filter((c) => { const f = faixas.find((x) => x.id === c.faixa); return f && (f.tipo === 'video' || f.tipo === 'texto') && !f.oculta; })
    .sort((a, b) => (ordem.indexOf(b.faixa) - ordem.indexOf(a.faixa)) || (num(a.ini) - num(b.ini)));
  const sonoros = clipes.filter((c) => { const f = faixas.find((x) => x.id === c.faixa); return f && !f.mudo && (f.tipo === 'audio' || f.tipo === 'musica' || f.tipo === 'video'); });
  const idxEntrada = new Map(); // clipeId -> índice da entrada
  const entrada = (c, arq, kind) => {
    if (idxEntrada.has(c.id)) return idxEntrada.get(c.id);
    const vel = lim(c.vel, 0.1, 8, 1); const dur = num(c.dur); const ini = num(c.corte);
    let a;
    if (kind === 'img') a = ['-loop', '1', '-framerate', String(fps), '-t', f3(dur + 0.1), '-i', arq];
    else a = ['-ss', f3(ini), '-t', f3(dur * vel + 0.1), '-i', arq];
    entradas.push(...a); const i = entradas.filter((x) => x === '-i').length - 1; idxEntrada.set(c.id, i); return i;
  };
  filtros.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${f3(total)},format=yuv420p[b0]`);
  let atual = 'b0'; let n = 0;
  for (const c of visuais) {
    const f = faixas.find((x) => x.id === c.faixa);
    const ini = num(c.ini), dur = num(c.dur); if (dur <= 0) continue;
    const vel = lim(c.vel, 0.1, 8, 1);
    let cad = []; let idx; let dx = 0, dy = 0;
    if (f.tipo === 'texto') {
      const png = pngs && pngs[c.id]; if (!png) continue;
      idx = entrada(c, png, 'img');
      cad.push(`setpts=PTS-STARTPTS+${f3(ini)}/TB`, `scale=${W}:${H}`, 'format=rgba');
    } else {
      const m = midias[c.midia]; if (!m) throw new Error('Um clipe usa um arquivo que não está mais na pasta do Studio.');
      if (m.info.tipo === 'audio') continue;
      const img = m.info.tipo === 'imagem';
      idx = entrada(c, m.arquivo, img ? 'img' : 'vid');
      cad.push(img ? `setpts=PTS-STARTPTS+${f3(ini)}/TB` : `setpts=(PTS-STARTPTS)/${f3(vel)}+${f3(ini)}/TB`);
      if (!img) cad.push(`fps=${fps}`);
      const mw = m.info.w || W, mh = m.info.h || H;
      const base = (c.ajuste === 'conter') ? Math.min(W / mw, H / mh) : Math.max(W / mw, H / mh);
      const esc = lim(c.escala, 1, 500, 100) / 100;
      const tw = Math.max(2, Math.round(mw * base * esc / 2) * 2), th = Math.max(2, Math.round(mh * base * esc / 2) * 2);
      cad.push(`scale=${tw}:${th}:flags=bicubic`, 'setsar=1');
      const br = lim(c.brilho, -100, 100, 0), ct = lim(c.contraste, -100, 100, 0), sa = lim(c.saturacao, -100, 100, 0);
      if (br || ct || sa) {
        cad.push('format=rgb24');
        if (br) cad.push(`lutrgb=r='clip(val*${f3(1 + br / 100)},0,255)':g='clip(val*${f3(1 + br / 100)},0,255)':b='clip(val*${f3(1 + br / 100)},0,255)'`);
        if (ct || sa) cad.push(`eq=contrast=${f3(1 + ct / 100)}:saturation=${f3(1 + sa / 100)}`);
      }
      cad.push('format=rgba');
      const rot = lim(c.rot, -360, 360, 0);
      if (rot) cad.push(`rotate=${f3(rot * Math.PI / 180)}:ow='hypot(iw,ih)':oh='hypot(iw,ih)':c=none`);
      dx = Math.round(lim(c.x, -300, 300, 0) * W / 100); dy = Math.round(lim(c.y, -300, 300, 0) * H / 100);
    }
    const fi = lim(c.fadeIn, 0, dur, 0), fo = lim(c.fadeOut, 0, dur, 0);
    if (fi > 0) cad.push(`fade=t=in:st=${f3(ini)}:d=${f3(fi)}:alpha=1`);
    if (fo > 0) cad.push(`fade=t=out:st=${f3(ini + dur - fo)}:d=${f3(fo)}:alpha=1`);
    const op1 = lim(c.op, 0, 100, 100) / 100; if (op1 < 0.999) cad.push(`colorchannelmixer=aa=${f3(op1)}`);
    n++;
    filtros.push(`[${idx}:v]${cad.join(',')}[v${n}]`);
    const prox = 'b' + n;
    filtros.push(`[${atual}][v${n}]overlay=x='(W-w)/2+${dx}':y='(H-h)/2+${dy}':enable='between(t,${f3(ini)},${f3(ini + dur)})':eof_action=pass:format=auto[${prox}]`);
    atual = prox;
  }
  filtros.push(`[${atual}]format=yuv420p[vout]`);
  // áudio
  let na = 0;
  for (const c of sonoros) {
    const f = faixas.find((x) => x.id === c.faixa); const dur = num(c.dur); if (dur <= 0) continue;
    const vol = lim(c.vol, 0, 400, 100) / 100; if (vol <= 0) continue;
    const m = midias[c.midia]; if (!m || !m.info.temAudio) continue;
    if (f.tipo === 'video' && m.info.tipo === 'imagem') continue;
    const vel = lim(c.vel, 0.1, 8, 1);
    const idx = entrada(c, m.arquivo, 'vid');
    const ca = ['asetpts=PTS-STARTPTS', ...atempo(vel), 'aformat=sample_rates=44100:channel_layouts=stereo', `atrim=0:${f3(dur)}`, 'asetpts=PTS-STARTPTS', `volume=${f3(vol)}`];
    const fi = lim(c.fadeIn, 0, dur, 0), fo = lim(c.fadeOut, 0, dur, 0);
    if (fi > 0) ca.push(`afade=t=in:st=0:d=${f3(fi)}`);
    if (fo > 0) ca.push(`afade=t=out:st=${f3(Math.max(0, dur - fo))}:d=${f3(fo)}`);
    const ms = Math.round(num(c.ini) * 1000); if (ms > 0) ca.push(`adelay=${ms}|${ms}`);
    na++;
    filtros.push(`[${idx}:a]${ca.join(',')}[a${na}]`); rotulosAudio.push(`[a${na}]`);
  }
  let temAudio = false;
  if (na === 1) { filtros.push(`${rotulosAudio[0]}alimiter=limit=0.97[aout]`); temAudio = true; }
  else if (na > 1) { filtros.push(`${rotulosAudio.join('')}amix=inputs=${na}:duration=longest:normalize=0:dropout_transition=0,alimiter=limit=0.97[aout]`); temAudio = true; }
  return { entradas, filtros, total, temAudio };
}

class Studio {
  constructor({ dataDir, ffmpeg, renderTextos } = {}) {
    this.renderTextos = renderTextos || null; this.deps = {};
    this.raiz = path.join(dataDir, 'studio');
    this.dir = { midia: path.join(this.raiz, 'midia'), projetos: path.join(this.raiz, 'projetos'), versoes: path.join(this.raiz, 'versoes'), saida: path.join(this.raiz, 'exportados'), tmp: path.join(this.raiz, 'tmp'), lixeira: path.join(this.raiz, 'projetos', '_lixeira') };
    for (const d of Object.values(this.dir)) fs.mkdirSync(d, { recursive: true });
    this._ff = ffmpeg === undefined ? undefined : ffmpeg;
    this.jobs = new Map();
    try { for (const f of fs.readdirSync(this.dir.tmp)) fs.unlinkSync(path.join(this.dir.tmp, f)); } catch (e) { /* ok */ }
  }
  ff() { if (this._ff === undefined) this._ff = achaFfmpeg(); return this._ff; }
  estado() { const f = this.ff(); return f ? { ok: true, versao: f.versao, embutido: !/^ffmpeg$/.test(f.caminho) } : { ok: false, erro: 'O FFmpeg (motor de vídeo) não foi encontrado. Reinstale o GBI IMOB; se continuar, avise o suporte.' }; }
  exigeFfmpeg() { const f = this.ff(); if (!f) throw new Error(this.estado().erro); return f; }

  // ---------- mídia ----------
  _idOk(id) { return /^[a-f0-9]{16}$/.test(String(id || '')); }
  arquivoDe(id, proxy) {
    if (!this._idOk(id)) return null;
    if (proxy) { const p = path.join(this.dir.midia, id + '.proxy.mp4'); if (fs.existsSync(p)) return p; }
    try { const n = fs.readdirSync(this.dir.midia).find((f) => f.startsWith(id + '.') && !f.endsWith('.json') && !f.endsWith('.proxy.mp4')); return n ? path.join(this.dir.midia, n) : null; } catch (e) { return null; }
  }
  info(id) { try { return JSON.parse(fs.readFileSync(path.join(this.dir.midia, id + '.json'), 'utf8')); } catch (e) { return null; } }
  sondar(arq) {
    const f = this.exigeFfmpeg();
    const r = spawnSync(f.caminho, ['-hide_banner', '-i', arq], { encoding: 'utf8', timeout: 30000, windowsHide: true });
    const saida = (r.stderr || '') + (r.stdout || '');
    if (!/Stream #/.test(saida)) throw new Error('Não consegui ler este arquivo. Ele pode estar corrompido ou ser de um formato que não é de vídeo, foto ou áudio.');
    return lerInfo(saida, path.extname(arq).toLowerCase());
  }
  _registrar(id, arq, nome) {
    const info = this.sondar(arq);
    const rec = { id, nome: seguro(nome), tipo: info.tipo, dur: Math.round(info.dur * 1000) / 1000, w: info.w, h: info.h, fps: info.fps, temAudio: info.temAudio, tamanho: fs.statSync(arq).size, importadoEm: new Date().toISOString() };
    fs.writeFileSync(path.join(this.dir.midia, id + '.json'), JSON.stringify(rec));
    return rec;
  }
  // recebe o arquivo em fluxo (nada de carregar vídeo grande na memória)
  receber(stream, nome, { efemero = false } = {}) {
    return new Promise((resolve, reject) => {
      const ext = (path.extname(String(nome || '')).toLowerCase().replace(/[^.\w]/g, '') || '.bin').slice(0, 8);
      const id = rid();
      const pasta = efemero ? this.dir.tmp : this.dir.midia;
      const arq = path.join(pasta, id + ext);
      const out = fs.createWriteStream(arq);
      stream.pipe(out);
      out.on('finish', () => {
        if (efemero) return resolve({ id, arquivo: arq });
        try { resolve(this._registrar(id, arq, nome)); } catch (e) { try { fs.unlinkSync(arq); } catch (x) { /* ok */ } reject(e); }
      });
      out.on('error', reject); stream.on('error', reject);
    });
  }
  // traz uma foto/vídeo que já está no cadastro de um imóvel (copia; o original fica intacto)
  copiarDe(arqOrigem, nome) {
    if (!arqOrigem || !fs.existsSync(arqOrigem)) throw new Error('Arquivo do imóvel não encontrado.');
    const id = rid(); const ext = path.extname(arqOrigem).toLowerCase();
    const arq = path.join(this.dir.midia, id + ext);
    fs.copyFileSync(arqOrigem, arq);
    try { return this._registrar(id, arq, nome || path.basename(arqOrigem)); } catch (e) { try { fs.unlinkSync(arq); } catch (x) { /* ok */ } throw e; }
  }
  // prévia leve (540p) para arquivos que o navegador do programa não consegue tocar
  async proxy(id) {
    const arq = this.arquivoDe(id); if (!arq) throw new Error('Arquivo não encontrado.');
    const saida = path.join(this.dir.midia, id + '.proxy.mp4');
    if (fs.existsSync(saida)) return { ok: true };
    const f = this.exigeFfmpeg(); const tmp = saida + '.tmp.mp4';
    const info = this.info(id) || {};
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', arq, '-vf', "scale='-2:min(540,ih)',fps=30", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p'];
    if (info.temAudio) args.push('-c:a', 'aac', '-b:a', '128k'); else args.push('-an');
    args.push('-movflags', '+faststart', tmp);
    await new Promise((res, rej) => { const p = spawn(f.caminho, args, { windowsHide: true }); let e = ''; p.stderr.on('data', (d) => { e += d; }); p.on('close', (c) => (c === 0 ? res() : rej(new Error('Não consegui criar a prévia leve. ' + e.slice(-300))))); p.on('error', rej); });
    fs.renameSync(tmp, saida); return { ok: true };
  }

  // ---------- projetos ----------
  _pArq(id) { if (!/^[\w-]{4,40}$/.test(id || '')) throw new Error('Projeto inválido.'); return path.join(this.dir.projetos, id + '.json'); }
  novo(d = {}) {
    const id = 'p' + rid().slice(0, 10);
    const p = { id, nome: String(d.nome || 'Novo vídeo').slice(0, 80), criadoEm: new Date().toISOString(), atualizadoEm: new Date().toISOString(), imovelId: d.imovelId || '',
      formato: { aspecto: '9:16', res: 1080, fps: 30 }, midias: [], faixas: [
        { id: 'tx1', tipo: 'texto', nome: 'Texto' }, { id: 'vd1', tipo: 'video', nome: 'Vídeo' }, { id: 'na1', tipo: 'audio', nome: 'Áudio (Narração)' }, { id: 'mu1', tipo: 'musica', nome: 'Música de fundo' }],
      clipes: [], marcadores: [], ...d.extra };
    fs.writeFileSync(this._pArq(id), JSON.stringify(p)); return p;
  }
  listar() {
    const o = [];
    for (const f of fs.readdirSync(this.dir.projetos)) {
      if (!f.endsWith('.json')) continue;
      try { const p = JSON.parse(fs.readFileSync(path.join(this.dir.projetos, f), 'utf8')); o.push({ id: p.id, nome: p.nome, atualizadoEm: p.atualizadoEm, criadoEm: p.criadoEm, dur: tempoTotal(p), clipes: (p.clipes || []).length, formato: p.formato, imovelId: p.imovelId || '' }); } catch (e) { /* ignora arquivo quebrado */ }
    }
    return o.sort((a, b) => String(b.atualizadoEm).localeCompare(String(a.atualizadoEm)));
  }
  ler(id) { try { return JSON.parse(fs.readFileSync(this._pArq(id), 'utf8')); } catch (e) { throw new Error('Projeto não encontrado.'); } }
  salvar(id, p) {
    const arq = this._pArq(id);
    if (!p || typeof p !== 'object' || p.id !== id || !Array.isArray(p.clipes) || !Array.isArray(p.faixas)) throw new Error('Projeto inválido: nada foi gravado.');
    let atual = null; try { atual = JSON.parse(fs.readFileSync(arq, 'utf8')); } catch (e) { /* projeto novo */ }
    if (atual && (atual.rev || 0) > (p.rev || 0)) throw new Error('STUDIO_CONFLITO: a IA mexeu neste projeto enquanto você editava. Vou carregar a versão mais nova.');
    p.rev = (atual ? (atual.rev || 0) : 0) + 1; if (atual) { p.historicoIA = atual.historicoIA || p.historicoIA; p.ultimaIA = atual.ultimaIA || p.ultimaIA; }
    p.atualizadoEm = new Date().toISOString();
    const tmp = arq + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(p)); fs.renameSync(tmp, arq);
    // histórico de versões: uma a cada 2 minutos, guarda as 12 últimas
    try {
      const vd = path.join(this.dir.versoes, id); fs.mkdirSync(vd, { recursive: true });
      const arqs = fs.readdirSync(vd).filter((x) => x.endsWith('.json')).sort();
      const ult = arqs.length ? Number(arqs[arqs.length - 1].replace('.json', '')) : 0;
      if (Date.now() - ult > 120000) { fs.writeFileSync(path.join(vd, Date.now() + '.json'), JSON.stringify(p)); for (const velho of arqs.slice(0, Math.max(0, arqs.length + 1 - 12))) fs.unlinkSync(path.join(vd, velho)); }
    } catch (e) { /* versões são extra */ }
    return { ok: true, atualizadoEm: p.atualizadoEm, rev: p.rev };
  }
  versoes(id) { try { return fs.readdirSync(path.join(this.dir.versoes, id)).filter((x) => x.endsWith('.json')).sort().reverse().map((x) => ({ v: x.replace('.json', ''), quando: new Date(Number(x.replace('.json', ''))).toISOString() })); } catch (e) { return []; } }
  versao(id, v) { if (!/^\d+$/.test(v)) throw new Error('Versão inválida.'); return JSON.parse(fs.readFileSync(path.join(this.dir.versoes, id, v + '.json'), 'utf8')); }
  duplicar(id) { const p = this.ler(id); const q = this.novo({ nome: p.nome + ' (cópia)' }); const c = { ...JSON.parse(JSON.stringify(p)), id: q.id, nome: q.nome, criadoEm: q.criadoEm }; this.salvar(q.id, c); return c; }
  apagar(id) { const arq = this._pArq(id); if (!fs.existsSync(arq)) throw new Error('Projeto não encontrado.'); fs.renameSync(arq, path.join(this.dir.lixeira, id + '-' + Date.now() + '.json')); return { ok: true }; }


  // ---------- a IA edita POR DENTRO (sem mouse e sem tela) ----------
  atualId() { if (this._atual) return this._atual; try { this._atual = JSON.parse(fs.readFileSync(path.join(this.raiz, 'atual.json'), 'utf8')).id; } catch (e) { this._atual = ''; } return this._atual; }
  setAtual(id) { this._atual = id; try { fs.writeFileSync(path.join(this.raiz, 'atual.json'), JSON.stringify({ id })); } catch (e) { /* ok */ } }
  rev(id) { const p = this.ler(id); return { rev: p.rev || 0, ultimaIA: p.ultimaIA || null }; }
  _snapIA(id) { const d = path.join(this.dir.versoes, id, 'ia'); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(this._pArq(id), path.join(d, Date.now() + '.json')); const L = fs.readdirSync(d).filter((x) => x.endsWith('.json')).sort(); for (const v of L.slice(0, Math.max(0, L.length - 30))) fs.renameSync(path.join(d, v), path.join(d, v + '.velho')); }
  _gravarIA(p, resumo, ia) {
    const atual = this.ler(p.id); p.rev = (atual.rev || 0) + 1; p.atualizadoEm = new Date().toISOString(); p.historicoIA = [...(atual.historicoIA || []), { quando: p.atualizadoEm, ia: ia || 'IA', resumo }].slice(-60); p.ultimaIA = { quando: p.atualizadoEm, ia: ia || 'IA', resumo };
    const arq = this._pArq(p.id); const tmp = arq + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(p)); fs.renameSync(tmp, arq);
  }
  _miniatura(arq, info) {
    try {
      if (info.tipo === 'audio') return ''; const f = this.ff(); if (!f) return '';
      const args = ['-hide_banner', '-loglevel', 'error']; if (info.tipo === 'video') args.push('-ss', String(Math.min(1, (info.dur || 2) * 0.1))); args.push('-i', arq, '-frames:v', '1', '-vf', 'scale=220:-2', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '5', '-');
      const r = spawnSync(f.caminho, args, { timeout: 20000, windowsHide: true, maxBuffer: 5e6 }); return r.status === 0 && r.stdout.length ? 'data:image/jpeg;base64,' + r.stdout.toString('base64') : '';
    } catch (e) { return ''; }
  }
  _projetoAlvo(a) {
    if (a.projetoId) return this.ler(String(a.projetoId));
    const id = this.atualId(); if (id) { try { return this.ler(id); } catch (e) { /* sumiu */ } }
    const L = this.listar(); if (L.length) return this.ler(L[0].id); return this.novo({ nome: 'Novo vídeo' });
  }
  async comando(a, ia) {
    a = a || {}; const acao = String(a.acao || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const { imv, empresa } = this.deps; const emp = empresa ? empresa() : {};
    if (acao === 'projetos') return { projetos: this.listar(), atual: this.atualId() };
    if (acao === 'novo') { const p = this.novo({ nome: a.nome || 'Novo vídeo' }); this.setAtual(p.id); this._gravarIA(p, 'Criou o projeto "' + p.nome + '".', ia); return { feito: ['Projeto criado e aberto.'], projeto: CMD.descrever(this.ler(p.id)) }; }
    if (acao === 'usar') { const p = this.ler(String(a.projetoId || '')); this.setAtual(p.id); return { projeto: CMD.descrever(p) }; }
    if (acao === 'listar_midia') return this.listarMidia(a.pasta);
    if (acao === 'criar_projeto') return this.criarProjetoAuto(a, ia);
    if (acao === 'controlar') { const t = this.controlarTarefa(String(a.tarefa_id || ''), String(a.controle || '')); return { tarefa: this.statusTarefa(t.id) }; }
    if (acao === 'status') return { tarefa: this.statusTarefa(String(a.tarefa_id || a.id || '')) };
    if (acao === 'abrir') { const p0 = a.projetoId ? this.ler(String(a.projetoId)) : this._projetoAlvo(a); this.setAtual(p0.id); let aberto = false; try { aberto = !!(this.deps.abrirTela && await this.deps.abrirTela()); } catch (e) { /* sem janela */ } return { projeto: CMD.descrever(p0), aberto, aviso: aberto ? 'GBI Studio aberto na tela com o projeto carregado.' : 'Projeto marcado como atual; abra o GBI Studio no programa para ver.' }; }
    if (acao === 'exportacao') { const j = this.verJob(String(a.id || '')); if (!j) throw new Error('Exportação não encontrada.'); return { exportacao: j, onde: j.estado === 'pronto' ? 'Pasta do Studio > exportados > ' + j.arquivo + '. O corretor baixa pelo botão Exportar do GBI Studio.' : '' }; }
    if (acao === 'cancelar') { const j = this.cancelar(String(a.id || '')); if (!j) throw new Error('Exportação não encontrada.'); return { exportacao: j }; }
    const p = this._projetoAlvo(a);
    if (acao === 'ver' || !acao) return { projeto: CMD.descrever(p), dica: 'Para mexer: acao "editar" com "comandos" (lista). Para trazer as fotos de um imóvel: acao "imovel".' };
    if (acao === 'desfazer') {
      const d = path.join(this.dir.versoes, p.id, 'ia'); let L = []; try { L = fs.readdirSync(d).filter((x) => x.endsWith('.json')).sort(); } catch (e) { /* nada */ }
      if (!L.length) throw new Error('Não há edição da IA para desfazer neste projeto.'); const arq = path.join(d, L[L.length - 1]); const o = JSON.parse(fs.readFileSync(arq, 'utf8'));
      o.rev = p.rev || 0; this._gravarIA(o, 'Desfez a última edição da IA.', ia); fs.renameSync(arq, arq + '.usado'); return { feito: ['Última edição da IA desfeita.'], projeto: CMD.descrever(this.ler(p.id)) };
    }
    if (acao === 'cortar_silencios') return this.cortarSilencios({ ...a, projetoId: p.id }, ia);
    if (acao === 'editar') {
      const cmds = Array.isArray(a.comandos) ? a.comandos : (a.comando ? [a.comando] : []); if (!cmds.length) throw new Error('Envie "comandos": uma lista, ex.: [{"op":"adicionar_texto","texto":"Casa à venda","ini":0,"dur":3,"modelo":"titulo"}].');
      if (cmds.length > 60) throw new Error('No máximo 60 comandos por vez.'); const c = JSON.parse(JSON.stringify(p)); const feito = CMD.aplicar(c, cmds);
      this._snapIA(p.id); this._gravarIA(c, feito.length > 1 ? feito.length + ' edições no vídeo (' + feito[0] + ')' : feito[0], ia); this.setAtual(p.id);
      return { feito, projeto: CMD.descrever(this.ler(p.id)), aviso: 'Pode desfazer com acao "desfazer". O corretor vê o resultado ao abrir o GBI Studio.' };
    }
    if (acao === 'imovel') {
      if (!imv) throw new Error('Imóveis indisponíveis.'); const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); const todos = imv.list();
      const i = a.imovelId ? todos.find((x) => x.id === a.imovelId) : todos.find((x) => norm(x.titulo).includes(norm(a.texto || a.nome || '@@'))) || (todos.length === 1 ? todos[0] : null);
      if (!i) throw new Error('Imóvel não encontrado. Use bm_imoveis para ver os ids.'); const c = JSON.parse(JSON.stringify(p)); this._snapIA(p.id); const novas = []; const ja = new Set((c.midias || []).map((m) => m.origem).filter(Boolean));
      for (const [lista, tipo] of [[i.fotos || [], 'foto'], [i.videos || [], 'video']]) for (const nome of lista) {
        const chave = 'imovel:' + i.id + ':' + nome; if (ja.has(chave)) continue; const fp = tipo === 'video' ? imv.videoPath(i.id, nome) : imv.fotoPath(i.id, nome); if (!fp) continue;
        const rec = this.copiarDe(fp, (tipo === 'video' ? 'video-' : 'foto-') + String(i.titulo || 'imovel').slice(0, 30) + require('path').extname(fp)); rec.origem = chave; rec.thumb = this._miniatura(this.arquivoDe(rec.id), rec); c.midias.push(rec); novas.push(rec.id);
      }
      c.imovelId = i.id; if (/^Novo v[ií]deo/i.test(c.nome)) c.nome = String(i.titulo).slice(0, 60); const feito = ['Trouxe ' + novas.length + ' arquivo(s) do imóvel "' + i.titulo + '" para a biblioteca (originais intactos).'];
      if (a.montar) { const r = CMD.montarImovel(c, i, emp, { dur_foto: a.dur_foto }); feito.push('Montei a sequência: ' + r.fotos + ' foto(s)/vídeo(s), ' + r.duracao + ' s, com os dados que existem no cadastro (' + r.usou.join(', ') + ').'); }
      this._gravarIA(c, feito.join(' '), ia); this.setAtual(c.id); return { feito, dadosDoImovel: CMD.dadosImovel(i, emp), projeto: CMD.descrever(this.ler(c.id)) };
    }
    if (acao === 'exportar') { const j = await this.exportarProjeto(p.id, { qualidade: a.qualidade, nome: a.nome, formato: a.formato }); this._gravarIA({ ...this.ler(p.id) }, 'Iniciou a exportação do MP4.', ia); return { exportacao: j, aviso: 'Acompanhe com acao "exportacao" e o id. Quando ficar "pronto", o arquivo está na pasta do Studio (exportados).' }; }
    throw new Error('Ação desconhecida. Use: projetos, novo, usar, ver, imovel, editar, desfazer, exportar, exportacao, cancelar, listar_midia, criar_projeto, cortar_silencios, status, abrir.');
  }
  // exporta sem a tela aberta: os textos são desenhados por uma janela escondida do programa
  async exportarProjeto(id, opcoes = {}) {
    const proj = this.ler(id); const textos = (proj.clipes || []).filter((c) => { const f = (proj.faixas || []).find((x) => x.id === c.faixa); return c.texto && f && f.tipo === 'texto' && !f.oculta; }); const pngs = {};
    if (textos.length) {
      if (!this.renderTextos) throw new Error('Este projeto tem textos, e o desenho dos textos não está disponível aqui.');
      const fmt = { ...(proj.formato || {}), ...(opcoes.formato || {}) }; const r = await this.renderTextos({ ...proj, formato: fmt });
      for (const x of r || []) { const pid = rid(); fs.writeFileSync(path.join(this.dir.tmp, pid + '.png'), Buffer.from(String(x.png).replace(/^data:image\/png;base64,/, ''), 'base64')); pngs[x.clipId] = pid; }
    }
    return this.exportar(proj, { ...opcoes, pngs });
  }

  // ---------- exportação ----------
  exportar(proj, opcoes = {}) {
    const f = this.exigeFfmpeg();
    const fmt = { ...(proj.formato || {}), ...(opcoes.formato || {}) };
    const { w: W, h: H } = tamanhoQuadro(fmt);
    const fps = [24, 25, 30, 50, 60].includes(Number(fmt.fps)) ? Number(fmt.fps) : 30;
    const midias = {};
    for (const c of proj.clipes || []) {
      if (!c.midia || midias[c.midia]) continue;
      const arq = this.arquivoDe(c.midia); const info = this.info(c.midia);
      if (!arq || !info) throw new Error('O arquivo "' + (c.nomeMidia || c.midia) + '" não está mais na pasta do Studio. Importe de novo.');
      midias[c.midia] = { arquivo: arq, info };
    }
    const pngs = {};
    for (const [cid, pid] of Object.entries(opcoes.pngs || {})) { const a = path.join(this.dir.tmp, String(pid) + '.png'); if (/^[a-f0-9]{16}$/.test(String(pid)) && fs.existsSync(a)) pngs[cid] = a; }
    const cmd = montarComando(proj, { midias, pngs, fps, W, H });
    const q = { rapida: ['ultrafast', 26], boa: ['veryfast', 21], maxima: ['medium', 17] }[opcoes.qualidade] || ['veryfast', 21];
    const nome = seguro(opcoes.nome || proj.nome || 'video').replace(/\.mp4$/i, '');
    const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    const saida = path.join(this.dir.saida, `${nome}-${ts}.mp4`);
    const id = rid(); const filtroTxt = cmd.filtros.join(';\n');
    const args = ['-y', '-hide_banner', '-nostats', '-progress', 'pipe:1', '-loglevel', 'error', ...cmd.entradas];
    let scriptArq = null;
    if (filtroTxt.length > 12000) { scriptArq = path.join(this.dir.tmp, id + '.filtro.txt'); fs.writeFileSync(scriptArq, filtroTxt); args.push(f.novo ? '-/filter_complex' : '-filter_complex_script', scriptArq); } else args.push('-filter_complex', filtroTxt);
    args.push('-map', '[vout]'); if (cmd.temAudio) args.push('-map', '[aout]');
    args.push('-c:v', 'libx264', '-preset', q[0], '-crf', String(q[1]), '-pix_fmt', 'yuv420p', '-r', String(fps));
    if (cmd.temAudio) args.push('-c:a', 'aac', '-b:a', '192k', '-ar', '44100'); else args.push('-an');
    args.push('-t', f3(cmd.total), '-movflags', '+faststart', saida);
    const job = { id, estado: 'rodando', pct: 0, total: cmd.total, w: W, h: H, fps, nome: path.basename(saida), saida, tamanho: 0, erro: '', inicio: Date.now(), velocidade: '', temAudio: cmd.temAudio, projeto: proj.id };
    this.jobs.set(id, job);
    const p = spawn(f.caminho, args, { windowsHide: true }); job._p = p; let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-3000); });
    let buf = '';
    p.stdout.on('data', (d) => {
      buf += d; const ls = buf.split(/\r?\n/); buf = ls.pop();
      for (const l of ls) {
        const m = /^out_time_(?:us|ms)=(\d+)/.exec(l); if (m) { job.pct = Math.min(99, Math.round(Number(m[1]) / 1e6 / cmd.total * 100)); }
        const s = /^speed=\s*(\S+)/.exec(l); if (s) job.velocidade = s[1];
        const t = /^total_size=(\d+)/.exec(l); if (t) job.tamanho = Number(t[1]);
      }
    });
    p.on('error', (e) => { job.estado = 'erro'; job.erro = 'Não consegui iniciar o FFmpeg: ' + e.message; });
    p.on('close', (code) => {
      if (scriptArq) try { fs.unlinkSync(scriptArq); } catch (e) { /* ok */ }
      if (job.estado === 'cancelado') { try { fs.unlinkSync(saida); } catch (e) { /* ok */ } return; }
      if (code === 0 && fs.existsSync(saida)) { job.estado = 'pronto'; job.pct = 100; job.tamanho = fs.statSync(saida).size; }
      else if (job.estado !== 'erro') { job.estado = 'erro'; job.erro = 'A exportação falhou. ' + (err.split(/\r?\n/).filter(Boolean).slice(-3).join(' ') || 'Código ' + code); }
      job.fim = Date.now();
    });
    return this.verJob(id);
  }
  verJob(id) { const j = this.jobs.get(id); if (!j) return null; const { _p, saida, ...o } = j; return { ...o, arquivo: saida ? path.basename(saida) : '' }; }
  cancelar(id) { const j = this.jobs.get(id); if (!j) return null; if (j.estado === 'rodando') { j.estado = 'cancelado'; try { j._p.kill(); } catch (e) { /* ok */ } } return this.verJob(id); }
  arquivoExportado(id) { const j = this.jobs.get(id); return j && j.estado === 'pronto' ? j.saida : null; }
}

require('./studio_auto').instalar(Studio);
module.exports = { Studio, montarComando, tamanhoQuadro, achaFfmpeg, lerInfo, tempoTotal };
