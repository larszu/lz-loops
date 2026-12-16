// Release-Sperre: Ein ausgelieferter Bau braucht mindestens einen Produktivschlüssel aus lz-lizenz
// (`npm run schluessel:neu` dort, nur der öffentliche Teil steht in web/lizenz-app.js) und darf den
// öffentlich bekannten Testschlüssel nicht enthalten. Läuft vor jedem dist:* und im Release-Workflow.
import { pathToFileURL } from 'node:url';
import { SCHLUESSEL, TESTSCHLUESSEL } from '../web/lizenz-app.js';

export function pruefeSchluessel(schluessel = SCHLUESSEL) {
  const fehler = [];
  const eintraege = Object.entries(schluessel);
  if (!eintraege.length) fehler.push('Kein öffentlicher Produktivschlüssel eingetragen (SCHLUESSEL ist leer).');
  const test = new Set(Object.values(TESTSCHLUESSEL));
  for (const [id, wert] of eintraege) {
    if (/^test/i.test(id) || test.has(wert)) fehler.push(`Testschlüssel „${id}“ darf in keinem Release stehen.`);
    let laenge = -1;
    try { laenge = Buffer.from(wert, 'base64url').length; } catch {}
    if (!/^[A-Za-z0-9_-]{43}$/.test(wert) || laenge !== 32) fehler.push(`Schlüssel „${id}“ ist kein öffentlicher Ed25519-Schlüssel (32 Byte, base64url).`);
  }
  return fehler;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const fehler = pruefeSchluessel();
  if (fehler.length) {
    console.error('\nRELEASE GESPERRT – Lizenzschlüssel:\n' + fehler.map((f) => `  • ${f}`).join('\n') + '\n');
    process.exit(1);
  }
  console.log(`Lizenzschlüssel ok: ${Object.keys(SCHLUESSEL).join(', ')}`);
}
