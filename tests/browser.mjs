// Browserprüfung: alle Looks × Finishes übersetzen, Naht prüfen (Phase 0 = Phase 1),
// Studio bedienen und einen kurzen Export über den Server schreiben.
import { checkLayout } from './responsive.mjs';
import { checkRecovery } from './lyrics-recovery.mjs';
import { checkStudioStorage } from './studio-storage.mjs';
import { chromium } from 'playwright';
import { spawn, execFileSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = Number(process.env.LZ_TEST_PORT) || 4297;
const out = mkdtempSync(join(tmpdir(), 'lz-loops-'));
const srv = spawn(process.execPath, ['electron/server.cjs', '--no-browser'], { env: { ...process.env, LZ_LOOPS_PORT: String(PORT), LZ_LOOPS_OUT: out, LZ_LOOPS_LYRICS_DATA: join(out, 'lyrics') }, stdio: 'inherit' });
const fail = (m) => { console.error('FEHLER:', m); process.exitCode = 1; };

// Lizenzpflicht an (nur hier im Test, so läuft es ab Shop-Start): Das Studio sperrt Pro-Formate und Größen über
// 1920 × 1080, eine gültige Lizenz schaltet sie frei. Danach steht alles wieder wie ausgeliefert.
async function lizenzpflichtProbe(page) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const daten = Buffer.from(JSON.stringify({ v: 1, id: 'L-BROWSER', produkt: 'lz-loops', edition: 'pro', kaeufer: 'k_' + '0'.repeat(24), ausgestellt: '2026-12-01', updatesBis: '2099-12-31' })).toString('base64url');
  const lizenz = JSON.stringify({ format: 'lz-lizenz/1', schluessel: 'browser-1', daten, signatur: sign(null, Buffer.from('lz-lizenz/1.' + daten), privateKey).toString('base64url') });
  const schluessel = { 'browser-1': publicKey.export({ format: 'jwk' }).x };
  const stand = (pflicht, text) => page.evaluate(async ({ pflicht, text, schluessel }) => {
    const { setzeLizenzpflicht } = await import('./lizenz/index.js');
    const App = await import('./lizenz-app.js');
    setzeLizenzpflicht('lz-loops', pflicht);
    if (text) await App.einspielen(text, { schluessel }); else App.entfernen();
    const groesse = (b, h) => {
      for (const [id, v] of [['#breite', b], ['#hoehe', h]]) { const i = document.querySelector(id); i.value = v; i.dispatchEvent(new Event('change')); }
      return /schreibt LZ Loops Pro/.test(document.querySelector('#ausgabe-info').textContent);
    };
    // Eine unlesbare Eingabe ändert die Lizenz nicht, zeichnet aber Dialog und Formate neu
    const alt = document.querySelector('#formate label');
    document.querySelector('#lizenz-feld').value = 'x';
    await document.querySelector('#lizenz-einspielen').onclick();
    while (alt.isConnected || !document.querySelector('#formate label')) await new Promise((r) => setTimeout(r, 20));
    const e = {
      gesperrt: [...document.querySelectorAll('#formate label.pro-gesperrt input')].map((i) => i.value).sort().join(),
      nichtWaehlbar: [...document.querySelectorAll('#formate label.pro-gesperrt input')].every((i) => i.disabled),
      gross: groesse(2560, 1440),
      knopf: document.querySelector('#lizenz').textContent,
      vorteile: document.querySelectorAll('#lizenz-vorteile li').length,
    };
    groesse(320, 180);
    return e;
  }, { pflicht, text, schluessel });
  const codecs = Object.entries((await (await fetch(`http://127.0.0.1:${PORT}/api/diag`)).json()).codecs);
  const proFormate = codecs.filter(([k, c]) => c.available && k !== 'h264').map(([k]) => k).sort().join();
  if (!proFormate) fail('Lizenzpflicht: dieses ffmpeg schreibt kein Pro-Format, die Probe wäre leer');
  const pruefe = (name, ist, soll) => { if (JSON.stringify(ist) !== JSON.stringify(soll)) fail(`Lizenzpflicht ${name}: ${JSON.stringify(ist)} statt ${JSON.stringify(soll)}`); };
  pruefe('an, ohne Lizenz', await stand(true), { gesperrt: proFormate, nichtWaehlbar: true, gross: true, knopf: 'Free', vorteile: 4 });
  pruefe('an, mit Lizenz', await stand(true, lizenz), { gesperrt: '', nichtWaehlbar: true, gross: false, knopf: 'Pro', vorteile: 4 });
  pruefe('aus wie ausgeliefert', await stand(undefined), { gesperrt: '', nichtWaehlbar: true, gross: false, knopf: 'Free', vorteile: 0 });
}

