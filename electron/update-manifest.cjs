'use strict';
// Offline verification only. The caller supplies a trusted public key from the
// installed application, never a key or download URL from the feed.
const { verify, createHash, randomUUID } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { open, link, unlink, lstat } = require('node:fs/promises');
const { join } = require('node:path');
const { pipeline } = require('node:stream/promises');
const { Transform } = require('node:stream');

function check(ok, message) {
  if (!ok) throw new Error(message);
}
function versionParts(version) {
  check(typeof version === 'string' && /^(?:0|[1-9]\d{0,6})(?:\.(?:0|[1-9]\d{0,6})){2}$/.test(version), 'Ungültige Version');
  return version.split('.').map(Number);
}
function compare(a, b) {
  const x = versionParts(a), y = versionParts(b);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}
function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

// Only full installers. A ZIP is a separate Mac download, never an executable.
function targets(version) {
  versionParts(version);
  const mac = ['arm64', 'x64'].flatMap(arch => [
    { os: 'darwin', arch, format: 'dmg', name: `LZ.Loops-${version}-${arch}.dmg` },
    { os: 'darwin', arch, format: 'zip', name: `LZ.Loops-${version}-${arch}-mac.zip` },
  ]);
  return [
    ...mac,
    { os: 'win32', arch: 'x64', format: 'nsis', name: `LZ.Loops.Setup.${version}.exe` },
    { os: 'linux', arch: 'x64', format: 'AppImage', name: `LZ.Loops-${version}.AppImage` },
  ];
}

function validateRelease(release) {
  check(release?.product === 'lz-loops' && release.channel === 'stable', 'Falsches Produkt oder falscher Kanal');
  check(validDate(release.date), 'Ungültiges Veröffentlichungsdatum');
  check(typeof release.notes === 'string' && release.notes.length <= 5000, 'Ungültige Versionshinweise');
  const expected = targets(release.version);
  check(Array.isArray(release.files) && release.files.length === expected.length, 'Unvollständiger Paketsatz');
  for (const target of expected) {
    const file = release.files.find(f => f?.name === target.name);
    check(file && file.os === target.os && file.arch === target.arch && file.format === target.format, 'Falsches Paket');
    check(Number.isSafeInteger(file.size) && file.size > 0 && file.size <= 4 * 1024 ** 3, 'Ungültige Paketgröße');
    check(typeof file.sha256 === 'string' && /^[a-f0-9]{64}$/.test(file.sha256), 'Ungültige SHA-256-Prüfsumme');
  }
}
function inspect(envelope, publicKey) {
  const { payload, signature } = envelope || {};
  check(publicKey?.type === 'public' && publicKey.asymmetricKeyType === 'ed25519', 'Vertrauenswürdiger Update-Schlüssel fehlt');
  check(typeof payload === 'string' && Buffer.byteLength(payload) <= 65536 &&
    typeof signature === 'string' && signature.length === 88, 'Ungültiges Update-Manifest');
  const bytes = Buffer.from(signature, 'base64');
  check(bytes.length === 64 && bytes.toString('base64') === signature &&
    verify(null, Buffer.from(payload), publicKey, bytes), 'Ungültige Update-Signatur');
  const release = JSON.parse(payload);
  validateRelease(release);
  return release;
}

const offers = new WeakSet();
// licenseStatus is the result of the main process policy, never renderer input.
// An expired update period still covers releases up to and including updatesBis.
function selectUpdate(envelopes, { publicKey, current, os, arch, format, licenseStatus }) {
  const target = targets(current).find(t => t.os === os && t.arch === arch && t.format === format);
  check(target, 'Nicht unterstütztes Installationsziel');
  check(typeof licenseStatus?.required === 'boolean', 'Lizenzstatus fehlt');
  let cutoff;
  if (licenseStatus.required) {
    const result = licenseStatus.result;
    if (!(result?.gueltig === true || result?.grund === 'updates-abgelaufen') ||
        result.lizenz?.produkt !== 'lz-loops' || !validDate(result.lizenz.updatesBis)) return null;
    cutoff = result.lizenz.updatesBis;
  }
  const versions = new Set();
  let selected = null;
  for (const envelope of envelopes) {
    const release = inspect(envelope, publicKey);
    check(!versions.has(release.version), 'Mehrdeutige Release-Version');
    versions.add(release.version);
    if (compare(release.version, current) <= 0 || (cutoff && release.date > cutoff)) continue;
    if (selected && compare(release.version, selected.version) <= 0) continue;
    const { version, date, channel, notes } = release;
    const { name, size, sha256 } = release.files.find(f => f.os === os && f.arch === arch && f.format === format);
    selected = Object.freeze({ version, date, channel, notes, os, arch, format, name, size, sha256 });
  }
  if (selected) offers.add(selected);
  return selected;
}

function checkStream(offer) {
  const hash = createHash('sha256');
  let count = 0;
  return new Transform({
    transform(chunk, encoding, done) {
      count += chunk.length;
      if (count > offer.size) return done(new Error('Paket zu groß'));
      hash.update(chunk);
      done(null, chunk);
    },
    flush(done) {
      if (count !== offer.size || hash.digest('hex') !== offer.sha256) return done(new Error('Paket unvollständig oder verändert'));
      done();
    },
  });
}

// Use a private staging directory. Never replace a previous download, run an
// installer, quit Electron or touch user projects. Abort also closes the input.
async function stagePackage(offer, source, directory, signal) {
  check(offers.has(offer), 'Kein geprüftes Update-Angebot');
  signal?.throwIfAborted();
  const temp = join(directory, randomUUID() + '.part');
  const target = join(directory, offer.name);
  const handle = await open(temp, 'wx', 0o600);
  try {
    await pipeline(source, checkStream(offer), handle.createWriteStream(), { signal });
    signal?.throwIfAborted();
    await link(temp, target);
    return target;
  } finally {
    await handle.close();
    await unlink(temp);
  }
}

// Re-read from disk directly before handing off to the operator.
async function verifyPackage(offer, directory, signal) {
  check(offers.has(offer), 'Kein geprüftes Update-Angebot');
  const file = join(directory, offer.name);
  const st = await lstat(file);
  check(st.isFile() && st.size === offer.size, 'Ungültige Paketdatei');
  await pipeline(createReadStream(file), checkStream(offer), async function (chunks) {
    for await (const chunk of chunks) { /* discard verified bytes */ }
  }, { signal });
  return file;
}
module.exports = { targets, validateRelease, inspect, selectUpdate, stagePackage, verifyPackage };
