// Free/Pro für LZ Loops. Die Prüfung läuft offline über die signierte Lizenzdatei (lz-lizenz,
// Vendor-Kopie in web/lizenz). Ohne Lizenz ist alles Freie unbegrenzt nutzbar.
import { pruefeLizenz, setzeLizenz, setzeLizenzpflicht, istPro, darf, lizenzpflicht, lizenzZustand, meldung } from './lizenz/index.js';

export const PRODUKT = 'lz-loops';
export const KAUFEN = 'https://lizenz.zumpelars.de/kaufen/lz-loops';

// Erscheinungsdatum dieser Version: Lizenzen mit Updates bis mindestens zu diesem Tag schalten sie frei.
// scripts/release-datum.mjs setzt es beim Release-Bau.
export const RELEASE_DATUM = '2026-12-16';

// Vertrauenswürdige öffentliche Schlüssel (Kennung → base64url).
// Produktivschlüssel lz-2027-a (erzeugt 16.12.2026; privater Teil nur auf dem Lizenzserver).
export const SCHLUESSEL = Object.freeze({ 'lz-2027-a': 'R7DmFM5Mk8BGR122ojwtThgmByfG37DRC8eBxLU3vTQ' });

// Öffentlich bekannter Testschlüssel aus lz-lizenz/testvektoren. Er darf nie in einer ausgelieferten App stehen;
// scripts/lizenz-schluessel.mjs lässt jeden Release-Bau scheitern, der ihn (oder gar keinen Schlüssel) enthält.
export const TESTSCHLUESSEL = Object.freeze({ 'test-1': 'aBPtOveDiiI5u7i9dyZpcYDzCbBld9yeAWl-JVpIHR0' });

