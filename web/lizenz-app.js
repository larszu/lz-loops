// Free/Pro für LZ Loops. Die Prüfung läuft offline über die signierte Lizenzdatei (lz-lizenz,
// Vendor-Kopie in web/lizenz). Ohne Lizenz ist alles Freie unbegrenzt nutzbar.
import { pruefeLizenz, setzeLizenz, istPro, darf, lizenzZustand, meldung } from './lizenz/index.js';

export const PRODUKT = 'lz-loops';
export const KAUFEN = 'https://lizenz.zumpelars.de/kaufen/lz-loops';

// Erscheinungsdatum dieser Version: Lizenzen mit Updates bis mindestens zu diesem Tag schalten sie frei.
// scripts/release-datum.mjs setzt es beim Release-Bau.
export const RELEASE_DATUM = '2026-12-16';

// Vertrauenswürdige öffentliche Schlüssel (Kennung → base64url).
// Produktivschlüssel lz-2027-a (erzeugt 16.12.2026; privater Teil nur auf dem Lizenzserver).
export const SCHLUESSEL = Object.freeze({ 'lz-2027-a': 'R7DmFM5Mk8BGR122ojwtThgmByfG37DRC8eBxLU3vTQ' });

const SPEICHER = 'lz-loops-lizenz';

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
  return f ? darf(PRODUKT, f) : false;
}

/** Free schreibt bis 1920 × 1080 (auch hochkant), Pro jede Größe. */
export function groesseErlaubt(breite, hoehe) {
  const lang = Math.max(breite, hoehe), kurz = Math.min(breite, hoehe);
  return (lang <= 1920 && kurz <= 1080) || darf(PRODUKT, 'aufloesung-4k-plus');
}

export const pro = () => istPro(PRODUKT);
export const zustand = () => lizenzZustand(PRODUKT);
export const text = (ergebnis = zustand()) => (ergebnis ? meldung(ergebnis, 'de') : 'Free – alle Grundfunktionen, ohne Ablauf.');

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

/** Neue Lizenz einspielen. Gespeichert wird nur, was zu LZ Loops gehört und echt signiert ist. */
export async function einspielen(inhalt, { speicher = globalThis.localStorage, schluessel = SCHLUESSEL } = {}) {
  const ergebnis = await pruefe(String(inhalt).trim(), schluessel);
  if (ergebnis.gueltig || ergebnis.grund === 'updates-abgelaufen') {
    speicher?.setItem(SPEICHER, String(inhalt).trim());
    setzeLizenz(PRODUKT, ergebnis);
  }
  return ergebnis;
}

export function entfernen({ speicher = globalThis.localStorage } = {}) {
  speicher?.removeItem(SPEICHER);
  setzeLizenz(PRODUKT, undefined);
}
