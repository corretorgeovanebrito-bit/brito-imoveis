'use strict';
// Comentários SEM RESPOSTA nos seus próprios perfis (Facebook e Instagram) pela Meta Graph API.
// Só funciona para páginas/contas suas, com token de acesso. Os campos dependem das permissões do token.
const G = 'https://graph.facebook.com/v21.0';

async function gget(fetchImpl, path, params, token) {
  const u = new URL(G + path);
  for (const [k, v] of Object.entries({ ...params, access_token: token })) u.searchParams.set(k, v);
  const res = await fetchImpl(u.toString());
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('Meta: ' + ((j.error && j.error.message) || res.status));
  return j;
}

async function semResposta({ token, pageId, igId, fetchImpl = globalThis.fetch }) {
  if (!token || (!pageId && !igId)) throw new Error('Preencha o token e o ID da página ou do Instagram em Configurações.');
  const out = [], erros = [];
  if (pageId) {
    try {
      const j = await gget(fetchImpl, `/${pageId}/posts`, { limit: 10, fields: 'id,message,permalink_url,comments.limit(50){id,message,created_time,from,comment_count,permalink_url,comments.limit(10){from}}' }, token);
      for (const post of j.data || []) for (const c of (post.comments && post.comments.data) || []) {
        if (c.from && String(c.from.id) === String(pageId)) continue; // comentário da própria página
        const respondido = (c.comments && c.comments.data || []).some((r) => r.from && String(r.from.id) === String(pageId));
        if (!respondido) out.push({ rede: 'Facebook (seu perfil)', autor: (c.from && c.from.name) || '', texto: c.message || '', quando: c.created_time, post: post.message || '', link: c.permalink_url || ((post.permalink_url || '') && post.permalink_url + (post.permalink_url.includes('?') ? '&' : '?') + 'comment_id=' + c.id) });
      }
    } catch (e) { erros.push('Facebook: ' + e.message); }
  }
  if (igId) {
    try {
      const j = await gget(fetchImpl, `/${igId}/media`, { limit: 10, fields: 'id,caption,permalink,comments.limit(50){id,text,timestamp,username,replies.limit(5){username}}' }, token);
      for (const m of j.data || []) for (const c of (m.comments && m.comments.data) || []) {
        const respondido = (c.replies && c.replies.data || []).length > 0;
        if (!respondido) out.push({ rede: 'Instagram (seu perfil)', autor: c.username || '', texto: c.text || '', quando: c.timestamp, post: m.caption || '', link: m.permalink ? m.permalink + (m.permalink.includes('?') ? '&' : '?') + 'comment_id=' + c.id : '' });
      }
    } catch (e) { erros.push('Instagram: ' + e.message); }
  }
  return { comentarios: out, erros };
}

// Publica UMA resposta a UM comentário (sempre depois que o corretor aprovou o texto).
async function responder({ token, rede, commentId, texto, fetchImpl = globalThis.fetch }) {
  if (!token) throw new Error('Conecte o token do Facebook/Instagram em Configurações.');
  if (!/^[\w-]+$/.test(String(commentId || ''))) throw new Error('Não achei o código do comentário.');
  const caminho = /instagram/i.test(rede) ? `/${commentId}/replies` : `/${commentId}/comments`;
  const res = await fetchImpl(G + caminho, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ message: texto, access_token: token }).toString() });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error('Meta: ' + ((j.error && j.error.message) || res.status));
  return { id: j.id || '' };
}

module.exports = { semResposta, responder };
