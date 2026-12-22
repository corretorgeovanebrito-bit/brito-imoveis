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
async function createWindow() {
  const { port } = await start({
    dataDir: app.getPath('userData'), agendador: true, updater,
 studio: { pastas: () => ['desktop', 'documents', 'videos', 'downloads', 'pictures'].map((n) => { try { return app.getPath(n); } catch (e) { return ''; } }), abrirTela: async () => { if (!win || win.isDestroyed()) return false; if (win.isMinimized()) win.restore(); win.show(); win.focus(); return !!(await win.webContents.executeJavaScript('typeof abrirStudio==="function"&&(abrirStudio(),true)')); }, renderTextos: async (proj) => { const w = new BrowserWindow({ show: false, width: 480, height: 320, webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false } }); try { await w.loadURL('http://127.0.0.1:' + portaAtual + '/studio?render=1'); return await w.webContents.executeJavaScript('window.renderTextos(' + JSON.stringify(proj) + ')'); } finally { if (!w.isDestroyed()) w.destroy(); } } },
    escolherPasta: async () => { const r = await dialog.showOpenDialog(win, { title: 'Escolha a pasta do Google Drive, OneDrive ou Dropbox', properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? '' : r.filePaths[0]; },
    navegador: require('./core/navegador').criarNavegador(() => new BrowserWindow({ show: false, width: 1200, height: 900, webPreferences: { partition: 'persist:busca', contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } })),
    abrirWhatsapp: () => {
      if (wpp && !wpp.isDestroyed()) { if (wpp.isMinimized()) wpp.restore(); return wpp.focus(); }
      const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
      wpp = new BrowserWindow({ width: 1100, height: 800, title: 'WhatsApp · GBI IMOB', icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
        webPreferences: { partition: 'persist:whatsapp', contextIsolation: true, nodeIntegration: false, sandbox: true } });
      wpp.webContents.setUserAgent(ua);
      wpp.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
      wpp.loadURL('https://web.whatsapp.com/');
    },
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
  portaAtual = port; win.loadURL('http://127.0.0.1:' + port + '/');
  if (app.isPackaged) { setTimeout(() => updater.verificar(), 20000); setInterval(() => updater.verificar(), 6 * 3600 * 1000); }
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.whenReady().then(() => {
  try { require('electron').session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'audioCapture', 'clipboard-sanitized-write'].includes(perm))); } catch (e) {}
  createWindow();
});
app.on('window-all-closed', () => app.quit());
