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
let contacts = 0;
const blocker = createServer(socket => { contacts++; socket.destroy(); });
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
  await first.fill('#name','Erster Entwurf');
  await first.locator('#design-sichern').evaluate(button => button.click());
  await first.waitForFunction(() => JSON.parse(localStorage.getItem('lz-loops-state'))?.name === 'Erster Entwurf');
  await first.evaluate(async () => {
    localStorage.setItem('lyricstudio', JSON.stringify({name:'Testprobe', duration:2}));
    const request = indexedDB.open('lz-backgrounds',1);
    await new Promise((ok,fail) => {
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('images','readwrite');
        tx.oncomplete = () => { db.close(); ok(); };
        tx.onabort = () => fail(tx.error);
        tx.objectStore('images').put('Testgrafik','port-test');
      };
      request.onerror = () => fail(request.error);
    });
  });
  const port = Number(new URL(first.url()).port);
  assert.equal(Number(readFileSync(join(profile,'studio-port'),'utf8')), port);
  await app.close();
  app = null;
  await new Promise((ok, fail) => blocker.once('error', fail).listen(port, '127.0.0.1', ok));
  const second = await launch();
  assert.equal(Number(new URL(second.url()).port),port);
  assert.equal(Number(readFileSync(join(profile,'studio-port'),'utf8')),port);
  assert.equal(await second.inputValue('#name'),'Erster Entwurf');
  assert.equal(await second.evaluate(() => JSON.parse(localStorage.getItem('lz-loops-designs'))[0].name),'Erster Entwurf');
  assert.equal(await second.evaluate(() => JSON.parse(localStorage.getItem('lyricstudio')).name),'Testprobe');
  assert.equal(await second.evaluate(async () => (await import('./create.js')).savedSource('port-test')),'Testgrafik');
  assert.equal(app.windows().length,1,'no automatic live output');
  await second.waitForFunction(() => document.getElementById('lizenz').textContent === 'Pro');
  assert.equal(await second.locator('#looks .pro-hinweis').count(), 0);
  assert.equal(await second.evaluate(() => localStorage.getItem('lz-loops-lizenz')), null);
  const checks = await second.evaluate(async license => {
    const status = await fetch('/api/license', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({license})});
    const media = await fetch('/api/lyrics/media?name=test.wav',{method:'POST', body:new File([new Uint8Array([0,8,7,6,5,4])],'test.wav',{type:'audio/wav'})});
    const {id} = await media.json();
    const head = await fetch('/api/lyrics/media?id='+id,{method:'HEAD'});
    const range = await fetch('/api/lyrics/media?id='+id,{headers:{Range:'bytes=1-3'}});
    return [status.status,media.status,head.status,head.headers.get('content-length'),range.status,...new Uint8Array(await range.arrayBuffer())];
  },license);
  assert.deepEqual(checks,[200,200,200,'6',206,8,7,6]);
  for (const [button,ready] of [
    ['#lyrics', () => Boolean(window.LS)],
    ['#ausgabe', () => document.querySelector('#c')?.width > 300],
  ]) {
    const opened = app.waitForEvent('window');
    await second.locator(button).evaluate(el => el.click());
    const child = await opened;
    await child.waitForFunction(ready);
    assert.equal(new URL(child.url()).port,String(port));
    await child.close();
  }
  await second.locator('#wall-open').evaluate(button => button.click());
  await second.waitForSelector('#monitor option:nth-child(2)',{state:'attached'});
  await second.selectOption('#monitor',{index:1});
  await second.locator('#blackout').evaluate(el => el.click());
  const displayId = await second.inputValue('#monitor');
  const opened = app.waitForEvent('window');
  await second.locator('#start-one').evaluate(el => el.click());
  const display = await opened;
  await display.waitForFunction(() => document.title.endsWith('Display 1'));
  assert.equal(await display.isVisible('#plane'),false);
  const closed = display.waitForEvent('close');
  await app.evaluate(({screen},id) => screen.emit('display-removed', {}, {id:Number(id)}),displayId);
  await closed;
  await app.evaluate(({screen},id) => screen.emit('display-added', {}, {id:Number(id)}),displayId);
  await second.locator('#wall-close').evaluate(button => button.click());
  assert.equal(app.windows().length,1,'no restart on reconnect');
  assert.equal(contacts,0,'no connections to the occupied port');
  await second.fill('#name','Zweiter Entwurf');
  await second.waitForFunction(() => JSON.parse(localStorage.getItem('lz-loops-state'))?.name === 'Zweiter Entwurf');
  await app.close();
  app = null;
  await new Promise(ok => blocker.close(ok));
  assert.equal(contacts,0);
  const third = await launch();
  assert.equal(Number(new URL(third.url()).port),port);
  assert.equal(await third.inputValue('#name'),'Zweiter Entwurf');
  assert.equal(await third.evaluate(() => JSON.parse(localStorage.getItem('lz-wall-v1'))[0].monitor),displayId);
  assert.equal(app.windows().length,1,'no automatic display restore');
  assert.equal(await third.evaluate(() => JSON.parse(localStorage.getItem('lz-loops-designs'))[0].name),'Erster Entwurf');
  console.log('Electron retained Pro, drafts, saved designs and IndexedDB across a port conflict and return.');
} finally {
  await app?.close();
  if (blocker.listening) await new Promise(ok => blocker.close(ok));
  rmSync(root,{recursive:true,force:true});
}
