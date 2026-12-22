'use strict';
// Servidor local (só no seu computador, 127.0.0.1). Atende a interface e o conector MCP.
// Protegido por token e checagem do Host para que nenhum site aberto no navegador consiga usá-lo.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Store } = require('./store');
const { AI } = require('./ai');
const { Actions } = require('./actions');
const L = require('./logic');
const { paginaCaptacao } = require('./captacao');
const Contratos = require('./contratos');
const { Backup } = require('./backup');
const { Licenca } = require('./licenca');
const manual = require('./manual');
const { Financas, REGIMES, CATEGORIAS } = require('./financas');
const { Agenda, TIPOS: TIPOS_AGENDA } = require('./agenda');
const { Imoveis, TIPOS: TIPOS_IMOVEL, STATUS: STATUS_IMOVEL } = require('./imoveis');

function mask(k) { return k ? '••••' + k.slice(-4) : ''; }

function publicConfig(store) {
  const c = store.config, a = c.ai;
  return {
    ai: { provider: a.provider, claudeKey: mask(a.claudeKey), claudeModel: a.claudeModel, claudeQuickModel: a.claudeQuickModel,
      openaiKey: mask(a.openaiKey), openaiModel: a.openaiModel, openaiQuickModel: a.openaiQuickModel,
      metaKey: mask(a.metaKey), metaModel: a.metaModel, metaQuickModel: a.metaQuickModel, geminiKey: mask(a.geminiKey), geminiModel: a.geminiModel, groqKey: mask(a.groqKey), groqModel: a.groqModel },
    limiteMensalUSD: c.limiteMensalUSD, baseCidade: c.baseCidade, permissoes: c.permissoes, retencaoGeralMin: c.retencaoGeralMin, precos: c.precos, raioPadrao: c.raioPadrao,
    nomeImobiliaria: c.nomeImobiliaria, whatsappImobiliaria: c.whatsappImobiliaria, empresa: c.empresa, redes: c.redes, aparencia: c.aparencia, backup: c.backup, assistente: c.assistente,
    youtube: { apiKey: mask(c.youtube.apiKey), canais: c.youtube.canais, videosPorCanal: c.youtube.videosPorCanal },
    metaPerfil: { token: mask(c.metaPerfil.token), pageId: c.metaPerfil.pageId, igId: c.metaPerfil.igId },
  };
}

