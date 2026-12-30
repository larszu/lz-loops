// Run separately in a graphical session (Linux CI: xvfb-run -a node tests/desktop-updates.mjs).
// Temporary desktop copy, no real updates, license, browser profile or external file manager.
import { _electron } from 'playwright';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { fixture } from './update-fixture.mjs';

const root = mkdtempSync(join(tmpdir(), 'lz-update-'));
const { settings, bytes, release } = fixture();
let app;
try {
  for (const dir of ['web', 'electron']) cpSync(dir, join(root, dir), { recursive: true });
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ ...pkg, lzUpdates: settings, main: 'test.cjs' }));
  mkdirSync(join(root, 'downloads'));
  writeFileSync(join(root, 'test.cjs'), `
    const {app, dialog, shell} = require('electron');
    app.setPath('downloads', require('node:path').join(__dirname, 'downloads'));
    globalThis.calls = [];
    globalThis.fetch = async (url) => {
      calls.push(url);
      if (url === 'https://updates.invalid/updates/lz-loops/stable.json') return Response.json([${JSON.stringify(release())}]);
      if (url.startsWith('https://updates.invalid/updates/lz-loops/v1.2.0/')) return new Response(${JSON.stringify(bytes)});
      throw Error('Unexpected request');
    };
    dialog.showMessageBox = async (_window, options) => {
      globalThis.consent = options;
      return {response: 1};
    };
    shell.showItemInFolder = file => {globalThis.revealed = file;};
    require('./electron/main.cjs');
  `);
  app = await _electron.launch({
    args: ['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--user-data-dir=' + join(root, 'profile'), root],
    env: { ...process.env, HOME: root, XDG_CACHE_HOME: join(root, 'cache') },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(45000);
  page.on('pageerror', err => console.error(err.message));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 900));
  await page.locator('#update-open').waitFor();
  assert.deepEqual(await app.evaluate(() => globalThis.calls), []);
  await page.click('#update-open');
  await page.click('#update-check');
  await page.locator('#update-release').waitFor();
  assert.equal(await page.textContent('#update-notes'), 'Beispiel <b>Text</b>');
  assert.equal(await page.locator('#update-notes b').count(), 0);
  assert.match(await page.textContent('#update-version'), /1\.2\.0 · stable/);
  assert.equal(await app.evaluate(() => globalThis.calls.length), 1);
  const outputReady = page.waitForEvent('popup');
  await page.evaluate(() => { window.open('ausgabe.html'); });
  const output = await outputReady;
  await page.click('#update-next');
  await page.waitForFunction(() => document.getElementById('update-status').textContent.includes('Ausgabefenster'));
  assert.equal(await app.evaluate(() => globalThis.calls.length), 1);
  assert.equal(await app.evaluate(() => globalThis.consent), undefined);
  assert.equal(output.isClosed(), false);
  await output.close();
  await page.click('#update-next');
  await page.getByText('Im Ordner anzeigen', {exact:true}).waitFor();
  assert.equal(await app.evaluate(() => globalThis.consent.defaultId), 0);
  assert.equal(await app.evaluate(() => globalThis.revealed), undefined);
  await page.click('#update-next');
  await page.waitForFunction(() => !document.querySelector('#update-next').disabled);
  const file = await app.evaluate(() => globalThis.revealed);
  assert.ok(file.startsWith(join(root, 'downloads')));
  assert.equal(readFileSync(file, 'utf8'), bytes);
  await page.keyboard.press('Escape');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(400, 550));
  await page.click('.kopf-aktionen .tools-toggle');
  await page.click('#update-open');
  assert.ok(await page.locator('#update-dialog').evaluate(d => d.scrollWidth <= d.clientWidth && d.offsetWidth <= innerWidth));
  console.log('Electron update dialog, native confirmation, manual reveal and compact toolbar passed.');
} finally {
  await app?.close();
  rmSync(root, { force: true, recursive: true });
}
