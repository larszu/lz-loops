// Local, unpublished release candidate. Keep signing keys outside Electron.
// The date comes from the approved release record and must match the packaged
// license cutoff date. Never derive it from a download or a filesystem timestamp.
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { createReadStream, readFileSync, writeFileSync } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import manifest from '../electron/update-manifest.cjs';
import { verifyPlatform } from './verify-release.mjs';

export async function buildManifest(directory, { version, date, packagedDate, notes }, privateKey, publicKey) {
  if (date !== packagedDate) throw Error('Veröffentlichungsdatum weicht vom Lizenzdatum im Paket ab');
  if (privateKey?.type !== 'private' || privateKey.asymmetricKeyType !== 'ed25519') throw Error('Signaturschlüssel fehlt');
  const files = manifest.targets(version);
  for (const platform of ['mac', 'linux', 'win']) await verifyPlatform(directory, platform, 'v' + version);
  for (const file of files) {
    const path = join(directory, file.name);
    const st = await lstat(path);
    if (!st.isFile()) throw Error('Keine reguläre Paketdatei');
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    file.sha256 = hash.digest('hex');
    file.size = st.size;
  }
  const release = { product: 'lz-loops', channel: 'stable', version, date, notes, files };
  manifest.validateRelease(release);
  const payload = JSON.stringify(release);
  const envelope = { payload, signature: sign(null, Buffer.from(payload), privateKey).toString('base64') };
  manifest.inspect(envelope, publicKey);
  return envelope;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directory, metadata, pin, output] = process.argv.slice(2);
  if (!output) throw Error('Aufruf: node scripts/update-manifest.mjs ORDNER RELEASE.json PUBLIC.pem AUSGABE.json < PRIVATE.pem');
  const envelope = await buildManifest(directory, JSON.parse(readFileSync(metadata, 'utf8')),
    createPrivateKey(readFileSync(0)), createPublicKey(readFileSync(pin)));
  writeFileSync(output, JSON.stringify(envelope) + '\n', { flag: 'wx', mode: 0o600 });
}
