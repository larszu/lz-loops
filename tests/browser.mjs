// Browserprüfung: alle Looks × Finishes übersetzen, Naht prüfen (Phase 0 = Phase 1),
// Studio bedienen und einen kurzen Export über den Server schreiben.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = 4297;
const out = mkdtempSync(join(tmpdir(), 'lz-loops-'));
const srv = spawn(process.execPath, ['electron/server.cjs', '--no-browser'], { env: { ...process.env, LZ_LOOPS_PORT: String(PORT), LZ_LOOPS_OUT: out }, stdio: 'inherit' });
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };

try {
  // Warten, bis der Server antwortet
  for (let i = 0; ; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/api/diag`)).ok) break; } catch { /* startet noch */ }
    if (i > 100) throw new Error('Server startet nicht');
    await new Promise((r) => setTimeout(r, 100));
  }
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForTimeout(1500);

  const result = await page.evaluate(async () => {
    const { LOOKS, FINISHES } = await import('./looks.js');
    const { Renderer } = await import('./renderer.js');
    const { defaultState, lookDefaults } = await import('./state.js');
    const c = document.createElement('canvas');
    const r = new Renderer(c, { preserve: true });
    const gl = r.gl;
    const read = () => { const b = new Uint8Array(64 * 36 * 4); gl.readPixels(0, 0, 64, 36, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    const problems = [];
    for (const look of LOOKS) {
      for (const f of FINISHES) {
        const s = { ...defaultState(), look: look.id, finish: f.id, params: lookDefaults(look.id) };
        s.params.grain = 0.5; // Korn ist je Bild zufällig, an der Naht aber gleich
        try {
          r.draw(s, 0, 64, 36); const a = read();
          r.draw(s, 1, 64, 36); const b = read();
          r.draw(s, 0.37, 64, 36); const m = read();
          let maxd = 0, moved = 0, mean = 0;
          for (let i = 0; i < a.length; i += 4) {
            for (let k = 0; k < 3; k++) { maxd = Math.max(maxd, Math.abs(a[i + k] - b[i + k])); moved += Math.abs(a[i + k] - m[i + k]); mean += a[i + k]; }
          }
          // Phase 1 und 0 unterscheiden sich nur im Dither (das hängt an fract(phase·k))
          if (maxd > 3) problems.push(`${look.id}/${f.name}: Naht ${maxd}`);
          if (f.id === 0 && moved / a.length < 0.3) problems.push(`${look.id}: bewegt sich kaum (${(moved / a.length).toFixed(2)})`);
          if (f.id === 0 && mean / (a.length * 0.75) < 4) problems.push(`${look.id}: fast schwarz`);
        } catch (e) { problems.push(e.message); }
      }
    }
    return { problems, looks: LOOKS.length, finishes: FINISHES.length };
  });
  console.log(`${result.looks} Looks × ${result.finishes} Finishes geprüft`);
  result.problems.forEach(fail);

  // Studio bedienen: Look wählen, Text, Ausgeben mit kleinem H.264
  await page.click('.karte[data-look="lichter"]');
  await page.click('[data-step="text"]');
  await page.fill('#text-inhalt', 'Großer Gott');
  await page.click('[data-step="bildschirm"]');
  await page.fill('#breite', '320'); await page.fill('#hoehe', '180');
  await page.dispatchEvent('#hoehe', 'change');
  await page.click('[data-step="bewegung"]');
  await page.fill('#dauer', '4'); await page.dispatchEvent('#dauer', 'input');
  await page.click('[data-step="ausgeben"]');
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelectorAll('#formate input').forEach((i) => { i.checked = ['h264', 'prores'].includes(i.value) && !i.disabled; i.dispatchEvent(new Event('change')); }));
  if (await page.isDisabled('#rendern')) throw new Error('Rendern gesperrt: ' + await page.textContent('#ausgabe-info') + ' / ' + await page.textContent('#server-hinweis'));
  await page.click('#rendern');
  await page.waitForFunction(() => document.querySelectorAll('#ergebnisse li').length > 0 || (!document.querySelector('#toast').hidden && !/fertig/.test(document.querySelector('#toast').textContent)), null, { timeout: 300000 })
    .catch(async (e) => { throw new Error(`${e.message} – Stand: ${await page.textContent('#fortschritt-text')}`); });
  if (!(await page.$$('#ergebnisse li')).length) throw new Error('Export: ' + await page.textContent('#toast'));
  const files = readdirSync(out);
  console.log('Export:', files.map((f) => `${f} (${statSync(join(out, f)).size} B)`).join(', '));
  if (!files.some((f) => f.endsWith('.mp4'))) fail('kein MP4 geschrieben');
  await page.screenshot({ path: join(out, 'studio.png') });
  console.log('Bildschirmfoto:', join(out, 'studio.png'));
  errors.forEach((e) => fail('Konsole: ' + e));
  await browser.close();
} finally {
  srv.kill();
}
