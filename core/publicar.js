'use strict';
// Publicação na PÁGINA do Facebook (Meta Graph API). Precisa de token da página com a permissão pages_manage_posts.
// Instagram, YouTube, TikTok e Kwai exigem imagem em endereço público, login do dono ou aprovação do app: ficam no modo assistido.
const G = 'https://graph.facebook.com/v21.0';

async function post(fetchImpl, path, form, token) {
  const f = form instanceof FormData ? form : new URLSearchParams(form);
  if (f instanceof FormData) f.append('access_token', token); else f.set('access_token', token);
  const res = await fetchImpl(G + path, { method: 'POST', body: f });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('Meta: ' + ((j.error && j.error.message) || res.status));
  return j;
}

// fotos: [{buffer, tipo}] (até 4)
async function publicarPagina({ token, pageId, texto, fotos = [], fetchImpl = globalThis.fetch }) {
  if (!token || !pageId) throw new Error('Conecte o token e o ID da página em Configurações.');
  if (!String(texto || '').trim()) throw new Error('Escreva o texto da publicação.');
  if (!fotos.length) { const j = await post(fetchImpl, `/${pageId}/feed`, { message: texto }, token); return { id: j.id || '' }; }
  const ids = [];
  for (const f of fotos.slice(0, 4)) {
    const fd = new FormData();
    fd.append('source', new Blob([f.buffer], { type: f.tipo || 'image/jpeg' }), 'foto');
    fd.append('published', 'false');
    const j = await post(fetchImpl, `/${pageId}/photos`, fd, token);
    ids.push(j.id);
  }
  const form = { message: texto };
  ids.forEach((id, i) => { form[`attached_media[${i}]`] = JSON.stringify({ media_fbid: id }); });
  const j = await post(fetchImpl, `/${pageId}/feed`, form, token);
  return { id: j.id || '' };
}

module.exports = { publicarPagina };
