// Run on the native build host after the installer and its metadata were verified.
// Only the small JSON record crosses CI jobs. No installer or key is uploaded.
import { createHash } from 'node:crypto';
import { appendFileSync, createReadStream, readFileSync, readdirSync } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import manifest from '../electron/update-manifest.cjs';

export const builds = ['darwin-arm64','darwin-x64','linux-x64','win32-x64'];

function findAsars(dir, depth = 0) {
  if (depth > 8) return [];
  return readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const p = join(dir, entry.name);
    if (entry.isFile() && entry.name === 'app.asar') return [p];
    if (entry.isDirectory()) return findAsars(p, depth+1);
    return [];
  });
}
export function application(dir) {
  const [asar, ...extra] = findAsars(resolve(dir));
  if (!asar || extra.length) throw Error('Genau ein entpacktes Anwendungsprogramm pro Ziel erforderlich');
  return asar;
}

export async function packageDigest(path) {
  const st = await lstat(path);
  if (!st.isFile() || !st.size) throw Error('Keine reguläre Paketdatei');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return { size: st.size, sha256: hash.digest('hex') };
}

export async function record(directory, asar, target, commit) {
  if (!builds.includes(target) || !/^[a-f0-9]{40}$/.test(commit)) throw Error('Bauziel oder Commit fehlt');
  const { extractFile } = await import('@electron/asar');
  const pkg = JSON.parse(extractFile(asar, 'package.json'));
  const mcp = join(dirname(asar), 'lz-mcp');
  if (pkg.name !== 'lz-loops' || pkg.lzLicenseMode !== 'legacy' ||
      JSON.parse(readFileSync(join(mcp,'package.json'))).lzLicenseMode !== pkg.lzLicenseMode)
    throw Error('Produkt und Lizenzmodus der App und des MCP-Prozesses prüfen');
  const license = extractFile(asar, join('web','lizenz-app.js'));
  if (!license.equals(readFileSync(join(mcp,'web','lizenz-app.js'))))
    throw Error('Lizenzmodul der App und des MCP-Prozesses weicht ab');
  const dates = [...license.toString('utf8').matchAll(/^export const RELEASE_DATUM = '(\d{4}-\d{2}-\d{2})';\r?$/gm)];
  if (dates.length !== 1) throw Error('Lizenzdatum im Paket fehlt oder ist mehrdeutig');
  const files = [];
  for (const file of manifest.targets(pkg.version)) {
    if (file.os + '-' + file.arch === target)
      files.push({ name:file.name, ...await packageDigest(join(directory, file.name)) });
  }
  return { target, commit, version:pkg.version, date:dates[0][1], files };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [directory, target, commit] = process.argv.slice(2);
  if (target !== process.platform + '-' + process.arch) throw Error('Bauziel stimmt nicht mit dem nativen Prüfrechner überein');
  const result = await record(directory, application(directory), target, commit);
  const json = JSON.stringify(result);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, target.replace('-','_') + '=' + json + '\n');
  else console.log(json);
}
