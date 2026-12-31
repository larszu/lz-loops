// Test the *packaged* Electron application, not the source tree. No publication.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, delimiter } from 'node:path';
import { spawnSync } from 'node:child_process';
import { application } from './update-record.mjs';
import { checkFlags, configureFlags } from './ffmpeg-fetch.mjs';
const require = createRequire(import.meta.url);
const { extractAll } = require('@electron/asar');
function which(name) {
  const executable = name + (process.platform === 'win32' ? '.exe' : '');
  for (const dir of (process.env.PATH || '').split(delimiter).filter(isAbsolute)) {
    const p = join(dir, executable);
    try { if (statSync(p).isFile()) return p; } catch {}
  }
  throw Error(`${name} muß für den Test separat installiert sein`);
}
const asar = application(process.argv[2] || 'release');
const resources = dirname(asar);
const bundled = join(resources, 'ffmpeg', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
assert.ok(existsSync(bundled), 'Packaged ffmpeg must exist');
assert.deepEqual(checkFlags(configureFlags([bundled, join(resources, 'ffmpeg', 'BUILD-INFO.txt')])), [], 'Packaged ffmpeg must be LGPL with HAP');
assert.ok(existsSync(join(resources, 'lz-mcp', 'electron', 'h264.cjs')), 'Packaged MCP requires H264 helper');
const tmp = mkdtempSync(join(tmpdir(), 'lz-loops-app-asar-'));
try {
  extractAll(asar, tmp);
  const test = spawnSync(process.execPath, ['scripts/check-h264-export.mjs', bundled, which('ffmpeg'), which('ffprobe')], {
    stdio: 'inherit', env: { ...process.env, LZ_LOOPS_TEST_APP_DIR: tmp, LZ_LOOPS_EXPECT_NO_GPU: process.platform === 'linux' ? '1' : '0' }, timeout: 180000, windowsHide: true,
  });
  assert.equal(test.status, 0, test.error?.message || 'Packaged export verification failed');
} finally { rmSync(tmp, {recursive:true,force:true}); }
