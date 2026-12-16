// Drittlizenzen: jedes npm-Paket, das im Installer landet, steht in THIRD_PARTY_NOTICES.md,
// hat einen Lizenztext und keine Copyleft-Lizenz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { productionPackages, licenseProblems } from '../scripts/notices.mjs';

test('npm-Abhängigkeiten stehen in THIRD_PARTY_NOTICES.md und sind ohne Copyleft', () => {
  const packages = productionPackages();
  assert.ok(packages.length > 0);
  assert.deepEqual(licenseProblems(packages), []);
  const md = readFileSync(new URL('../THIRD_PARTY_NOTICES.md', import.meta.url), 'utf8');
  const missing = packages.filter((p) => !md.includes(`\`${p.name}\``)).map((p) => p.name);
  assert.deepEqual(missing, [], `in THIRD_PARTY_NOTICES.md nachtragen: ${missing.join(', ')}`);
});

test('Lizenzprüfung erkennt GPL und fehlenden Lizenztext', () => {
  const ok = { name: 'a', version: '1', license: 'MIT', licenseFile: '/x' };
  assert.deepEqual(licenseProblems([ok, { ...ok, name: 'b', license: 'GPL-3.0' }, { ...ok, name: 'c', license: 'LGPL-2.1' }, { ...ok, name: 'd', licenseFile: undefined }]),
    ['b@1: GPL-3.0', 'c@1: LGPL-2.1', 'd@1: kein Lizenztext']);
});
