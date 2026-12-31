// PR-only rehearsal. Build jobs have already verified their local installers.
// The test key exists only in this process and never enters a package or CI output.
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { builds } from './update-record.mjs';
import { releaseFromRecords, signRelease } from './update-manifest.mjs';
import manifest from '../electron/update-manifest.cjs';

const outputs = JSON.parse(process.env.BUILD_RECORDS);
const records = builds.map(target => {
  const json = outputs[target.replace('-','_')];
  assert.ok(json, 'Fehlendes Bauprotokoll für ' + target);
  return JSON.parse(json);
});
const {version} = JSON.parse(readFileSync(new URL('../package.json',import.meta.url)));
const { RELEASE_DATUM: date } = await import('../web/lizenz-app.js');
const release = releaseFromRecords({ version, date, commit:process.env.GITHUB_SHA, notes:'CI-Test' }, records);
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const envelope = signRelease(release, privateKey, publicKey);
for (const file of release.files) {
  const offer = manifest.selectUpdate([envelope], {
    ...file, publicKey, current:'0.0.0',
    licenseStatus:{required:true, result:{gueltig:true, lizenz:{produkt:'lz-loops',updatesBis:date}}},
  });
  assert.equal(offer?.name, file.name);
  assert.equal(offer.sha256, file.sha256);
}
console.log('Vier native Bauten, sechs Installationspakete und Update-Auswahl am letzten abgedeckten Tag geprüft.');
