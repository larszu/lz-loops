// A production release must have every supported platform and valid metadata.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
export function namesByPlatform(tag) {
  assert.match(tag, /^v\d+\.\d+\.\d+$/);
  const v = tag.slice(1);
  return {
    mac: { metadata: 'latest-mac.yml', packages: ['arm64','x64'].flatMap(a => [`LZ.Loops-${v}-${a}.dmg`,`LZ.Loops-${v}-${a}-mac.zip`]), updates: ['arm64','x64'].map(a => `LZ.Loops-${v}-${a}-mac.zip`), blockmaps: true },
    win: { metadata: 'latest.yml', packages: [`LZ.Loops.Setup.${v}.exe`], updates: [`LZ.Loops.Setup.${v}.exe`], blockmaps: true },
    linux: { metadata: 'latest-linux.yml', packages: [`LZ.Loops-${v}.AppImage`], updates: [`LZ.Loops-${v}.AppImage`], blockmaps: false },
  };
}
function nonempty(dir, file) {
  const st = statSync(join(dir, file)); assert.ok(st.isFile() && st.size > 0, `Missing/empty: ${file}`); return st.size;
}
async function sha512(p) {
  const h = createHash('sha512'); for await (const chunk of createReadStream(p)) h.update(chunk); return h.digest('base64');
}
export async function verifyPlatform(dir, platform, tag) {
  const production = namesByPlatform(tag);
  const arch = /^mac-(arm64|x64)$/.exec(platform)?.[1];
  const cfg = arch ? { ...production.mac, packages: production.mac.packages.filter(f => f.includes(`-${arch}.`) || f.includes(`-${arch}-mac.`)), updates: production.mac.updates.filter(f => f.includes(`-${arch}-mac.`)) } : production[platform];
  assert.ok(cfg, 'Unsupported platform');
  for (const p of cfg.packages) { nonempty(dir, p); if (cfg.blockmaps) nonempty(dir, `${p}.blockmap`); }
  nonempty(dir, cfg.metadata);
  const meta = require('js-yaml').load(readFileSync(join(dir, cfg.metadata),'utf8'));
  assert.equal(meta.version, tag.slice(1)); assert.ok(Array.isArray(meta.files) && meta.files.length > 0, 'No update files');
  const referenced = new Map();
  for (const file of meta.files) {
    assert.ok(cfg.packages.includes(file.url), `Unknown/unsafe update file: ${file.url}`);
    assert.ok(!referenced.has(file.url), `Duplicate update file: ${file.url}`);
    assert.equal(file.size, nonempty(dir,file.url), `Size mismatch: ${file.url}`);
    assert.equal(file.sha512, await sha512(join(dir,file.url)), `SHA512 mismatch: ${file.url}`);
    referenced.set(file.url, file);
  }
  for (const file of cfg.updates) assert.ok(referenced.has(file), `Update metadata lacks ${file}`);
  assert.ok(cfg.updates.includes(meta.path), 'Legacy update path is not a valid update file');
  assert.equal(meta.sha512, referenced.get(meta.path)?.sha512, 'Legacy update hash invalid');
}
export function verifyAssets(assets, sources, tag) {
  const expect = new Set(sources.map(s => s.name));
  for (const cfg of Object.values(namesByPlatform(tag))) {
    expect.add(cfg.metadata);
    for (const p of cfg.packages) { expect.add(p); if (cfg.blockmaps) expect.add(`${p}.blockmap`); }
  }
  const seen = new Set();
  for (const a of assets) {
    assert.ok(expect.has(a.name), `Unexpected/stale release asset: ${a.name}`);
    assert.ok(!seen.has(a.name) && Number.isSafeInteger(a.size) && a.size > 0, `Invalid asset: ${a.name}`);
    seen.add(a.name);
  }
  for (const p of expect) assert.ok(seen.has(p), `Missing release asset: ${p}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, input, arg, tag] = process.argv.slice(2);
  if (mode === '--platform') {
    const expected = tag || `v${JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version}`;
    await verifyPlatform(input,arg,expected);
  }
  else if (mode === '--assets') {
    const manifest = JSON.parse(readFileSync(new URL('./ffmpeg-builds.json',import.meta.url),'utf8'));
    verifyAssets(JSON.parse(readFileSync(input,'utf8')),manifest.sources.files,arg);
  } else throw Error('Usage: --platform DIR OS TAG | --assets FILE TAG');
  console.log('Release assets and update metadata verified');
}
