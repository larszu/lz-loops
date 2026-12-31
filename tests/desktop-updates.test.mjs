import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createUpdates } from '../electron/desktop-updates.cjs';
import { target, updateTrust } from '../electron/update-source.cjs';
import { createLicensePolicy } from '../electron/license-policy.cjs';
import { fixture } from './update-fixture.mjs';

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'lz-updates-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const { settings, bytes, release } = fixture();
  const calls = [], shown = [];
  const config = {
    settings, current: '1.0.0', userData: root, downloads: join(root, 'downloads'),
    platform: target('linux', 'x64'), policy: createLicensePolicy({ required: false }),
    isBusy: () => false, approve: async () => true, reveal: file => shown.push(file),
    fetcher: async (url, opts) => {
      calls.push({url, opts});
      return url.endsWith('stable.json') ? Response.json([release()]) : new Response(bytes);
    },
  };
  return { config, bytes, release, calls, shown };
}

test('Nur eine feste HTTPS-Origin, passender Kanal und gültiger Ed25519-Schlüssel sind zulässig', t => {
  const { config } = setup(t);
  const { settings } = config;
  assert.equal(updateTrust(settings).origin, settings.origin);
  for (const origin of ['http://updates.invalid','https://user@updates.invalid','https://updates.invalid/x','https://updates.invalid?x']) {
    assert.throws(() => updateTrust({ ...settings, origin }));
  }
  assert.throws(() => updateTrust({ ...settings, key: 'invalid' }));
  assert.throws(() => createUpdates({ ...config, settings: { ...settings, mode: 'protected' } }));
  assert.throws(() => target('linux', 'arm64'));
  assert.equal(target('darwin', 'arm64').format, 'dmg');
  assert.equal(target('win32', 'x64').format, 'nsis');
});

test('Automatische Suche ist freiwillig, wird gespeichert und prüft höchstens einmal beim Start', async t => {
  const { config, calls } = setup(t);
  const first = createUpdates(config);
  assert.equal((await first('start')).automatic, false);
  assert.equal(calls.length, 0);
  assert.equal((await first('enable')).automatic, true);
  const second = createUpdates(config);
  assert.equal((await second('start')).offer.version, '1.2.0');
  await second('start');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://updates.invalid/updates/lz-loops/stable.json');
  assert.equal(calls[0].opts.body, undefined);
  assert.equal(calls[0].opts.credentials, 'omit');
  assert.equal(calls[0].opts.redirect, 'error');
  await second('disable');
  await createUpdates(config)('start');
  assert.equal(calls.length, 1);
});

test('Download nur nach Zustimmung, erneute Prüfung vor der manuellen Übergabe, Ruhe bei laufender Ausgabe', async t => {
  const { config, calls, shown, bytes } = setup(t);
  let busy = false, approve = false;
  const act = createUpdates({ ...config, isBusy: () => busy, approve: async () => approve });
  await act('download');
  await act('check');
  await act('download');
  assert.equal(calls.length, 1);
  approve = busy = true;
  await act('download');
  assert.equal(calls.length, 1);
  busy = false;
  assert.equal((await act('download')).ready, true);
  assert.equal(calls[1].url, 'https://updates.invalid/updates/lz-loops/v1.2.0/LZ.Loops-1.2.0.AppImage');
  busy = true;
  await act('reveal');
  assert.deepEqual(shown, []);
  busy = false;
  await act('reveal');
  assert.equal(readFileSync(shown[0], 'utf8'), bytes);
  writeFileSync(shown[0], 'x'.repeat(bytes.length));
  assert.equal((await act('reveal')).ready, false);
  assert.equal(shown.length, 1);
});

test('Offline, Umleitung, ungültige Signatur und übergroße Antwort ergeben kein Angebot', async t => {
  const { config, release } = setup(t);
  for (const fetcher of [
    async () => { throw Error('private data'); },
    async () => Response.redirect('https://elsewhere.invalid'),
    async () => Response.json([{ ...release(), signature: 'invalid' }]),
    async () => new Response(' '.repeat(2 * 1024 ** 2) + '[]'),
  ]) {
    const state = await createUpdates({ ...config, fetcher })('check');
    assert.equal(state.offer, null);
    assert.match(state.message, /fehlgeschlagen/);
    assert.doesNotMatch(JSON.stringify(state), /private data/);
  }
});

