'use strict';
// GBI Studio — trabalho automático em segundo plano: achar vídeos numa pasta, importar (copiando) e CORTAR AS PAUSAS.
// Nada aqui altera ou apaga o arquivo original: ele só é lido e copiado.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const CMD = require('./studio_cmd');

const EXT = {
  video: ['.mp4', '.mov', '.mkv', '.avi', '.m4v', '.webm', '.mts', '.m2ts', '.mxf', '.wmv', '.mpg', '.mpeg', '.3gp'],
  imagem: ['.jpg', '.jpeg', '.png', '.webp', '.bmp'],
  audio: ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.wma', '.opus'],
};
const tipoPorExt = (f) => { const e = path.extname(f).toLowerCase(); return Object.keys(EXT).find((k) => EXT[k].includes(e)) || ''; };
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const rid = () => crypto.randomBytes(6).toString('hex');
const natural = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' });

// pastas em que o Studio pode olhar (somente leitura): Área de Trabalho (inclusive a do OneDrive), Documentos, Vídeos, Downloads, Imagens
function pastasPermitidas(extra) {
  const h = os.homedir(); const nomes = ['Desktop', 'Área de Trabalho', 'Documents', 'Documentos', 'Videos', 'Vídeos', 'Downloads', 'Pictures', 'Imagens', 'Music', 'Músicas'];
  const bases = [h]; try { for (const d of fs.readdirSync(h)) if (/^OneDrive/i.test(d)) bases.push(path.join(h, d)); } catch (e) { /* ok */ }
  const o = new Set((extra || []).filter(Boolean)); for (const b of bases) for (const n of nomes) o.add(path.join(b, n));
  return [...o].filter((p) => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } });
}
function dentro(raiz, alvo) { const r = path.resolve(raiz), a = path.resolve(alvo); const rel = path.relative(r, a); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); }
function permitido(roots, alvo) { let real = alvo; try { real = fs.realpathSync(alvo); } catch (e) { return false; } return roots.some((r) => { let rr = r; try { rr = fs.realpathSync(r); } catch (e) { /* ok */ } return dentro(rr, real) || dentro(r, alvo); }); }

