'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (process.isMainFrame && ['/', '/index.html'].includes(location.pathname)) {
  contextBridge.exposeInMainWorld('lzUpdates', action => ipcRenderer.invoke('desktop-update', action));
}
