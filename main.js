'use strict';
// Janela do programa (Electron). Toda a lógica fica em core/ e roda só neste computador.
const { app, BrowserWindow, shell, Notification, dialog } = require('electron');
const path = require('path');
const { start } = require('./core/server');
const { autoUpdater } = require('electron-updater');

// Atualização pelo GitHub (Releases). O usuário só clica em "Atualizar" no programa.
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;
const up = { estado: 'ocioso', versao: '', progresso: 0, erro: '' };
autoUpdater.on('update-available', (i) => { up.estado = 'disponivel'; up.versao = i.version; });
autoUpdater.on('update-not-available', () => { up.estado = 'atualizado'; });
autoUpdater.on('download-progress', (pr) => { up.estado = 'baixando'; up.progresso = Math.round(pr.percent); });
autoUpdater.on('update-downloaded', () => { up.estado = 'pronta'; });
autoUpdater.on('error', (e) => { up.estado = 'erro'; up.erro = String((e && e.message) || e).slice(0, 200); });
const updater = {
  status: () => ({ ...up, atual: app.getVersion() }),
  verificar: async () => {
    if (!app.isPackaged) return { ...up, estado: 'desenvolvimento', atual: app.getVersion() };
    up.estado = 'verificando'; up.erro = '';
    try { await autoUpdater.checkForUpdates(); } catch (e) { up.estado = 'erro'; up.erro = String(e.message || e).slice(0, 200); }
    return updater.status();
  },
  baixar: async () => { if (up.estado === 'disponivel') { up.estado = 'baixando'; up.progresso = 0; autoUpdater.downloadUpdate().catch((e) => { up.estado = 'erro'; up.erro = String(e.message || e).slice(0, 200); }); } return updater.status(); },
  instalar: () => autoUpdater.quitAndInstall(),
};

app.setPath('userData', path.join(app.getPath('appData'), 'brito-imoveis'));

if (!app.requestSingleInstanceLock()) app.quit();

