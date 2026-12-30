'use strict';
const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { createUpdates } = require('./desktop-updates.cjs');
const { target } = require('./update-source.cjs');

function setupUpdates(settings, server, studio, origin) {
  if (!settings) return false;
  try {
    const act = createUpdates({
      settings, current: app.getVersion(), platform: target(process.platform, process.arch),
      policy: server.licensePolicy, userData: app.getPath('userData'), downloads: app.getPath('downloads'),
      isBusy: () => !studio() || studio().isDestroyed() || BrowserWindow.getAllWindows().length > 1 ||
        studio().webContents.isCurrentlyAudible() || server.busyForUpdates(),
      approve: async (offer, host, paid) => {
        const answer = await dialog.showMessageBox(studio(), {
          type: 'question', buttons: ['Abbrechen', 'Herunterladen'], defaultId: 0, cancelId: 0,
          message: 'LZ Loops ' + offer.version + ' von ' + host + ' herunterladen?',
          detail: (paid ? 'Die Lizenzdatei wird zur Prüfung an diesen Dienst gesendet. ' : '') +
            'Das Paket wird im Download-Ordner gespeichert. Du entscheidest selbst, wann du es installierst.',
        });
        return answer.response === 1;
      },
      reveal: file => shell.showItemInFolder(file),
    });
    ipcMain.handle('desktop-update', (event, action) => {
      const window = studio();
      if (!window || window.isDestroyed() || event.sender !== window.webContents ||
          event.senderFrame !== window.webContents.mainFrame ||
          ![origin(), origin() + 'index.html'].includes(event.senderFrame.url)) throw Error('Nur im Studio verfügbar');
      return act(action);
    });
    return true;
  } catch {
    console.warn('Update-Prüfung für diesen Bau nicht verfügbar.');
    return false;
  }
}
module.exports = { setupUpdates };