test('Beschädigter Download und Abbruch lassen keine Datei zurück und erlauben einen neuen Versuch', async t => {
  const { config, release, bytes } = setup(t);
  const started = Promise.withResolvers();
  let n = 0;
  const act = createUpdates({ ...config, fetcher: async url => {
    if (url.endsWith('stable.json')) return Response.json([release()]);
    if (++n === 1) return new Response('bad package');
    if (n === 2) return new Response(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array([1])); started.resolve(); },
    }));
    return new Response(bytes);
  }});
  await act('check');
  assert.equal((await act('download')).ready, false);
  assert.deepEqual(readdirSync(config.downloads), []);
  const transfer = act('download');
  await started.promise;
  assert.equal((await act('check')).pending, 'download');
  await act('cancel');
  assert.match((await transfer).message, /abgebrochen/);
  assert.deepEqual(readdirSync(config.downloads), []);
  assert.equal((await act('download')).ready, true);
});

test('Geschützter Abruf prüft Lizenz und Paketdaten, ohne öffentlichen Ausweichweg oder Lizenz im UI', async t => {
  const { config, release, bytes, calls, shown } = setup(t);
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const file = join(config.userData, 'license.lzlizenz');
  const policy = createLicensePolicy({ required: true, file, testKeys: { test: publicKey.export({format:'jwk'}).x },
    testReleaseDate: '2026-10-04' });
  const daten = Buffer.from(JSON.stringify({ v: 1, id: 'L-TEST', produkt: 'lz-loops', edition: 'pro',
    kaeufer: 'k_' + '0'.repeat(24), ausgestellt: '2026-01-01', updatesBis: '2026-10-05' })).toString('base64url');
  const lizenz = JSON.stringify({ format: 'lz-lizenz/1', schluessel: 'test', daten,
    signatur: sign(null, Buffer.from('lz-lizenz/1.' + daten), privateKey).toString('base64url') });
  assert.equal((await policy.install(lizenz)).pro, true);
  const settings = { ...config.settings, mode: 'protected' };
  let match = false, offer;
  const act = createUpdates({ ...config, settings, policy, fetcher: async (url, opts) => {
    calls.push({ url, opts });
    if (url.endsWith('stable.json')) return Response.json([release(), release('2.0.0','2026-10-06')]);
    if (url.endsWith('/resolve')) return Response.json({
      produkt: 'lz-loops', komponente: 'desktop', system: 'linux', arch: 'x64', format: 'AppImage',
      version: offer.version, name: offer.name, groesse: offer.size, sha256: match ? offer.sha256 : '0'.repeat(64), datum: offer.date,
    });
    return new Response(bytes);
  }});
  offer = (await act('check')).offer;
  assert.equal(offer.version, '1.2.0');
  assert.equal(calls[0].opts.body, undefined);
  assert.equal((await act('download')).ready, false);
  assert.equal(calls.length, 2);
  match = true;
  const state = await act('download');
  assert.equal(state.ready, true);
  assert.ok(!JSON.stringify(state).includes(daten));
  assert.deepEqual(calls.slice(1).map(c => c.url), ['resolve','resolve','paket'].map(s => settings.origin + '/api/downloads/' + s));
  for (const { opts } of calls.slice(1)) {
    assert.equal(opts.method, 'POST');
    assert.equal(JSON.parse(opts.body).lizenz, lizenz);
  }
  assert.equal(JSON.parse(calls.at(-1).opts.body).sha256, offer.sha256);
  await policy.remove();
  assert.equal((await act('reveal')).ready, false);
  assert.deepEqual(shown, []);
  await act('download');
  assert.equal(calls.length, 4);
});

test('Der normale Bau enthält keinen Update-Dienst und der Release-Workflow akzeptiert keine Testkonfiguration', async () => {
  const { spawnSync } = await import('node:child_process');
  const { settings } = fixture();
  const env = { ...process.env };
  for (const name of ['LZ_LOOPS_UPDATE_ORIGIN','LZ_LOOPS_UPDATE_PUBLIC_KEY','LZ_LOOPS_PAID_PREVIEW','GITHUB_WORKFLOW']) delete env[name];
  const build = extra => spawnSync(process.execPath, ['-e',
    "const m=require('./electron-builder.cjs').extraMetadata;console.log('MODE='+ (m.lzUpdates?.mode || 'off'))"],
    { env: { ...env, ...extra }, encoding: 'utf8' });
  assert.match(build({}).stdout, /MODE=off/);
  const vars = { LZ_LOOPS_UPDATE_ORIGIN: settings.origin, LZ_LOOPS_UPDATE_PUBLIC_KEY: settings.key };
  assert.notEqual(build({ LZ_LOOPS_UPDATE_ORIGIN: settings.origin }).status, 0);
  assert.notEqual(build({ ...vars, GITHUB_WORKFLOW: 'release' }).status, 0);
  assert.match(build(vars).stdout, /MODE=public/);
  assert.match(build({ ...vars, LZ_LOOPS_PAID_PREVIEW: '1' }).stdout, /MODE=protected/);
});
