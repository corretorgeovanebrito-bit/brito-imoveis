'use strict';
// Pesquisa na internet SEM chave de IA e SEM custo: lê páginas públicas de busca (DuckDuckGo, depois Bing).
// Se não houver internet ou a página mudar, devolve erro e o robozinho cai nos botões de busca manual.
const dec = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
async function get(fetchImpl, url, ms = 9000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetchImpl(url, { headers: { 'user-agent': UA, 'accept-language': 'pt-BR,pt;q=0.9' }, signal: ac.signal, redirect: 'follow' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); }
  catch (e) { throw new Error(e.name === 'AbortError' ? 'A internet demorou demais para responder.' : 'Sem internet ou site fora do ar (' + (e.message || e) + ').'); }
  finally { clearTimeout(t); }
}
function ddg(html) {
  const out = []; const re = /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>)?/g; let m;
  while ((m = re.exec(html)) && out.length < 12) {
    let u = m[1].replace(/&amp;/g, '&'); const q = /[?&]uddg=([^&]+)/.exec(u); if (q) u = decodeURIComponent(q[1]); if (u.startsWith('//')) u = 'https:' + u;
    if (!/^https?:\/\//.test(u) || /duckduckgo\.com\/(y\.js|l\/)/.test(u)) continue;
    out.push({ titulo: dec(m[2]), url: u, resumo: dec(m[3] || m[4] || '') });
  }
  return out;
}
function bing(html) {
  const out = []; const re = /<li class="b_algo"[\s\S]*?<h2[^>]*><a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a><\/h2>([\s\S]*?)<\/li>/g; let m;
  while ((m = re.exec(html)) && out.length < 12) { const p = /<p[^>]*>([\s\S]*?)<\/p>/.exec(m[3]); if (/^https?:\/\//.test(m[1])) out.push({ titulo: dec(m[2]), url: m[1].replace(/&amp;/g, '&'), resumo: dec(p ? p[1] : '') }); }
  return out;
}
function limpaBing(u) { // links do Bing vêm embrulhados (ck/a?u=a1<base64>)
  try { const x = new URL(u); if (/bing\.com$/.test(x.hostname) && x.pathname.startsWith('/ck/')) { const v = x.searchParams.get('u') || ''; if (/^a1/.test(v)) return Buffer.from(v.slice(2).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } } catch (e) {}
  return u;
}
const RUIM = /(dicio\.com|dicionario|dicionário|wiktionary|significado|priberam|michaelis|linguee|reverso|translate|tradutor|conjuga)/i;
async function buscar(fetchImpl, consulta, max = 6, nav, pagina = 1) { const r = await _buscar0(fetchImpl, consulta, max + 6, nav, pagina); const b = r.filter((x) => !RUIM.test(x.url + ' ' + x.titulo)); if (!b.length && r.length) throw new Error('Os resultados não eram de imóveis.'); return b.slice(0, max); }
async function _buscar0(fetchImpl, consulta, max = 6, nav, pagina = 1) {
  let ultimo = '';
  if (nav && typeof nav.buscar === 'function') { // navegador de verdade (o mesmo do programa): funciona como você pesquisando
    try {
      const r = (await nav.buscar(consulta, pagina)).map((x) => ({ titulo: dec(x.titulo), url: limpaBing(x.url), resumo: dec(x.resumo || '') })).filter((x) => /^https?:\/\//.test(x.url) && x.titulo);
      const vistos = new Set(); const u = r.filter((x) => { const k = x.url.split('#')[0]; if (vistos.has(k)) return false; vistos.add(k); return true; }).slice(0, max);
      if (u.length) return u; ultimo = 'A busca não devolveu resultados.';
    } catch (e) { ultimo = e.message; }
  }
  const q = encodeURIComponent(consulta);
  for (const [url, fn] of [['https://html.duckduckgo.com/html/?q=' + q + '&kl=br-pt', ddg], ['https://www.bing.com/search?setlang=pt-BR&q=' + q, bing]]) {
    try { const r = fn(await get(fetchImpl, url)); if (r.length) { const vistos = new Set(); return r.filter((x) => { const h = new URL(x.url).hostname; const k = h + x.titulo; if (vistos.has(k)) return false; vistos.add(k); return true; }).slice(0, max); } ultimo = 'A busca não devolveu resultados.'; }
    catch (e) { ultimo = e.message; }
  }
  throw new Error(ultimo || 'Não consegui pesquisar agora.');
}
function seguro(u) { // só sites públicos (nada de rede interna do computador)
  let x; try { x = new URL(u); } catch (e) { return false; }
  if (!/^https?:$/.test(x.protocol)) return false; const h = x.hostname.toLowerCase();
  return !(h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.includes(':') || /^\d+$/.test(h));
}
async function lerPagina(fetchImpl, url, nav) {
  if (!seguro(url)) throw new Error('Endereço não permitido.');
  if (nav && typeof nav.ler === 'function') { try { const r = await nav.ler(url); if (r && r.texto && r.texto.length > 80) return { titulo: dec(r.titulo || ''), texto: (dec(r.titulo || '') + '. ' + String(r.texto).replace(/\s+/g, ' ')).slice(0, 5000) }; } catch (e) { /* tenta o jeito simples */ } }
  const html = await get(fetchImpl, url, 12000);
  const titulo = dec((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1] || '');
  const meta = dec((/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']+)/i.exec(html) || [])[1] || '');
  const corpo = dec(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<!--[\s\S]*?-->/gi, ' ')).slice(0, 6000);
  return { titulo, texto: [titulo, meta, corpo].filter(Boolean).join('. ').slice(0, 5000) };
}
module.exports = { buscar, lerPagina, seguro, _ddg: ddg, _bing: bing };