function acharPasta(roots, pasta) {
  const p = String(pasta || '').trim(); if (!p) throw new Error('Diga o nome da pasta (ex.: "Canon").');
  if (path.isAbsolute(p)) { if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new Error('Pasta não encontrada: ' + p); if (!permitido(roots, p)) throw new Error('Por segurança o Studio só olha Área de Trabalho, Documentos, Vídeos, Downloads e Imagens.'); return { escolhida: p, outras: [] }; }
  const alvo = norm(p); const achadas = [];
  for (const r of roots) {
    let l1 = []; try { l1 = fs.readdirSync(r, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch (e) { continue; }
    for (const d of l1) { if (norm(d.name) === alvo) achadas.push(path.join(r, d.name)); }
    for (const d of l1) { let l2 = []; try { l2 = fs.readdirSync(path.join(r, d.name), { withFileTypes: true }).filter((x) => x.isDirectory()); } catch (e) { continue; } for (const x of l2) if (norm(x.name) === alvo) achadas.push(path.join(r, d.name, x.name)); }
  }
  if (!achadas.length) for (const r of roots) { try { for (const d of fs.readdirSync(r, { withFileTypes: true })) if (d.isDirectory() && norm(d.name).includes(alvo)) achadas.push(path.join(r, d.name)); } catch (e) { /* ok */ } }
  const uniq = [...new Set(achadas)]; if (!uniq.length) throw new Error('Não achei a pasta "' + p + '" na Área de Trabalho, Documentos, Vídeos, Downloads ou Imagens (inclusive no OneDrive).');
  return { escolhida: uniq[0], outras: uniq.slice(1) };
}
function listarArquivos(dir, tipos) { let o = []; try { o = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile() && tipoPorExt(d.name) && (!tipos || tipos.includes(tipoPorExt(d.name)))).map((d) => d.name); } catch (e) { /* ok */ } return o.sort(natural); }

// ---------- detector de fala (VAD) por energia ----------
// Lê o áudio (mono, 16 kHz, só a faixa da voz), mede a energia a cada 20 ms e separa FALA de RUÍDO DE FUNDO:
// o limite é calculado do próprio áudio (entre o chão de ruído e o nível da fala) e trechos curtos demais (estalos, batidas) não contam como fala.
function medirEnergia(ff, arq, dur, progresso) {
  return new Promise((ok, no) => {
    const p = spawn(ff, ['-v', 'error', '-i', arq, '-vn', '-ac', '1', '-ar', '16000', '-af', 'highpass=f=100,lowpass=f=3800', '-f', 's16le', '-'], { windowsHide: true });
    const FR = 320; let resto = Buffer.alloc(0); let db = new Float32Array(Math.max(1000, Math.ceil((dur || 60) * 50) + 100)); let n = 0; let err = ''; let bytes = 0;
    p.stderr.on('data', (d) => { err = (err + d).slice(-500); });
    p.stdout.on('data', (b) => {
      bytes += b.length; let buf = resto.length ? Buffer.concat([resto, b]) : b; const frames = Math.floor(buf.length / (FR * 2));
      for (let f = 0; f < frames; f++) { let s = 0; const o = f * FR * 2; for (let i = 0; i < FR; i++) { const v = buf.readInt16LE(o + i * 2) / 32768; s += v * v; } if (n >= db.length) { const nb = new Float32Array(db.length * 2); nb.set(db); db = nb; } db[n++] = 10 * Math.log10(s / FR + 1e-10); }
      resto = buf.subarray(frames * FR * 2); if (progresso && dur) progresso(Math.min(1, bytes / 32000 / dur));
    });
    p.on('error', no); p.on('close', (c) => { if (c !== 0 && n === 0) return no(new Error('Não consegui ler o áudio. ' + err)); ok(db.subarray(0, n)); });
  });
}
function pct(arr, q) { const c = Float32Array.from(arr).sort(); return c[Math.min(c.length - 1, Math.max(0, Math.floor(q * (c.length - 1))))]; }
function falasDe(db) {
  const piso = pct(db, 0.1), voz = pct(db, 0.95); if (voz - piso < 8) return { falas: null, piso, voz, motivo: 'O áudio quase não tem diferença entre fala e ruído de fundo (diferença de ' + Math.round(voz - piso) + ' dB).' };
  const lim = piso + 0.4 * (voz - piso); const T = 0.02; const runs = []; let ini = -1;
  for (let i = 0; i <= db.length; i++) { const v = i < db.length && db[i] > lim; if (v && ini < 0) ini = i; else if (!v && ini >= 0) { runs.push([ini * T, i * T]); ini = -1; } }
  // junta pausas curtíssimas entre sílabas (< 0,25 s) e derruba trechos curtos isolados (estalo, batida, tosse seca: < 0,15 s)
  const j = []; for (const r of runs) { const u = j[j.length - 1]; if (u && r[0] - u[1] < 0.25) u[1] = r[1]; else j.push([r[0], r[1]]); }
  const falas = j.filter((r, i) => { if (r[1] - r[0] >= 0.15) return true; const a = i > 0 ? r[0] - j[i - 1][1] : 9; const b = i < j.length - 1 ? j[i + 1][0] - r[1] : 9; return !(a > 0.3 && b > 0.3); });
  return { falas, piso, voz, lim, duracao: db.length * T };
}
// trechos do arquivo a MANTER: corta só pausas >= minimo; mantém a margem antes e depois da fala
function manter(falas, dur, minimo, margem) {
  if (!falas.length) return [];
  const g = []; for (const f of falas) { const u = g[g.length - 1]; if (u && f[0] - u[1] < minimo) u[1] = f[1]; else g.push([f[0], f[1]]); }
  const out = [];
  g.forEach((x, i) => { const a = (i === 0 && x[0] < minimo) ? 0 : Math.max(0, x[0] - margem); const b = (i === g.length - 1 && dur - x[1] < minimo) ? dur : Math.min(dur, x[1] + margem); const u = out[out.length - 1]; if (u && a <= u[1]) u[1] = Math.max(u[1], b); else out.push([a, b]); });
  return out;
}

function instalar(Studio) {
  const P = Studio.prototype;
  P._roots = function () { return pastasPermitidas(this.deps && this.deps.pastas ? this.deps.pastas() : []); };
  P.listarMidia = function (pasta) {
    const roots = this._roots(); const { escolhida, outras } = acharPasta(roots, pasta); const nomes = listarArquivos(escolhida);
    const arqs = nomes.slice(0, 200).map((n, i) => { const c = path.join(escolhida, n); let st = {}; try { st = fs.statSync(c); } catch (e) { /* ok */ } const o = { nome: n, caminho: c, tipo: tipoPorExt(n), tamanhoMB: Math.round((st.size || 0) / 1048576 * 10) / 10 }; if (i < 40 && this.ff()) { try { const inf = this.sondar(c); o.duracao = Math.round(inf.dur * 10) / 10; if (inf.w) o.resolucao = inf.w + 'x' + inf.h; o.temAudio = inf.temAudio; } catch (e) { o.aviso = 'não consegui ler'; } } return o; });
    return { pasta: escolhida, outrasPastasComEsseNome: outras, total: nomes.length, arquivos: arqs, aviso: 'Só leitura: os originais não são alterados.' };
  };
  P._ponto = async function (t) { while (t.pausado && !t.cancelado) await new Promise((r) => setTimeout(r, 300)); if (t.cancelado) throw new Error('Parado por você.'); };
  P._tarefa = function (tipo, titulo) { const t = { id: rid(), tipo, titulo, estado: 'rodando', pct: 0, etapa: 'começando', inicio: Date.now(), resultado: null, erro: '' }; this.tarefas = this.tarefas || new Map(); this.tarefas.set(t.id, t); return t; };
  P.controlarTarefa = function (id, acao) { const t = (this.tarefas || new Map()).get(id); if (!t) throw new Error('Tarefa não encontrada.'); if (t.estado !== 'rodando') return t; if (acao === 'parar') t.cancelado = true; else if (acao === 'pausar') t.pausado = true; else if (acao === 'continuar') t.pausado = false; return t; };
  P.statusTarefa = function (id) { const t = (this.tarefas || new Map()).get(id); if (!t) throw new Error('Tarefa não encontrada.'); return { ...t, segundos: Math.round(((t.fim || Date.now()) - t.inicio) / 1000) }; };

  P.criarProjetoAuto = function (a, ia) {
    const roots = this._roots(); let arquivos = [];
    const pasta = a.pasta ? acharPasta(roots, a.pasta).escolhida : '';
    const lista = Array.isArray(a.arquivos) && a.arquivos.length ? a.arquivos : (pasta ? listarArquivos(pasta, ['video', 'imagem', 'audio']) : []);
    if (!lista.length) throw new Error('Diga "arquivos" (nomes ou caminhos) ou uma "pasta" com vídeos.');
    for (const x of lista) { let c = String(x); if (!path.isAbsolute(c)) { if (!pasta) throw new Error('Para usar só o nome do arquivo, informe também a "pasta".'); const alvo = norm(c); const nome = listarArquivos(pasta).find((n) => norm(n) === alvo) || listarArquivos(pasta).find((n) => norm(n).includes(alvo)); if (!nome) throw new Error('Arquivo "' + c + '" não está na pasta.'); c = path.join(pasta, nome); } if (!permitido(roots, c)) throw new Error('Arquivo fora das pastas permitidas: ' + c); if (!fs.existsSync(c)) throw new Error('Arquivo não existe: ' + c); if (!tipoPorExt(c)) throw new Error('Tipo de arquivo não suportado: ' + path.basename(c)); arquivos.push(c); }
    if (arquivos.length > 60) throw new Error('No máximo 60 arquivos por projeto.');
    this.exigeFfmpeg(); const proj = this.novo({ nome: a.nome || (pasta ? 'Vídeo ' + path.basename(pasta) : 'Novo vídeo') }); const t = this._tarefa('importar', 'Importando ' + arquivos.length + ' arquivo(s)'); t.projeto_id = proj.id;
    (async () => {
      try {
        const c = this.ler(proj.id); let tot = arquivos.reduce((s, f) => s + (fs.statSync(f).size || 0), 0) || 1; let feito = 0; const fv = c.faixas.find((f) => f.tipo === 'video'); const fa = c.faixas.find((f) => f.tipo === 'musica'); let at = 0; let primeiro = null;
        for (const [i, arq] of arquivos.entries()) {
          await this._ponto(t);
          t.etapa = 'copiando ' + (i + 1) + ' de ' + arquivos.length + ': ' + path.basename(arq); const id = rid() + rid().slice(0, 4); const dest = path.join(this.dir.midia, id.slice(0, 16) + path.extname(arq).toLowerCase());
          await fs.promises.copyFile(arq, dest); feito += fs.statSync(arq).size; t.pct = Math.round(feito / tot * 90);
          const rec = this._registrar(id.slice(0, 16), dest, path.basename(arq)); rec.origem = 'pasta:' + arq; rec.thumb = this._miniatura(dest, rec); c.midias.push(rec);
          if (rec.tipo === 'audio') { c.clipes.push({ id: 'c' + rid().slice(0, 7), faixa: fa.id, midia: rec.id, ini: 0, dur: rec.dur, corte: 0, vel: 1, vol: 60, escala: 100, x: 0, y: 0, rot: 0, op: 100, fadeIn: 0, fadeOut: 0, brilho: 0, contraste: 0, saturacao: 0, nomeMidia: rec.nome }); continue; }
          if (!primeiro && rec.tipo === 'video') primeiro = rec; const dur = rec.tipo === 'imagem' ? 4 : Math.max(0.2, rec.dur);
          c.clipes.push({ id: 'c' + rid().slice(0, 7), faixa: fv.id, midia: rec.id, ini: at, dur, corte: 0, vel: 1, vol: 100, escala: 100, x: 0, y: 0, rot: 0, op: 100, ajuste: 'cobrir', fadeIn: 0, fadeOut: 0, brilho: 0, contraste: 0, saturacao: 0, nomeMidia: rec.nome }); at += dur;
        }
        if (primeiro) { c.formato = c.formato || {}; c.formato.aspecto = primeiro.w >= primeiro.h ? '16:9' : '9:16'; c.formato.res = Math.min(primeiro.w, primeiro.h) >= 1080 ? 1080 : 720; const f = primeiro.fps || 30; c.formato.fps = [24, 25, 30, 50, 60].reduce((b, x) => (Math.abs(x - f) < Math.abs(b - f) ? x : b), 30); }
        this._gravarIA(c, 'Importou ' + arquivos.length + ' arquivo(s) para o projeto "' + c.nome + '".', ia); this.setAtual(c.id); t.pct = 100; t.estado = 'pronto'; t.etapa = 'concluído'; t.resultado = { projeto_id: c.id, importados: arquivos.length, duracaoTotal: Math.round(CMD.totalDe(c) * 10) / 10, formato: c.formato, aviso: 'Os originais continuam intactos onde estavam.' }; t.fim = Date.now();
      } catch (e) { t.estado = t.cancelado ? 'parado' : 'erro'; t.erro = e.message; t.fim = Date.now(); }
    })();
    return { tarefa_id: t.id, projeto_id: proj.id, arquivos: arquivos.map((x) => path.basename(x)), aviso: 'Importando em segundo plano. Acompanhe com studio_status.' };
  };

  P.cortarSilencios = function (a, ia) {
    const p0 = this._projetoAlvo(a); const minimo = Math.min(10, Math.max(0.2, Number(a.silencio_minimo) || 0.7)); const margem = Math.min(1, Math.max(0, a.margem == null ? 0.15 : Number(a.margem)));
    const ff = this.exigeFfmpeg().caminho; const t = this._tarefa('silencios', 'Cortando pausas'); t.projeto_id = p0.id;
    (async () => {
      try {
        const base = this.ler(p0.id); const c = JSON.parse(JSON.stringify(base)); const cortes = []; const cache = new Map();
        const videos = c.clipes.filter((k) => { const f = c.faixas.find((x) => x.id === k.faixa); const m = c.midias.find((x) => x.id === k.midia); return f && f.tipo === 'video' && !f.mudo && m && m.tipo === 'video' && m.temAudio; });
        if (!videos.length) throw new Error('Não há vídeo com som na linha do tempo deste projeto.');
        const midiasUsadas = [...new Set(videos.map((k) => k.midia))]; let k0 = 0;
        for (const mid of midiasUsadas) { await this._ponto(t); const m = c.midias.find((x) => x.id === mid); t.etapa = 'ouvindo ' + m.nome + ' (' + (k0 + 1) + '/' + midiasUsadas.length + ')'; const arq = this.arquivoDe(mid); const db = await medirEnergia(ff, arq, m.dur, (f) => { t.pct = Math.round((k0 + f) / midiasUsadas.length * 85); }); cache.set(mid, falasDe(db)); k0++; }
        await this._ponto(t); t.etapa = 'cortando'; const antes = CMD.totalDe(c); const novos = []; let aviso = '';
        for (const fa of c.faixas.filter((f) => f.tipo === 'video')) {
          const doTrilho = c.clipes.filter((k) => k.faixa === fa.id).sort((x, y) => x.ini - y.ini); let removido = 0;
          for (const k of doTrilho) {
            const an = cache.get(k.midia); const m = c.midias.find((x) => x.id === k.midia);
            if (!an || !an.falas || !an.falas.length || !videos.includes(k)) { if (an && !an.falas) aviso = an.motivo; k.ini = Math.max(0, k.ini - removido); novos.push(k); continue; }
            const vel = k.vel || 1; const a0 = k.corte || 0, b0 = a0 + k.dur * vel; const keep = manter(an.falas, m.dur, minimo, margem).map(([x, y]) => [Math.max(x, a0), Math.min(y, b0)]).filter(([x, y]) => y - x >= 0.1);
            let cur = Math.max(0, k.ini - removido); let usado = 0; const inicioClipe = cur;
            if (!keep.length) { removido += k.dur; cortes.push({ clipe: k.id, de: Math.round(a0 * 100) / 100, ate: Math.round(b0 * 100) / 100, duracao: Math.round((b0 - a0) * 100) / 100, motivo: 'sem fala' }); continue; }
            let pos = a0; for (const [x, y] of keep) { if (x - pos >= 0.05) cortes.push({ clipe: k.id, de: Math.round(pos * 100) / 100, ate: Math.round(x * 100) / 100, duracao: Math.round((x - pos) * 100) / 100 }); const n = JSON.parse(JSON.stringify(k)); n.id = 'c' + rid().slice(0, 7); n.corte = x; n.dur = (y - x) / vel; n.ini = cur; n.fadeIn = 0.03; n.fadeOut = 0.03; novos.push(n); cur += n.dur; usado += n.dur; pos = y; }
            if (b0 - pos >= 0.05) cortes.push({ clipe: k.id, de: Math.round(pos * 100) / 100, ate: Math.round(b0 * 100) / 100, duracao: Math.round((b0 - pos) * 100) / 100 }); removido += k.dur - usado; void inicioClipe;
          }
        }
        c.clipes = [...c.clipes.filter((k) => !c.faixas.find((f) => f.id === k.faixa && f.tipo === 'video')), ...novos];
        const depois = CMD.totalDe(c); const tirado = Math.round((antes - depois) * 100) / 100;
        if (!cortes.length) { t.estado = 'pronto'; t.pct = 100; t.etapa = 'concluído'; t.resultado = { alterado: false, antes: Math.round(antes * 100) / 100, depois: Math.round(antes * 100) / 100, cortes: [], aviso: aviso || 'Não achei pausas maiores que ' + minimo + ' s para cortar.' }; t.fim = Date.now(); return; }
        this._snapIA(p0.id); this._gravarIA(c, 'Cortou ' + cortes.length + ' pausa(s): ' + tirado + ' s a menos (de ' + Math.round(antes) + ' s para ' + Math.round(depois) + ' s).', ia); this.setAtual(p0.id);
        t.estado = 'pronto'; t.pct = 100; t.etapa = 'concluído'; t.fim = Date.now();
        t.resultado = { alterado: true, antes: Math.round(antes * 100) / 100, depois: Math.round(depois * 100) / 100, removido: tirado, parametros: { silencio_minimo: minimo, margem }, cortes: cortes.slice(0, 80), totalCortes: cortes.length, aviso: (aviso ? aviso + ' ' : '') + 'O original não foi mexido. Para voltar: studio_desfazer. Fala x ruído é separada pelo volume e pela duração (não entende palavras).' };
      } catch (e) { t.estado = t.cancelado ? 'parado' : 'erro'; t.erro = e.message; t.fim = Date.now(); }
    })();
    return { tarefa_id: t.id, projeto_id: p0.id, aviso: 'Processando em segundo plano. Acompanhe com studio_status.' };
  };
}
module.exports = { instalar, pastasPermitidas, acharPasta, listarArquivos, medirEnergia, falasDe, manter, tipoPorExt };
