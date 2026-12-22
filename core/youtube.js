'use strict';
// Comentários do YouTube pela API oficial (chave gratuita do Google; cota diária de 10.000 unidades).
const API = 'https://www.googleapis.com/youtube/v3';

async function get(fetchImpl, path, params, key) {
  const u = new URL(API + path);
  for (const [k, v] of Object.entries({ ...params, key })) u.searchParams.set(k, v);
  const res = await fetchImpl(u.toString());
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error('YouTube: ' + ((j.error && j.error.message) || res.status)); const mot = JSON.stringify((j.error && j.error.errors) || ''); if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i.test(mot) && !/commentsDisabled/.test(mot)) e.cota = true; if (/commentsDisabled/.test(mot)) e.semComentarios = true; throw e; }
  return j;
}

// Aceita @canal, /channel/UC…, /c/nome, /user/nome, nome direto, watch?v=, youtu.be, shorts, m.youtube.com.
function dec(x) { try { return decodeURIComponent(x); } catch (e) { return x; } }
function parseEntrada(txt) {
  const t = String(txt || '').trim();
  if (!t) return null;
  let m = t.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/live\/|\/embed\/)([\w-]{11})/);
  if (m) return { video: m[1] };
  m = t.match(/youtube\.com\/(@[^/?#\s]+)/) || t.match(/^(@[^/?#\s]+)$/);
  if (m) return { handle: dec(m[1]) };
  m = t.match(/youtube\.com\/channel\/(UC[\w-]{20,})/) || t.match(/^(UC[\w-]{20,})$/);
  if (m) return { canal: m[1] };
  m = t.match(/youtube\.com\/user\/([^/?#\s]+)/);
  if (m) return { usuario: dec(m[1]) };
  m = t.match(/youtube\.com\/c\/([^/?#\s]+)/);
  if (m) return { custom: dec(m[1]) };
  m = t.match(/^https?:\/\/(?:www\.|m\.)?youtube\.com\/([^/?#\s]+)\/?(?:[?#].*)?$/);
  if (m && !/^(watch|playlist|results|feed|channel|user|c|shorts|live|embed|@)$/i.test(m[1])) return { custom: dec(m[1]) };
  if (/^[\w-]{11}$/.test(t) && /[A-Z0-9-]/.test(t)) return { video: t };
  if (/^[\p{L}\p{N}._-]{3,60}$/u.test(t)) return { handle: '@' + t };
  return null;
}
// chave única para não duplicar a mesma entrada (link do canal, @, vídeo…)
function chave(txt) {
  const e = parseEntrada(txt); if (!e) return String(txt || '').trim().toLowerCase();
  if (e.video) return 'v:' + e.video; if (e.canal) return 'c:' + e.canal; if (e.handle) return 'h:' + e.handle.toLowerCase();
  if (e.usuario) return 'u:' + e.usuario.toLowerCase(); return 'x:' + String(e.custom).toLowerCase();
}
function ehCota(err) { return !!(err && err.cota); }

// Descobre o canal (id + lista de envios) a partir de qualquer tipo de link.
async function resolverCanal(fetchImpl, key, ent) {
  const base = { part: 'snippet,contentDetails' };
  const pega = (c) => { const it = c.items && c.items[0]; if (!it) return null; return { id: it.id, titulo: (it.snippet || {}).title || '', uploads: it.contentDetails.relatedPlaylists.uploads }; };
  let r = null;
  if (ent.canal) r = pega(await get(fetchImpl, '/channels', { ...base, id: ent.canal }, key));
  else if (ent.handle) r = pega(await get(fetchImpl, '/channels', { ...base, forHandle: ent.handle }, key));
  else if (ent.usuario) { r = pega(await get(fetchImpl, '/channels', { ...base, forUsername: ent.usuario }, key)); if (!r) r = pega(await get(fetchImpl, '/channels', { ...base, forHandle: '@' + ent.usuario }, key)); }
  else if (ent.custom) {
    r = pega(await get(fetchImpl, '/channels', { ...base, forHandle: '@' + ent.custom.replace(/\s+/g, '') }, key));
    if (!r) { const s = await get(fetchImpl, '/search', { part: 'snippet', type: 'channel', q: ent.custom, maxResults: 1 }, key); const id = s.items && s.items[0] && s.items[0].snippet.channelId; if (id) r = pega(await get(fetchImpl, '/channels', { ...base, id }, key)); }
  }
  if (!r || !r.uploads) throw new Error('canal não encontrado');
  return r;
}

// Lista os vídeos do canal, página por página (50 por vez), até o fim ou até "max".
async function listarVideos(fetchImpl, key, uploads, max = 99999, aoPagina) {
  const out = []; let pageToken = '';
  do {
    const params = { part: 'snippet', playlistId: uploads, maxResults: Math.min(50, max - out.length) }; if (pageToken) params.pageToken = pageToken;
    const p = await get(fetchImpl, '/playlistItems', params, key);
    for (const i of (p.items || [])) { const id = i.snippet && i.snippet.resourceId && i.snippet.resourceId.videoId; if (id) out.push({ id, titulo: i.snippet.title || '', publicado: i.snippet.publishedAt || '' }); }
    pageToken = p.nextPageToken || ''; if (aoPagina) aoPagina(out.length);
  } while (pageToken && out.length < max);
  return out;
}

async function videosDoCanal(fetchImpl, key, ent, max = 99999) {
  const c = await resolverCanal(fetchImpl, key, ent);
  return listarVideos(fetchImpl, key, c.uploads, max);
}

async function detalhesVideo(fetchImpl, key, id) {
  const j = await get(fetchImpl, '/videos', { part: 'snippet', id }, key); const sn = ((j.items || [])[0] || {}).snippet || {};
  return { titulo: sn.title || '', descricao: String(sn.description || '').slice(0, 1500), canal: sn.channelTitle || '' };
}

// Comentários + respostas. max = quantos comentários principais (padrão 100, como antes); max=Infinity lê tudo (até 100 páginas).
async function comentariosDoVideo(fetchImpl, key, v, max = 100, opc = {}) {
  const out = []; let pageToken = '', paginas = 0, threads = 0; const todos = max === Infinity || opc.respostas;
  do {
    const params = { part: todos ? 'snippet,replies' : 'snippet', videoId: v.id, maxResults: Math.min(100, max === Infinity ? 100 : max - threads), order: 'time', textFormat: 'plainText' }; if (pageToken) params.pageToken = pageToken;
    const j = await get(fetchImpl, '/commentThreads', params, key); paginas++;
    for (const it of (j.items || [])) {
      threads++; const sn = it.snippet.topLevelComment.snippet;
      const mk = (s, id, resp) => ({ videoId: v.id, videoTitulo: v.titulo || '', autor: s.authorDisplayName, texto: s.textDisplay, quando: s.publishedAt, respostas: resp ? 0 : (it.snippet.totalReplyCount || 0), resposta: !!resp,
        link: `https://www.youtube.com/watch?v=${v.id}&lc=${id}`, canalUrl: (s.authorChannelUrl || '') });
      out.push(mk(sn, it.id, false));
      if (todos) {
        const emb = (it.replies && it.replies.comments) || []; let reps = emb;
        if ((it.snippet.totalReplyCount || 0) > emb.length) { try { reps = []; let pt = ''; do { const q = { part: 'snippet', parentId: it.id, maxResults: 100, textFormat: 'plainText' }; if (pt) q.pageToken = pt; const r = await get(fetchImpl, '/comments', q, key); reps.push(...(r.items || [])); pt = r.nextPageToken || ''; } while (pt); } catch (e) { if (e.cota) throw e; reps = emb; } }
        for (const r of reps) out.push(mk(r.snippet, r.id, true));
      }
    }
    pageToken = j.nextPageToken || '';
  } while (pageToken && paginas < 100 && (max === Infinity || threads < max));
  return out;
}

async function buscarComentarios({ apiKey, entradas, videosPorCanal = 99999, fetchImpl = globalThis.fetch }) {
  if (!apiKey) throw new Error('Cole a chave da API do YouTube em Configurações.');
  const out = [], erros = [];
  for (const e of entradas) {
    const ent = parseEntrada(e);
    if (!ent) { erros.push('Não entendi: ' + e); continue; }
    try {
      const vids = ent.video ? [{ id: ent.video, titulo: '' }] : await videosDoCanal(fetchImpl, apiKey, ent, videosPorCanal);
      for (const v of vids) out.push(...(await comentariosDoVideo(fetchImpl, apiKey, v)));
    } catch (err) { erros.push(e + ': ' + err.message); }
  }
  return { comentarios: out, erros };
}

module.exports = { detalhesVideo, buscarComentarios, parseEntrada, comentariosDoVideo, chave, resolverCanal, listarVideos, videosDoCanal, ehCota };
