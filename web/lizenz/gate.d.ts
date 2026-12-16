import type { Pruefergebnis } from './format.ts';
export declare function setzeLizenz(produktKennung: string, ergebnis: Pruefergebnis | undefined): void;
export declare function lizenzZustand(produktKennung: string): Pruefergebnis | undefined;
/** Rückruf bei jeder Änderung (z. B. um die Oberfläche neu zu zeichnen). Gibt eine Abmeldefunktion zurück. */
export declare function beobachteLizenz(f: (produkt: string, ergebnis: Pruefergebnis | undefined) => void): () => void;
/**
 * Ohne `funktion`: läuft das Produkt gerade als Pro?
 * Mit `funktion`: ist es eine Pro-Funktion und ist sie freigeschaltet? (Free-Funktionen liefern false – dafür {@link darf}.)
 */
export declare function istPro(produktKennung: string, funktion?: string): boolean;
/** Darf die Funktion jetzt benutzt werden? Free-Funktionen immer, Pro-Funktionen nur mit gültiger Lizenz. */
export declare function darf(produktKennung: string, funktion: string): boolean;
/** Nur für Tests. */
export declare function _zuruecksetzen(): void;
