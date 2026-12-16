export type Produktart = 'verkauf' | 'freeware';
export interface Produkt {
    name: string;
    art: Produktart;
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
