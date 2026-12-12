import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, statSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const { createServer, uniquePath, fpsArg, safeName, CODECS } = require('../electron/server.cjs');

test('nie überschreiben', () => {
  const d = mkdtempSync(join(tmpdir(), 'lzl-'));
  const a = uniquePath(d, 'loop', '.mov');
  writeFileSync(a, '');
  assert.match(a, /loop_001\.mov$/);
  assert.match(uniquePath(d, 'loop', '.mov'), /loop_002\.mov$/);
  rmSync(d, { recursive: true });
});

test('Bildrate', () => {
  assert.equal(fpsArg(29.97), '30000/1001');
  assert.equal(fpsArg(23.976), '24000/1001');
  assert.equal(fpsArg(25), '25');
});

test('Dateiname', () => {
  assert.equal(safeName('Großer Gott / Advent'), 'Großer_Gott__Advent');
  assert.equal(safeName('../..'), 'loop');
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

describe('Export', { skip: !hasFfmpeg && 'ffmpeg fehlt' }, () => {
  let srv, base, out;
  before(async () => {
    out = mkdtempSync(join(tmpdir(), 'lzl-out-'));
    srv = createServer({ outDir: out });
    await new Promise((resolve, reject) => srv.once('error', reject).listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${srv.address().port}`;
  });
  after(() => { srv.close(); rmSync(out, { recursive: true, force: true }); });

  const post = async (p, body, raw = false) => {
    const r = await fetch(base + p, { method: 'POST', body: raw ? body : JSON.stringify(body) });
    return [r.status, await r.json()];
  };
  const W = 64, H = 36;
  async function exportCodecs(codecs, n = 5) {
    const [st, job] = await post('/api/export/start', { name: 'Test', width: W, height: H, fps: 25, frames: n, codecs });
    assert.equal(st, 200, JSON.stringify(job));
    for (let i = 0; i < n; i++) {
      const [s] = await post(`/api/export/${job.id}/frame`, Buffer.alloc(W * H * 4, i * 40), true);
      assert.equal(s, 200);
    }
    const [s, res] = await post(`/api/export/${job.id}/finish`, {});
    assert.equal(s, 200, JSON.stringify(res));
    assert.equal(res.files.length, codecs.length);
    for (const f of res.files) assert.ok(statSync(f).size > 0, f);
  }

  test('H.264', () => exportCodecs(['h264']));

  test('alle Formate, die dieses ffmpeg kann', async () => {
    const r = await (await fetch(base + '/api/diag')).json();
    const codecs = Object.entries(r.codecs).filter(([, c]) => c.available).map(([k]) => k);
    assert.ok(codecs.includes('prores'));
    await exportCodecs(codecs);
  });

  test('falsche Bildgröße', async () => {
    const [, job] = await post('/api/export/start', { name: 'x', width: W, height: H, fps: 25, frames: 2, codecs: ['h264'] });
    const [s] = await post(`/api/export/${job.id}/frame`, Buffer.alloc(10), true);
    assert.equal(s, 400);
    await post(`/api/export/${job.id}/cancel`, {});
  });

  test('unvollständiger Export wird verworfen', async () => {
    const [, job] = await post('/api/export/start', { name: 'kurz', width: W, height: H, fps: 25, frames: 3, codecs: ['h264'] });
    await post(`/api/export/${job.id}/frame`, Buffer.alloc(W * H * 4), true);
    const [s] = await post(`/api/export/${job.id}/finish`, {});
    assert.equal(s, 500);
    assert.ok(!readdirSync(out).some((f) => f.startsWith('kurz')));
  });

  test('ungerade Größe abgelehnt', async () => {
    const [s, e] = await post('/api/export/start', { name: 'x', width: 65, height: 36, fps: 25, frames: 2, codecs: ['h264'] });
    assert.equal(s, 400);
    assert.match(e.error, /teilbar/);
  });

  test('kein Zugriff außerhalb von web/', async () => {
    const r = await fetch(base + '/..%2f..%2fpackage.json');
    assert.notEqual(r.status, 200);
  });
});
