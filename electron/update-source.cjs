'use strict';
const { createPublicKey } = require('node:crypto');
const { selectUpdate } = require('./update-manifest.cjs');

// Installed build metadata only. No endpoint, path or signing key comes from a
// renderer, license, download response, or runtime environment variable.
function updateTrust({ origin, key, mode }) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin || !['public', 'protected'].includes(mode))
    throw Error('Ungültige Update-Konfiguration');
  const publicKey = createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
  if (publicKey.asymmetricKeyType !== 'ed25519' || publicKey.export({ format: 'der', type: 'spki' }).toString('base64') !== key)
    throw Error('Ungültiger Update-Schlüssel');
  return { origin, publicKey, mode };
}

function target(os, arch) {
  const format = { darwin: 'dmg', linux: 'AppImage', win32: 'nsis' }[os];
  if (!format || !(arch === 'x64' || (os === 'darwin' && arch === 'arm64')))
    throw Error('Für diese Plattform gibt es kein Update-Paket.');
  return { os, arch, format };
}

async function json(response, limit) {
  const parts = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw Error('Update-Antwort zu groß');
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

function createSource({ settings, current, platform, policy, fetcher = globalThis.fetch }) {
  const { origin, publicKey, mode } = updateTrust(settings);
  const paid = mode === 'protected';
  if (paid !== policy.required) throw Error('Update-Kanal und Lizenzmodus passen nicht zusammen.');
  const base = origin + '/updates/lz-loops/';
  const system = { darwin: 'macos', win32: 'windows', linux: 'linux' }[platform.os];
  async function request(url, signal, data) {
    const response = await fetcher(url, {
      signal, redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      ...(data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
    });
    if (response.status !== 200 || response.redirected || !response.body) {
      await response.body?.cancel();
      throw Error('Update-Dienst nicht verfügbar');
    }
    return response;
  }

  return {
    origin, paid,
    async check(signal) {
      await policy.ready;
      // Even with automatic checks enabled, this GET contains no license or customer data.
      const releases = await json(await request(base + 'stable.json', signal), 2 * 1024 * 1024);
      if (!Array.isArray(releases) || releases.length > 256) throw Error('Ungültiger Update-Katalog');
      const offer = selectUpdate(releases, { publicKey, current, ...platform, licenseStatus: policy.status() });
      if (paid && offer) await policy.licenseForUpdate(offer.date);
      return offer;
    },
    async download(offer, signal) {
      let response;
      if (paid) {
        const selector = {
          produkt: 'lz-loops', komponente: 'desktop', system, arch: offer.arch,
          format: offer.format === 'nsis' ? 'exe' : offer.format, version: offer.version,
        };
        const lizenz = await policy.licenseForUpdate(offer.date);
        const api = origin + '/api/downloads/';
        const entry = await json(await request(api + 'resolve', signal, { ...selector, lizenz }), 16384);
        const expected = { ...selector, datum: offer.date, name: offer.name, groesse: offer.size, sha256: offer.sha256 };
        if (!entry || !Object.keys(expected).every(k => entry[k] === expected[k]))
          throw Error('Paketdaten widersprechen dem signierten Manifest.');
        if (lizenz !== await policy.licenseForUpdate(offer.date)) throw Error('Lizenz wurde geändert.');
        response = await request(api + 'paket', signal, { ...selector, lizenz, sha256: offer.sha256 });
      } else {
        response = await request(base + 'v' + offer.version + '/' + offer.name, signal);
      }
      const length = response.headers.get('content-length');
      if (length !== null && Number(length) !== offer.size) {
        await response.body.cancel();
        throw Error('Falsche Paketgröße');
      }
      return response.body;
    },
  };
}

module.exports = { createSource, updateTrust, target };