let win, wpp, portaAtual = 47890;
// ----- WhatsApp Web em janela própria (sessão guardada em persist:whatsapp) -----
function garantirWpp(mostrar) {
  if (wpp && !wpp.isDestroyed()) return wpp;
  const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
  wpp = new BrowserWindow({ width: 1100, height: 800, show: !!mostrar, title: 'WhatsApp · GBI IMOB', icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { partition: 'persist:whatsapp', contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  wpp.webContents.setUserAgent(ua);
  wpp.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  wpp.on('close', (e) => { if (!app.isQuitting && wpp && !wpp.isDestroyed()) { e.preventDefault(); wpp.hide(); } }); // fechar só esconde: a sessão continua pronta para enviar
  if (mostrar) wpp.loadURL('https://web.whatsapp.com/');
  return wpp;
}
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
async function wppEstado(w) {
  return w.webContents.executeJavaScript(`(function(){const t=document.body?document.body.innerText:'';return {qr:!!document.querySelector('canvas[aria-label],div[data-ref]')&&!document.querySelector('#pane-side'),lista:!!document.querySelector('#pane-side'),campo:!!document.querySelector('footer [contenteditable="true"]'),enviar:!!document.querySelector('[data-icon="send"]'),invalido:/inv[aá]lid/i.test(t)&&/telefone|n[uú]mero/i.test(t)&&!document.querySelector('footer [contenteditable="true"]')}})()`);
}
async function wppAbrirConversa(telefone, texto) {
  const w = garantirWpp(false); const url = 'https://web.whatsapp.com/send?phone=' + encodeURIComponent(telefone) + (texto ? '&text=' + encodeURIComponent(texto) : '') + '&app_absent=0';
  await w.loadURL(url).catch(() => {});
  const fim = Date.now() + 60000; let e;
  while (Date.now() < fim) { await dorme(1000); try { e = await wppEstado(w); } catch (x) { continue; }
    if (e.qr) throw new Error('O WhatsApp não está conectado. Abra o WhatsApp no GBI IMOB (menu Assistente) e leia o QR code uma vez; depois o envio funciona nos bastidores.');
    if (e.invalido) throw new Error('O WhatsApp diz que este número não existe ou é inválido.');
    if (e.campo) return w; }
  throw new Error('O WhatsApp Web demorou demais para abrir. Confira a internet e se o WhatsApp está conectado.');
}
async function wppEnviar({ telefone, texto }) {
  const w = await wppAbrirConversa(telefone, texto); const trecho = String(texto).replace(/\s+/g, ' ').slice(0, 24);
  const fim0 = Date.now() + 15000; let achou = false;
  while (Date.now() < fim0) { const e = await wppEstado(w); if (e.enviar) { achou = await w.webContents.executeJavaScript(`(function(){const b=document.querySelector('[data-icon="send"]');const bt=b&&(b.closest('button')||b);if(bt){bt.click();return true}return false})()`); if (achou) break; } await dorme(500); }
  if (!achou) throw new Error('Não achei o botão de enviar do WhatsApp (a mensagem NÃO foi enviada). Confira o WhatsApp.');
  const fim = Date.now() + 25000; let est = '';
  while (Date.now() < fim) { await dorme(800);
    est = await w.webContents.executeJavaScript(`(function(t){const m=[...document.querySelectorAll('.message-out,[data-id^="true_"]')].pop();if(!m)return '';const tx=(m.innerText||'').replace(/\\s+/g,' ');if(!tx.includes(t))return '';const ic=[...m.querySelectorAll('[data-icon]')].map(x=>x.getAttribute('data-icon'));if(ic.some(i=>/dblcheck-ack/.test(i)))return 'lida';if(ic.some(i=>/dblcheck/.test(i)))return 'entregue';if(ic.some(i=>/msg-check/.test(i)))return 'enviada';if(ic.some(i=>/msg-time/.test(i)))return 'enviando';return ''})(${JSON.stringify(trecho)})`);
    if (est && est !== 'enviando') return { estado: est };
  }
  throw new Error(est === 'enviando' ? 'A mensagem ficou na fila do WhatsApp (relógio). Confira no WhatsApp antes de reenviar.' : 'Não consegui confirmar o envio. Confira no WhatsApp antes de reenviar (para não duplicar).');
}
async function wppLer({ telefone, quantas }) {
  const w = await wppAbrirConversa(telefone, ''); await dorme(1500);
  const msgs = await w.webContents.executeJavaScript(`(function(n){const L=[...document.querySelectorAll('[data-pre-plain-text]')].slice(-n);return L.map(e=>{const pre=e.getAttribute('data-pre-plain-text')||'';const m=e.closest('.message-in,.message-out');return {de:m&&m.classList.contains('message-out')?'corretor':'cliente',quando:(/\\[(.*?)\\]/.exec(pre)||[])[1]||'',texto:(e.innerText||'').trim().slice(0,1500)}})})(${Number(quantas) || 20})`);
  return { mensagens: msgs, aviso: msgs.length ? 'Só leitura. Nada foi alterado nem apagado.' : 'Não achei mensagens nessa conversa (ou o WhatsApp mudou a tela).' };
}

async function createWindow() {
  const { port } = await start({
    dataDir: app.getPath('userData'), agendador: true, updater,
 studio: { pastas: () => ['desktop', 'documents', 'videos', 'downloads', 'pictures'].map((n) => { try { return app.getPath(n); } catch (e) { return ''; } }), abrirTela: async () => { if (!win || win.isDestroyed()) return false; if (win.isMinimized()) win.restore(); win.show(); win.focus(); return !!(await win.webContents.executeJavaScript('typeof abrirStudio==="function"&&(abrirStudio(),true)')); }, renderTextos: async (proj) => { const w = new BrowserWindow({ show: false, width: 480, height: 320, webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false } }); try { await w.loadURL('http://127.0.0.1:' + portaAtual + '/studio?render=1'); return await w.webContents.executeJavaScript('window.renderTextos(' + JSON.stringify(proj) + ')'); } finally { if (!w.isDestroyed()) w.destroy(); } } },
    escolherPasta: async () => { const r = await dialog.showOpenDialog(win, { title: 'Escolha a pasta do Google Drive, OneDrive ou Dropbox', properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? '' : r.filePaths[0]; },
    navegador: require('./core/navegador').criarNavegador(() => new BrowserWindow({ show: false, width: 1200, height: 900, webPreferences: { partition: 'persist:busca', contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } })),
    abrirWhatsapp: () => { if (wpp && !wpp.isDestroyed()) { wpp.show(); if (wpp.isMinimized()) wpp.restore(); return wpp.focus(); } garantirWpp(true); },
    // WhatsApp por dentro: só depois que o corretor aprova a mensagem na tela. Usa o WhatsApp Web que ele conectou (janela escondida).
    whatsapp: { enviar: (o) => wppEnviar(o), ler: (o) => wppLer(o) },
    // Como o Claude Desktop deve iniciar o conector: o próprio programa roda o script (não precisa instalar o Node.js).
    mcp: app.isPackaged
      ? { command: process.execPath, args: [path.join(process.resourcesPath, 'app.asar.unpacked', 'mcp', 'brito-mcp.js')], env: { ELECTRON_RUN_AS_NODE: '1' } }
      : { command: 'node', args: [path.join(__dirname, 'mcp', 'brito-mcp.js')] },
    onAviso: (texto) => { if (Notification.isSupported()) new Notification({ title: 'GBI IMOB', body: texto }).show(); },
  });
  win = new BrowserWindow({ width: 1100, height: 800, title: 'GBI IMOB', icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true } });
  // links externos (WhatsApp, publicações) abrem no navegador padrão
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('http://127.0.0.1:')) { e.preventDefault(); if (url.startsWith('https://')) shell.openExternal(url); } });
  win.on('closed', () => { app.isQuitting = true; app.quit(); });
  portaAtual = port; win.loadURL('http://127.0.0.1:' + port + '/');
  if (app.isPackaged) { setTimeout(() => updater.verificar(), 20000); setInterval(() => updater.verificar(), 6 * 3600 * 1000); }
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.whenReady().then(() => {
  try { require('electron').session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'audioCapture', 'clipboard-sanitized-write'].includes(perm))); } catch (e) {}
  createWindow();
});
app.on('before-quit', () => { app.isQuitting = true; });
app.on('window-all-closed', () => app.quit());
