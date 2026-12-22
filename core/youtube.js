'use strict';
// Comentários do YouTube pela API oficial (chave gratuita do Google; cota diária de 10.000 unidades).
const API = 'https://www.googleapis.com/youtube/v3';

async function get(fetchImpl, path, params, key) {
  const u = new URL(API + path);
  for (const [k, v] of Object.entries({ ...params, key })) u.searchParams.set(k, v);
  const res = await fetchImpl(u.toString());
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('YouTube: ' + ((j.error && j.error.message) || res.status));
  return j;
}

// Aceita @canal, link de canal, ID de canal (UC...), link de vídeo ou ID de vídeo (11 caracteres).
function parseEntrada(txt) {
  const t = String(txt || '').trim();
  if (!t) return null;
  let m = t.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/)([\w-]{11})/);
  if (m) return { video: m[1] };
  m = t.match(/youtube\.com\/(@[\w.\-]+)/) || t.match(/^(@[\w.\-]+)$/);
  if (m) return { handle: m[1] };
  m = t.match(/youtube\.com\/channel\/(UC[\w-]{20,})/) || t.match(/^(UC[\w-]{20,})$/);
  if (m) return { canal: m[1] };
  if (/^[\w-]{11}$/.test(t)) return { video: t };
  return null;
}

async function videosDoCanal(fetchImpl, key, ent, max) {
  const params = { part: 'contentDetails' };
  if (ent.handle) params.forHandle = ent.handle; else params.id = ent.canal;
  const c = await get(fetchImpl, '/channels', params, key);
  const up = c.items && c.items[0] && c.items[0].contentDetails.relatedPlaylists.uploads;
  if (!up) return [];
  const p = await get(fetchImpl, '/playlistItems', { part: 'snippet', playlistId: up, maxResults: max }, key);
  return (p.items || []).map((i) => ({ id: i.snippet.resourceId.videoId, titulo: i.snippet.title }));
}

async function detalhesVideo(fetchImpl, key, id) {
  const j = await get(fetchImpl, '/videos', { part: 'snippet', id }, key); const sn = ((j.items || [])[0] || {}).snippet || {};
  return { titulo: sn.title || '', descricao: String(sn.description || '').slice(0, 1500), canal: sn.channelTitle || '' };
}

async function comentariosDoVideo(fetchImpl, key, v, max = 100) {
  const j = await get(fetchImpl, '/commentThreads', { part: 'snippet', videoId: v.id, maxResults: max, order: 'time', textFormat: 'plainText' }, key);
  return (j.items || []).map((it) => {
    const sn = it.snippet.topLevelComment.snippet;
    return { videoId: v.id, videoTitulo: v.titulo || '', autor: sn.authorDisplayName, texto: sn.textDisplay, quando: sn.publishedAt, respostas: it.snippet.totalReplyCount || 0,
      link: `https://www.youtube.com/watch?v=${v.id}&lc=${it.id}`, canalUrl: (sn.authorChannelUrl || '') };
  });
}

async function buscarComentarios({ apiKey, entradas, videosPorCanal = 5, fetchImpl = globalThis.fetch }) {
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

module.exports = { detalhesVideo, buscarComentarios, parseEntrada, comentariosDoVideo };
