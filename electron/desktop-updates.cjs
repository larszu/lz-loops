'use strict';
const fs = require('node:fs/promises');
const { join } = require('node:path');
const { createSource } = require('./update-source.cjs');
const { stagePackage, verifyPackage } = require('./update-manifest.cjs');

const busy = 'Bitte zuerst Lyrics und Ausgabefenster schließen und laufende Exporte oder Wiedergaben beenden.';
const ready = 'Download geprüft. Speichere deine Arbeit und beende LZ Loops vor der manuellen Installation.';

function createUpdates({ settings, current, platform, policy, fetcher, userData, downloads, isBusy, approve, reveal }) {
  const source = createSource({ settings, current, platform, policy, fetcher });
  const preference = join(userData, 'update-check-on-start');
  let automatic = false, started = false, offer = null, folder = null, pending = null, message = '';
  const loaded = fs.readFile(preference, 'utf8').then(text => { automatic = text === 'yes'; }, () => {});
  function state() {
    return { current, automatic, origin: source.origin, paid: source.paid, offer, message,
      ready: Boolean(folder), pending: pending?.action || null };
  }

  async function download(signal) {
    if (!await approve(offer, source.origin, source.paid)) return 'Download abgebrochen.';
    signal.throwIfAborted();
    if (isBusy()) return busy;
    await fs.mkdir(downloads, { recursive: true });
    const directory = await fs.mkdtemp(join(downloads, 'LZ Loops-'));
    let input, staged;
    try {
      input = await source.download(offer, signal);
      staged = await stagePackage(offer, input, directory, signal);
      if (source.paid) await policy.licenseForUpdate(offer.date);
      signal.throwIfAborted();
      folder = directory;
      return ready;
    } catch (error) {
      await input?.cancel().catch(() => {});
      if (staged) await fs.unlink(staged).catch(() => {});
      await fs.rmdir(directory).catch(() => {});
      throw error;
    }
  }

  async function act(action) {
    await loaded;
    if (action === 'cancel') pending?.controller.abort();
    if (pending) return state();
    if (action === 'start') {
      if (started) return state();
      started = true;
      if (!automatic || isBusy()) return state();
      action = 'check';
    }
    if (!['enable','disable','check','download','reveal'].includes(action)) return state();
    if (action === 'download' && (!offer || folder)) return state();
    if (action === 'reveal' && !folder) return state();
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(action === 'check' ? 15000 : 900000);
    const signal = AbortSignal.any([controller.signal, timeout]);
    pending = { action, controller };
    try {
      if (action === 'enable' || action === 'disable') {
        await fs.writeFile(preference, action === 'enable' ? 'yes' : 'no', { mode: 0o600 });
        automatic = action === 'enable';
      } else if (action === 'check') {
        if (isBusy()) message = busy;
        else {
          const next = await source.check(signal);
          signal.throwIfAborted();
          if (!next || next.sha256 !== offer?.sha256 || next.name !== offer?.name) folder = null;
          offer = next;
          message = folder ? ready : offer ? 'Update verfügbar.' : 'Kein passendes Update verfügbar.';
        }
      } else if (isBusy()) message = busy;
      else if (action === 'download') message = await download(signal);
      else {
        const path = await verifyPackage(offer, folder, signal);
        if (source.paid) await policy.licenseForUpdate(offer.date);
        signal.throwIfAborted();
        if (isBusy()) message = busy;
        else { reveal(path); message = ready; }
      }
    } catch {
      if (controller.signal.aborted) message = 'Vorgang abgebrochen.';
      else if (action === 'reveal') {
        folder = null;
        message = 'Datei oder Berechtigung konnte nicht bestätigt werden. Bitte erneut nach Updates suchen.';
      } else if (action === 'check') {
        if (!folder) offer = null;
        message = 'Suche fehlgeschlagen. Prüfe deine Verbindung und versuche es später erneut.';
      } else if (action === 'download') message = 'Download oder Prüfung fehlgeschlagen. Die installierte Version bleibt erhalten.';
      else message = 'Die Einstellung konnte nicht gespeichert werden.';
    } finally { pending = null; }
    return state();
  }
  return act;
}
module.exports = { createUpdates };
