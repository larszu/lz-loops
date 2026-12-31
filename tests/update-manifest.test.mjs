import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { createPackage } from '@electron/asar';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import { namesByPlatform } from '../scripts/verify-release.mjs';
import { builds, record } from '../scripts/update-record.mjs';
import { buildManifest } from '../scripts/update-manifest.mjs';
import manifest from '../electron/update-manifest.cjs';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const data = Buffer.from('synthetic installer bytes');
const digest = algo => createHash(algo).update(data);
const options = { publicKey, current: '0.2.2', os: 'linux', arch: 'x64', format: 'AppImage', licenseStatus: { required: false } };
function folder(t) {
  const root = mkdtempSync(join(tmpdir(), 'lz-update-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  return root;
}
function signed(version = '0.3.0', date = '2026-12-28', edit = () => {}) {
  const files = manifest.targets(version).map(t => ({ ...t, size: data.length, sha256: digest('sha256').digest('hex') }));
  const release = { product: 'lz-loops', channel: 'stable', version, date, notes: 'Test', files };
  edit(release);
  const payload = JSON.stringify(release);
  return { payload, signature: sign(null, Buffer.from(payload), privateKey).toString('base64') };
}

test('Signierwerkzeug prüft alle sechs Pakete und die vorhandenen Release-Metadaten', async t => {
  const root = folder(t);
  const info = { version: '0.3.0', date: '2026-12-28', commit: 'a'.repeat(40), notes: 'Test' };
  const sha512 = digest('sha512').digest('base64');
  for (const cfg of Object.values(namesByPlatform('v' + info.version))) {
    for (const file of cfg.packages) {
      writeFileSync(join(root, file), data);
      if (cfg.blockmaps) writeFileSync(join(root, file + '.blockmap'), data);
    }
    const files = cfg.updates.map(url => ({ url, size: data.length, sha512 }));
    writeFileSync(join(root, cfg.metadata), JSON.stringify({ version: info.version, files, path: files[0].url, sha512 }));
  }
  const source = join(root,'source');
  const mcp = join(root,'lz-mcp');
  const pkg = { name:'lz-loops', version:info.version, lzLicenseMode:'legacy' };
  const license = "export const RELEASE_DATUM = '" + info.date + "';\n";
  for (const dir of [source,mcp]) {
    mkdirSync(join(dir,'web'),{recursive:true});
    writeFileSync(join(dir,'package.json'),JSON.stringify(pkg));
    writeFileSync(join(dir,'web','lizenz-app.js'),license);
  }
  const asar = join(root,'app.asar');
  await createPackage(source,asar);
  for (const target of builds) {
    const report = await record(root,asar,target,info.commit);
    assert.equal(report.date, info.date);
    writeFileSync(join(root,target+'.json'),JSON.stringify(report));
  }
  const envelope = await buildManifest(root, info, privateKey, publicKey);
  for (const target of manifest.targets(info.version)) {
    const offer = manifest.selectUpdate([envelope], { ...options, ...target });
    assert.equal(offer.name, target.name);
    assert.equal(offer.sha256, digest('sha256').digest('hex'));
    assert.equal(offer.notes, info.notes);
  }
  await assert.rejects(buildManifest(root, { ...info, date: '2026-12-27' }, privateKey, publicKey), /Lizenzdatum/);
  await assert.rejects(buildManifest(root, info, privateKey, generateKeyPairSync('ed25519').publicKey), /Signatur/);
  await assert.rejects(buildManifest(root, { ...info, commit:'b'.repeat(40) }, privateKey, publicKey), /Bau für/);
  const mac = join(root,'darwin-arm64.json');
  const report = JSON.parse(readFileSync(mac));
  for (const [edit,expected] of [
    [r => r.date = '2026-12-29', /Lizenzdatum/],
    [r => r.version = '0.2.9', /Bau für/],
    [r => r.target = 'darwin-x64', /Bau für/],
    [r => r.files.pop(), /Unvollständiger/],
    [r => r.files[0].sha256 = 'f'.repeat(64), /Bauprotokoll/],
  ]) {
    const copy = structuredClone(report);
    edit(copy);
    writeFileSync(mac,JSON.stringify(copy));
    await assert.rejects(buildManifest(root, info, privateKey, publicKey),expected);
  }
  writeFileSync(mac,JSON.stringify(report));
  writeFileSync(join(mcp,'web','lizenz-app.js'),license.replace('28','29'));
  await assert.rejects(record(root,asar,'linux-x64',info.commit),/Lizenzmodul/);
  writeFileSync(join(root, 'LZ.Loops-0.3.0.AppImage'), 'wrong');
  await assert.rejects(buildManifest(root, info, privateKey, publicKey), /Size mismatch/);
});

test('Signatur, Kanal, Datum, Format, Architektur und eindeutige Paketliste sind verbindlich', () => {
  const good = signed();
  for (const bad of [{}, { ...good, signature: '' }, { ...good, payload: good.payload.replace('Test', 'Missbrauch') }]) {
    assert.throws(() => manifest.selectUpdate([bad], options));
  }
  for (const edit of [
    r => r.product = 'lz-scopes', r => r.channel = 'beta', r => r.date = '2026-02-29',
    r => r.version = '0.3.0-beta', r => r.files.pop(), r => r.files[0] = r.files[1],
    r => r.files[0].name = '../other', r => r.files[1].format = 'dmg',
    r => r.files[0].arch = 'x64', r => r.files[1].sha256 = 'f'.repeat(63), r => r.files[2].size = -1,
  ]) assert.throws(() => manifest.selectUpdate([signed(undefined, undefined, edit)], options));
  assert.throws(() => manifest.selectUpdate([good, good], options));
  for (const override of [{ arch: 'arm64' }, { format: 'exe' }, { publicKey: undefined },
    { publicKey: generateKeyPairSync('ed25519').publicKey }, { licenseStatus: null }]) {
    assert.throws(() => manifest.selectUpdate([good], { ...options, ...override }));
  }
});

test('Nur neuere, abgedeckte Versionen nach signiertem Datum und numerischer Versionsfolge', () => {
  const versions = [signed('0.10.0', '2027-01-02'), signed('0.3.1', '2026-12-29'), signed('0.9.9', '2027-01-01'), signed()];
  const covered = result => manifest.selectUpdate(versions, { ...options, licenseStatus: { required: true, result } });
  assert.equal(manifest.selectUpdate(versions, options).version, '0.10.0');
  assert.equal(manifest.selectUpdate(versions, { ...options, current: '0.10.0' }), null);
  const lizenz = { produkt: 'lz-loops', updatesBis: '2026-12-29' };
  assert.equal(covered({ gueltig: true, lizenz }).version, '0.3.1');
  assert.equal(covered({ gueltig: false, grund: 'updates-abgelaufen', lizenz }).version, '0.3.1');
  assert.equal(covered({ gueltig: true, lizenz: { ...lizenz, updatesBis: '2026-12-27' } }), null);
  assert.equal(covered({ gueltig: true, lizenz: { ...lizenz, produkt: 'lz-scopes' } }), null);
  assert.equal(covered({ grund: 'signatur', lizenz }), null);
  assert.equal(covered(null), null);
});

test('Nur vollständige verifizierte Downloads bleiben bestehen, vorhandene Dateien bleiben unverändert', async t => {
  const root = folder(t);
  const offer = manifest.selectUpdate([signed()], options);
  assert.ok(Object.isFrozen(offer));
  await assert.rejects(manifest.stagePackage({ ...offer }, Readable.from([data]), root));
  for (const bytes of [data.subarray(1), Buffer.alloc(data.length), Buffer.concat([data, data])]) {
    await assert.rejects(manifest.stagePackage(offer, Readable.from([bytes]), root));
    assert.deepEqual(readdirSync(root), []);
  }
  async function* disconnected() { yield data.subarray(0, 3); throw new Error('offline'); }
  await assert.rejects(manifest.stagePackage(offer, Readable.from(disconnected()), root), /offline/);
  assert.deepEqual(readdirSync(root), []);
  const controller = new AbortController();
  async function* cancel() { yield data.subarray(0, 3); controller.abort(); }
  await assert.rejects(manifest.stagePackage(offer, Readable.from(cancel()), root, controller.signal), { name: 'AbortError' });
  assert.deepEqual(readdirSync(root), []);
  const file = await manifest.stagePackage(offer, Readable.from([data]), root);
  assert.equal(await manifest.verifyPackage(offer, root), file);
  assert.deepEqual(readFileSync(file), data);
  const changed = Buffer.alloc(data.length);
  writeFileSync(file, changed);
  await assert.rejects(manifest.verifyPackage(offer, root), /verändert/);
  await assert.rejects(manifest.stagePackage(offer, Readable.from([data]), root), { code: 'EEXIST' });
  assert.deepEqual(readFileSync(file), changed);
  assert.deepEqual(readdirSync(root), [offer.name]);
});
