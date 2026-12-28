// Sammelt die Lizenztexte von allem, was die App mitliefert, in vendor/legal/
// (electron-builder legt den Ordner als <resources>/legal ins Paket):
//   LICENSE.txt                 eigene Lizenz
//   THIRD_PARTY_NOTICES.txt     Simplex-Rauschen (MIT), Public Sans, Poppins (OFL), DejaVu Sans,
//                               DeckLink-SDK-Header (nur macOS) und alle npm-Pakete aus "dependencies"
//                               samt Unterabhängigkeiten (Lizenztext aus node_modules)
//   LICENSE.electron.txt, LICENSES.chromium.html  aus node_modules/electron/dist
//   ffmpeg/                     LGPL- und weitere Texte des mitgelieferten ffmpeg + Quelltextangebot
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'vendor', 'legal');

const NOISE = `webgl-noise (4D simplex noise in web/looks.js)
https://github.com/stegu/webgl-noise

Copyright (C) 2011 Ashima Arts. Copyright (C) 2011-2022 Stefan Gustavson.

MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** npm-Pakete, die im Paket landen: "dependencies" aus package.json, rekursiv aufgelöst wie Node. */
export function productionPackages(root = ROOT) {
  const seen = new Map();
  const visit = (name, fromDir) => {
    for (let dir = fromDir; ; dir = dirname(dir)) {
      const pkgDir = join(dir, 'node_modules', name);
      if (existsSync(join(pkgDir, 'package.json'))) {
        if (seen.has(pkgDir)) return;
        const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
        const licenseFile = readdirSync(pkgDir).find((f) => /^(licen[cs]e|copying)(\.|$)/i.test(f));
        seen.set(pkgDir, { name: pkg.name, version: pkg.version, license: pkg.license ?? '(keine Angabe)', dir: pkgDir, licenseFile: licenseFile && join(pkgDir, licenseFile) });
        for (const dep of Object.keys(pkg.dependencies ?? {})) visit(dep, pkgDir);
        return;
      }
      if (dir === root || dirname(dir) === dir) throw new Error(`${name} fehlt in node_modules (npm ci)`);
    }
  };
  const own = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  for (const dep of Object.keys(own.dependencies ?? {})) visit(dep, root);
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Copyleft-Lizenzen im Paket brauchen eine Klärung, bevor sie ausgeliefert werden. */
export function licenseProblems(packages) {
  return packages.filter((p) => /GPL|SSPL|EUPL|CC-BY-SA/i.test(p.license) || !p.licenseFile)
    .map((p) => `${p.name}@${p.version}: ${p.licenseFile ? p.license : 'kein Lizenztext'}`);
}

export function build() {
  const packages = productionPackages();
  const problems = licenseProblems(packages);
  if (problems.length) throw new Error(`npm-Abhängigkeiten klären: ${problems.join('; ')}`);
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const parts = [
    `Third-party notices for LZ Loops\n${'='.repeat(32)}\n\nffmpeg: folder ffmpeg/ (LGPL-3.0-or-later, no GPL parts; source offer in ffmpeg/SOURCE.txt).`,
    NOISE,
    `Worship Lyrics (web/scroll-lyrics.mjs)\nhttps://github.com/JoshNassar94/propresenter-lyrics\n\n${readFileSync(join(ROOT, 'licenses', 'propresenter-lyrics.txt'), 'utf8').trim()}`,
    `Public Sans (web/fonts/)\nhttps://github.com/uswds/public-sans\n\n${readFileSync(join(ROOT, 'web', 'fonts', 'OFL.txt'), 'utf8').trim()}`,
    `Poppins Bold (web/fonts/Poppins-Bold.ttf)\nhttps://github.com/itfoundry/Poppins\n\n${readFileSync(join(ROOT, 'web', 'fonts', 'Poppins-OFL.txt'), 'utf8').trim()}`,
    `DejaVu Sans Bold (web/fonts/DejaVuSans-Bold.ttf)\nhttps://dejavu-fonts.github.io/\n\n${readFileSync(join(ROOT, 'web', 'fonts', 'DejaVu-LICENSE.txt'), 'utf8').trim()}`,
    `Blackmagic DeckLink SDK include files (macOS only, compiled into bin/lz-deck-out)\n\n${readFileSync(join(ROOT, 'licenses', 'decklink-sdk-headers.txt'), 'utf8').trim()}`,
    ...packages.map((p) => `${p.name} ${p.version} (npm, ${p.license})\n\n${readFileSync(p.licenseFile, 'utf8').trim()}`),
  ];
  writeFileSync(join(OUT, 'THIRD_PARTY_NOTICES.txt'), `${parts.join(`\n\n${'-'.repeat(78)}\n`)}\n`);
  cpSync(join(ROOT, 'LICENSE'), join(OUT, 'LICENSE.txt'));
  // Electron lädt seine Binärdateien beim ersten require() nach; die Lizenztexte liegen daneben.
  // (electron-builder 26.18 löscht sie vor afterExtract, deshalb hier und nicht dort.)
  const dist = dirname(createRequire(import.meta.url)('electron'));
  const distDir = dist.includes('Electron.app') ? dist.slice(0, dist.indexOf('Electron.app')) : dist;
  for (const [from, to] of [['LICENSE', 'LICENSE.electron.txt'], ['LICENSES.chromium.html', 'LICENSES.chromium.html']]) {
    if (!existsSync(join(distDir, from))) throw new Error(`${from} fehlt in ${distDir}`);
    cpSync(join(distDir, from), join(OUT, to));
  }
  cpSync(join(ROOT, 'licenses', 'ffmpeg'), join(OUT, 'ffmpeg'), { recursive: true });
  const manifest = JSON.parse(readFileSync(join(ROOT, 'scripts', 'ffmpeg-builds.json'), 'utf8'));
  const t = Object.values(manifest.targets)[0];
  writeFileSync(join(OUT, 'ffmpeg', 'SOURCE.txt'), `ffmpeg in LZ Loops: FFmpeg ${t.version}, ${t.provider}.
Licence: GNU Lesser General Public License version 3 or later (LGPL-3.0.txt, which adds
permissions to GPL-3.0.txt). Built without --enable-gpl and without --enable-nonfree; no x264/x265.
ffmpeg runs as a separate program; LZ Loops does not link it. You may replace it with your own
build of the same sources (resources/ffmpeg/ in the installed app).
Further licences in this folder: libsrt (MPL-2.0), mbedTLS (Apache-2.0), snappy (BSD-3-Clause),
NVIDIA and AMD encoder headers (MIT, Windows/Linux only), zlib.

Corresponding source: every LZ Loops release carries the exact source archives and the build
script next to the installers. The same files are at ${t.page}
Build script: ${t.buildScript}

${manifest.sources.files.map((s) => `- ${s.name} (${s.for}) sha256 ${s.sha256}`).join('\n')}
`);
  console.log(`Lizenztexte → ${OUT}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) build();
