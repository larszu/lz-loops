// Setzt RELEASE_DATUM in web/lizenz-app.js auf das Erscheinungsdatum (JJJJ-MM-TT).
// Lizenzen mit „Updates bis“ ab diesem Tag schalten die Version frei; ältere laufen als Free.
// Quelle in dieser Reihenfolge: Argument, Datum des Release-Tags (Umgebung TAG), Commit-Datum von HEAD, heute (UTC).
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const git = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const tag = process.env.TAG || '';
const ausTag = /^v\d+\.\d+\.\d+$/.test(tag) ? git('for-each-ref', `refs/tags/${tag}`, '--format=%(creatordate:short)') : '';
const datum = process.argv[2] || ausTag || git('log', '-1', '--format=%cs', 'HEAD') || new Date().toISOString().slice(0, 10);
if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) throw new Error(`Datum ungültig: ${datum}`);

const datei = new URL('../web/lizenz-app.js', import.meta.url);
const alt = readFileSync(datei, 'utf8');
const muster = /export const RELEASE_DATUM = '\d{4}-\d{2}-\d{2}';/;
if (!muster.test(alt)) throw new Error('RELEASE_DATUM nicht gefunden');
writeFileSync(datei, alt.replace(muster, `export const RELEASE_DATUM = '${datum}';`));
console.log(`RELEASE_DATUM = ${datum}${ausTag ? ` (Tag ${tag})` : ''}`);