function start({ dataDir, port = 47890, uiDir = path.join(__dirname, '..', 'ui'), fetchImpl, agendador = false, onAviso, updater, mcp, escolherPasta, abrirWhatsapp, claudeConfigPath, licenca: licOpts, voz: voxOpts, navegador, studio: studioOpts, whatsapp: wppOpts } = {}) {
  const store = new Store(dataDir);
  const ai = new AI(store, fetchImpl);
  const act = new Actions(store, ai, fetchImpl);
  act.navegador = navegador || null;
  if (onAviso) { const orig = store.addAviso.bind(store); store.addAviso = (t, k, a) => { orig(t, k, a); try { onAviso(t, k); } catch (e) {} }; }
  let listenPort = port;

  const json = (res, code, obj) => {
    const b = JSON.stringify(obj);
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(b);
  };
  const body = (req, max = 2e6) => new Promise((resolve, reject) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > max) { reject(new Error('Corpo grande demais')); req.destroy(); } });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(new Error('JSON inválido')); } });
  });

  const voz = new (require('./voz').Voz)(voxOpts || {});
  const imv = new Imoveis(store, dataDir);
  const agenda = new Agenda(store);
  const fin = new Financas(store);
  const bk = new Backup(store, dataDir);
  const mem = new (require('./memoria_gbi').MemoriaGbi)(store, dataDir, require('./backup').NOME); act.mem = mem;
  imv.nuvem = (id, nome) => mem.nuvemPath(id, nome);
  const chats = new (require('./chats').Chats)(store, dataDir, act); act.chats = chats; chats.agendar(); act.prospeccao.agendar(); store.onMudanca = (k, id) => act.oport.aoMudar(k, id); act.oport.agendar(); act.leiloes.agendar();
  for (const nome of ['save', 'addFoto', 'addVideo', 'delFoto', 'delVideo']) { const f = imv[nome].bind(imv); imv[nome] = (...a) => { const r = f(...a); try { mem.organizarTodos(); } catch (e) { /* organização é extra */ } return r; }; }
  try { mem.organizarTodos(); mem.avisarSeCheio(); } catch (e) { /* ok */ }
  const lic = new Licenca(dataDir, { fetchImpl, ...(licOpts || {}) });
  const mascara = (v) => (v ? '••••' + String(v).slice(-4) : '');
  act.ferramentas = require('./ferramentas').criar({ store, act, imv, agenda });
  act.wpp = new (require('./whatsapp').Whatsapp)(act, dataDir, { enviar: wppOpts && wppOpts.enviar, ler: wppOpts && wppOpts.ler });
  const studio = new (require('./studio').Studio)({ dataDir, ffmpeg: studioOpts && studioOpts.ffmpeg, renderTextos: studioOpts && studioOpts.renderTextos }); act.studio = studio;
  studio.deps = { pastas: studioOpts && studioOpts.pastas, abrirTela: studioOpts && studioOpts.abrirTela, imv, empresa: () => ({ whatsapp: store.config.whatsappImobiliaria || '', creci: (store.config.empresa || {}).creci || '' }) };
  act.ponte = new (require('./ponte').Ponte)({ dataDir, versao: require('../package.json').version, tools: require('../mcp/brito-mcp.js') });
  if (agendador) store.onSave = () => bk.agendar();
  const server = http.createServer(async (req, res) => {
    try {
      const host = (req.headers.host || '').toLowerCase();
      if (host !== `127.0.0.1:${listenPort}` && host !== `localhost:${listenPort}`) { res.writeHead(403); return res.end('host'); }
      const url = new URL(req.url, 'http://127.0.0.1');

      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        const html = fs.readFileSync(path.join(uiDir, 'index.html'), 'utf8').replace('__BM_TOKEN__', store.token);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(html);
      }
      if (req.method === 'GET' && (url.pathname === '/gbizinho.png' || url.pathname === '/imobzinho.png')) {
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' });
        return res.end(fs.readFileSync(path.join(uiDir, 'gbizinho.png')));
      }
      if (req.method === 'GET' && url.pathname === '/gbi.png') {
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-cache' });
        return res.end(fs.readFileSync(path.join(uiDir, 'gbi.png')));
      }
      if (req.method === 'GET' && url.pathname === '/gbi-imob.mcpb') { // extensão do Claude Desktop (o token vai na URL, como nas fotos)
        if (url.searchParams.get('t') !== store.token) { res.writeHead(401); return res.end(); }
        const b = require('./mcpb').gerar(require('../package.json').version);
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="GBI-IMOB.mcpb"', 'content-length': b.length });
        return res.end(b);
      }
      if (req.method === 'GET' && url.pathname === '/intro.mp4') {
        const fp = path.join(uiDir, 'intro.mp4'); const tam = fs.statSync(fp).size;
        const rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (rg) {
          const a = rg[1] ? Number(rg[1]) : 0, b = rg[2] ? Math.min(Number(rg[2]), tam - 1) : tam - 1;
          res.writeHead(206, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${tam}`, 'content-length': b - a + 1 });
          return fs.createReadStream(fp, { start: a, end: b }).pipe(res);
        }
        res.writeHead(200, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': tam });
        return fs.createReadStream(fp).pipe(res);
      }
      if (req.method === 'GET' && url.pathname === '/logo.png') {
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-cache' });
        return res.end(fs.readFileSync(path.join(uiDir, 'logo.png')));
      }
      if (req.method === 'GET' && url.pathname === '/financas-recibo') {
        if (url.searchParams.get('t') !== store.token) { res.writeHead(401); return res.end(); }
        const q = Object.fromEntries(url.searchParams);
        try { const html = require('./recibo').reciboHtml(q, store.config); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(html); }
        catch (e) { res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }); return res.end(e.message); }
      }
      const fa = /^\/financas-arquivo\/([\w-]+)\/([\w.-]+)$/.exec(url.pathname);
      if (req.method === 'GET' && fa) {
        if (url.searchParams.get('t') !== store.token) { res.writeHead(401); return res.end(); }
        const a = new (require('./financas').Financas)(store).anexoPath(fa[1], fa[2]);
        if (!a) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'content-type': a.tipo, 'content-disposition': 'inline; filename="' + encodeURIComponent(a.nome) + '"', 'x-content-type-options': 'nosniff' });
        return fs.createReadStream(a.fp).pipe(res);
      }
      if (req.method === 'GET' && (url.pathname === '/financas-relatorio' || url.pathname === '/financas-fluxo.csv')) {
        if (url.searchParams.get('t') !== store.token) { res.writeHead(401); return res.end(); }
        const F = new (require('./financas').Financas)(store); const q = url.searchParams;
        if (url.pathname.endsWith('.csv')) { res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="fluxo-de-caixa.csv"' }); return res.end(F.csv(q.get('de'), q.get('ate'), q.get('conta'))); }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(require('./financas').relatorioHtml(F.fluxo(q.get('de'), q.get('ate'), q.get('conta')), store.config));
      }
      const md = /^\/api\/doc\/([\w-]+)\/(.+)$/.exec(url.pathname);
      if (req.method === 'GET' && md) { if (url.searchParams.get('t') !== store.token) { res.writeHead(401); return res.end(); } const i = imv.get(md[1]); const fp = i && mem.docPath(i, decodeURIComponent(md[2])); if (!fp) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': /\.pdf$/i.test(fp) ? 'application/pdf' : /\.txt$/i.test(fp) ? 'text/plain; charset=utf-8' : 'application/octet-stream', 'content-disposition': 'inline; filename*=UTF-8\'\'' + encodeURIComponent(path.basename(fp)) }); return fs.createReadStream(fp).pipe(res); }
      const mv = /^\/api\/video\/([\w-]+)\/([\w.]+)$/.exec(url.pathname);
      if (req.method === 'GET' && mv) { // vídeo do imóvel, com suporte a avançar/voltar (Range)
        if (url.searchParams.get('t') !== store.token) { res.writeHead(401); return res.end(); }
        const fp = imv.videoPath(mv[1], mv[2]); if (!fp) { res.writeHead(404); return res.end(); }
        const tam = fs.statSync(fp).size, tipo = fp.endsWith('.webm') ? 'video/webm' : fp.endsWith('.mov') ? 'video/quicktime' : 'video/mp4';
        const rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (rg) { const a = rg[1] ? Number(rg[1]) : 0, b = rg[2] ? Math.min(Number(rg[2]), tam - 1) : tam - 1; res.writeHead(206, { 'content-type': tipo, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${tam}`, 'content-length': b - a + 1 }); return fs.createReadStream(fp, { start: a, end: b }).pipe(res); }
        res.writeHead(200, { 'content-type': tipo, 'accept-ranges': 'bytes', 'content-length': tam }); return fs.createReadStream(fp).pipe(res);
      }
      const mf = /^\/api\/foto\/([\w-]+)\/([\w.]+)$/.exec(url.pathname);
      if (req.method === 'GET' && mf) { // <img> não envia cabeçalho: o token vai na URL
        if (url.searchParams.get('t') !== store.token) { res.writeHead(401); return res.end(); }
        const fp = imv.fotoPath(mf[1], mf[2]);
        if (!fp) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'content-type': fp.endsWith('.png') ? 'image/png' : fp.endsWith('.webp') ? 'image/webp' : 'image/jpeg', 'cache-control': 'private, max-age=3600' });
        return res.end(fs.readFileSync(fp));
      }
      if (req.method === 'GET' && url.pathname === '/perfil.jpg') {
        const fp = path.join(dataDir, 'perfil.jpg');
        if (!fs.existsSync(fp)) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' });
        return res.end(fs.readFileSync(fp));
      }
      if (req.method === 'GET' && url.pathname === '/studio') {
        const html = fs.readFileSync(path.join(uiDir, 'studio.html'), 'utf8').replace('__BM_TOKEN__', store.token);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(html);
      }
      const mst = /^\/api\/studio\/(arquivo|exportado)\/([\w-]+)$/.exec(url.pathname);
      if (req.method === 'GET' && mst) { // <video>/<img>/<audio> não enviam cabeçalho: o token vai na URL
        if (url.searchParams.get('t') !== store.token) { res.writeHead(401); return res.end(); }
        const fp = mst[1] === 'arquivo' ? studio.arquivoDe(mst[2], url.searchParams.get('proxy') === '1') : studio.arquivoExportado(mst[2]);
        if (!fp || !fs.existsSync(fp)) { res.writeHead(404); return res.end(); }
        const ext = path.extname(fp).toLowerCase();
        const tipos = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.bmp': 'image/bmp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac' };
        const tipo = tipos[ext] || 'application/octet-stream'; const tam = fs.statSync(fp).size;
        const cab = { 'content-type': tipo, 'accept-ranges': 'bytes', 'cache-control': 'private, no-cache' };
        if (mst[1] === 'exportado') cab['content-disposition'] = 'attachment; filename="' + path.basename(fp).replace(/"/g, '') + '"';
        const rg = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
        if (rg) { const a = rg[1] ? Number(rg[1]) : 0, b = rg[2] ? Math.min(Number(rg[2]), tam - 1) : tam - 1; res.writeHead(206, { ...cab, 'content-range': `bytes ${a}-${b}/${tam}`, 'content-length': b - a + 1 }); return fs.createReadStream(fp, { start: a, end: b }).pipe(res); }
        res.writeHead(200, { ...cab, 'content-length': tam }); return fs.createReadStream(fp).pipe(res);
      }
      if (!url.pathname.startsWith('/api/')) { res.writeHead(404); return res.end(); }
      if (req.headers['x-bm-token'] !== store.token && !(req.method === 'GET' && /^\/api\/(chats|prospeccao\/leads)/.test(url.pathname) && /\/exportar$/.test(url.pathname) && url.searchParams.get('t') === store.token)) return json(res, 401, { erro: 'não autorizado' });

      const p = url.pathname, m = req.method;
      if (p.startsWith('/api/studio/')) {
        const sub = p.slice('/api/studio/'.length); let mm;
        if (sub === 'estado' && m === 'GET') return json(res, 200, studio.estado());
        if (sub === 'projetos' && m === 'GET') return json(res, 200, { projetos: studio.listar() });
        if (sub === 'atual' && m === 'GET') return json(res, 200, { id: studio.atualId() });
        if (sub === 'comando' && m === 'POST') { const b = await body(req, 4e6); const ia = String(b._ia || 'Gbizinho'); delete b._ia; return json(res, 200, await studio.comando(b, ia)); }
        if ((mm = /^atual\/([\w-]+)$/.exec(sub)) && m === 'POST') { studio.setAtual(mm[1]); return json(res, 200, { ok: true }); }
        if ((mm = /^projeto\/([\w-]+)\/rev$/.exec(sub)) && m === 'GET') return json(res, 200, studio.rev(mm[1]));
        if (sub === 'projeto' && m === 'POST') return json(res, 200, { projeto: studio.novo(await body(req)) });
        if ((mm = /^projeto\/([\w-]+)$/.exec(sub))) {
          if (m === 'GET') return json(res, 200, { projeto: studio.ler(mm[1]) });
          if (m === 'PUT') return json(res, 200, studio.salvar(mm[1], await body(req, 40e6)));
          if (m === 'DELETE') return json(res, 200, studio.apagar(mm[1]));
        }
        if ((mm = /^projeto\/([\w-]+)\/duplicar$/.exec(sub)) && m === 'POST') return json(res, 200, { projeto: studio.duplicar(mm[1]) });
        if ((mm = /^projeto\/([\w-]+)\/versoes$/.exec(sub)) && m === 'GET') return json(res, 200, { versoes: studio.versoes(mm[1]) });
        if ((mm = /^projeto\/([\w-]+)\/versao\/(\d+)$/.exec(sub)) && m === 'GET') return json(res, 200, { projeto: studio.versao(mm[1], mm[2]) });
        if (sub === 'upload' && m === 'POST') { // o arquivo vai direto no corpo (fluxo), sem limite de memória
          const efemero = url.searchParams.get('efemero') === '1';
          const r = await studio.receber(req, decodeURIComponent(url.searchParams.get('nome') || 'arquivo'), { efemero });
          return json(res, 200, efemero ? { id: r.id } : { midia: r });
        }
        if (sub === 'do-imovel' && m === 'POST') {
          const b = await body(req); const i = imv.get(String(b.imovelId || '')); if (!i) return json(res, 404, { erro: 'Imóvel não encontrado.' });
          const fp = b.tipo === 'video' ? imv.videoPath(i.id, String(b.nome || '')) : imv.fotoPath(i.id, String(b.nome || ''));
          return json(res, 200, { midia: studio.copiarDe(fp, (b.tipo === 'video' ? 'video-' : 'foto-') + (i.titulo || 'imovel').slice(0, 30) + path.extname(fp || '')) });
        }
        if ((mm = /^proxy\/([a-f0-9]{16})$/.exec(sub)) && m === 'POST') return json(res, 200, await studio.proxy(mm[1]));
        if (sub === 'exportar' && m === 'POST') { const b = await body(req, 40e6); return json(res, 200, { job: studio.exportar(b.projeto, b.opcoes || {}) }); }
        if ((mm = /^exportacao\/([a-f0-9]{16})$/.exec(sub))) {
          if (m === 'GET') { const j = studio.verJob(mm[1]); return j ? json(res, 200, { job: j }) : json(res, 404, { erro: 'Exportação não encontrada.' }); }
          if (m === 'DELETE') return json(res, 200, { job: studio.cancelar(mm[1]) });
        }
        return json(res, 404, { erro: 'Rota do Studio não existe.' });
      }
      if (p === '/api/licenca' && m === 'GET') { const st = lic.status(); return json(res, 200, { ...st, githubToken: st.admin ? mascara(store.config.licencas.githubToken) : '' }); }
      if (p === '/api/licenca/ativar' && m === 'POST') { const b = await body(req); return json(res, 200, lic.ativar(b.email, b.chave)); }
      if (p.startsWith('/api/licenca/admin')) {
        if (p === '/api/licenca/admin/criar' && m === 'POST') return json(res, 200, { publica: lic.criarAdmin() });
        if (!lic.ehAdmin()) return json(res, 403, { erro: 'Só o administrador acessa esta área.' });
        if (p === '/api/licenca/admin' && m === 'GET') return json(res, 200, { publica: (lic.admin() || {}).publica || require('./licenca').publicaDe(lic.admin().privada), exigida: lic.exigida(), emitidas: store.data.licencas });
        if (p === '/api/licenca/admin/emitir' && m === 'POST') {
          const r = lic.emitir(await body(req));
          store.data.licencas.unshift({ ...r.registro, bloqueada: false }); store.save();
          return json(res, 200, r);
        }
        if (p === '/api/licenca/admin/bloquear' && m === 'POST') {
          const b = await body(req);
          const l = store.data.licencas.find((x) => x.id === b.id);
          if (!l) return json(res, 404, { erro: 'Licença não encontrada.' });
          l.bloqueada = b.bloqueada !== false; store.save();
          const ids = store.data.licencas.filter((x) => x.bloqueada).map((x) => x.id);
          let publicado = false, aviso = '';
          const tk = store.config.licencas.githubToken;
          if (tk) { try { publicado = await lic.publicarBloqueio(ids, tk); } catch (e) { aviso = e.message; } } else aviso = 'Sem token do GitHub: peça no chat para o Claude publicar a lista.';
          return json(res, 200, { ok: true, publicado, aviso, ids });
        }
        return json(res, 404, { erro: 'rota não existe' });
      }
      if (!p.startsWith('/api/atualizacao')) { const st = lic.status(); if (!st.ok) return json(res, 402, { erro: st.msg || 'Licença necessária.', licenca: st }); }
      if (m === 'GET' && p === '/api/estado') {
        return json(res, 200, { mcp: mcp || null, versao: require('../package.json').version, registros: act.list(), config: publicConfig(store), ...act.iaEstado(), uso: store.usage(), etapas: L.ETAPAS, tipos: L.TIPOS, cidades: L.CITIES.map((c) => c[0] + ' ' + c[1]) });
      }
      if (m === 'GET' && p === '/api/registros') {
        const q = Object.fromEntries(url.searchParams);
        return json(res, 200, { registros: act.list(q) });
      }
      if (m === 'POST' && p === '/api/registros') return json(res, 200, { registro: await act.save(await body(req)) });
      if (m === 'DELETE' && p.startsWith('/api/registros/')) return json(res, 200, { ok: store.remove(decodeURIComponent(p.split('/').pop())) });
      if (m === 'POST' && p === '/api/etapa') { const b = await body(req); return json(res, 200, { registro: act.setEtapa(b.nome, b.etapa) }); }
      if (m === 'GET' && p === '/api/cruzamentos') {
        const q = Object.fromEntries(url.searchParams);
        return json(res, 200, act.matches({ ...q, carteira: q.carteira !== '0', leads: q.leads !== '0' }));
      }
      if (m === 'POST' && p === '/api/varredura') return json(res, 200, { resumo: await act.scan(await body(req)) });
      if (m === 'POST' && p === '/api/mensagem') { const b = await body(req); return json(res, 200, await act.message(b.nome, b.instrucao)); }
      let mi;
      if (m === 'POST' && p === '/api/assistente') {
        const b = await body(req); const cid = b.chatId && chats.get(String(b.chatId)) ? String(b.chatId) : '';
        if (b.chatId !== undefined && b.chatId !== null) { b.historico = cid ? chats.ultimas(cid, 8) : []; b.isolado = true; } // cada conversa tem o seu contexto
        const r = await act.chatALS.run(cid, () => act.assistente(b));
        if (b.chatId !== undefined && b.chatId !== null) Object.assign(r, chats.registrarTurno(cid, b.mensagem, r));
        return json(res, 200, r);
      }
      if (m === 'GET' && p === '/api/chats') return json(res, 200, chats.listar({ q: url.searchParams.get('q') || '', limite: Number(url.searchParams.get('limite')) || 60, offset: Number(url.searchParams.get('offset')) || 0 }));
      if (m === 'POST' && p === '/api/chats') return json(res, 200, { chat: chats.vista(chats.criar((await body(req)).titulo)) });
      if (m === 'GET' && p === '/api/chats/exportar') { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'content-disposition': 'attachment; filename="conversas-gbi.json"' }); return res.end(JSON.stringify(chats.exportarTudo(), null, 1)); }
      if ((mi = /^\/api\/chats\/([\w-]+)(?:\/(mensagens|exportar))?$/.exec(p))) {
        const id = mi[1]; if (!chats.get(id)) return json(res, 404, { erro: 'Conversa não encontrada.' });
        if (m === 'GET' && mi[2] === 'mensagens') return json(res, 200, { ...chats.mensagens(id, { antes: url.searchParams.get('antes') == null ? undefined : Number(url.searchParams.get('antes')), limite: Math.min(100, Number(url.searchParams.get('limite')) || 30) }), chat: chats.vista(chats.get(id)) });
        if (m === 'GET' && mi[2] === 'exportar') { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': 'attachment; filename="conversa-gbi.txt"' }); return res.end(chats.exportar(id)); }
        if (m === 'POST' && !mi[2]) { const b = await body(req); if (typeof b.titulo === 'string') chats.renomear(id, b.titulo); return json(res, 200, { chat: chats.marcar(id, { importante: typeof b.importante === 'boolean' ? b.importante : undefined, imobiliaria: b.imobiliaria === true }) }); }
        if (m === 'DELETE' && !mi[2]) return json(res, 200, { ok: chats.excluir(id) });
      }
      if (m === 'POST' && p === '/api/memoria/transferir') { const b = await body(req); return json(res, 200, await mem.transferir(b.destino === 'nuvem' ? 'nuvem' : 'externo', { imovelId: b.imovelId })); }
      if (m === 'POST' && p === '/api/memoria/interromper') { mem.interromper(); return json(res, 200, { ok: true }); }
      if (m === 'GET' && p === '/api/memoria/indice') return json(res, 200, { arquivos: mem.indice(url.searchParams.get('q') || ''), destinos: mem.destinos() });
      if (m === 'POST' && p === '/api/assistente/executar') return json(res, 200, await act.assistenteExecutar((await body(req)).id));
      if (m === 'POST' && p === '/api/assistente/ignorar') return json(res, 200, { ok: act.assistenteIgnorar((await body(req)).id) });
      if (m === 'POST' && p === '/api/comando') return json(res, 200, await act.command((await body(req)).texto || ''));
      if (m === 'POST' && p === '/api/config') {
        const b = await body(req);
        const ai2 = b.ai || {};
        const isMasked = (v) => typeof v === 'string' && (v === '' || v.startsWith('••••'));
        if (b.youtube && isMasked(b.youtube.apiKey)) delete b.youtube.apiKey;
        if (b.metaPerfil && isMasked(b.metaPerfil.token)) delete b.metaPerfil.token;
        if (b.licencas && isMasked(b.licencas.githubToken)) delete b.licencas;
        for (const k of ['claudeKey', 'openaiKey', 'metaKey', 'geminiKey', 'groqKey']) if (typeof ai2[k] === 'string' && (ai2[k] === '' || ai2[k].startsWith('••••'))) delete ai2[k];
        store.setConfig({ ...b, ai: ai2 });
        return json(res, 200, { config: publicConfig(store) });
      }
      if (p === '/api/prospeccao-arquivar' && m === 'POST') { const b = await body(req); return json(res, 200, act.prospeccao.arquivarAntigas({ dias: Number(b.dias) >= 0 ? Number(b.dias) : 0, max: Number(b.max) || 0 })); }
      if (p === '/api/busca-limpar-tudo' && m === 'POST') return json(res, 200, act.prospeccao.limparTudoBusca());
      if (p === '/api/prospeccao-restaurar' && m === 'POST') return json(res, 200, act.prospeccao.restaurarArquivadas());
      if (p === '/api/prospeccao-lexico' && m === 'GET') { const I = require('./interesse'); const f = I.gerarFrases(99999); const v = I.vocabulario(); return json(res, 200, { frases: f.length, palavras: v.length, exemplosFrases: f.slice(0, 60), exemplosPalavras: v.slice(0, 80), ocultos: act.prospeccao.d.compradores.filter((x) => x.ruido).length }); }
      if (p === '/api/youtube/leitura' && m === 'GET') return json(res, 200, act.prospeccao.statusYoutube());
      if (p === '/api/youtube/ler' && m === 'POST') { try { const j = act.prospeccao.iniciarYoutube({ forcar: true }); return json(res, 200, { ok: true, id: j.id }); } catch (e) { return json(res, 400, { erro: e.message }); } }
      if (p === '/api/youtube/parar' && m === 'POST') { const j = act.prospeccao._ytJob; if (j) j.cancelado = true; return json(res, 200, { ok: true }); }
      if (m === 'POST' && p === '/api/youtube/conectar') {
        const b = await body(req); const k = String(b.apiKey || '').trim().replace(/\s+/g, '');
        if (k.length < 20) return json(res, 400, { erro: 'Cole a chave inteira (ela tem uns 39 caracteres, começa com AIza).' });
        try {
          const r = await (fetchImpl || globalThis.fetch)('https://www.googleapis.com/youtube/v3/videos?part=id&id=dQw4w9WgXcQ&key=' + encodeURIComponent(k));
          const j = await r.json().catch(() => ({}));
          if (!r.ok) { const msg = String((j.error && (j.error.message || '')) || ''); const mot = (j.error && j.error.errors && j.error.errors[0] && j.error.errors[0].reason) || '';
            const erro = r.status === 400 ? 'O Google diz que essa chave é inválida. Confira se copiou inteira.' : (/accessNotConfigured|SERVICE_DISABLED/i.test(mot + msg) ? 'A chave existe, mas a "YouTube Data API v3" não está ativada neste projeto. Ative em APIs e serviços › Biblioteca.' : /quota/i.test(mot + msg) ? 'A chave é válida, mas a cota de hoje acabou. Tente amanhã.' : /referer|ip address|restrict/i.test(msg) ? 'A chave está restrita a outro tipo de uso. Em Credenciais, deixe "Restrições de aplicativo: Nenhuma" e restrinja só a API.' : 'O Google recusou a chave (' + (mot || r.status) + ').');
            return json(res, 400, { erro }); }
        } catch (e) { return json(res, 400, { erro: 'Não consegui falar com o Google agora. Confira a internet e tente de novo.' }); }
        store.setConfig({ youtube: { ...(store.config.youtube || {}), apiKey: k } });
        return json(res, 200, { ok: true });
      }
      if (m === 'POST' && p === '/api/testar-ia') {
        const t = await ai.ask('Responda apenas: ok', { quick: true, maxTokens: 20 });
        return json(res, 200, { ok: true, resposta: t.trim().slice(0, 40) });
      }
      if (p.startsWith('/api/atualizacao')) {
        const semUpdater = { estado: 'indisponivel', atual: require('../package.json').version };
        if (m === 'GET' && p === '/api/atualizacao') return json(res, 200, updater ? updater.status() : semUpdater);
        if (!updater) return json(res, 200, semUpdater);
        if (m === 'POST' && p === '/api/atualizacao/verificar') return json(res, 200, await updater.verificar());
        if (m === 'POST' && p === '/api/atualizacao/baixar') return json(res, 200, await updater.baixar());
        if (m === 'POST' && p === '/api/atualizacao/instalar') { json(res, 200, { ok: true }); setTimeout(() => updater.instalar(), 300); return; }
      }
      if (m === 'GET' && p === '/api/avisos') return json(res, 200, { avisos: store.data.avisos, naoLidos: store.data.avisos.filter((a) => !a.lido).length });
      if (m === 'POST' && p === '/api/avisos/lidos') { store.marcarAvisosLidos(); return json(res, 200, { ok: true }); }
      if (m === 'POST' && p === '/api/descartar') { const b = await body(req); return json(res, 200, { registro: act.setDescartado(b.id, b.descartado !== false) }); }
      if (m === 'POST' && p === '/api/parceria') { const b = await body(req); return json(res, 200, { registro: act.setParceria(b.id, b.parceria) }); }
      if (m === 'GET' && p === '/api/buscas') return json(res, 200, { buscas: store.buscas });
      if (m === 'POST' && p === '/api/buscas') return json(res, 200, { busca: act.salvarBusca(await body(req)) });
      if (m === 'DELETE' && p.startsWith('/api/buscas/')) { act.apagarBusca(decodeURIComponent(p.split('/').pop())); return json(res, 200, { ok: true }); }
      if (m === 'POST' && /^\/api\/buscas\/[^/]+\/rodar$/.test(p)) return json(res, 200, { resumo: await act.rodarBusca(decodeURIComponent(p.split('/')[3])) });
      if (m === 'POST' && p === '/api/print') return json(res, 200, await act.fromImage(await body(req, 14e6)));
      if (m === 'POST' && p === '/api/youtube') { const b = await body(req); return json(res, 200, await act.youtube(Array.isArray(b.extra) ? b.extra : [])); }
      if (m === 'POST' && p === '/api/meta-comentarios') return json(res, 200, await act.comentariosSemResposta());
      if (m === 'POST' && p === '/api/aparencia/foto') {
        const mm = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec((await body(req, 4e6)).data || '');
        if (!mm) return json(res, 400, { erro: 'Foto inválida.' });
        const buf = Buffer.from(mm[2], 'base64');
        if (buf.length > 2e6) return json(res, 400, { erro: 'Foto grande demais.' });
        fs.writeFileSync(path.join(dataDir, 'perfil.jpg'), buf);
        store.config.aparencia.foto = Date.now(); store.save();
        return json(res, 200, { foto: store.config.aparencia.foto });
      }
      if (m === 'DELETE' && p === '/api/aparencia/foto') { try { fs.unlinkSync(path.join(dataDir, 'perfil.jpg')); } catch (e) {} store.config.aparencia.foto = 0; store.save(); return json(res, 200, { ok: true }); }
      if (m === 'POST' && p === '/api/feedback') { const b = await body(req); const d = store.data; d.feedback = d.feedback || []; d.feedback.unshift({ quando: new Date().toISOString(), nota: Number(b.nota) || 0, comentario: String(b.comentario || '').slice(0, 300), resposta: String(b.resposta || '').slice(0, 300) }); d.feedback.length = Math.min(d.feedback.length, 100); store.save({ semBackup: true }); return json(res, 200, { ok: true }); }
      if (m === 'GET' && p === '/api/memoria/status') return json(res, 200, { ...mem.avisarSeCheio(), config: mem.cfg, imoveisLista: store.data.imoveis.map((i) => ({ id: i.id, codigo: mem.codigo(i), titulo: i.titulo })) });
      if (m === 'POST' && p === '/api/memoria/config') { const b = await body(req); store.setConfig({ armazenamento: b.armazenamento || {}, backup: { externo: typeof b.externo === 'string' ? b.externo : undefined } }); return json(res, 200, mem.espaco()); }
      if (m === 'POST' && p === '/api/memoria/organizar') return json(res, 200, { imoveis: mem.organizarTodos() });
      if (m === 'POST' && p === '/api/memoria/buscar') { const b = await body(req); return json(res, 200, { achados: mem.buscar(String(b.q || ''), { limite: 12 }) }); }
      if (m === 'GET' && p === '/api/memoria/unidades') { const u = []; for (const l of 'DEFGHIJKLMNOPQRSTUVWXYZ') { const r = l + ':/'; try { if (fs.existsSync(r)) u.push(r); } catch (e) { /* sem unidade */ } } return json(res, 200, { unidades: u }); }
      if (m === 'GET' && p === '/api/memoria/liberar') return json(res, 200, { candidatos: await mem.candidatos() });
      if (m === 'POST' && p === '/api/memoria/liberar') { const b = await body(req); return json(res, 200, await mem.liberar(b.itens, b.confirmar)); }
      if (m === 'POST' && p === '/api/memoria/manter') { const b = await body(req); const l = new Set(mem.cfg.manterOffline); if (b.manter) l.add(String(b.imovelId)); else l.delete(String(b.imovelId)); store.setConfig({ armazenamento: { manterOffline: [...l] } }); return json(res, 200, { ok: true }); }
      if (m === 'GET' && (mi = /^\/api\/imoveis\/([\w-]+)\/docs$/.exec(p))) { const i = imv.get(mi[1]); if (!i) return json(res, 404, { erro: 'Imóvel não encontrado.' }); return json(res, 200, { docs: mem.docs(i), versoes: mem.versoesDescricao(i), codigo: mem.codigo(i) }); }
      if (m === 'POST' && (mi = /^\/api\/imoveis\/([\w-]+)\/doc$/.exec(p))) { const i = imv.get(mi[1]); if (!i) return json(res, 404, { erro: 'Imóvel não encontrado.' }); const alvo = mem.novoDoc(i, url.searchParams.get('nome')); const MAX = 5e7; let n = 0, falhou = false;
        try { await new Promise((ok, no) => { const ws = fs.createWriteStream(alvo.caminho); req.on('data', (c) => { n += c.length; if (n > MAX && !falhou) { falhou = true; ws.destroy(); req.destroy(); no(new Error('Documento grande demais (máximo 50 MB).')); } }); req.pipe(ws); ws.on('finish', ok); ws.on('error', no); req.on('error', no); }); } catch (e) { try { fs.unlinkSync(alvo.caminho); } catch (x) { /* ok */ } throw e; }
        return json(res, 200, { docs: mem.docs(i) }); }
      if (m === 'DELETE' && (mi = /^\/api\/imoveis\/([\w-]+)\/doc\/(.+)$/.exec(p))) { const i = imv.get(mi[1]); if (!i) return json(res, 404, { erro: 'Imóvel não encontrado.' }); mem.delDoc(i, decodeURIComponent(mi[2])); return json(res, 200, { docs: mem.docs(i) }); }
      if (m === 'GET' && p === '/api/backup') return json(res, 200, bk.status());
      if (m === 'POST' && p === '/api/backup/pasta') {
        if (!escolherPasta) return json(res, 400, { erro: 'Escolher pasta só funciona no programa instalado. Cole o caminho da pasta.' });
        const pasta = await escolherPasta();
        if (pasta) { store.setConfig({ backup: { pasta } }); }
        return json(res, 200, bk.status());
      }
      if (m === 'POST' && p === '/api/backup/agora') return json(res, 200, await bk.executar());
      if (m === 'POST' && p === '/api/backup/restaurar') { if ((await body(req)).confirmar !== true) return json(res, 400, { erro: 'Confirme a restauração.' }); return json(res, 200, bk.restaurar()); }
      if (m === 'POST' && p === '/api/busca/links') { const b = await body(req); for (const f of ['extra', 'cidade']) act.escopo.exigir(b[f], 'compl', 'busca manual'); return json(res, 200, manual.linksBusca(b)); }
      if (m === 'POST' && p === '/api/escopo/verificar') { const b = await body(req); try { if ((act._ctr || act._post) && String(b.texto || '').length <= 300) { /* respondendo uma pergunta do contrato */ } else if (['financas', 'compl'].includes(b.contexto)) act.escopo.exigir(b.texto, b.contexto, 'tela'); else act.escopo.exigirComando(act.corrige(b.texto), 'tela'); return json(res, 200, { ok: true }); } catch (e) { if (e.escopo) return json(res, 200, { ok: false, mensagem: e.message }); throw e; } }
      if (m === 'GET' && p === '/api/escopo/log') return json(res, 200, { bloqueios: store.data.bloqueios || [] });
      if (p === '/api/fontes' || p.startsWith('/api/fontes/')) {
        if (m === 'GET' && p === '/api/fontes') return json(res, 200, { fontes: act.fontes.lista() });
        const mf = /^\/api\/fontes\/([\w-]+)$/.exec(p); if (m === 'POST' && mf) { const b = await body(req); let r = null; if (b.ativo !== undefined) r = act.fontes.ativar(mf[1], b.ativo); if (b.config) r = act.fontes.config(mf[1], b.config); return r ? json(res, 200, { fonte: r }) : json(res, 404, { erro: 'Fonte não encontrada' }); }
      }
      if (p.startsWith('/api/leiloes')) {
        const le = act.leiloes; const Q = Object.fromEntries(url.searchParams);
        if (m === 'GET' && p === '/api/leiloes') return json(res, 200, { lotes: le.listar({ q: Q.q, tipo: Q.tipo, modalidade: Q.modalidade, compativeis: Q.compativeis === '1', somenteAbertos: Q.todos !== '1' }), radares: le.radares() });
        if (m === 'POST' && p === '/api/leiloes/colar') { const b = await body(req); if (!String(b.texto || '').trim()) return json(res, 400, { erro: 'Cole o texto do lote ou do edital.' }); return json(res, 200, { lote: le.analisarTexto(b.texto, { link: b.link || '', fonte: b.fonte || 'colado' }) }); }
        if (m === 'POST' && p === '/api/leiloes/pesquisa') { const j = le.iniciar(await body(req)); return json(res, 200, { id: j.id }); }
        let ml = /^\/api\/leiloes\/pesquisa\/([\w-]+)$/.exec(p); if (ml) { if (m === 'GET') { const j = le.estado(ml[1]); return j ? json(res, 200, j) : json(res, 404, { erro: 'Pesquisa não encontrada' }); } if (m === 'DELETE') return json(res, 200, { ok: le.cancelar(ml[1]) }); }
        if (m === 'POST' && p === '/api/leiloes/radares') { const b = await body(req); return json(res, 200, { radar: le.salvarRadar(b) }); }
        ml = /^\/api\/leiloes\/radares\/([\w-]+)(\/verificar)?$/.exec(p); if (m === 'POST' && ml) { if (ml[2]) { const j = await le.verificarRadar(ml[1]); return json(res, 200, { ok: !!j, relatorio: j && j.relatorio }); } const r = le.configRadar(ml[1], await body(req)); return r ? json(res, 200, { radar: r }) : json(res, 404, { erro: 'Radar não encontrado' }); }
        ml = /^\/api\/leiloes\/(lt[\w-]+)$/.exec(p); if (m === 'POST' && ml) { const r = le.marcar(ml[1], await body(req)); return r ? json(res, 200, { lote: r }) : json(res, 404, { erro: 'Lote não encontrado' }); }
      }
      if (m === 'POST' && p === '/api/conteudo/analisar') return json(res, 200, await act.leiloes.analisarConteudo(await body(req)));
      if (m === 'POST' && p === '/api/conteudo/salvar') { const b = await body(req); if (b.destino === 'leilao') return json(res, 200, { lote: act.leiloes.adicionar({ ...act.leiloes.lerLote((b.campos || {}).texto || b.texto || '', { link: b.link || '', fonte: 'colado' }), ...(b.campos || {}) }) }); const c = b.campos || {}; if (!['quer_comprar', 'quer_vender'].includes(c.tipo)) return json(res, 400, { erro: 'Nada para cadastrar.' }); const r = await act.save({ nome: c.nome || (c.tipo === 'quer_comprar' ? 'Comprador (conteúdo compartilhado)' : 'Vendedor (conteúdo compartilhado)'), tipo: c.tipo, contato: c.contato || '', imovel: c.imovel || 'qualquer', cidade: c.cidade || '', areaMin: c.areaMin || undefined, preco: c.preco || undefined, obs: c.obs || '', origem: 'conteudo_compartilhado' }); return json(res, 200, { registro: r && (r.registro || r) }); }
      if (p.startsWith('/api/oportunidades')) {
        const op = act.oport; const Q = Object.fromEntries(url.searchParams);
        if (m === 'GET' && p === '/api/oportunidades') return json(res, 200, { oportunidades: op.listar({ tipo: Q.tipo, status: Q.status, compat: Q.compat, q: Q.q, ativas: Q.todas !== '1' }), resumo: op.resumo() });
        if (m === 'POST' && p === '/api/oportunidades/verificar') return json(res, 200, { ...op.completa(), resumo: op.resumo() });
        const mo = /^\/api\/oportunidades\/([\w-]+)$/.exec(p); if (mo && m === 'POST') { const b = await body(req); const o = op.marcar(mo[1], b.status); return o ? json(res, 200, { oportunidade: o }) : json(res, 404, { erro: 'não encontrada' }); }
      }
      // ----- prospecção: busca de compra, leads, combinações, tarefas, pesquisas salvas -----
      if (p.startsWith('/api/prospeccao/')) {
        const pr = act.prospeccao; const sub = p.slice('/api/prospeccao/'.length); const Q = Object.fromEntries(url.searchParams);
        const lista = (v) => (v ? String(v).split(',').filter(Boolean) : undefined);
        const filtros = (q) => ({ temp: lista(q.temp), tipo: q.tipo, plataforma: q.plataforma, cidade: q.cidade, origem: q.origem, favorito: q.favorito === '1', status: q.status, q: q.q, desde: q.desde });
        if (m === 'GET' && sub === 'leads') { const r = pr.listarLeads(filtros(Q)); const lim = Math.min(2000, Number(Q.limite) || 400); return json(res, 200, { leads: r.slice(0, lim), total: r.length, mostrando: Math.min(r.length, lim), porTemp: r.reduce((a, x) => { a[x.temp] = (a[x.temp] || 0) + 1; return a; }, {}) }); }
        if (m === 'GET' && sub === 'leads/exportar') { res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="potenciais-compradores.csv"' }); return res.end('\ufeff' + pr.exportarLeads(filtros(Q))); }
        let mm = /^leads\/([\w-]+)$/.exec(sub); if (mm && m === 'POST') { const b = await body(req); act.escopo.exigir(b.obs || '', 'compl', 'busca'); const l = pr.atualizarLead(mm[1], b); return l ? json(res, 200, { lead: l }) : json(res, 404, { erro: 'não encontrado' }); }
        if (mm && m === 'DELETE') return json(res, 200, { ok: pr.excluirLead(mm[1]) });
        mm = /^leads\/([\w-]+)\/carteira$/.exec(sub); if (mm && m === 'POST') { const b = await body(req); return json(res, 200, await pr.salvarNaCarteira(mm[1], !!b.forcar)); }
        mm = /^leads\/([\w-]+)\/contato$/.exec(sub); if (mm && m === 'POST') return json(res, 200, { contato: await pr.investigarContato(mm[1]) });
        if (m === 'POST' && sub === 'comentarios') { const b = await body(req); return json(res, 200, pr.importarComentarios({ texto: String(b.texto || '').slice(0, 60000), link: b.link, plataforma: b.plataforma, data: b.data, publicacao: b.publicacao, tipoImovel: b.tipoImovel, cidade: b.cidade })); }
        if (m === 'POST' && sub === 'comando') { const b = await body(req); const r = require('./prospeccao').interpretar(String(b.texto || '').slice(0, 1000)); return json(res, 200, r); }
        if (m === 'POST' && sub === 'compra') { const b = await body(req); for (const f of ['extra', 'cidade']) act.escopo.exigir(b[f], 'compl', 'busca'); b.raio = Math.max(0, Math.min(5000, require('./prospeccao').kmDe(b.raio, 0))); return json(res, 200, { ...pr.iniciar(b), raioUsado: b.raio }); }
        if (m === 'GET' && sub === 'compra') { const e = pr.estado(Q.id); return e ? json(res, 200, e) : json(res, 404, { erro: 'nenhuma busca de compra' }); }
        mm = /^compra\/([\w-]+)$/.exec(sub); if (mm && m === 'GET') { const e = pr.estado(mm[1]); return e ? json(res, 200, e) : json(res, 404, { erro: 'não encontrada' }); }
        if (mm && m === 'DELETE') return json(res, 200, { ok: pr.cancelar(mm[1]) });
        if (m === 'GET' && sub === 'painel') return json(res, 200, pr.painel());
        if (m === 'POST' && sub === 'radar') { const b = await body(req); const par = b.params || pr.ultimoParams; if (!par) return json(res, 400, { erro: 'Faça uma Busca de compra antes, ou informe os critérios.' }); const sv = pr.salvarPesquisa({ nome: b.nome || 'Radar: ' + [par.imovel, par.cidade || par.estado, par.raio ? par.raio + ' km' : ''].filter(Boolean).join(' · '), tipo: 'compra', params: par, auto: b.auto !== false, intervaloH: b.intervaloH || 24 }); return json(res, 200, { pesquisa: sv }); }
        if (m === 'GET' && sub === 'venda') return json(res, 200, { imoveis: pr.imoveisParaCombinar() });
        if (m === 'POST' && sub === 'combinar') { const b = await body(req); return json(res, 200, pr.combinar(b)); }
        if (m === 'GET' && sub === 'tarefas') return json(res, 200, { tarefas: pr.tarefas(), salvas: pr.d.pesquisasSalvas });
        if (m === 'POST' && sub === 'salvas') { const b = await body(req); return json(res, 200, { pesquisa: pr.salvarPesquisa(b) }); }
        mm = /^salvas\/([\w-]+)$/.exec(sub); if (mm && m === 'POST') { const b = await body(req); return json(res, 200, { pesquisa: pr.configPesquisa(mm[1], b) }); }
        if (mm && m === 'DELETE') { pr.apagarPesquisa(mm[1]); return json(res, 200, { ok: true }); }
        mm = /^salvas\/([\w-]+)\/verificar$/.exec(sub); if (mm && m === 'POST') { const r = pr.verificar(mm[1]); return r ? json(res, 200, r) : json(res, 404, { erro: 'não encontrada' }); }
      }
      if (m === 'POST' && p === '/api/busca/auto') { const b = await body(req); for (const f of ['extra', 'cidade', 'livre', 'evitar']) act.escopo.exigir(b[f], 'compl', 'busca'); b.raio = Math.max(0, Math.min(5000, require('./prospeccao').kmDe(b.raio, 0))); return json(res, 200, { ...act.buscaAuto.iniciar(b), raioUsado: b.raio }); }
      if (m === 'GET' && p.startsWith('/api/busca/auto/')) { const e = act.buscaAuto.estado(p.split('/').pop()); return e ? json(res, 200, e) : json(res, 404, { erro: 'Busca não encontrada.' }); }
      if (m === 'DELETE' && p.startsWith('/api/busca/auto/')) { act.buscaAuto.cancelar(p.split('/').pop()); return json(res, 200, { ok: true }); }
      if (m === 'POST' && p === '/api/busca/colar') return json(res, 200, { rascunho: manual.lerAnuncio((await body(req)).texto) });
      if (m === 'GET' && p === '/api/financas') return json(res, 200, { resumo: fin.resumo(url.searchParams.get('mes'), url.searchParams.get('conta')), lancamentos: fin.lista(url.searchParams.get('mes') || new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7), fin.cfg.modo === 'junto' ? 'todas' : url.searchParams.get('conta')), config: store.config.financas, regimes: REGIMES, categorias: CATEGORIAS, imoveis: imv.list().filter((i) => i.comissaoCalc).map((i) => ({ id: i.id, titulo: i.titulo, nossa: i.comissaoCalc.nossa, status: i.status })) });
      if (m === 'POST' && p === '/api/financas/lancamento') return json(res, 200, { lancamento: fin.add(await body(req)) });
      if (m === 'POST' && p === '/api/financas/guardar') return json(res, 200, { resumo: fin.guardar(await body(req)) });
      if (m === 'POST' && p === '/api/financas/meta') return json(res, 200, { meta: fin.metaSalvar(await body(req)) });
      if (m === 'POST' && p === '/api/financas/ia') { const b = await body(req); return json(res, 200, await act.financasIA(b.pergunta, fin.contextoIA(b.de, b.ate))); }
      if (m === 'POST' && p === '/api/whatsapp/abrir') { if (typeof abrirWhatsapp === 'function') { abrirWhatsapp(); return json(res, 200, { aberto: true }); } return json(res, 200, { aberto: false }); }
      if (p === '/api/wpp/buscar' && m === 'GET') { try { return json(res, 200, { contatos: act.wpp.buscarContato(url.searchParams.get('q')) }); } catch (e) { return json(res, 400, { erro: e.message }); } }
      if (p === '/api/wpp/status' && m === 'GET') { try { return json(res, 200, act.wpp.status(url.searchParams.get('id'))); } catch (e) { return json(res, 400, { erro: e.message }); } }
      if (p === '/api/wpp/preparar' && m === 'POST') { try { return json(res, 200, act.wpp.preparar(await body(req))); } catch (e) { return json(res, 400, { erro: e.message }); } }
      if (p === '/api/wpp/ler' && m === 'POST') { try { return json(res, 200, await act.wpp.lerConversa(await body(req))); } catch (e) { return json(res, 400, { erro: e.message }); } }
      if (m === 'GET' && p === '/api/wpp/pendentes') return json(res, 200, { pendentes: act.wpp.pendentes() });
      if (m === 'GET' && p === '/api/wpp/historico') return json(res, 200, { historico: act.wpp.historico(100) });
      { const mw = /^\/api\/wpp\/([\w-]+)\/(aprovar|editar|cancelar)$/.exec(p); if (mw && m === 'POST') { const b = await body(req); try { if (mw[2] === 'aprovar') return json(res, 200, await act.wpp.aprovar(mw[1], b.texto)); if (mw[2] === 'editar') return json(res, 200, act.wpp.editar(mw[1], b.texto)); return json(res, 200, act.wpp.cancelar(mw[1])); } catch (e) { return json(res, 400, { erro: e.message }); } } }
      if (m === 'GET' && p === '/api/ponte/trabalhos') return json(res, 200, { trabalhos: await act.ponte.trabalhosLista() });
      { const mt = /^\/api\/ponte\/trabalhos\/([\w-]+)\/(parar|pausar|continuar)$/.exec(p); if (mt && m === 'POST') return json(res, 200, await act.ponte.controlarTrabalho(mt[1], mt[2])); }
      if (m === 'GET' && p === '/api/ponte/atividade') return json(res, 200, act.ponte.eventos(url.searchParams.get('desde')));
      if (m === 'GET' && p === '/api/ponte') return json(res, 200, act.ponte.estado());
      if (m === 'POST' && p === '/api/ponte') return json(res, 200, act.ponte.config(await body(req)));
      if (m === 'DELETE' && p === '/api/ponte') return json(res, 200, act.ponte.remover());
      if (m === 'POST' && p === '/api/claude/instalar') { // escreve o conector no arquivo de configuração do Claude Desktop (com cópia de segurança)
        if (!mcp) throw new Error('Esta função só existe no programa instalado.');
        const os = require('os');
        const candidatos = [];
        if (claudeConfigPath) candidatos.push(claudeConfigPath);
        else if (process.platform === 'win32') {
          candidatos.push(path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json'));
          // Claude Desktop instalado pela Microsoft Store guarda a configuração dentro da pasta do pacote
          try { const pk = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Packages'); for (const n of fs.readdirSync(pk)) if (/^(Claude_|AnthropicPBC\.Claude)/i.test(n)) candidatos.push(path.join(pk, n, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json')); } catch (e) {}
        } else if (process.platform === 'darwin') candidatos.push(path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'));
        else candidatos.push(path.join(os.homedir(), '.config', 'Claude', 'claude_desktop_config.json'));
        const feitos = [];
        for (const cfgPath of candidatos) {
          fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
          let atual = {};
          if (fs.existsSync(cfgPath)) {
            const txt = fs.readFileSync(cfgPath, 'utf8');
            try { atual = txt.trim() ? JSON.parse(txt) : {}; } catch (e) { throw new Error('O arquivo de configuração do Claude Desktop está com erro e não vou mexer nele: ' + cfgPath); }
            fs.copyFileSync(cfgPath, cfgPath + '.gbi-backup');
          }
          if (!atual || typeof atual !== 'object' || Array.isArray(atual)) atual = {};
          atual.mcpServers = atual.mcpServers && typeof atual.mcpServers === 'object' ? atual.mcpServers : {};
          atual.mcpServers['gbi-imob'] = mcp;
          fs.writeFileSync(cfgPath, JSON.stringify(atual, null, 2));
          feitos.push(cfgPath);
        }
        const cfgPath = feitos.join(' e ');
        return json(res, 200, { ok: true, arquivo: cfgPath });
      }
      if (m === 'POST' && p === '/api/transcrever') { // áudio -> texto (OpenAI), só com a chave do ChatGPT
        const b = await body(req, 8e6); const k = (store.config.ai || {}).openaiKey;
        if (!k) return json(res, 400, { erro: 'Para transcrever a sua voz aqui, conecte a chave do ChatGPT (OpenAI) em Configurações. Ou aperte Windows + H e fale no campo de texto.' });
        const buf = Buffer.from(String(b.audio || ''), 'base64'); if (!buf.length || buf.length > 6e6) return json(res, 400, { erro: 'Áudio vazio ou grande demais.' });
        const fd = new FormData(); fd.append('file', new Blob([buf], { type: b.mime || 'audio/webm' }), 'voz.webm'); fd.append('model', 'whisper-1'); fd.append('language', 'pt');
        const r2 = await (fetchImpl || globalThis.fetch)('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { authorization: 'Bearer ' + k }, body: fd });
        const j2 = await r2.json().catch(() => ({})); if (!r2.ok) return json(res, 502, { erro: 'Não consegui transcrever: ' + ((j2.error && j2.error.message) || r2.status) });
        return json(res, 200, { texto: String(j2.text || '').trim() });
      }
      if (m === 'POST' && p === '/api/ia/verificar') return json(res, 200, await act.verificarIA());
      if (m === 'POST' && p === '/api/voz/iniciar') return json(res, 200, voz.iniciar());
      if (m === 'POST' && p === '/api/voz/winh') return json(res, 200, voz.winH());
      if (m === 'GET' && p === '/api/voz/estado') return json(res, 200, voz.estado());
      if (m === 'POST' && p === '/api/voz/parar') { const t = voz.parar(); return json(res, 200, { texto: t, erro: voz.erro }); }
      if (m === 'POST' && p === '/api/robo/ler') return json(res, 200, await act.roboLer((await body(req)).url));
      if (m === 'POST' && p === '/api/robo') return json(res, 200, await act.robo((await body(req)).mensagem));
      if (m === 'GET' && p === '/api/manual-ia') return json(res, 200, { texto: require('./manualia').manualIA(store.config) });
      if (m === 'POST' && p === '/api/financas/anotar') return json(res, 200, await act.financasAnotar((await body(req)).texto, fin));
      if (m === 'GET' && p === '/api/financas/fluxo') return json(res, 200, fin.fluxo(url.searchParams.get('de'), url.searchParams.get('ate'), url.searchParams.get('conta')));
      if (m === 'POST' && p === '/api/financas/anexo') { const b = await body(req, 12e6); return json(res, 200, { anexo: fin.anexoAdd(b.lancId, b.nome, b.dados) }); }
      const ax = /^\/api\/financas\/anexo\/([\w-]+)\/([\w.-]+)$/.exec(p);
      if (m === 'DELETE' && ax) return json(res, 200, { ok: fin.anexoRemove(ax[1], ax[2]) });
      let mfin;
      if (m === 'DELETE' && (mfin = /^\/api\/financas\/lancamento\/([\w-]+)$/.exec(p))) return json(res, 200, { ok: fin.remove(mfin[1]) });
      if (m === 'DELETE' && (mfin = /^\/api\/financas\/meta\/([\w-]+)$/.exec(p))) return json(res, 200, { ok: fin.metaRemover(mfin[1]) });
      if (m === 'POST' && (mfin = /^\/api\/financas\/lancamento\/([\w-]+)\/aplicar$/.exec(p))) return json(res, 200, { resumo: fin.aplicar(mfin[1], await body(req)) });
      if (m === 'GET' && p === '/api/agenda') return json(res, 200, { eventos: agenda.list(), tipos: TIPOS_AGENDA, config: store.config.agenda });
      if (m === 'POST' && p === '/api/agenda') { const e = agenda.save(await body(req)); return json(res, 200, { evento: e, mensagemContato: agenda.mensagemContato(e) }); }
      if (m === 'POST' && p === '/api/agenda/verificar') return json(res, 200, { avisos: agenda.verificar(Number((await body(req)).agora) || Date.now()) });
      let ma;
      if (m === 'DELETE' && (ma = /^\/api\/agenda\/([\w-]+)$/.exec(p))) return json(res, 200, { ok: agenda.remove(ma[1]) });
      if (m === 'POST' && (ma = /^\/api\/agenda\/([\w-]+)\/feito$/.exec(p))) return json(res, 200, { evento: agenda.setFeito(ma[1], (await body(req)).feito !== false) });
      if (m === 'GET' && (ma = /^\/api\/agenda\/([\w-]+)\/ics$/.exec(p))) { const e = agenda.get(ma[1]); if (!e) return json(res, 404, { erro: 'não encontrado' }); return json(res, 200, { ics: agenda.ics(e) }); }
      if (m === 'POST' && p === '/api/divulgar') return json(res, 200, await act.divulgar(await body(req)));
      if (m === 'POST' && p === '/api/publicar/legenda') { const b = await body(req); return json(res, 200, await act.legendaImovel(b.imovelId, b.rede, b.instrucao)); }
      if (m === 'POST' && p === '/api/publicar/facebook') return json(res, 200, await act.publicarFacebook(await body(req)));
      if (m === 'POST' && p === '/api/resposta/rascunho') return json(res, 200, await act.rascunhoResposta((await body(req)).id));
      if (m === 'POST' && p === '/api/resposta/publicar') { const b = await body(req); return json(res, 200, await act.publicarResposta(b.id, b.texto)); }
      if (m === 'POST' && p === '/api/resposta/feito') return json(res, 200, { registro: act.marcarRespondido((await body(req)).id) });
      if (m === 'GET' && p === '/api/imoveis') return json(res, 200, { imoveis: imv.list(), tipos: TIPOS_IMOVEL, status: STATUS_IMOVEL });
      if (m === 'POST' && p === '/api/imoveis') return json(res, 200, { imovel: imv.save(await body(req)) });
      if (m === 'DELETE' && /^\/api\/imoveis\/[\w-]+$/.test(p)) return json(res, 200, { ok: imv.remove(decodeURIComponent(p.split('/').pop())) });
      if (m === 'POST' && (mi = /^\/api\/imoveis\/([\w-]+)\/fotos$/.exec(p))) return json(res, 200, { imovel: imv.addFoto(mi[1], (await body(req, 9e6)).data) });
      if (m === 'POST' && (mi = /^\/api\/imoveis\/([\w-]+)\/video$/.exec(p))) { // envio do arquivo de vídeo (até 300 MB), gravado direto no disco
        const alvo = imv.novoVideo(mi[1], url.searchParams.get('nome')); const MAX = 3e8; let n = 0, falhou = false;
        try { await new Promise((ok, no) => { const ws = fs.createWriteStream(alvo.caminho); req.on('data', (c) => { n += c.length; if (n > MAX && !falhou) { falhou = true; ws.destroy(); req.destroy(); no(new Error('Vídeo grande demais (máximo 300 MB).')); } }); req.pipe(ws); ws.on('finish', ok); ws.on('error', no); req.on('error', no); }); } catch (e) { try { fs.unlinkSync(alvo.caminho); } catch (x) {} throw e; }
        return json(res, 200, { imovel: imv.addVideo(mi[1], alvo.nome) });
      }
      if (m === 'DELETE' && (mi = /^\/api\/imoveis\/([\w-]+)\/video\/([\w.]+)$/.exec(p))) return json(res, 200, { imovel: imv.delVideo(mi[1], mi[2]) });
      if (m === 'DELETE' && (mi = /^\/api\/imoveis\/([\w-]+)\/fotos\/([\w.]+)$/.exec(p))) return json(res, 200, { imovel: imv.delFoto(mi[1], mi[2]) });
      if (m === 'POST' && (mi = /^\/api\/imoveis\/([\w-]+)\/status$/.exec(p))) return json(res, 200, { imovel: imv.setStatus(mi[1], (await body(req)).status) });
      if (m === 'GET' && (mi = /^\/api\/imoveis\/([\w-]+)\/compradores$/.exec(p))) return json(res, 200, { compradores: imv.compradores(mi[1], Number(url.searchParams.get('raio')) || 0) });
      if (m === 'GET' && (mi = /^\/api\/imoveis\/([\w-]+)\/ficha$/.exec(p))) {
        const i = imv.get(mi[1]); if (!i) return json(res, 404, { erro: 'Imóvel não encontrado.' });
        let logo = ''; try { logo = 'data:image/png;base64,' + fs.readFileSync(path.join(uiDir, 'logo-pequena.png')).toString('base64'); } catch (e) {}
        const fotos = i.fotos.slice(0, 6).map((f) => { const fp = imv.fotoPath(i.id, f); if (!fp) return ''; return 'data:' + (fp.endsWith('.png') ? 'image/png' : fp.endsWith('.webp') ? 'image/webp' : 'image/jpeg') + ';base64,' + fs.readFileSync(fp).toString('base64'); }).filter(Boolean);
        return json(res, 200, imv.ficha(i.id, { logoDataUrl: logo, nome: store.config.nomeImobiliaria, whatsapp: store.config.whatsappImobiliaria, fotosDataUrls: fotos }));
      }
      if (m === 'GET' && p === '/api/contratos') return json(res, 200, { modelos: Contratos.listar(), empresa: store.config.empresa });
      if (m === 'POST' && p === '/api/contratos/gerar') {
        const b = await body(req);
        const c = Contratos.montar(String(b.modelo || ''), b.dados || {}, store.config);
        let logo = '';
        try { logo = 'data:image/png;base64,' + fs.readFileSync(path.join(uiDir, 'logo-pequena.png')).toString('base64'); } catch (e) {}
        const e = Contratos.empresaDe(store.config);
        const html = Contratos.paginaHtml(c, { logoDataUrl: logo, fantasia: e.emp_fantasia, razao: e.emp_razao, cnpj: e.emp_cnpj, creci: e.emp_creci });
        const tel = String((b.dados || {})[b.telefoneChave] || '').replace(/\D/g, '');
        const fone = tel.length >= 10 && tel.length <= 11 ? '55' + tel : tel;
        const msg = `Olá! Aqui é da ${e.emp_fantasia}. Segue o ${c.titulo.toLowerCase()} para você conferir com calma. Qualquer dúvida ou ajuste, é só me avisar por aqui. Se estiver tudo certo, me confirme e combinamos a assinatura.`;
        return json(res, 200, { titulo: c.titulo, html, texto: c.texto, faltando: c.faltando, mensagem: msg, whatsapp: fone.length >= 12 ? 'https://wa.me/' + fone + '?text=' + encodeURIComponent(msg) : '' });
      }
      if (m === 'POST' && p === '/api/contratos/ia') return json(res, 200, await act.contratoIA(await body(req)));
      if (m === 'GET' && p === '/api/captacao') {
        const c = store.config;
        let logo = '';
        try { logo = 'data:image/png;base64,' + fs.readFileSync(path.join(uiDir, 'logo-pequena.png')).toString('base64'); } catch (e) {}
        return json(res, 200, { html: paginaCaptacao({ nome: c.nomeImobiliaria, whatsapp: c.whatsappImobiliaria, logoDataUrl: logo }), semWhatsapp: !c.whatsappImobiliaria });
      }
      json(res, 404, { erro: 'rota não existe' });
    } catch (e) {
      json(res, 400, { erro: e.message || String(e) });
    }
  });

  return new Promise((resolve, reject) => {
    const tryListen = (pt, left) => {
      listenPort = pt;
      server.once('error', (e) => { if (e.code === 'EADDRINUSE' && left > 0) tryListen(pt + 1, left - 1); else reject(e); });
      server.listen(pt, '127.0.0.1', () => {
        server.removeAllListeners('error');
        // O conector MCP lê este arquivo para saber porta e token.
        fs.writeFileSync(path.join(dataDir, 'conexao.json'), JSON.stringify({ porta: pt, token: store.token }), { mode: 0o600 });
        act.ponte.iniciar(); server.on('close', () => act.ponte.parar());
        let timer = null;
        if (agendador) {
          const tick = () => { if (lic.status().ok) act.rodarBuscasVencidas().catch(() => {}); };
          const tLic = setInterval(() => lic.atualizarBloqueio(), 6 * 3600e3); setTimeout(() => lic.atualizarBloqueio(), 3000);
          server.on('close', () => clearInterval(tLic));
          const tAg = setInterval(() => { try { if (lic.status().ok) agenda.verificar(); } catch (e) {} }, 60 * 1000);
          setTimeout(() => { try { agenda.verificar(); } catch (e) {} }, 5000);
          setTimeout(() => bk.agendar(), 20000);
          server.on('close', () => clearInterval(tAg));
          timer = setInterval(tick, 10 * 60 * 1000);
          setTimeout(tick, 15000);
          server.on('close', () => clearInterval(timer));
        }
        resolve({ server, port: pt, store, act, ai, lic });
      });
    };
    tryListen(port, 10);
  });
}

module.exports = { start };

if (require.main === module) {
  const dir = process.env.BRITO_DATA_DIR || path.join(process.env.APPDATA || path.join(require('os').homedir(), '.config'), 'brito-imoveis');
  start({ dataDir: dir }).then((r) => console.log('Brito Imóveis em http://127.0.0.1:' + r.port));
}
