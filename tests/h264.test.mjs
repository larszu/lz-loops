import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { encodeArgs, pickH264, CANDIDATES } = createRequire(import.meta.url)('../electron/h264.cjs');

test('H.264: libx264 behält CRF, System-Encoder bekommen eine Bitrate', () => {
  assert.deepEqual(encodeArgs('libx264', { width: 1920, height: 1080, fps: 25 }).slice(0, 6), ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14']);
  const vt = encodeArgs('h264_videotoolbox', { width: 1920, height: 1080, fps: 25 });
  assert.equal(vt[vt.indexOf('-b:v') + 1], '15552k');
  assert.ok(vt.includes('-allow_sw'));
  const mf = encodeArgs('h264_mf', { width: 1920, height: 1080, fps: 25, preview: true });
  assert.equal(mf[mf.indexOf('-b:v') + 1], '5184k');
  assert.ok(!mf.includes('-profile:v'));
  assert.equal(encodeArgs('h264_nvenc', { width: 34, height: 18, fps: 25 })[3], '500k');
});

test('H.264: ohne passenden Encoder null, Reihenfolge libx264 zuerst', () => {
  assert.equal(CANDIDATES[0], 'libx264');
  assert.equal(pickH264('/gibt/es/nicht/ffmpeg', new Set(['h264_nvenc'])), null);
  assert.equal(pickH264('/gibt/es/nicht/ffmpeg2', new Set(['hap'])), null);
});