try {
  // Warten, bis der Server antwortet
  for (let i = 0; ; i++) {
    try { if ((await fetch(`http://127.0.0.1:${PORT}/api/diag`)).ok) break; } catch { /* startet noch */ }
    if (i > 100) throw new Error('Server startet nicht');
    await new Promise((r) => setTimeout(r, 100));
  }
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await checkLayout(browser, `http://127.0.0.1:${PORT}/`);
  await checkRecovery(browser, `http://127.0.0.1:${PORT}/`);
  await checkStudioStorage(browser, `http://127.0.0.1:${PORT}/`);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.waitForTimeout(1500);

  // Pause gibt die GPU für den Lyrics-Editor frei. Bei Änderungen weiter zeichnen.
  await page.evaluate(async () => {
    const { Renderer } = await import('./renderer.js');
    const original = Renderer.prototype.draw;
    let draws = 0;
    Renderer.prototype.draw = function (...args) {
      if (this.gl.canvas.id === 'vorschau') draws++;
      return original.apply(this, args);
    };
    const frames = async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    };
    try {
      const play = document.querySelector('#play');
      const phase = document.querySelector('#phase');
      play.click();
      await frames();
      draws = 0;
      await frames();
      if (draws) throw Error('Pausierte Vorschau zeichnet weiter');
      phase.value = '0.5';
      phase.dispatchEvent(new Event('input'));
      await frames();
      if (!draws || play.getAttribute('aria-label') !== 'Abspielen') throw Error('Position in Pause nicht aktualisiert');
      draws = 0;
      document.querySelector('[data-look="schleier"]').click();
      await frames();
      if (!draws) throw Error('Look in Pause nicht aktualisiert');
      document.querySelector('[data-look="strom"]').click();
      play.click();
      draws = 0;
      await frames();
      if (draws < 2) throw Error('Wiedergabe startet nach Pause nicht');
    } finally { Renderer.prototype.draw = original; }
  });

  // Lizenz: Free ist Standard, der Dialog weist Unsinn ab und schließt mit Esc
  if (await page.textContent('#lizenz') !== 'Free') fail('Lizenzknopf zeigt nicht Free');
  await page.evaluate(() => document.querySelector('#lizenz').click());
  await page.waitForSelector('#lizenz-dialog[open]');
  if (!(await page.isVisible('#lizenz-alles-frei')) || await page.isVisible('#lizenz-vorteile-block')) fail('Lizenzdialog verspricht Pro-Funktionen, die Free schon hat');
  if (await page.getAttribute('#lizenz-kaufen', 'href') !== 'https://lizenz.zumpelars.de/kaufen/lz-loops') fail('Link „Pro kaufen“ falsch');
  await page.click('#lizenz-dialog summary');
  await page.fill('#lizenz-feld', '{"format":"lz-lizenz/1"}');
  await page.click('#lizenz-einspielen');
  await page.waitForSelector('#lizenz-meldung:not([hidden])');
  if (!/Lizenz/.test(await page.textContent('#lizenz-meldung'))) fail('Lizenzdialog: keine Fehlermeldung');
  await page.keyboard.press('Escape');
  if (await page.$('#lizenz-dialog[open]')) fail('Lizenzdialog schließt nicht mit Esc');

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
    // Kamera (Display Cam): jeder Look der Kamera schließt nahtlos und verändert das Bild sichtbar
    const { CAM_PRESETS, applyCamPreset, camDefaults } = await import('./displaycam.js');
    let cams = 0;
    for (const dur of [7, 12]) {
      for (const p of CAM_PRESETS) {
        const base = { ...defaultState(), duration: dur };
        const s = { ...base, cam: { ...applyCamPreset(camDefaults(), p.id), on: true } };
        try {
          r.draw(base, 0.3, 64, 36); const off = read();
          r.draw(s, 0, 64, 36, 0); const a = read();
          r.draw(s, 1, 64, 36, 0); const b = read(); // Bild N = Bild 0
          r.draw(s, 0.5, 64, 36, 15); const m = read();
          let maxd = 0, moved = 0, diff = 0;
          for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) {
            maxd = Math.max(maxd, Math.abs(a[i + k] - b[i + k])); moved += Math.abs(a[i + k] - m[i + k]); diff += Math.abs(a[i + k] - off[i + k]);
          }
          if (maxd > 2) problems.push(`Kamera ${p.id} (${dur} s): Naht ${maxd}`);
          if (moved / a.length < 0.3) problems.push(`Kamera ${p.id}: bewegt sich kaum`);
          if (diff / a.length < 2) problems.push(`Kamera ${p.id}: verändert das Bild nicht`);
          cams++;
        } catch (e) { problems.push(e.message); }
      }
    }
    return { problems, looks: LOOKS.length, finishes: FINISHES.length, cams };
  });
  console.log(`${result.looks} Looks × ${result.finishes} Finishes, ${result.cams} Kamera-Varianten geprüft`);
  result.problems.forEach(fail);

  // Studio bedienen: Look wählen, Text, Ausgeben mit kleinem H.264
  await page.click('.karte[data-look="lichter"]');
  await page.click('[data-step="text"]');
  await page.fill('#text-inhalt', 'Großer Gott');
  // Eigenes Bild als Quelle (rot) – kommt in der Vorschau an
  const png = join(out, 'quelle.png');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=64x36', '-frames:v', '1', png]);
  await page.setInputFiles('#datei', png);
  await page.waitForFunction(() => document.querySelector('#quelle-datei').getAttribute('aria-pressed') === 'true');
  // changed() speichert die Quelle zeitversetzt (200 ms).
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('lz-loops-state'))?.source === 'media');
  const red = await page.evaluate(async () => {
    const { Renderer } = await import('./renderer.js');
    const st = JSON.parse(localStorage.getItem('lz-loops-state') || 'null');
    const c = document.createElement('canvas'); const r = new Renderer(c, { preserve: true });
    r.setMedia(window.lzLoopsMedia());
    const { sanitize } = await import('./state.js');
    const s = sanitize({ ...st, source: 'media', params: { ...st.params, vignette: 0, grain: 0 } });
    s.text.content = '';
    r.draw(s, 0.2, 32, 18); const b = new Uint8Array(4); r.gl.readPixels(16, 9, 1, 1, r.gl.RGBA, r.gl.UNSIGNED_BYTE, b);
    return [...b];
  });
  if (!(red[0] > 150 && red[1] < 90 && red[2] < 90)) fail('eigenes Bild kommt nicht an: ' + red);
  await page.click('[data-step="look"]');
  await page.click('#quelle-look');
  await page.click('[data-step="kamera"]');
  await page.check('#cam-an');
  await page.click('#cam-presets .chip:nth-child(2)');
  await page.click('[data-step="bildschirm"]');
  await page.fill('#breite', '320'); await page.fill('#hoehe', '180');
  await page.dispatchEvent('#hoehe', 'change');
  await page.click('[data-step="bewegung"]');
  await page.fill('#dauer', '4'); await page.dispatchEvent('#dauer', 'input');
  await page.click('[data-step="ausgeben"]');
  await page.waitForTimeout(500);
  // Lizenzpflicht aus (Katalog): was 0.2.0 frei exportiert hat, bleibt ohne Lizenz wählbar
  if (await page.$('#formate label.pro-gesperrt')) fail('Exportformat ohne Pro gesperrt, obwohl die Lizenzpflicht aus ist');
  await lizenzpflichtProbe(page);
  await page.evaluate(() => document.querySelectorAll('#formate input').forEach((i) => { i.checked = i.value === 'h264' && !i.disabled; i.dispatchEvent(new Event('change')); }));
  if (await page.isDisabled('#rendern')) throw new Error('Rendern gesperrt: ' + await page.textContent('#ausgabe-info') + ' / ' + await page.textContent('#server-hinweis'));
  // Die Wiedergabe ist oben geprüft. Vor dem Export anhalten, damit nach dem
  // letzten Bild keine neue WebGL-Schleife das Bildschirmfoto blockiert.
  if (await page.getAttribute('#play', 'aria-label') === 'Pause') await page.click('#play');
  await page.click('#rendern');
  await page.waitForFunction(() => document.querySelectorAll('#ergebnisse li').length > 0 || (!document.querySelector('#toast').hidden && !/fertig/.test(document.querySelector('#toast').textContent)), null, { timeout: 300000 })
    .catch(async (e) => { throw new Error(`${e.message} – Stand: ${await page.textContent('#fortschritt-text')}`); });
  if (!(await page.$$('#ergebnisse li')).length) throw new Error('Export: ' + await page.textContent('#toast'));
  const files = readdirSync(out).filter((f) => f !== 'quelle.png');
  console.log('Export:', files.map((f) => `${f} (${statSync(join(out, f)).size} B)`).join(', '));
  if (!files.some((f) => f.endsWith('.mp4'))) fail('kein MP4 geschrieben');
  await page.screenshot({ path: join(out, 'studio.png') });
  console.log('Bildschirmfoto:', join(out, 'studio.png'));
  const popup = page.waitForEvent('popup');
  await page.click('#lyrics');
  const lyrics = await popup;
  lyrics.on('pageerror', e => errors.push(e.message));
  await lyrics.waitForFunction(() => window.LS);
  await lyrics.evaluate(() => { window.LS.P = { ...window.LS.P, width: 160, height: 90, duration: 0.4 }; });
  await lyrics.click('#bLive');
  await lyrics.click('#live-close');
  if (await lyrics.locator('#dLive').isVisible()) fail('Live-Dialog blieb offen');
  await lyrics.click('#bLoop');
  await lyrics.waitForFunction(() => window.LS.P.layers.some(l => l.style.loop?.startsWith('LZL1.') && l.clips[0].end === 0.4));
  await lyrics.click('#bImport');
  await lyrics.fill('#iText', 'Unser Test');
  await lyrics.check('input[name=it][value=timeline]');
  await lyrics.fill('#iDur', '0.4');
  await lyrics.click('#iGo');
  await lyrics.waitForFunction(() => window.LS.P.layers[0].clips[0]?.text === 'Unser Test');
  await lyrics.click('#bExport');
  await lyrics.waitForFunction(() => document.querySelector('#dExport input[value]:checked') !== null);
  const formats = lyrics.locator('#dExport fieldset:first-of-type input');
  for (const box of await formats.all()) {
    if (await box.isEnabled()) await box.setChecked(await box.getAttribute('value') === 'png_seq');
  }
  await lyrics.check('#exCombined');
  // Software-WebGL kann bereits beim Klick länger als 30 s für die ersten Frames brauchen.
  await lyrics.click('#exGo', { timeout: 180000 });
  await lyrics.waitForFunction(() => !document.querySelector('#exGo').disabled && document.querySelector('#exMsg').textContent,
    null, { timeout: 180000 }).catch(async e => {
      throw new Error(e.message + ' – Lyrics: ' + await lyrics.textContent('#exMsg') + ' / ' + errors.join(', '));
    });
  const resultText = await lyrics.textContent('#exMsg');
  if (!resultText.includes('Fertig')) throw new Error('Lyrics: ' + resultText);
  const exportsDir = join(out, 'lyrics', 'Exporte');
  const folder = join(exportsDir, readdirSync(exportsDir)[0]);
  if (readdirSync(join(folder, 'lyrics_ALLE_png_seq')).length !== 10) fail('Lyrics-Export unvollständig');
  await lyrics.close();
  errors.forEach((e) => fail('Konsole: ' + e));
  await browser.close();
} finally {
  srv.kill();
}
