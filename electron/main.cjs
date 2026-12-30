// LZ Loops – Desktop-App: startet den Server auf einem freien Port und zeigt das Studio.
'use strict';
const { app, BrowserWindow, shell, Menu, screen, dialog } = require('electron');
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
let updatesEnabled = false;

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 380, minHeight: 500,
    backgroundColor: '#1E1F23',
    title: 'LZ Loops',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true, sandbox: true,
      ...(updatesEnabled ? { preload: path.join(__dirname, 'update-preload.cjs') } : {}),
    },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === base + 'lyrics.html') {
      return { action: 'allow', overrideBrowserWindowOptions: {
        width: 1440, height: 900, minWidth: 380, minHeight: 500, autoHideMenuBar: true,
        backgroundColor: '#1E1F23', title: 'LZ Loops · Lyrics',
      } };
    }
    if (url.startsWith(base + 'ausgabe.html?')) {
      const params = new URL(url).searchParams;
      const display = screen.getAllDisplays().find(d => String(d.id) === params.get('display'));
      const bounds = display ? display.bounds : {width:960, height:540};
      return { action:'allow', overrideBrowserWindowOptions:{
        ...bounds, frame:!display, backgroundColor:'#000000', autoHideMenuBar:true,
        webPreferences:{backgroundThrottling:false, contextIsolation:true, sandbox:true},
      }};
    }
    if (url === base + 'ausgabe.html') {
      // Ausgabefenster für den zweiten Bildschirm
      return { action: 'allow', overrideBrowserWindowOptions: { width: 960, height: 540, backgroundColor: '#000000', autoHideMenuBar: true, title: 'LZ Loops · Ausgabe' } };
    }
    if (/^https?:/.test(url) && !url.startsWith(base)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(base)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.webContents.on('did-create-window', (child, {url}) => {
    if(url===base+'lyrics.html'){
      child.webContents.setWindowOpenHandler(({url:target})=>{
        if(target!==base+'captions.html'&&!target.startsWith(base+'captions.html?'))return {action:'deny'};
        const id=new URL(target).searchParams.get('display');
        const display=screen.getAllDisplays().find(d=>String(d.id)===id);
        if(id&&!display)return {action:'deny'};
        return {action:'allow',overrideBrowserWindowOptions:{
          ...(display?{...display.bounds,frame:false,fullscreenable:false,alwaysOnTop:true,hasShadow:false,resizable:false}:{width:800,height:450}),
          autoHideMenuBar:true,backgroundColor:'#000000',webPreferences:{backgroundThrottling:false,contextIsolation:true,sandbox:true}
        }};
      });
      child.webContents.on('did-create-window',out=>{
        out.webContents.on('before-input-event',(_,input)=>{if(input.key==='Escape'&&!out.isDestroyed())out.close();});
        child.once('closed',()=>{if(!out.isDestroyed())out.close();});
      });
      child.webContents.setBackgroundThrottling(false);
    }
    if (!url.startsWith(base + 'ausgabe.html')) return;
    child.webContents.on('before-input-event', (event, input) => {
      if (input.key === 'Escape' && input.type === 'keyDown') { event.preventDefault(); child.close(); }
    });
    win.once('closed', () => { if (!child.isDestroyed()) child.close(); });
  });
  win.loadURL(base);
  win.on('closed', () => { win = null; });
}

// Stürzt ein Fenster ab (Renderer, Grafiktreiber, Speicher), erscheint ein Hinweis mit „Neu laden“
// statt eines leeren Fensters. Fehler im Hauptprozess zeigt Electron selbst als Fehlerdialog an.
app.on('render-process-gone', (_e, contents, details) => {
  if (details.reason === 'clean-exit') return;
  const owner = BrowserWindow.fromWebContents(contents);
  if (!owner || owner.isDestroyed()) return;
  dialog.showMessageBox(owner, {
    type: 'error', title: 'LZ Loops',
    message: 'Dieses Fenster ist abgestürzt.',
    detail: `Grund: ${details.reason} (Code ${details.exitCode}). Was seit dem letzten Speichern geändert wurde, kann fehlen.`,
    buttons: ['Neu laden', 'Schließen'], defaultId: 0, cancelId: 1,
  }).then(({ response }) => {
    if (owner.isDestroyed()) return;
    if (response === 0) contents.reload(); else owner.close();
  });
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  if (process.platform === 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
  else Menu.setApplicationMenu(null);
  const outDir = path.join(app.getPath('videos'), 'LZ Loops');
  const lyricsDir = path.join(app.getPath('documents'), 'LZ Loops', 'Lyrics');
  const reveal = (p) => { if (fs.existsSync(p) && fs.statSync(p).isFile()) shell.showItemInFolder(p); else shell.openPath(p); };
  const displays = () => screen.getAllDisplays().map((d,i)=>({
    id:String(d.id), name:`${i+1} · ${d.label || 'Monitor'} · ${d.size.width} × ${d.size.height}${d.id===screen.getPrimaryDisplay().id?' (Hauptbildschirm)':''}`,
  }));
  const licenseFile = path.join(app.getPath('userData'), 'license.lzlizenz');
  const server = createServer({ displays, outDir, ffmpeg: ffmpegPath(), reveal, lyricsDir, licenseFile });
  // Chromium speichert Designs pro Origin. Den zufälligen Port nach Möglichkeit wiederverwenden.
  const portFile = path.join(app.getPath('userData'), 'studio-port');
  let port = 0;
  try {
    const saved = Number(fs.readFileSync(portFile, 'utf8'));
    if (Number.isInteger(saved) && saved >= 1024 && saved <= 65535) port = saved;
  } catch { /* erster Start */ }
  server.on('error', (err) => {
    if (!port || err.code !== 'EADDRINUSE') throw err;
    port = 0;
    server.listen(0, '127.0.0.1');
  });
  server.once('listening', () => {
    const actual = server.address().port;
    try { fs.writeFileSync(portFile, String(actual)); } catch (err) { console.warn(err.message); }
    base = `http://127.0.0.1:${actual}/`;
    createWindow();
  });
  server.listen(port, '127.0.0.1');
  app.on('activate', () => { if (!win && base) createWindow(); });
  const { lzUpdates } = require('../package.json');
  if (lzUpdates) updatesEnabled = require('./update-ipc.cjs').setupUpdates(lzUpdates, server, () => win, () => base);
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
