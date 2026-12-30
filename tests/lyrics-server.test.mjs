// Lyrics-Teil des Servers: Projekte, Medien, Export mit Alpha, Cue-Liste, ZIP.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, readdirSync, readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const { createServer } = require('../electron/server.cjs');
const { fontFamilies, zipFolder, crc32, safe } = require('../electron/lyrics.cjs');
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const hasPython = spawnSync('python3', ['--version']).status === 0;

let srv, base, data, out;
const revealed = [];
before(async () => {
  data = mkdtempSync(join(tmpdir(), 'lzl-lyr-'));
  out = mkdtempSync(join(tmpdir(), 'lzl-out-'));
  srv = createServer({ outDir: out, lyricsDir: data, reveal: (p) => revealed.push(p) });
  await new Promise((resolve, reject) => srv.once('error', reject).listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${srv.address().port}/api/lyrics`;
});
after(() => { srv.close(); rmSync(data, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true }); });

const post = (p, body, type = 'application/json') => fetch(base + p, { method: 'POST', body: typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), headers: { 'Content-Type': type } });
const project = (over = {}) => ({ name: 'Test Lied', width: 33, height: 17, fps: 25, tcRate: '25', startTc: '01:00:00:00', duration: 0.4, markers: [{ t: 0.1, label: 'M1' }],
  layers: [{ id: 'a', name: 'Haupttext', type: 'text', visible: true, export: true, opacity: 100, style: {}, clips: [{ id: 'c1', start: 0, end: 0.2, text: 'Hallo' }] }], ...over });

test('Schriftnamen aus TTF', () => {
  assert.deepEqual(fontFamilies('web/fonts/Poppins-Bold.ttf'), ['Poppins']);
  assert.deepEqual(fontFamilies('web/fonts/DejaVuSans-Bold.ttf'), ['DejaVu Sans']);
});

test('sichere Namen', () => {
  assert.equal(safe('../Großer Gott!'), 'Großer_Gott');
  assert.equal(safe('***'), 'ebene');
});

test('CRC32 wie zip', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('ZIP ist lesbar', { skip: !hasPython && 'python3 fehlt' }, () => {
  const d = mkdtempSync(join(tmpdir(), 'lzl-zip-'));
  const f = join(d, 'Export'); mkdirSync(join(f, 'sub'), { recursive: true });
  writeFileSync(join(f, 'a.txt'), 'Hallo'); writeFileSync(join(f, 'sub', 'ü.bin'), Buffer.alloc(3 * 1024 * 1024, 7));
  zipFolder(f, join(d, 'Export.zip'));
  const r = spawnSync('python3', ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print("|".join(sorted(z.namelist())))', join(d, 'Export.zip')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'Export/a.txt|Export/sub/ü.bin');
  assert.throws(() => zipFolder(f, join(d, 'Export.zip')), /EEXIST/); // nie überschreiben
  rmSync(d, { recursive: true });
});

test('Projekt speichern, auflisten, öffnen; Vorlagen dabei', async () => {
  let r = await post('/save', { name: '../Mein Lied', project: project() });
  assert.equal(r.status, 200);
  const s = await r.json();
  assert.equal(s.file, 'Mein_Lied.lyricstudio.json');
  assert.ok(existsSync(join(data, 'Projekte', s.file)));
  r = await post('/save', { name: '_autosave', project: project() });
  assert.equal((await r.json()).file, '_autosave.lyricstudio.json');
  const list = await (await fetch(base + '/projects')).json();
  assert.ok(list.items.some((i) => i.kind === 'projekt' && i.name === 'Mein_Lied'));
  assert.ok(list.items.some((i) => i.kind === 'vorlage' && i.name === 'KfO_Heiligabend'));
  const p = await (await fetch(base + '/project?kind=projekt&file=' + encodeURIComponent('../Projekte/' + s.file))).json();
  assert.equal(p.name, 'Test Lied');
  const v = await (await fetch(base + '/project?kind=vorlage&file=KfO_Heiligabend.lyricstudio.json')).json();
  assert.ok(Array.isArray(v.layers));
  assert.equal((await post('/save', { name: 'x', project: {} })).status, 400);
});

test('Medien: Ablage nach Inhalt, Teilabruf', async () => {
  const body = new Uint8Array(1000).map((_, i) => i % 251);
  const r = await (await post('/media?name=Lied.M4A', body, 'application/octet-stream')).json();
  assert.match(r.id, /^[0-9a-f]{16}\.m4a$/);
  const again = await (await post('/media?name=anders.m4a', body, 'application/octet-stream')).json();
  assert.equal(again.id, r.id);
  const part = await fetch(base + '/media?id=' + r.id, { headers: { Range: 'bytes=10-19' } });
  assert.equal(part.status, 206);
  assert.deepEqual([...new Uint8Array(await part.arrayBuffer())], [...body.slice(10, 20)]);
  assert.equal((await fetch(base + '/media?id=../../etc')).status, 404);
});

test('Ordner zeigen nur im Datenordner', async () => {
  assert.equal((await post('/reveal', { path: '/etc' })).status, 403);
  assert.equal((await post('/reveal', { path: join(data, 'Projekte') })).status, 200);
  assert.equal(revealed.at(-1), join(data, 'Projekte'));
});

test('Import: Video nur aus dem Upload-Ordner', async () => {
  const r = await post('/import', { kind: 'video', value: '/etc/hosts' });
  assert.equal(r.status, 400);
});

describe('Export', { skip: !hasFfmpeg && 'ffmpeg fehlt' }, () => {
  const enc = hasFfmpeg ? spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout : '';
  // H.264: libx264 (System-ffmpeg) oder der System-Encoder des LGPL-Baus (electron/h264.cjs)
  const codecs = ['prores4444', 'png_seq', 'h264_preview', 'hap_alpha'].filter((c) => ({ prores4444: / prores_ks /, png_seq: / png /, h264_preview: / (libx264|h264_videotoolbox|h264_mf) /, hap_alpha: / hap / })[c].test(enc));
  const frame = (w, h, a) => { const b = new Uint8Array(w * h * 4); for (let i = 0; i < b.length; i += 4) { b[i] = 255; b[i + 1] = 128; b[i + 3] = a; } return b; };
  const probe = (f, entries) => spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', entries, '-of', 'default=nw=1', f], { encoding: 'utf8' }).stdout;

  test('Alpha-Formate, aufgefüllt, mit Timecode, Cue-Liste, ZIP', async () => {
    const st = await (await post('/export/start', { project: project(), clips: true, tasks: [{ key: 'ALLE', label: 'Alle', codecs }, { key: 'E01_Haupttext', label: 'Haupttext', codecs: codecs.filter((c) => c !== 'h264_preview') }] })).json();
    assert.equal(st.frames, 10);
    assert.deepEqual(st.tasks, ['ALLE', 'E01_Haupttext']);
    for (const key of st.tasks) {
      assert.equal((await post(`/export/${st.id}/frame?task=${key}`, frame(33, 17, 255), 'application/octet-stream')).status, 200);
      assert.equal((await post(`/export/${st.id}/frame?task=${key}&repeat=4`, new Uint8Array(0), 'application/octet-stream')).status, 200);
      assert.equal((await post(`/export/${st.id}/frame?task=${key}`, frame(33, 17, 0), 'application/octet-stream')).status, 200);
      const r = await (await post(`/export/${st.id}/frame?task=${key}&repeat=4`, new Uint8Array(0), 'application/octet-stream')).json();
      assert.equal(r.received, 10);
      assert.equal((await post(`/export/${st.id}/frame?task=${key}`, new Uint8Array(0), 'application/octet-stream')).status, 400); // zu viele
      assert.equal((await post(`/export/${st.id}/task-end?task=${key}`, '')).status, 200);
    }
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64');
    assert.equal((await post(`/export/${st.id}/clip?name=Haupttext_001_Hallo`, new Uint8Array(png), 'application/octet-stream')).status, 200);
    const fin = await post(`/export/${st.id}/finish?zip=1`, '');
    const r = await fin.json();
    assert.equal(fin.status, 200, JSON.stringify(r));
    assert.match(r.folder, /Exporte[/\\]Test_Lied_\d{4}-\d\d-\d\d_\d{6}$/);
    const files = readdirSync(r.folder).sort();
    assert.ok(files.includes('Test_Lied_cues.csv') && files.includes('Test_Lied.lyricstudio.json') && files.includes('LIESMICH.txt') && files.includes('clips_png'));
    assert.match(readFileSync(join(r.folder, 'Test_Lied_cues.csv'), 'utf8'), /2;Marker;;01:00:00:03/);
    if (codecs.includes('prores4444')) {
      const f = join(r.folder, 'Test_Lied_ALLE_prores4444.mov');
      const p = probe(f, 'stream=width,height,pix_fmt,nb_frames:stream_tags=timecode');
      assert.match(p, /width=34/); assert.match(p, /height=18/); assert.match(p, /pix_fmt=yuva444p/); assert.match(p, /nb_frames=10/);
      assert.match(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format_tags=timecode:stream_tags=timecode', '-of', 'default=nw=1', f], { encoding: 'utf8' }).stdout, /01:00:00:00/);
      assert.ok(existsSync(join(r.folder, 'Test_Lied_E01_Haupttext_prores4444.mov')));
    }
    if (codecs.includes('png_seq')) {
      const d = join(r.folder, 'Test_Lied_ALLE_png_seq');
      const pngs = readdirSync(d);
      assert.equal(pngs.length, 10);
      assert.equal(pngs[0], 'frame_000000.png');
      assert.match(probe(join(d, 'frame_000009.png'), 'stream=width,height,pix_fmt'), /width=33\s+height=17\s+pix_fmt=rgba/);
    }
    if (codecs.includes('h264_preview')) {
      assert.match(probe(join(r.folder, 'Test_Lied_ALLE_h264_preview.mp4'), 'stream=width,height,pix_fmt'), /width=34\s+height=18\s+pix_fmt=yuv420p/);
      assert.ok(!files.includes('Test_Lied_E01_Haupttext_h264_preview.mp4'));
    }
    assert.equal(r.zip, r.folder.split(/[/\\]/).pop() + '.zip');
    assert.ok(existsSync(r.folder + '.zip'));
    const dl = await fetch(base + '/download?id=' + st.id);
    assert.equal(dl.status, 200);
    assert.match(dl.headers.get('content-disposition'), /attachment/);
  });

  test('falsche Bildgröße, Wiederholen ohne Bild, unvollständig verworfen', async () => {
    const st = await (await post('/export/start', { project: project({ name: 'Kaputt' }), tasks: [{ key: 'ALLE', codecs: [codecs[0]] }] })).json();
    assert.equal((await post(`/export/${st.id}/frame?task=ALLE&repeat=2`, new Uint8Array(0), 'application/octet-stream')).status, 400);
    assert.equal((await post(`/export/${st.id}/frame?task=ALLE`, new Uint8Array(10), 'application/octet-stream')).status, 400);
    assert.equal((await post(`/export/${st.id}/frame?task=NEIN`, frame(33, 17, 255), 'application/octet-stream')).status, 400);
    assert.equal((await post(`/export/${st.id}/frame?task=ALLE`, frame(33, 17, 255), 'application/octet-stream')).status, 200);
    await post(`/export/${st.id}/task-end?task=ALLE`, '');
    const fin = await post(`/export/${st.id}/finish`, '');
    assert.equal(fin.status, 500);
    const r = await fin.json();
    assert.match(r.errors[0], /unvollständig \(1\/10/);
    assert.deepEqual(r.files, []);
    assert.ok(!readdirSync(r.folder).some((f) => f.includes(codecs[0])));
  });

  test('Abbrechen räumt den Ordner weg', async () => {
    const st = await (await post('/export/start', { project: project({ name: 'Weg' }), tasks: [{ key: 'ALLE', codecs: [codecs[0]] }] })).json();
    await post(`/export/${st.id}/frame?task=ALLE`, frame(33, 17, 255), 'application/octet-stream');
    assert.equal((await post(`/export/${st.id}/cancel`, '')).status, 200);
    assert.ok(!existsSync(st.folder));
  });

  test('ohne Format nur mit Segmenten erlaubt', async () => {
    assert.equal((await post('/export/start', { project: project(), tasks: [] })).status, 400);
    assert.equal((await post('/export/start', { project: project(), tasks: [], clips: true })).status, 200);
  });
});

test('Lyrics-Editor und ESM-Kern werden mit passendem Inhaltstyp geladen', async () => {
  for (const [file, type] of [['lyrics.html', 'text/html'], ['lyrics-core.mjs', 'text/javascript']]) {
    const res = await fetch(new URL('/' + file, base));
    assert.equal(res.status, 200);
    assert.ok(res.headers.get('content-type').startsWith(type));
  }
});

test('Keine Projektänderung von einer fremden Webseite', async () => {
  const res = await fetch(base + '/save', { method: 'POST', headers: { Origin: 'https://example.org' },
    body: JSON.stringify({ name: 'Fremd', project: project() }) });
  assert.equal(res.status, 403);
  assert.ok(!existsSync(join(data, 'Projekte', 'Fremd.lyricstudio.json')));
});

test('Fertige Exporte bleiben auch bei verspätetem Abbruch erhalten', async () => {
  const st = await (await post('/export/start', { project: project(), tasks: [], clips: true })).json();
  const result = await post('/export/' + st.id + '/finish', '');
  assert.equal(result.status, 200);
  assert.equal((await post('/export/' + st.id + '/cancel', '')).status, 404);
  assert.ok(existsSync(join(st.folder, 'Test_Lied_cues.csv')));
});

test('Speichern und Autosave bewahren jeweils den letzten abweichenden Stand', async () => {
  for (const name of ['Probe', '_autosave_4197_projekt']) {
    const save = title => post('/save', { name, project: project({ name: title }) });
    const first = await (await save('Erste Fassung')).json();
    const previous = () => fetch(base + '/project?kind=sicherung&file=' + encodeURIComponent(first.file));
    assert.equal((await previous()).status, 404);
    assert.equal((await save('Zweite Fassung')).status, 200);
    assert.equal((await save('Zweite Fassung')).status, 200);
    const { items } = await (await fetch(base + '/projects')).json();
    assert.equal(items.filter(i => i.file === first.file && i.kind === 'sicherung').length, 1);
    assert.equal((await (await previous()).json()).name, 'Erste Fassung');
    assert.equal((await save('Dritte Fassung')).status, 200);
    assert.equal((await (await previous()).json()).name, 'Zweite Fassung');
    assert.equal(JSON.parse(readFileSync(first.path)).name, 'Dritte Fassung');
    // Simulierter Defekt der Hauptdatei darf die intakte Sicherung nicht verdrängen.
    writeFileSync(first.path, '{"layers":');
    assert.equal((await save('Vierte Fassung')).status, 400);
    assert.equal((await (await previous()).json()).name, 'Zweite Fassung');
    assert.equal(readFileSync(first.path,'utf8'), '{"layers":');
  }
});

test('Fehler beim Sichern lässt den letzten Stand und andere Projekte intakt', async () => {
  const name = 'Sicherungsfehler';
  const first = await (await post('/save', { name, project: project() })).json();
  mkdirSync(first.path + '.lz-prev');
  assert.equal((await post('/save', { name, project: project({ name: 'Änderung' }) })).status, 500);
  assert.deepEqual(JSON.parse(readFileSync(first.path)), project());
  assert.equal(readdirSync(join(data, 'Projekte')).some(f => f.endsWith('.tmp')), false);
  assert.equal((await post('/save', { name: 'Anderes', project: project() })).status, 200);
});

test('Gleichzeitige Schreibvorgänge hinterlassen zwei vollständige Projektstände', async () => {
  const name = 'Parallel';
  const saves = Array.from({ length: 10 }, (_, n) => post('/save', { name, project: project({ name: 'Stand ' + n }) }));
  const results = await Promise.all(saves);
  assert.ok(results.every(r => r.status === 200));
  const { path } = await results[0].json();
  const current = JSON.parse(readFileSync(path));
  const prior = JSON.parse(readFileSync(path + '.lz-prev'));
  assert.notEqual(current.name, prior.name);
  for (const p of [current, prior]) {
    assert.match(p.name, /^Stand [0-9]$/);
    assert.deepEqual(p, project({ name: p.name }));
  }
});

test('Prozessabbruch vor dem Ersetzen lässt das bisherige Projekt lesbar', async () => {
  const name = 'Abbruch';
  const first = await (await post('/save', { name, project: project() })).json();
  const other = mkdtempSync(join(tmpdir(), 'lz-interrupt-'));
  // Nur im Kindprozess den letzten Schritt unterbrechen. Echte Datei und echten
  // Server verwenden, ohne einen Testschalter in das Programm einzubauen.
  const source = `
    const {createServer} = require('./electron/server.cjs');
    const fs = require('node:fs/promises');
    const rename = fs.rename;
    fs.rename = async (from, to) => {
      if (to === process.env.TARGET) process.exit(91);
      return rename(from, to);
    };
    const server = createServer({ lyricsDir:process.env.ROOT, outDir:process.env.OUT });
    server.listen(0, '127.0.0.1', async () => {
      const project = JSON.parse(await fs.readFile(process.env.TARGET, 'utf8'));
      project.duration = 25;
      await fetch('http://127.0.0.1:' + server.address().port + '/api/lyrics/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({name:'Abbruch', project})
      });
      process.exit(92);
    });
  `;
  try {
    const child = spawnSync(process.execPath, ['-e', source], {
      env: { ...process.env, ROOT: data, TARGET: first.path, OUT: out, TMPDIR: other, TEMP: other, TMP: other },
      timeout: 15000, encoding: 'utf8',
    });
    assert.equal(child.status, 91, child.stderr);
    assert.deepEqual(JSON.parse(readFileSync(first.path)), project());
    const items = (await (await fetch(base + '/projects')).json()).items;
    assert.equal(items.filter(i => i.name === name).length, 2);
    assert.ok(!items.some(i => i.file.endsWith('.tmp')));
    assert.equal((await post('/save', { name, project: project({ duration: 7 }) })).status, 200);
    assert.deepEqual(JSON.parse(readFileSync(first.path + '.lz-prev')), project());
  } finally { rmSync(other, { recursive: true, force: true }); }
});
