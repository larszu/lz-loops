# LZ Loops

**Nahtlose, abstrakte Motion-Loops für Gottesdienst, Bühne und LED-Wand: im Browser gestalten, in genau der Größe des Bildschirms rendern.** Für ProPresenter, Resolume und jeden Medienserver.

![Studio](docs/studio.png)

## So arbeitest du damit

1. **Installieren**: Unter [Releases](https://github.com/larszu/lz-loops/releases/latest) liegen `LZ Loops-<version>-arm64.dmg` (Mac mit Apple-Chip), `LZ Loops Setup <version>.exe` (Windows) und ein AppImage (Linux). ffmpeg ist mitgeliefert.
   Die Mac-App ist nicht notariell beglaubigt: beim ersten Start mit Rechtsklick › Öffnen bestätigen.
   Ohne Installation: `npm install && npm run serve` startet das Studio im Browser unter http://127.0.0.1:4197 (dann wird das ffmpeg aus dem PATH verwendet).
2. **Look**: 13 eigene Looks, darunter Strom, Schleier, Lichter, Strahlen, Wellen, Nebel, Glas, Verlauf, Bodenschein, Kantenlicht, Lichtbalken, Spektral und Raum. Die Vorschaubilder zeigen deine aktuellen Farben.
3. **Finish**: Nachbearbeitung über jedem Look (Klar, Glühen, Film, Prisma, Raster, LED, Zeilen, Stufen, Duoton) mit Stärke, dazu Helligkeit, Kontrast, Sättigung, Vignette und Korn.
4. **Farbe**: 2 bis 5 eigene Farben oder eine der Paletten.
5. **Bewegung**: Größe, Bewegung, Details, Verwirbelung, Weichheit, Loop-Länge (4–60 s) und Variante (würfeln).
6. **Text**: optionaler Titel mit sechs Behandlungen (Klar, Schein, Kontur, Gesperrt, Schatten, Band), Größe, Höhe, Stärke, Farbe.
7. **Bildschirm**: Full HD, 4K, hochkant, 21:9, 32:9 oder eine eigene Größe bis 8192 px. Die Größe einer LED-Wand ergibt sich aus Modulen × Pixeln je Modul. Bildrate 23,976–60.
8. **Ausgeben**: Video rendern (einzeln oder als Paket mit 3, 5 oder 10 Varianten) oder ein PNG-Standbild speichern. Die Dateien landen in `~/Movies/LZ Loops/` (Windows: `Videos\LZ Loops`) und werden nie überschrieben (`_001`, `_002`, …).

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

Geschrieben wird über **ffmpeg**: in der App über das mitgelieferte GPLv3-ffmpeg aus lz-scopes, im Browserbetrieb über das ffmpeg im PATH. Das Studio zeigt nur die Formate an, die dieses ffmpeg kann. Das mitgelieferte ffmpeg schreibt ProRes, DXV 3 und H.264; HAP fehlt ihm, weil es ohne Snappy gebaut ist. Farbraum Rec. 709, Videopegel.

## Aufbau

- `web/` – Studio (HTML, CSS, JavaScript-Module, WebGL2). `looks.js` enthält Looks, Finishes, Paletten und Regler, `renderer.js` den Renderer, `state.js` Zustand, Loop-Code und Titel.
- `electron/server.cjs` – Node ohne Abhängigkeiten. Der Browser rendert jedes Bild, der Server reicht die RGBA-Pixel an einen ffmpeg-Prozess je Format weiter. Für sich allein: Port 4197 (`LZ_LOOPS_PORT`), Ausgabeordner `LZ_LOOPS_OUT`, ffmpeg `LZ_LOOPS_FFMPEG`.
- `electron/main.cjs` – Desktop-App: startet den Server auf einem freien Port und öffnet das Studio im Fenster.
- `scripts/ffmpeg-fetch.mjs`, `scripts/notices.mjs` – holen das ffmpeg (SHA-256 geprüft, kein `--enable-nonfree`) und sammeln die Lizenztexte; `electron-builder.cjs` bricht ohne sie ab.
- Ohne Server läuft das Studio auch als statische Seite, dann gibt es nur Standbilder als Download.

## Prüfen und bauen

```sh
npm install
npx playwright install chromium
npm test            # Server-Tests und Browserprüfung (alle Looks × Finishes, Naht, Bedienung, Export)
npm start           # Desktop-App aus dem Quelltext
npm run dist:mac    # bzw. dist:win, dist:linux → release/
```

Ein Tag `v*` baut über `.github/workflows/release.yml` die dmg, die exe und das AppImage und hängt sie zusammen mit den ffmpeg-Quellen (GPLv3) an die Release.

Fremdbestandteile: siehe [THIRD_PARTY.md](THIRD_PARTY.md).
