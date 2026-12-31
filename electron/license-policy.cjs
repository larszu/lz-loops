// Offline policy for the explicit internal paid-preview package only. The existing public
// builds and the source/web preview retain legacy behaviour. No network or private key.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const REQUIRED = require('../package.json').lzLicenseMode === 'paid-preview';
const MAX_LICENSE = 65536;
class LicenseDenied extends Error { constructor(feature) { super(`Für ${feature} ist eine gültige LZ-Loops-Pro-Lizenz erforderlich.`); this.name = 'LicenseDenied'; } }
const usable = (e) => e?.gueltig || e?.grund === 'updates-abgelaufen';
function safe(e) {
  if (!e) return null;
  const { gueltig, grund, edition, verlaengerungFuerNeuere, lizenz } = e;
  return { gueltig, grund, edition, verlaengerungFuerNeuere, ...(lizenz ? { lizenz: { produkt: lizenz.produkt, updatesBis: lizenz.updatesBis } } : {}) };
}
function createLicensePolicy({ required = REQUIRED, file, webDir = path.join(__dirname, '..', 'web'), testKeys, testReleaseDate } = {}) {
  let result = null, serial = Promise.resolve(), modules, basicLooks = [];
  const load = () => modules ||= Promise.all([
    import(pathToFileURL(path.join(webDir, 'lizenz-app.js')).href),
    import(pathToFileURL(path.join(webDir, 'lizenz', 'index.js')).href),
  ]);
  async function check(text) {
    const [app, vendor] = await load();
    return vendor.pruefeLizenz(String(text).trim(), { produkt: app.PRODUKT, schluessel: testKeys || app.SCHLUESSEL, releaseDatum: testReleaseDate || app.RELEASE_DATUM });
  }
  async function reload() {
    if (!required) return;
    const [app] = await load(); // Missing verifier is a hard error in an explicitly paid build.
    basicLooks = app.BASIS_LOOKS;
    if (!file) return;
    try {
      const st = fs.statSync(file);
      if (!st.isFile() || st.size > MAX_LICENSE) { result = null; return; }
      result = await check(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      result = null;
      // An unreadable local file must never unlock Pro; a new signed file may replace it.
      if (e.code !== 'ENOENT') console.warn('Lokale Loops-Lizenz nicht lesbar.');
    }
  }
  // Read only the app's own file; errors fail closed and remain visible to callers.
  const ready = required ? reload() : Promise.resolve();
  ready.catch(() => {}); // Request handlers await it and fail closed; avoid an unhandled startup rejection.
  function enqueue(fn) { const next = serial.then(fn); serial = next.catch(() => {}); return next; }
  function status() { return { required, pro: Boolean(result?.gueltig), result: safe(result), migrationAllowed: required && (!file || (!fs.existsSync(file) && !fs.existsSync(file+'.migrated'))) }; }
  function markMigrated() {
    if (!file) return;
    fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
    fs.writeFileSync(file+'.migrated','1',{mode:0o600});
  }
  function save(raw) {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), {recursive:true, mode:0o700});
    const tmp = `${file}.${randomUUID()}.tmp`;
    try { fs.writeFileSync(tmp, raw, {mode:0o600, flag:'wx'}); fs.renameSync(tmp,file); }
    finally { fs.rmSync(tmp,{force:true}); }
  }
  return {
    required, file, ready, status, reload,
    // Main process only. No raw license in HTTP status or IPC responses.
    licenseForUpdate(date) { return enqueue(async () => {
      await ready;
      if (!required || !file) throw new LicenseDenied('dieses Update');
      const st = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!st?.isFile() || st.size > MAX_LICENSE) throw new LicenseDenied('dieses Update');
      const raw = fs.readFileSync(file, 'utf8').trim();
      const verified = await check(raw);
      if (!usable(verified) || verified.lizenz.updatesBis < date) throw new LicenseDenied('dieses Update');
      return raw;
    }); },
    install(raw) { return enqueue(async () => {
      await ready;
      if (!required) return { ...status(), attempt: null };
      if (typeof raw !== 'string' || Buffer.byteLength(raw) > MAX_LICENSE) throw Error('Ungültige Lizenzdatei');
      const candidate = await check(raw);
      if (!usable(candidate)) return { ...status(), attempt: safe(candidate) };
      if (usable(result) && result.lizenz.updatesBis > candidate.lizenz.updatesBis) return { ...status(), attempt: safe(result), behalten:true };
      save(raw.trim()); result = candidate;
      markMigrated();
      return { ...status(), attempt: safe(result) };
    }); },
    remove() { return enqueue(async()=>{ await ready; if (required && file) { markMigrated(); fs.rmSync(file,{force:true}); } result=null; return status(); }); },
    freeExport() { return required && !result?.gueltig; },
    look(id) { if (required && id && !basicLooks.includes(id)) this.require('diesen Look'); },
    require(feature) { if (required && !result?.gueltig) throw new LicenseDenied(feature); },
    dimensions(w,h) { if (Math.max(w,h)>1920 || Math.min(w,h)>1080) this.require('4K/hochauflösenden Export'); },
    codec(name) { if (name!=='h264') this.require('Export als '+name); },
  };
}
module.exports = { createLicensePolicy, LicenseDenied, MAX_LICENSE, REQUIRED };
