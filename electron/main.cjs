// LZ Loops – Desktop-App: startet den Server auf einem freien Port und zeigt das Studio.
'use strict';
const { app, BrowserWindow, shell, Menu } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('./server.cjs');

/** Mitgeliefertes ffmpeg (resources/ffmpeg), sonst vendor/ffmpeg/<plattform>-<arch>, sonst PATH. */
function ffmpegPath() {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const candidates = [
    process.env.LZ_LOOPS_FFMPEG,
    app.isPackaged && path.join(process.resourcesPath, 'ffmpeg', exe),
    path.join(__dirname, '..', 'vendor', 'ffmpeg', `${process.platform}-${process.arch}`, exe),
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || 'ffmpeg';
}

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let base = '';

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 380, minHeight: 500,
    backgroundColor: '#1E1F23',
    title: 'LZ Loops',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(base)) {
      // Ausgabefenster für den zweiten Bildschirm
      return { action: 'allow', overrideBrowserWindowOptions: { width: 960, height: 540, backgroundColor: '#000000', autoHideMenuBar: true, title: 'LZ Loops · Ausgabe' } };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(base)) { e.preventDefault(); shell.openExternal(url); } });
  win.loadURL(base);
  win.on('closed', () => { win = null; });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  if (process.platform === 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
  else Menu.setApplicationMenu(null);
  const outDir = path.join(app.getPath('videos'), 'LZ Loops');
  const lyricsDir = path.join(app.getPath('documents'), 'LZ Loops', 'Lyrics');
  const reveal = (p) => { if (fs.existsSync(p) && fs.statSync(p).isFile()) shell.showItemInFolder(p); else shell.openPath(p); };
  const server = createServer({ outDir, ffmpeg: ffmpegPath(), reveal, lyricsDir });
  server.listen(0, '127.0.0.1', () => {
    base = `http://127.0.0.1:${server.address().port}/`;
    createWindow();
  });
  app.on('activate', () => { if (!win && base) createWindow(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