const SPEICHER = 'lz-loops-lizenz';
let official = false;
export const officialPreview = () => official;
export function setOfficialPreview(value) {
  official = Boolean(value);
  setzeLizenzpflicht(PRODUKT, official ? true : undefined);
  if (official) setzeLizenz(PRODUKT, undefined);
}
async function serverLicense(method = 'GET', body, fetcher = globalThis.fetch) {
  const r = await fetcher('/api/license',{method,...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
  if (!r.ok) throw Error('Lokale Lizenzprüfung nicht erreichbar.');
  const state=await r.json();
  if (!state.required) throw Error('Lizenzpflichtiger Programm-Bau nicht bestätigt.');
  setzeLizenz(PRODUKT,state.result || undefined);
  return state;
}
export async function syncOfficial({ speicher = globalThis.localStorage, fetcher = globalThis.fetch } = {}) {
  if (!official) return;
  let state=await serverLicense('GET',undefined,fetcher);
  if (!state.migrationAllowed) return state;
  const local=speicher?.getItem(SPEICHER);
  if(local) state=await serverLicense('POST',{license:local},fetcher); // Server rejects invalid or older files.
  return state;
}
export async function removeOfficial({speicher=globalThis.localStorage,fetcher=globalThis.fetch}={}) {
  if (official) {
    // Alte Versionen behalten ihre eigene Kopie. Die Migrationsmarke verhindert einen erneuten Import.
    await serverLicense('DELETE',undefined,fetcher);
    return;
  }
  entfernen({speicher});
}

// Der öffentliche Katalog bleibt lizenzpflicht:false; nur der ausdrücklich interne Paketmodus schaltet
// die bestätigte lokale Serverprüfung ein. PRO_TEXTE ist der bisherige Exportumfang, im Paid-Preview
// zusätzlich Lyrics/DeckLink/LTC/Key-Fill, Videowand und MCP. Basis-Looks und Wasserzeichen sind offen
// (Issue #11). Der interne Preview ist kein freigegebener Verkaufs-Bau.

/** Pro-Funktionen, die diese Version bei aktiver Lizenzpflicht sperrt, mit Text für den Lizenzdialog. */
export const PRO_TEXTE = Object.freeze({
  'export-prores': 'Export als ProRes',
  'export-hap': 'Export als HAP',
  'export-dxv': 'Export als DXV',
  'aufloesung-4k-plus': 'Videos und Standbilder größer als 1920 × 1080, z. B. 4K',
});

/** Darf LZ Loops die Funktion jetzt nutzen? Funktionsnamen aus lz-lizenz/katalog/produkte.json, Tippfehler werfen. */
export function darfFunktion(funktion) {
  return darf(PRODUKT, funktion);
}

/** Texte der Funktionen, die erst Pro freischaltet (leer, solange die Lizenzpflicht aus ist). */
export function proVorteile() {
  return lizenzpflicht(PRODUKT) ? [...Object.values(PRO_TEXTE), ...(official ? ['Lyrics einschließlich LTC/Key-Fill/DeckLink','Videowand und Display-Mapping','MCP'] : [])] : [];
}

/** Codec im Exportdialog → Funktion im Katalog. */
export const CODEC_FUNKTION = Object.freeze({
  h264: 'export-h264',
  prores: 'export-prores',
  hap: 'export-hap',
  hap_q: 'export-hap',
  dxv: 'export-dxv',
});

export function codecErlaubt(codec) {
  const f = CODEC_FUNKTION[codec];
  return f ? darfFunktion(f) : false;
}

/** Bei aktiver Lizenzpflicht schreibt Free bis 1920 × 1080 (auch hochkant), Pro jede Größe. */
export function groesseErlaubt(breite, hoehe) {
  const lang = Math.max(breite, hoehe), kurz = Math.min(breite, hoehe);
  return (lang <= 1920 && kurz <= 1080) || darfFunktion('aufloesung-4k-plus');
}

export const pro = () => istPro(PRODUKT);
export const zustand = () => lizenzZustand(PRODUKT);
export const text = (ergebnis = zustand()) => (ergebnis ? meldung(ergebnis, 'de') : 'Free – ohne Ablauf, ohne Konto.');

async function pruefe(inhalt, schluessel) {
  return pruefeLizenz(inhalt, { produkt: PRODUKT, releaseDatum: RELEASE_DATUM, schluessel });
}

/** Beim Start: gespeicherte Lizenz prüfen. Ungültiges bleibt liegen, damit eine neue Version mit neuem Schlüssel es lesen kann. */
export async function ladeGespeicherte({ speicher = globalThis.localStorage, schluessel = SCHLUESSEL } = {}) {
  const inhalt = speicher?.getItem(SPEICHER);
  if (!inhalt) { setzeLizenz(PRODUKT, undefined); return undefined; }
  const ergebnis = await pruefe(inhalt, schluessel);
  setzeLizenz(PRODUKT, ergebnis);
  return ergebnis;
}

/**
 * Neue Lizenz einspielen. Gespeichert wird nur, was zu LZ Loops gehört und echt signiert ist. Nach einer Verlängerung hat
 * man zwei Dateien: Die ältere ersetzt die neuere nicht; dann kommt das Ergebnis der neueren mit `behalten: true` zurück.
 */
export async function einspielen(inhalt, { speicher = globalThis.localStorage, schluessel = SCHLUESSEL, fetcher = globalThis.fetch } = {}) {
  if(official) {
    const state=await serverLicense('POST',{license:String(inhalt).trim()},fetcher);
    const e=state.attempt;
    // Nur der Server speichert die Lizenz. Keine zusätzliche Käuferkennung pro Browser-Port.
    return state.behalten ? {...e,behalten:true} : e;
  }
  const ergebnis = await pruefe(String(inhalt).trim(), schluessel);
  if (ergebnis.gueltig || ergebnis.grund === 'updates-abgelaufen') {
    const da = speicher?.getItem(SPEICHER);
    const bisher = da ? await pruefe(da, schluessel) : undefined;
    if ((bisher?.gueltig || bisher?.grund === 'updates-abgelaufen') && bisher.lizenz.updatesBis > ergebnis.lizenz.updatesBis) {
      setzeLizenz(PRODUKT, bisher);
      return { ...bisher, behalten: true };
    }
    speicher?.setItem(SPEICHER, String(inhalt).trim());
    setzeLizenz(PRODUKT, ergebnis);
  }
  return ergebnis;
}

export function entfernen({ speicher = globalThis.localStorage } = {}) {
  speicher?.removeItem(SPEICHER);
  setzeLizenz(PRODUKT, undefined);
}
