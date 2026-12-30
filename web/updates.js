// The bridge exists only in Studio in a desktop build with a pinned update service.
export function setupUpdates() {
  const template = document.getElementById('update-controls');
  if (!template || typeof window.lzUpdates !== 'function') return null;
  document.body.append(template.content.cloneNode(true));
  const get = name => document.getElementById('update-' + name);
  const dialog = get('dialog'), open = get('open'), automatic = get('auto');
  const status = get('status'), cancel = get('cancel'), check = get('check'), next = get('next');
  const working = {
    check: 'Suche nach Updates …',
    download: 'Download bestätigen und Paket prüfen …',
    reveal: 'Gespeicherte Datei wird geprüft …',
  };

  function pending(action) {
    check.disabled = next.disabled = automatic.disabled = Boolean(action);
    cancel.hidden = !working[action];
    if (working[action]) status.textContent = working[action];
  }

  async function run(action) {
    pending(action);
    try {
      let state = await window.lzUpdates(action);
      // A reload can reconnect to a download still running in the main process.
      while (state.pending) {
        pending(state.pending);
        await new Promise(resolve => setTimeout(resolve, 400));
        state = await window.lzUpdates('status');
      }
      const { offer, ready } = state;
      get('current').textContent = 'Installiert · LZ Loops ' + state.current;
      get('privacy').textContent = 'Die Suche ruft die Versionsliste von ' + state.origin + ' ab.' +
        (state.paid ? ' Erst beim Download wird die Lizenzdatei nach deiner Bestätigung dorthin gesendet.' : '');
      automatic.checked = state.automatic;
      status.textContent = state.message;
      get('release').hidden = next.hidden = !offer;
      open.textContent = offer ? 'Update verfügbar' : 'Updates';
      if (offer) {
        const system = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' }[offer.os];
        const mb = (offer.size / 1000000).toLocaleString('de-DE', { maximumFractionDigits: 1 });
        get('version').textContent = 'LZ Loops ' + offer.version + ' · ' + offer.channel + ' · ' + offer.date;
        get('package').textContent = system + ' ' + offer.arch + ' · ' + offer.format + ' · ' + mb + ' MB';
        get('notes').textContent = offer.notes || 'Keine Versionshinweise vorhanden.';
        next.textContent = ready ? 'Im Ordner anzeigen' : 'Herunterladen';
        next.onclick = () => run(ready ? 'reveal' : 'download');
      }
    } catch {
      status.textContent = 'Update-Prüfung derzeit nicht verfügbar.';
    } finally { pending(null); }
  }
  open.onclick = () => dialog.showModal();
  check.onclick = () => run('check');
  cancel.onclick = () => window.lzUpdates('cancel').catch(() => { status.textContent = 'Abbruch fehlgeschlagen.'; });
  automatic.onchange = () => run(automatic.checked ? 'enable' : 'disable');
  run('start');
  return open;
}
