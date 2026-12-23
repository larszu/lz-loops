export type Produktart = 'verkauf' | 'freeware';
export interface Produkt {
    name: string;
    /** Englischer Name, nur wo er vom deutschen abweicht. */
    nameEn?: string;
    art: Produktart;
    /** false: Pro-Funktionen sind ausgewiesen, aber noch nicht gesperrt (bis zum Shop-Start). */
    lizenzpflicht?: boolean;
    /** false: Die App nimmt noch keine Lizenz an; der Shop darf sie nicht verkaufen. Fehlt das Feld, prüft sie. */
    lizenzpruefung?: boolean;
    /** true: Es gibt keine Free-Version; ohne Lizenz ist bei aktiver Lizenzpflicht nichts nutzbar. */
    nurPro?: boolean;
    free?: string[];
    pro?: string[];
    hinweis?: string;
    preis?: {
        pro: {
            betragCent: number;
            verlaengerungCent: number;
            waehrung: string;
            art: string;
            updatesMonate: number;
        };
    };
}
export declare const KATALOG: {
    version: number;
    produkte: Record<string, Produkt>;
};
export declare function produkt(kennung: string): Produkt;
