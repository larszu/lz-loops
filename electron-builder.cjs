// electron-builder-Konfiguration. Signiert wird automatisch, wenn CSC_LINK + CSC_KEY_PASSWORD
// gesetzt sind; sonst ad hoc (arm64-macOS startet völlig unsignierte Programme nicht).
// Das gepackte package.json darf nicht "type": "module" sagen – extraMetadata setzt commonjs.
const signed = Boolean(process.env.CSC_LINK);
// Intentionally NOT enabled by release.yml. This is an internal paid-preview candidate only.
const licenseMode = process.env.LZ_LOOPS_PAID_PREVIEW === '1' ? 'paid-preview' : 'legacy';
if (licenseMode==='paid-preview' && process.env.GITHUB_WORKFLOW==='release') throw Error('Interner Paid-Preview ist kein veröffentlichter Verkaufs-Bau.');
const { LZ_LOOPS_UPDATE_ORIGIN: origin, LZ_LOOPS_UPDATE_PUBLIC_KEY: key } = process.env;
let updateMetadata = {};
if (origin !== undefined || key !== undefined) {
  if (process.env.GITHUB_WORKFLOW === 'release') throw Error('Update-Testbau ist kein öffentlicher Release.');
  const lzUpdates = { origin, key, mode: licenseMode === 'paid-preview' ? 'protected' : 'public' };
  require('./electron/update-source.cjs').updateTrust(lzUpdates);
  updateMetadata = { lzUpdates };
}
const { existsSync } = require('node:fs');
const path = require('node:path');

// ffmpeg ist der LGPL-Bau aus scripts/ffmpeg-builds.json (scripts/ffmpeg-fetch.mjs), Lizenztexte
// aus scripts/notices.mjs. afterPack lehnt ein Paket ohne sie ab: electron-builder würde einen
// fehlenden Ordner still überspringen. macOS: je Architektur ein eigenes DMG (${arch}).
const FFMPEG = { mac: 'vendor/ffmpeg/darwin-${arch}', win: 'vendor/ffmpeg/win32-x64', linux: 'vendor/ffmpeg/linux-x64' };
const resources = (os) => [
  { from: FFMPEG[os], to: 'ffmpeg', filter: ['ffmpeg', 'ffmpeg.exe', 'BUILD-INFO.txt'] },
  { from: 'vendor/legal', to: 'legal' },
  ...(os==='mac' && existsSync('vendor/bin/lz-deck-out') ? [{from:'vendor/bin/lz-deck-out',to:'bin/lz-deck-out'},{from:'licenses/decklink-sdk-headers.txt',to:'legal/decklink-sdk-headers.txt'}] : []),
];

function afterPack(ctx) {
  const res = ctx.electronPlatformName === 'darwin' ? path.join(ctx.appOutDir, `${ctx.packager.appInfo.productFilename}.app`, 'Contents', 'Resources') : path.join(ctx.appOutDir, 'resources');
  // Unabhängig vom Electron-Prozess per Node/stdio startbar, auch ohne geöffnetes Studio.
  const { cpSync, writeFileSync, mkdirSync } = require('node:fs');
  const mcp = path.join(res, 'lz-mcp');
  mkdirSync(mcp, {recursive:true});
  writeFileSync(path.join(mcp, 'package.json'), JSON.stringify({type:'module',lzLicenseMode:licenseMode}));
  for (const f of ['mcp/server.mjs','electron/lyrics.cjs','electron/h264.cjs','electron/license-policy.cjs','electron/speech.cjs','electron/images.cjs',
      'web/package.json','web/lizenz-app.js','web/lizenz','web/song.mjs','web/timing.mjs','web/lyrics-core.mjs','web/state.js','web/looks.js','web/displaycam.js',
      'node_modules/@modelcontextprotocol/core','node_modules/@modelcontextprotocol/server','node_modules/zod']) {
    cpSync(path.join(__dirname,f),path.join(mcp,f),{recursive:true});
  }
  const exe = ctx.electronPlatformName === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  for (const f of [path.join('ffmpeg', exe), path.join('legal', 'LICENSE.txt'), path.join('legal', 'THIRD_PARTY_NOTICES.txt'), path.join('legal', 'LICENSES.chromium.html'), path.join('legal', 'LICENSE.electron.txt'), path.join('legal', 'ffmpeg', 'LGPL-3.0.txt'), path.join('legal', 'ffmpeg', 'GPL-3.0.txt'), path.join('legal', 'ffmpeg', 'SOURCE.txt')]) {
    if (!existsSync(path.join(res, f))) throw new Error(`${f} fehlt im Paket – zuerst node scripts/ffmpeg-fetch.mjs <ziel> und node scripts/notices.mjs`);
  }
  if (ctx.electronPlatformName === 'darwin') {
    // ffmpeg muss zur Architektur des DMG passen (je Architektur ein Paket, kein Universal-ffmpeg)
    const want = { 1: 'x86_64', 3: 'arm64' }[ctx.arch];
    const archs = require('node:child_process').execFileSync('lipo', ['-archs', path.join(res, 'ffmpeg', 'ffmpeg')], { encoding: 'utf8' }).trim();
    if (want && !archs.split(/\s+/).includes(want)) throw new Error(`ffmpeg im ${want}-Paket ist ${archs}`);
  }
}

