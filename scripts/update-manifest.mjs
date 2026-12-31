// Local, unpublished release candidate. Keep signing keys outside Electron.
// The release date must match the license modules in every native build.
import { createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import manifest from '../electron/update-manifest.cjs';
import { verifyPlatform } from './verify-release.mjs';
import { builds, packageDigest } from './update-record.mjs';

export function releaseFromRecords({ version, date, notes, commit }, records) {
  if (!Array.isArray(records) || records.length !== builds.length || !/^[a-f0-9]{40}$/.test(commit))
    throw Error('Vollständige Bauprotokolle und Commit erforderlich');
  const files = manifest.targets(version);
  for (const target of builds) {
    const record = records.find(r => r?.target === target);
    if (!record || record.version !== version || record.commit !== commit)
      throw Error('Falscher oder fehlender Bau für ' + target);
    if (record.date !== date) throw Error('Veröffentlichungsdatum weicht vom Lizenzdatum ab für ' + target);
    const expected = files.filter(f => f.os + '-' + f.arch === target);
    if (!Array.isArray(record.files) || expected.length !== record.files.length)
      throw Error('Unvollständiger Paketsatz für ' + target);
    for (const file of expected) {
      const match = record.files.find(f => f?.name === file.name);
      if (!match) throw Error('Fehlendes Paket ' + file.name);
      file.size = match.size;
      file.sha256 = match.sha256;
    }
  }
  const release = { product: 'lz-loops', channel: 'stable', version, date, notes, files };
  manifest.validateRelease(release);
  return release;
}

export function signRelease(release, privateKey, publicKey) {
  if (privateKey?.type !== 'private' || privateKey.asymmetricKeyType !== 'ed25519') throw Error('Signaturschlüssel fehlt');
  manifest.validateRelease(release);
  const payload = JSON.stringify(release);
  const envelope = { payload, signature: sign(null, Buffer.from(payload), privateKey).toString('base64') };
  manifest.inspect(envelope, publicKey);
  return envelope;
}

export async function buildManifest(directory, info, privateKey, publicKey) {
  const records = builds.map(target => JSON.parse(readFileSync(join(directory, target + '.json'),'utf8')));
  const release = releaseFromRecords(info, records);
  for (const platform of ['mac', 'linux', 'win']) await verifyPlatform(directory, platform, 'v' + info.version);
  for (const file of release.files) {
    const {size, sha256} = await packageDigest(join(directory, file.name));
    if (size !== file.size || sha256 !== file.sha256) throw Error('Paket weicht vom Bauprotokoll ab: ' + file.name);
  }
  return signRelease(release, privateKey, publicKey);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directory, metadata, pin, output] = process.argv.slice(2);
  if (!output) throw Error('Aufruf: node scripts/update-manifest.mjs ORDNER RELEASE.json PUBLIC.pem AUSGABE.json < PRIVATE.pem');
  const envelope = await buildManifest(directory, JSON.parse(readFileSync(metadata, 'utf8')),
    createPrivateKey(readFileSync(0)), createPublicKey(readFileSync(pin)));
  writeFileSync(output, JSON.stringify(envelope) + '\n', { flag: 'wx', mode: 0o600 });
}
