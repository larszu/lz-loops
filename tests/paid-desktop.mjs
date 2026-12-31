// Run separately in a graphical session. Extract a local test build into a
// temporary directory. Inject only an ephemeral verifier into this test copy.
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { extractAll } from '@electron/asar';
import { _electron } from 'playwright';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const daten = Buffer.from(JSON.stringify({ v:1, id:'L-DESKTOP', produkt:'lz-loops', edition:'pro',
  kaeufer:'k_'+'0'.repeat(24), ausgestellt:'2026-01-01', updatesBis:'2027-01-01' })).toString('base64url');
const license = JSON.stringify({ format:'lz-lizenz/1', schluessel:'desktop-test', daten,
  signatur:sign(null, Buffer.from('lz-lizenz/1.'+daten),privateKey).toString('base64url') });
const root = mkdtempSync(join(tmpdir(), 'lz-paid-electron-'));
const profile = join(root, 'profile');
const blocker = createServer(socket => socket.destroy());
let app;
async function launch() {
  app = await _electron.launch({
    args:['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader',
      '--user-data-dir='+profile, root],
    env:{ ...process.env, HOME:root, XDG_CACHE_HOME:join(root,'cache') },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(60000);
  await page.waitForFunction(() => document.querySelector('#formate input[value=h264]'));
  return page;
}
try {
  const pkgFile = join(root,'package.json');
  extractAll(resolve(process.argv[2] || 'release/linux-unpacked/resources/app.asar'),root);
  const pkg = JSON.parse(readFileSync(pkgFile,'utf8'));
  assert.equal(pkg.lzLicenseMode,'paid-preview');
  assert.equal(pkg.lzUpdates, undefined);
  const main = pkg.main;
  writeFileSync(pkgFile, JSON.stringify({ ...pkg, main:'test-entry.cjs' }));
  mkdirSync(profile);
  writeFileSync(join(root,'test-entry.cjs'), `
    const {app} = require('electron');
    app.setPath('documents',__dirname);
    app.setPath('videos',__dirname);
    const policy = require('./electron/license-policy.cjs');
    const create = policy.createLicensePolicy;
    policy.createLicensePolicy = options => create({...options, testReleaseDate:'2026-12-16',
      testKeys:{'desktop-test':${JSON.stringify(publicKey.export({format:'jwk'}).x)}}});
    require('./' + ${JSON.stringify(main)});
  `);
  const first = await launch();
  assert.equal(await first.textContent('#lizenz'),'Free');
  assert.equal(await first.locator('#update-open').count(),0);
  await first.locator('#lizenz').evaluate(button => button.click());
  await first.click('#lizenz-dialog summary');
  await first.fill('#lizenz-feld',license);
  await first.click('#lizenz-einspielen');
  await first.waitForFunction(() => document.getElementById('lizenz').textContent === 'Pro');
  assert.equal(readFileSync(join(profile,'license.lzlizenz'),'utf8'),license);
  assert.equal(await first.evaluate(() => localStorage.getItem('lz-loops-lizenz')), null);
  const port = Number(new URL(first.url()).port);
  assert.equal(Number(readFileSync(join(profile,'studio-port'),'utf8')), port);
  await app.close();
  app = null;
  await new Promise((ok, fail) => blocker.once('error', fail).listen(port, '127.0.0.1', ok));
  const second = await launch();
  assert.notEqual(Number(new URL(second.url()).port),port);
  await second.waitForFunction(() => document.getElementById('lizenz').textContent === 'Pro');
  assert.equal(await second.locator('#looks .pro-hinweis').count(), 0);
  assert.equal(await second.evaluate(() => localStorage.getItem('lz-loops-lizenz')), null);
  console.log('Electron retained Pro after restart with an occupied studio port.');
} finally {
  await app?.close();
  if (blocker.listening) await new Promise(ok => blocker.close(ok));
  rmSync(root,{recursive:true,force:true});
}
