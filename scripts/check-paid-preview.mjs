// CI-only actual packed paid-preview app. Never publish/upload this candidate.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const require=createRequire(import.meta.url);
const {extractAll}=require('@electron/asar');
const resources=resolve(process.argv[2]||'release/linux-unpacked/resources');
const unpack=mkdtempSync(join(tmpdir(),'lz-paid-bundle-'));
try {
  const asar=join(resources,'app.asar');assert.ok(existsSync(asar));extractAll(asar,unpack);
  assert.equal(JSON.parse(readFileSync(join(unpack,'package.json'),'utf8')).lzLicenseMode,'paid-preview');
  assert.equal(JSON.parse(readFileSync(join(resources,'lz-mcp','package.json'),'utf8')).lzLicenseMode,'paid-preview');
  const env={...process.env,LZ_LOOPS_TEST_APP_DIR:unpack,LZ_LOOPS_EXPECT_PAID_PREVIEW:'1',LZ_LOOPS_TEST_FFMPEG:join(resources,'ffmpeg','ffmpeg'),LZ_LOOPS_TEST_FFPROBE:'ffprobe',LZ_LOOPS_TEST_MCP_DIR:join(resources,'lz-mcp')};
  for(const args of [['--test','tests/paid-license.test.mjs'],['tests/paid-browser.mjs']]) {
    const r=spawnSync(process.execPath,args,{env,stdio:'inherit',timeout:180000});assert.equal(r.status,0,r.error?.message);
  }
} finally {rmSync(unpack,{recursive:true,force:true});}
