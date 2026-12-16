// Setzt RELEASE_DATUM in web/lizenz-app.js auf das Datum des Release-Baus (UTC, JJJJ-MM-TT).
// Lizenzen mit „Updates bis“ ab diesem Tag schalten die Version frei; ältere laufen als Free.
import { readFileSync, writeFileSync } from 'node:fs';

const datei = new URL('../web/lizenz-app.js', import.meta.url);
const datum = process.argv[2] || new Date().toISOString().slice(0, 10);
if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) throw new Error(`Datum ungültig: ${datum}`);
const alt = readFileSync(datei, 'utf8');
const neu = alt.replace(/export const RELEASE_DATUM = '\d{4}-\d{2}-\d{2}';/, `export const RELEASE_DATUM = '${datum}';`);
if (neu === alt && !alt.includes(`'${datum}'`)) throw new Error('RELEASE_DATUM nicht gefunden');
writeFileSync(datei, neu);
console.log(`RELEASE_DATUM = ${datum}`);
