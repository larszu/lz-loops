# LZ Loops

**Nahtlose, abstrakte Motion-Loops für Gottesdienst, Bühne und LED-Wand: im Browser gestalten, in genau der Größe des Bildschirms rendern.** Für ProPresenter, Resolume und jeden Medienserver.

![Studio](docs/studio.png)

## So arbeitest du damit

1. **Starten**: Mac `start_mac.command` doppelklicken, Windows `start_windows.bat`, sonst `python3 server.py`. Das Studio öffnet sich unter http://127.0.0.1:4197.
2. **Look**: 13 eigene Looks, darunter Strom, Schleier, Lichter, Strahlen, Wellen, Nebel, Glas, Verlauf, Bodenschein, Kantenlicht, Lichtbalken, Spektral und Raum. Die Vorschaubilder zeigen deine aktuellen Farben.
3. **Finish**: Nachbearbeitung über jedem Look (Klar, Glühen, Film, Prisma, Raster, LED, Zeilen, Stufen, Duoton) mit Stärke, dazu Helligkeit, Kontrast, Sättigung, Vignette und Korn.
4. **Farbe**: 2 bis 5 eigene Farben oder eine der Paletten.
5. **Bewegung**: Größe, Bewegung, Details, Verwirbelung, Weichheit, Loop-Länge (4–60 s) und Variante (würfeln).
6. **Text**: optionaler Titel mit sechs Behandlungen (Klar, Schein, Kontur, Gesperrt, Schatten, Band), Größe, Höhe, Stärke, Farbe.
7. **Bildschirm**: Full HD, 4K, hochkant, 21:9, 32:9 oder eine eigene Größe bis 8192 px. Die Größe einer LED-Wand ergibt sich aus Modulen × Pixeln je Modul. Bildrate 23,976–60.
8. **Ausgeben**: Video rendern (einzeln oder als Paket mit 3, 5 oder 10 Varianten) oder ein PNG-Standbild speichern. Die Dateien landen in `~/Movies/LZ Loops/` und werden nie überschrieben (`_001`, `_002`, …).

**Ausgabe öffnen** zeigt den Loop live in einem eigenen Fenster für einen zweiten Bildschirm (Doppelklick = Vollbild). Studio und Ausgabe laufen auf derselben Uhr.

**Code kopieren / Code einfügen**: Ein Design passt als Loop-Code (`LZL1.…`) in eine Nachricht. Wer ihn einfügt, bekommt genau dasselbe Design und kann es auf seinem Rechner rendern. **Meine Designs** sichert Designs im Browser.

## Nahtlos, Bild für Bild

Die Zeit steckt in jedem Look nur als Kreisbewegung `cos/sin(2π · Phase · k)` mit ganzzahligem `k`. Ein Loop aus N Bildern rendert die Phasen 0, 1/N, …, (N−1)/N, deshalb wäre Bild N+1 wieder Bild 1. `tests/browser.mjs` prüft das für jeden Look mit jedem Finish (Phase 0 gegen Phase 1, einschließlich Korn).

## Formate

| Format | Datei | Wofür |
|---|---|---|
| ProRes 422 HQ | `.mov` | ProPresenter, Medienserver, Schnitt |
| HAP / HAP Q | `.mov` | Resolume, Millumin, Medienserver (GPU-Dekodierung) |
| DXV 3 | `.mov` | Resolume (normale Qualität, DXT1) |
| H.264 | `.mp4` | alles andere |
| PNG | `.png` | Folien, Standbild |

Geschrieben wird über das installierte **ffmpeg**. Das Studio zeigt nur die Formate an, die dieses ffmpeg kann. HAP braucht ein ffmpeg mit Snappy (z. B. `brew install ffmpeg` in einer Fassung mit `--enable-libsnappy`). Farbraum Rec. 709, Videopegel.

## Aufbau

- `web/` – Studio (HTML, CSS, JavaScript-Module, WebGL2). `looks.js` enthält Looks, Finishes, Paletten und Regler, `renderer.js` den Renderer, `state.js` Zustand, Loop-Code und Titel.
- `server.py` – Python-Standardbibliothek, Port 4197 (`LZ_LOOPS_PORT`), Ausgabeordner `LZ_LOOPS_OUT`. Der Browser rendert jedes Bild, der Server reicht die RGBA-Pixel an einen ffmpeg-Prozess je Format weiter.
- Ohne Server läuft das Studio auch als statische Seite, dann gibt es nur Standbilder als Download.

## Prüfen

```sh
npm install
npx playwright install chromium
npm test        # Server-Tests (unittest) und Browserprüfung (alle Looks × Finishes, Naht, Bedienung, Export)
```

Fremdbestandteile: siehe [THIRD_PARTY.md](THIRD_PARTY.md).
