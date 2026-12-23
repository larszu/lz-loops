import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { namesByPlatform, verifyPlatform, verifyAssets } from '../scripts/verify-release.mjs';
const tag='v0.2.3';
const payload = Buffer.from('synthetic file bytes');
const hash = createHash('sha512').update(payload).digest('base64');
function fixture(dir, cfg) {
  for (const p of cfg.packages) { writeFileSync(join(dir,p),payload); if(cfg.blockmaps) writeFileSync(join(dir,p+'.blockmap'),payload); }
  const files=cfg.updates.map(url=>({url,size:payload.length,sha512:hash}));
  const meta={version:'0.2.3',files,path:files[0].url,sha512:hash};
  const save=()=>writeFileSync(join(dir,cfg.metadata),JSON.stringify(meta)); save(); return {meta,save};
}
test('each platform metadata binds exact version, files, sizes, SHA512 and both Mac architectures', async()=>{
  const dir=mkdtempSync(join(tmpdir(),'lz-release-test-'));
  try {
    for (const [platform,cfg] of Object.entries(namesByPlatform(tag))) { fixture(dir,cfg); await verifyPlatform(dir,platform,tag); }
    const cfg=namesByPlatform(tag).mac; const {meta,save}=fixture(dir,cfg);
    meta.files.splice(1,1); save(); await assert.rejects(verifyPlatform(dir,'mac',tag),/lacks .*x64/);
    const {meta:m2,save:s2}=fixture(dir,cfg); m2.files[0].sha512='wrong'; s2(); await assert.rejects(verifyPlatform(dir,'mac',tag),/SHA512 mismatch/);
    fixture(dir,cfg); unlinkSync(join(dir,cfg.packages[2])); await assert.rejects(verifyPlatform(dir,'mac',tag));
    const {meta:m3,save:s3}=fixture(dir,cfg); m3.files[0].url='../outside'; s3(); await assert.rejects(verifyPlatform(dir,'mac',tag),/unsafe/);
    const {meta:m4,save:s4}=fixture(dir,cfg); m4.version='0.2.2'; s4(); await assert.rejects(verifyPlatform(dir,'mac',tag));
  } finally { rmSync(dir,{recursive:true,force:true}); }
});
test('public release gate rejects partial or stale draft assets and requires exact LGPL source list',()=>{
  const sources=[{name:'ffmpeg-build.sh'},{name:'ffmpeg-sources.txt'},{name:'ffmpeg-9.0.2.tar.xz'}];
  const names=[...sources.map(s=>s.name)];
  for(const cfg of Object.values(namesByPlatform(tag))) { names.push(cfg.metadata,...cfg.packages); if(cfg.blockmaps) names.push(...cfg.packages.map(s=>s+'.blockmap')); }
  const assets=names.map(name=>({name,size:1})); verifyAssets(assets,sources,tag);
  assert.throws(()=>verifyAssets(assets.filter(a=>!a.name.includes('x64.dmg')),sources,tag),/Missing release asset/);
  assert.throws(()=>verifyAssets([...assets,{name:'x264.tar.gz',size:1}],sources,tag),/Unexpected/);
  assert.throws(()=>verifyAssets(assets.map(a=>a.name==='ffmpeg-build.sh'?{...a,size:0}:a),sources,tag),/Invalid asset/);
  assert.throws(()=>verifyAssets(assets.filter(a=>a.name!=='latest-mac.yml'),sources,tag),/Missing/);
});