const basis = {
  appId: 'de.zumpelars.lzloops',
  productName: 'LZ Loops',
  copyright: `Copyright © ${new Date().getFullYear()} Lars Zumpe`,
  directories: { output: 'release', buildResources: 'build' },
  files: ['electron/**/*', 'web/**/*', 'package.json'],
  extraMetadata: { type: 'commonjs', main: 'electron/main.cjs', lzLicenseMode: licenseMode, ...updateMetadata },
  npmRebuild: false,
  afterPack,
  mac: {
    icon: 'build/icon.icns',
    artifactName: 'LZ.Loops-${version}-${arch}-mac.${ext}',
    extraResources: resources('mac'),
    extendInfo: { NSMicrophoneUsageDescription: 'LZ Loops verwendet das gewählte Mikrofon für lokale Live-Untertitel.' },
    category: 'public.app-category.video',
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }, { target: 'zip', arch: ['arm64', 'x64'] }],
    identity: signed ? undefined : '-',
    hardenedRuntime: signed,
    gatekeeperAssess: false,
  },
  // Architektur immer im Namen, auch für Intel (Standard ließe sie bei x64 weg)
  dmg: { artifactName: 'LZ.Loops-${version}-${arch}.${ext}' },
  win: { icon: 'build/icon.ico', target: [{ target: 'nsis', arch: ['x64'] }], extraResources: resources('win') },
  // Lizenzfenster des Windows-Installers: gemeinsamer EULA-ENTWURF (Fassung 0.2 aus lz-lizenz, nicht final),
  // UTF-8 mit BOM, damit NSIS die Umlaute richtig zeigt. macOS-DMG und AppImage haben kein Lizenzfenster.
  // Ohne Adminrechte für den angemeldeten Nutzer (%LOCALAPPDATA%\Programs), Verknüpfungen auf dem
  // Desktop und im Startmenü; die Deinstallation entfernt beides.
  nsis: { artifactName: 'LZ.Loops.Setup.${version}.${ext}', license: 'build/LICENSE-ENTWURF.txt', oneClick: false, allowToChangeInstallationDirectory: true, perMachine: false,
    createDesktopShortcut: 'always', createStartMenuShortcut: true, shortcutName: 'LZ Loops', runAfterFinish: true },
  linux: { artifactName: 'LZ.Loops-${version}.${ext}', icon: 'build/icon.png', extraResources: resources('linux'), target: [{ target: 'AppImage' }], category: 'AudioVideo', maintainer: 'Lars Zumpe' },
  publish: [{ provider: 'github', owner: 'larszu', repo: 'lz-loops', releaseType: 'release' }],
};

// Signierung: nur mit gesetzten Secrets (siehe scripts/signierung.cjs), sonst wie bisher ad hoc.
const { anwenden } = require('./scripts/signierung.cjs');
module.exports = anwenden(basis, { entitlements: 'build/entitlements.mac.plist' });
