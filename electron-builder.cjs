// electron-builder-Konfiguration. Signiert wird automatisch, wenn CSC_LINK + CSC_KEY_PASSWORD
// gesetzt sind; sonst ad hoc (arm64-macOS startet völlig unsignierte Programme nicht).
// Das gepackte package.json darf nicht "type": "module" sagen – extraMetadata setzt commonjs.
const signed = Boolean(process.env.CSC_LINK);
const { existsSync } = require('node:fs');
const path = require('node:path');

// ffmpeg ist der GPLv3-Bau aus scripts/ffmpeg-builds.json (scripts/ffmpeg-fetch.mjs), Lizenztexte
// aus scripts/notices.mjs. afterPack lehnt ein Paket ohne sie ab: electron-builder würde einen
// fehlenden Ordner still überspringen.
const FFMPEG = { mac: 'vendor/ffmpeg/darwin-arm64', win: 'vendor/ffmpeg/win32-x64', linux: 'vendor/ffmpeg/linux-x64' };
const resources = (os) => [
  { from: FFMPEG[os], to: 'ffmpeg', filter: ['ffmpeg', 'ffmpeg.exe', 'BUILD-INFO.txt'] },
  { from: 'vendor/legal', to: 'legal' },
];

function afterPack(ctx) {
  const res = ctx.electronPlatformName === 'darwin' ? path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`, 'Contents', 'Resources') : path.join(ctx.appOutDir, 'resources');
  const exe = ctx.electronPlatformName === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  for (const f of [path.join('ffmpeg', exe), path.join('legal', 'LICENSE.txt'), path.join('legal', 'THIRD-PARTY-NOTICES.txt'), path.join('legal', 'LICENSES.chromium.html'), path.join('legal', 'LICENSE.electron.txt'), path.join('legal', 'ffmpeg', 'GPL-3.0.txt'), path.join('legal', 'ffmpeg', 'SOURCE.txt')]) {
    if (!existsSync(path.join(res, f))) throw new Error(`${f} fehlt im Paket – zuerst node scripts/ffmpeg-fetch.mjs <ziel> und node scripts/notices.mjs`);
  }
}

module.exports = {
  appId: 'de.zumpelars.lzloops',
  productName: 'LZ Loops',
  copyright: `Copyright © ${new Date().getFullYear()} Lars Zumpe`,
  directories: { output: 'release', buildResources: 'build' },
  files: ['electron/**/*', 'web/**/*', 'vorlagen/**/*', 'package.json'],
  extraMetadata: { type: 'commonjs', main: 'electron/main.cjs' },
  npmRebuild: false,
  afterPack,
  mac: {
    extraResources: resources('mac'),
    extendInfo: { NSMicrophoneUsageDescription: 'LZ Loops verwendet das gewählte Mikrofon für lokale Live-Untertitel.' },
    category: 'public.app-category.video',
    target: [{ target: 'dmg', arch: ['arm64'] }, { target: 'zip', arch: ['arm64'] }],
    identity: signed ? undefined : '-',
    hardenedRuntime: signed,
    gatekeeperAssess: false,
  },
  win: { target: [{ target: 'nsis', arch: ['x64'] }], extraResources: resources('win') },
  nsis: { license: 'vendor/legal/LICENSE.txt', oneClick: false, allowToChangeInstallationDirectory: true, perMachine: false },
  linux: { extraResources: resources('linux'), target: [{ target: 'AppImage' }], category: 'AudioVideo', maintainer: 'Lars Zumpe' },
  publish: [{ provider: 'github', owner: 'larszu', repo: 'lz-loops', releaseType: 'release' }],
};
