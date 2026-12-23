// Real packaged-encoder regression probe. Arguments: bundled LGPL ffmpeg, separately
// installed ffmpeg, ffprobe; no codec is silently skipped. All input is synthetic.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const appDir = process.env.LZ_LOOPS_TEST_APP_DIR;
const { createServer } = require(appDir ? join(appDir, 'electron', 'server.cjs') : '../electron/server.cjs');
const { encodersFor, pickH264 } = require(appDir ? join(appDir, 'electron', 'h264.cjs') : '../electron/h264.cjs');
assert.equal(process.argv.length, 5, 'Usage: node scripts/check-h264-export.mjs BUNDLED SYSTEM FFPROBE');
const [bundled, system, ffprobe] = process.argv.slice(2).map(p => resolve(p));
const work = mkdtempSync(join(tmpdir(), 'lz-h264-regression-'));
const h264WithoutFallback = pickH264(bundled, encodersFor(bundled));
if (process.env.LZ_LOOPS_EXPECT_NO_GPU === '1') assert.equal(h264WithoutFallback, null, 'Der Linux-Test muss einen Rechner ohne lauffähigen Hardwareencoder abbilden');
async function usingServer(fallback, fn) {
  const srv = createServer({ ffmpeg: bundled, h264FallbackPaths: fallback, outDir: join(work, 'loops'), lyricsDir: join(work, 'lyrics') });
  await new Promise((ok, fail) => srv.once('error', fail).listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try { return await fn(base); } finally { await new Promise(ok => srv.close(ok)); }
}
async function post(base, api, body, raw = false, expect = 200) {
  const r = await fetch(base + api, { method: 'POST', body: raw ? body : JSON.stringify(body), headers: { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' } });
  const result = await r.json(); assert.equal(r.status, expect, JSON.stringify(result)); return result;
}
function verify(file, codec, width, height, frames) {
  const p = spawnSync(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,nb_frames', '-of', 'json', file], { encoding: 'utf8' });
  assert.equal(p.status, 0, p.stderr);
  const st = JSON.parse(p.stdout).streams[0];
  assert.equal(st.codec_name, codec); assert.equal(st.width, width); assert.equal(st.height, height); assert.equal(Number(st.nb_frames), frames);
  const playback = spawnSync(bundled, ['-v', 'error', '-i', file, '-map', '0:v:0', '-f', 'null', '-'], { encoding: 'utf8' });
  assert.equal(playback.status, 0, playback.stderr);
}
try {
  await usingServer([], async base => {
    const d = await (await fetch(base + '/api/diag')).json();
    assert.equal(d.codecs.h264.available, Boolean(h264WithoutFallback));
    assert.equal(d.codecs.h264.external, false);
    if (!h264WithoutFallback) {
      assert.match(d.codecs.h264.hint, /installieren/);
      assert.match((await post(base, '/api/export/start', { name: 'no', width: 256, height: 144, fps: 25, frames: 2, codecs: ['h264'] }, false, 400)).error, /installieren/);
    }
  });
  await usingServer([system], async base => {
    const d = await (await fetch(base + '/api/diag')).json();
    assert.equal(d.codecs.h264.available, true, 'A real H.264 encoder must be runnable');
    assert.equal(d.codecs.h264.external, !h264WithoutFallback);
    for (const codec of ['prores', 'hap', 'hap_q', 'dxv']) assert.equal(d.codecs[codec].available, true, codec);
    const job = await post(base, '/api/export/start', { name: 'real', width: 256, height: 144, fps: 25, frames: 3, codecs: ['h264','prores','hap','hap_q','dxv'] });
    for (let n=0; n<3; n++) await post(base, `/api/export/${job.id}/frame`, Buffer.alloc(256*144*4, n*40), true);
    const fin = await post(base, `/api/export/${job.id}/finish`, {});
    for (const [i, codec] of ['h264','prores','hap','hap','dxv'].entries()) verify(fin.files[i], codec, 256, 144, 3);
    const l = await (await fetch(base + '/api/lyrics/diag')).json();
    assert.equal(l.codecs.h264_preview.available, true);
    assert.equal(l.codecs.h264_preview.external, !h264WithoutFallback);
    const wav = spawnSync(system, ['-v','error','-f','lavfi','-i','sine=frequency=440:duration=0.12','-f','wav','-'], {maxBuffer: 1024*1024});
    assert.equal(wav.status, 0);
    const audio = await post(base, '/api/lyrics/media?name=Synthetic.wav', wav.stdout, true);
    const lyr = await post(base, '/api/lyrics/export/start', { audioId: audio.id, project: { name: 'Synthetic', width: 255, height: 143, fps: 25, duration: 0.12, layers: [] }, tasks: [{key:'ALL', codecs:['h264_preview','prores4444','hap_alpha','png_seq']}] });
    for (let n=0; n<3; n++) await post(base, `/api/lyrics/export/${lyr.id}/frame?task=ALL`, Buffer.alloc(255*143*4, n*40), true);
    await post(base, `/api/lyrics/export/${lyr.id}/task-end?task=ALL`, {});
    const f = await post(base, `/api/lyrics/export/${lyr.id}/finish`, {});
    const preview = join(f.folder,'Synthetic_ALL_h264_preview.mp4');
    verify(preview, 'h264', 256, 144, 3);
    const a = spawnSync(ffprobe, ['-v','error','-select_streams','a:0','-show_entries','stream=codec_name','-of','default=nw=1',preview], {encoding:'utf8'});
    assert.equal(a.status, 0, a.stderr); assert.match(a.stdout, /codec_name=aac/);
    verify(join(f.folder,'Synthetic_ALL_prores4444.mov'), 'prores', 256, 144, 3);
    verify(join(f.folder,'Synthetic_ALL_hap_alpha.mov'), 'hap', 256, 144, 3);
    assert.equal(readdirSync(join(f.folder,'Synthetic_ALL_png_seq')).length,3);
    console.log(`H.264: ${d.codecs.h264.encoder} (${d.codecs.h264.external ? 'lokal installiert' : 'mitgeliefert'}); beide APIs, MP4-Decode, ProRes/HAP/DXV/PNG geprüft`);
  });
} finally { rmSync(work, {recursive:true,force:true}); }
