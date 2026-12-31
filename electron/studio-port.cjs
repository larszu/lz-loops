'use strict';
const fs = require('node:fs');

// Der Port bestimmt den Chromium-Ursprung für Designs. Eine blockierte Adresse
// darf den Start nicht verhindern. Die Desktop-Lizenz liegt unabhängig davon in userData.
function listenStudio(server, portFile, onReady) {
  let port = 0;
  try {
    const saved = Number(fs.readFileSync(portFile, 'utf8'));
    if (Number.isInteger(saved) && saved >= 1024 && saved <= 65535) port = saved;
  } catch { /* erster Start */ }
  function retry(err) {
    if (!port || err.code !== 'EADDRINUSE') throw err;
    server.listen(0, '127.0.0.1');
  }
  server.once('error', retry);
  server.once('listening', () => {
    server.off('error', retry);
    const actual = server.address().port;
    // Keep the original port on disk even if a different process currently owns it.
    if (!port) {
      try { fs.writeFileSync(portFile, String(actual)); } catch (err) { console.warn(err.message); }
    }
    onReady(`http://127.0.0.1:${actual}/`, `http://127.0.0.1:${port || actual}/`);
  });
  server.listen(port, '127.0.0.1');
}
module.exports = { listenStudio };
