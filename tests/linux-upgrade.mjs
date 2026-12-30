// Only use trusted local test builds. AppImages are executable programs.
// Extract to different directories so the test works without FUSE.
import assert from 'node:assert/strict';
import { _electron } from 'playwright';
import { mkdtempSync, rmSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
const [oldImage, newImage] = process.argv.slice(2);
assert.ok(process.platform === 'linux' && oldImage && newImage, 'node tests/linux-upgrade.mjs OLD.AppImage NEW.AppImage');
const root = mkdtempSync(join(tmpdir(), 'lz-linux-upgrade-'));
const profile = join(root, 'profile');
const env = { ...process.env, HOME: root, XDG_CONFIG_HOME: join(root,'config'),
  XDG_DATA_HOME: join(root,'data'), XDG_CACHE_HOME: join(root,'cache') };
const project = { name: 'Testprobe', width: 1280, height: 720, fps: 25, duration: 10,
  layers: [{ id: 'a', name: 'Probe', type: 'text', visible: true, export: true, opacity: 100,
    style: {}, clips: [{ id: 'c1', start: 0, end: 5, text: 'Zeile eins' }] }] };
let studio;

async function launch(image, folder, write) {
  const cwd = join(root, folder);
  mkdirSync(cwd);
  execFileSync(resolve(image), ['--appimage-extract'], { cwd, env, stdio: 'ignore' });
  const dir = join(cwd,'squashfs-root');
  for (const file of ['ffmpeg/ffmpeg','ffmpeg/BUILD-INFO.txt','legal/LICENSE.txt','legal/THIRD_PARTY_NOTICES.txt',
    'legal/LICENSES.chromium.html','legal/LICENSE.electron.txt','legal/ffmpeg/LGPL-3.0.txt','legal/ffmpeg/SOURCE.txt']) {
    assert.ok(statSync(join(dir,'resources',file)).size > 0, file);
  }
  const app = await _electron.launch({ executablePath: join(dir, 'lz-loops'), env,
    args: ['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--user-data-dir=' + profile] });
  try {
    const page = await app.firstWindow();
    const [userData, docs, version] = await app.evaluate(({ app }) =>
      [app.getPath('userData'), app.getPath('documents'), app.getVersion()]);
    assert.equal(userData, profile);
    assert.ok(docs === root || docs.startsWith(root + '/'), 'Unexpected document directory ' + docs);
    await page.waitForFunction(() => document.getElementById('name')?.value);
    const origin = new URL(page.url()).origin;
    if (write) {
      studio = origin;
      await page.fill('#name', 'Entwurf 24');
      await page.click('#design-sichern');
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('lz-loops-state'))?.name === 'Entwurf 24');
      const saved = await page.request.post(origin + '/api/lyrics/save', { data: { name: project.name, project } });
      assert.equal(saved.status(), 200);
    } else {
      assert.equal(origin, studio);
      assert.equal(await page.inputValue('#name'), 'Entwurf 24');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('lz-loops-designs'))[0].name), 'Entwurf 24');
      const loaded = await page.request.get(origin + '/api/lyrics/project?kind=projekt&file=Testprobe.lyricstudio.json');
      assert.deepEqual(await loaded.json(), project);
    }
    return version;
  } finally { await app.close(); }
}

try {
  mkdirSync(env.XDG_CONFIG_HOME);
  mkdirSync(join(root, 'Documents'));
  writeFileSync(join(env.XDG_CONFIG_HOME, 'user-dirs.dirs'), 'XDG_DOCUMENTS_DIR="$HOME/Documents"\n');
  const first = await launch(oldImage, 'before', true);
  const second = await launch(newImage, 'after', false);
  assert.ok(first.localeCompare(second, 'en', { numeric: true }) < 0);
  assert.equal(await launch(oldImage, 'rollback', false), first);
  console.log('Linux AppImage ' + first + ' → ' + second + ' → ' + first + ' · Entwurf, Design, Lyrics und Paketinhalt geprüft');
} finally { rmSync(root, { recursive: true, force: true }); }
