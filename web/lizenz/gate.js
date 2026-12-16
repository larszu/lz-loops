/**
 * Feature-Gate: eine App meldet einmal ihr Prüfergebnis an, danach fragt jede Stelle nur noch
 * `istPro('lz-loops', 'export-prores')` bzw. `darf(...)`. Tippfehler in Funktionsnamen werfen,
 * damit eine Pro-Funktion nicht still frei oder gesperrt bleibt.
 */
import { produkt } from "./katalog.js";
const zustand = new Map();
const beobachter = new Set();
export function setzeLizenz(produktKennung, ergebnis) {
    produkt(produktKennung);
    if (ergebnis)
        zustand.set(produktKennung, ergebnis);
    else
        zustand.delete(produktKennung);
    for (const f of beobachter)
        f(produktKennung, ergebnis);
}
export function lizenzZustand(produktKennung) {
    return zustand.get(produktKennung);
}
/** Rückruf bei jeder Änderung (z. B. um die Oberfläche neu zu zeichnen). Gibt eine Abmeldefunktion zurück. */
export function beobachteLizenz(f) {
    beobachter.add(f);
    return () => beobachter.delete(f);
}
function pruefeFunktion(produktKennung, funktion) {
    const p = produkt(produktKennung);
    if (p.art === 'freeware')
        return 'free';
    if (p.pro?.includes(funktion))
        return 'pro';
    if (p.free?.includes(funktion))
        return 'free';
    throw new Error(`Unbekannte Funktion „${funktion}“ für ${produktKennung} (katalog/produkte.json)`);
}
/**
 * Ohne `funktion`: läuft das Produkt gerade als Pro?
 * Mit `funktion`: ist es eine Pro-Funktion und ist sie freigeschaltet? (Free-Funktionen liefern false – dafür {@link darf}.)
 */
export function istPro(produktKennung, funktion) {
    const p = produkt(produktKennung);
    const aktiv = p.art === 'verkauf' && zustand.get(produktKennung)?.gueltig === true;
    if (funktion === undefined)
        return aktiv;
    return pruefeFunktion(produktKennung, funktion) === 'pro' && aktiv;
}
/** Darf die Funktion jetzt benutzt werden? Free-Funktionen immer, Pro-Funktionen nur mit gültiger Lizenz. */
export function darf(produktKennung, funktion) {
    if (pruefeFunktion(produktKennung, funktion) === 'free')
        return true;
    return istPro(produktKennung, funktion);
}
/** Nur für Tests. */
export function _zuruecksetzen() {
    zustand.clear();
    beobachter.clear();
}
