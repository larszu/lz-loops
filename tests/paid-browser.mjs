// Actual official-preview UI using isolated local server, signed synthetic license and real browser.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { generateKeyPairSync,sign } from 'node:crypto';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer as createBlocker } from 'node:net';
import { join,resolve } from 'node:path';
import { chromium } from 'playwright';
const require=createRequire(import.meta.url), appDir=process.env.LZ_LOOPS_TEST_APP_DIR||resolve('.');
const {createServer}=require(join(appDir,'electron','server.cjs'));
const {createLicensePolicy}=require(join(appDir,'electron','license-policy.cjs'));
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const keys={'ui-synthetic':publicKey.export({format:'jwk'}).x};
const daten=Buffer.from(JSON.stringify({v:1,id:'L-BROWSER',produkt:'lz-loops',edition:'pro',kaeufer:'k_'+'0'.repeat(24),ausgestellt:'2026-01-01',updatesBis:'2027-12-01'})).toString('base64url');
const license=JSON.stringify({format:'lz-lizenz/1',schluessel:'ui-synthetic',daten,signatur:sign(null,Buffer.from('lz-lizenz/1.'+daten),privateKey).toString('base64url')});
const root=mkdtempSync(join(tmpdir(),'lz-paid-web-'));
const { listenStudio } = require(join(appDir, 'electron', 'studio-port.cjs'));
const portFile = join(root, 'studio-port');
const file = join(root, 'license.lzlizenz');
let browser, srv, blocker;
function start() {
  const licensePolicy = createLicensePolicy({ required: true, file, testKeys: keys, testReleaseDate: '2026-12-16' });
  srv = createServer({ licensePolicy, outDir: join(root,'out'), lyricsDir: join(root,'lyrics'),
    ffmpeg: process.env.LZ_LOOPS_TEST_FFMPEG || 'ffmpeg' });
  return new Promise(resolve => listenStudio(srv, portFile, resolve));
}
async function stop(server) {
  if (server?.listening) await new Promise(resolve => server.close(resolve));
}
async function free(page) {
  await page.waitForFunction(() => document.querySelector('#formate input[value=h264]')?.checked &&
    document.querySelector('#wall-open .pro-hinweis'));
  assert.equal(await page.textContent('#lizenz'), 'Free');
  assert.equal(await page.isDisabled('#formate input[value=prores]'), true);
}
async function pro(page) {
  await page.waitForFunction(() => document.querySelector('#lizenz').textContent === 'Pro' &&
    document.querySelector('#formate input[value=prores]')?.disabled === false);
  assert.equal(await page.locator('.pro-hinweis').count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('lz-loops-lizenz')), null);
}
try {
  browser = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1220, height: 660 } });
  // Keep the software renderer inexpensive while testing the real studio controls.
  await context.addInitScript(() => {
    if (location.protocol === 'http:' && location.pathname === '/') {
      localStorage.setItem('lz-loops-state', JSON.stringify({ look: 'verlauf' }));
    }
  });
  let page = await context.newPage();
  const first = await start();
  await page.goto(first);
  await free(page);
  assert.deepEqual(await page.locator('#looks .karte:not(:has(.pro-hinweis))').evaluateAll(cards => cards.map(c => c.dataset.look)), ['strom','verlauf']);
  for (const [selector, name] of [['#wall-open', 'Displays'], ['[data-look=schleier]', 'Schleier']]) {
    assert.equal(await page.textContent(selector + ' .pro-hinweis'), 'Pro');
    await page.focus(selector);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#lizenz-dialog[open]');
    assert.ok((await page.textContent('#lizenz-meldung')).includes(name));
    assert.equal(await page.isVisible('#lizenz-kaufen'), false);
    assert.equal(await page.isVisible('#wall'), false);
    assert.equal(page.context().pages().length, 1);
    await page.keyboard.press('Escape');
  }
  const opening = page.waitForEvent('popup');
  await page.click('#lyrics');
  const freeLyrics = await opening;
  await freeLyrics.waitForFunction(() => window.LS?.P);
  if (await freeLyrics.isVisible('.ly-tlbar .tools-toggle')) await freeLyrics.click('.ly-tlbar .tools-toggle');
  await freeLyrics.click('#bAddText');
  assert.equal(await freeLyrics.evaluate(() => window.LS.P.layers.filter(l => l.type === 'text').length), 2);
  await freeLyrics.click('#bLive');
  await freeLyrics.waitForSelector('#dLyricsPro[open]');
  assert.equal(await freeLyrics.isVisible('#dLive'), false);
  await freeLyrics.keyboard.press('Escape');
  await freeLyrics.click('#bExport');
  await freeLyrics.waitForFunction(() => document.querySelector('#dExport input[value=prores4444]').disabled);
  assert.equal(await freeLyrics.isEnabled('#dExport input[value=png_seq]'), true);
  assert.equal(await freeLyrics.isEnabled('#dExport input[value=h264_preview]'), true);
  assert.equal(await freeLyrics.isVisible('#exFree'), true);
  await freeLyrics.keyboard.press('Escape');
  await freeLyrics.click('#bLive');
  await freeLyrics.click('#lyrics-license');
  await page.waitForSelector('#lizenz-dialog[open]');
  await page.click('#lizenz-dialog summary');
  await page.fill('#lizenz-feld', license);
  await page.click('#lizenz-einspielen');
  await pro(page);
  await freeLyrics.waitForFunction(() => !document.getElementById('bLive').classList.contains('lyrics-pro'));
  assert.equal(await freeLyrics.evaluate(() => window.LS.P.layers.filter(l => l.type === 'text').length), 2);
  await freeLyrics.close();
  assert.equal(await page.inputValue('#lizenz-feld'), '');
  await page.click('#wall-open');
  await page.waitForSelector('#wall[open]');
  await page.click('#wall-close');

  // Restart the actual desktop listener with the remembered port held by another process.
  const port = Number(new URL(first).port);
  await page.close();
  await stop(srv);
  blocker = createBlocker(socket => socket.destroy());
  await new Promise((ok, fail) => blocker.once('error', fail).listen(port, '127.0.0.1', ok));
  const second = await start();
  assert.notEqual(first, second);
  page = await context.newPage();
  await page.goto(second);
  await pro(page);
  const popup = page.waitForEvent('popup');
  await page.click('#lyrics');
  const lyrics = await popup;
  await lyrics.waitForSelector('#bOpen');
  await lyrics.close();
  await page.click('#lizenz');
  await page.click('#lizenz-entfernen');
  await free(page);
  await page.reload();
  await free(page);
  console.log('Paid-preview browser: Pro prompts, license import, port conflict, Lyrics, Displays and removal verified');
} finally {
  if (browser) await browser.close();
  await stop(srv);
  await stop(blocker);
  rmSync(root, { recursive: true, force: true });
}
