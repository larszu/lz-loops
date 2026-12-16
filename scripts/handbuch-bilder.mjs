// Erzeugt die Bilder für docs/handbuch/ aus dem laufenden Studio (lokaler Server, Playwright-Chromium,
// helles Farbschema erzwungen: headless Chromium meldet sonst „dunkel“).
//   npx playwright install chromium && node scripts/handbuch-bilder.mjs
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'handbuch', 'bilder');
const PORT = Number(process.env.LZ_TEST_PORT) || 4298;
const tmp = mkdtempSync(join(tmpdir(), 'lz-loops-handbuch-'));
mkdirSync(OUT, { recursive: true });
const srv = spawn(process.execPath, [join(ROOT, 'electron', 'server.cjs'), '--no-browser'], {
  env: { ...process.env, LZ_LOOPS_PORT: String(PORT), LZ_LOOPS_OUT: tmp, LZ_LOOPS_LYRICS_DATA: join(tmp, 'lyrics') }, stdio: 'ignore',
});
const base = `http://127.0.0.1:${PORT}/`;
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}api/diag`)).ok) break; } catch { /* startet noch */ }
    if (i > 100) throw new Error('Server startet nicht');
    await new Promise((r) => setTimeout(r, 100));
  }
  // Mit echter GPU; nur ohne GPU (CI) Software-WebGL: LZ_SWIFTSHADER=1
  const browser = await chromium.launch(process.env.LZ_SWIFTSHADER ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : { channel: 'chromium' });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });
  const page = await ctx.newPage();
  const shot = async (name) => { await page.screenshot({ path: join(OUT, `${name}.png`) }); console.log(`${name}.png`); };

  await page.goto(base);
  await page.waitForTimeout(2500);
  await shot('studio');

  await page.evaluate(() => document.querySelector('#lizenz').click());
  await page.waitForSelector('#lizenz-dialog[open]');
  await page.waitForTimeout(300);
  await shot('lizenz');
  await page.keyboard.press('Escape');

  await page.click('#wall-open');
  await page.waitForSelector('#wall[open]');
  await page.waitForTimeout(800);
  await shot('displays');
  await page.click('#wall-close');

  await page.goto(`${base}lyrics.html`);
  await page.waitForTimeout(2000);
  await shot('lyrics');
  await browser.close();
} finally {
  srv.kill();
}
