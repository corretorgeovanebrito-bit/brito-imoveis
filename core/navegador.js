'use strict';
// Navegador escondido (Electron) para pesquisar na internet como uma pessoa: carrega a página de verdade e lê o resultado.
// `criarJanela()` devolve uma BrowserWindow (ou algo igual); assim dá para testar sem o Electron.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const JS_GOOGLE = `(() => { const out = []; document.querySelectorAll('a h3').forEach((h) => { const a = h.closest('a'); if (!a || !/^https?:/.test(a.href) || /google\\./.test(new URL(a.href).hostname)) return; const box = a.closest('div[data-hveid], div.g, div[jscontroller]') || a.parentElement; let r = ''; const s = box && box.querySelector('div[style*="-webkit-line-clamp"], div.VwiC3b, span.st'); if (s) r = s.innerText; out.push({ titulo: h.innerText, url: a.href, resumo: r }); }); return { r: out, captcha: /unusual traffic|captcha|recaptcha/i.test(document.body.innerText + document.title) }; })()`;
const JS_BING = `(() => ({ r: [...document.querySelectorAll('li.b_algo')].map((li) => { const a = li.querySelector('h2 a'); const p = li.querySelector('.b_caption p, p'); return a ? { titulo: a.innerText, url: a.href, resumo: p ? p.innerText : '' } : null; }).filter(Boolean) }))()`;
const JS_DDG = `(() => ({ r: [...document.querySelectorAll('.result, .web-result')].map((d) => { const a = d.querySelector('a.result__a, h2 a'); const p = d.querySelector('.result__snippet'); if (!a) return null; let u = a.href; try { const x = new URL(u); if (x.searchParams.get('uddg')) u = x.searchParams.get('uddg'); } catch (e) {} return { titulo: a.innerText, url: u, resumo: p ? p.innerText : '' }; }).filter(Boolean) }))()`;

function criarNavegador(criarJanela, opts = {}) {
  const tempo = opts.tempo || 20000; let win = null, fila = Promise.resolve();
  function janela() { if (!win || (win.isDestroyed && win.isDestroyed())) { win = criarJanela(); try { win.webContents.setUserAgent(UA); } catch (e) {} } return win; }
  function carregar(url) {
    const w = janela(); const wc = w.webContents;
    return new Promise((ok, falha) => {
      let fim = false; const t = setTimeout(() => { if (!fim) { fim = true; try { wc.stop(); } catch (e) {} ok(); } }, tempo); // segue com o que carregou
      const okL = () => done(ok), falL = (e, code, desc) => { if (code === -3) return; done(falha, new Error('Falha ao abrir a página (' + desc + ')')); };
      const done = (fn, v) => { if (fim) return; fim = true; clearTimeout(t); wc.removeListener('did-finish-load', okL); wc.removeListener('did-fail-load', falL); fn(v); };
      wc.on('did-finish-load', okL); wc.on('did-fail-load', falL);
      wc.loadURL(url, { userAgent: UA }).catch((e) => { if (!fim && !/ERR_ABORTED/.test(e.message)) done(falha, e); });
    });
  }
  const exec = async (js) => { await new Promise((r) => setTimeout(r, opts.espera == null ? 700 : opts.espera)); return janela().webContents.executeJavaScript(js, true); };
  const serial = (fn) => { const p = fila.then(fn, fn); fila = p.catch(() => {}); return p; };
  return {
    buscar: (consulta, pagina = 1) => serial(async () => {
      const q = encodeURIComponent(consulta); let motivo = ''; const off = (Math.max(1, pagina) - 1) * 10;
      for (const [nome, url, js] of [['Google', 'https://www.google.com/search?hl=pt-BR&gl=br&q=' + q + (off ? '&start=' + off : ''), JS_GOOGLE], ['Bing', 'https://www.bing.com/search?setlang=pt-BR&cc=BR&q=' + q + (off ? '&first=' + (off + 1) : ''), JS_BING], ['DuckDuckGo', 'https://html.duckduckgo.com/html/?kl=br-pt&q=' + q, JS_DDG]]) {
        try { await carregar(url); const x = await exec(js); if (x && x.r && x.r.length) return x.r; motivo = nome + (x && x.captcha ? ' pediu verificação' : ' não trouxe resultados'); } catch (e) { motivo = nome + ': ' + e.message; }
      }
      throw new Error(motivo || 'sem resultados');
    }),
    ler: (url) => serial(async () => { await carregar(url); return exec('({ titulo: document.title, texto: document.body ? document.body.innerText : "" })'); }),
    fechar: () => { try { if (win && !win.isDestroyed()) win.destroy(); } catch (e) {} win = null; },
  };
}
module.exports = { criarNavegador, UA };
