import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { targets } from '../electron/update-manifest.cjs';

export function fixture() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const key = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const settings = { origin: 'https://updates.invalid', mode: 'public', key };
  const bytes = 'synthetic package';
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  function release(version = '1.2.0', date = '2026-10-05') {
    const payload = JSON.stringify({
      product: 'lz-loops', channel: 'stable', version, date, notes: 'Beispiel <b>Text</b>',
      files: targets(version).map(file => ({ ...file, size: bytes.length, sha256 })),
    });
    return { payload, signature: sign(null, Buffer.from(payload), privateKey).toString('base64') };
  }
  return { settings, bytes, release };
}
