# LZ Loops

[Produktseite](https://loops.zumpelars.de/) · [Downloads](https://loops.zumpelars.de/#download) · Derzeit kostenlos. Eine Pro-Version ist geplant.

**Nahtlose, abstrakte Motion-Loops für Gottesdienst, Bühne und LED-Wand: im Browser gestalten, in genau der Größe des Bildschirms rendern.** Für ProPresenter, Resolume und jeden Medienserver. Dazu ein Lyrics-Editor für Liedtexte mit Timeline, Audio-Timing, Live-Ausgabe und Key/Fill.

Für Technik- und Medienteams in Gemeinden, Veranstaltungen und Theater, die Hintergründe und Liedtexte selbst erstellen und abspielen.

| Studio | Lyrics |
|---|---|
| ![Studio, hell](docs/screenshots/studio-hell.png) | ![Lyrics, hell](docs/screenshots/lyrics-hell.png) |
| ![Studio, dunkel](docs/screenshots/studio-dunkel.png) | ![Lyrics, dunkel](docs/screenshots/lyrics-dunkel.png) |

Hell, dunkel oder automatisch nach System: Umschalter oben rechts (A, ☀, ☾).

## Bibelstellen

`web/bibel.mjs` liest Verweise (`Joh 3,16-18`, `1. Mose 1:2`, `Ps 23`) und liefert Folientexte aus einer eigenen Bibeldatei (`{ "Johannes": { "3": { "16": "..." } } }`). Bibeltexte werden nicht mitgeliefert, die Datei kommt von der Gemeinde. Im Lyrics-Editor: **Text importieren › Bibelstelle**, Stelle eintippen (auch gesprochen formuliert, z. B. „Römer 8 Vers 1 bis 4“) und Bibeldatei wählen; jeder Vers wird eine Zeile, die wie ein Songtext in Warteschlange oder Timeline geht. Für die Spracherkennung liefert `findeVerweisImText(transkript)` aus `web/bibel.mjs` die Stelle aus einem Transkriptausschnitt (Ziffern und gesprochene Zahlen).

## Systemvoraussetzungen

- **Desktop-App**: macOS 13 Ventura oder neuer, je ein Paket für Apple-Chip (arm64) und Intel (x64; nur gebaut, nicht auf einem Intel-Mac geprüft), Windows 10/11 x64 oder Linux x64 als AppImage (noch unterstützte Ubuntu-, Fedora- oder Debian-Fassung). Die Mindestversionen stammen aus Electron 45. Grafik mit WebGL2. Arbeitsspeicher und GPU-Leistung: nicht geprüft. Windows und Linux: auf echter Hardware nicht geprüft.
- **Aus dem Quelltext**: Node.js 22 oder neuer, ffmpeg im PATH.
- **Optional**: whisper.cpp für Audio-Timing und Live-Untertitel, yt-dlp und Deno für den YouTube-Import, Tesseract für Texterkennung, Blackmagic Desktop Video für DeckLink/UltraStudio (nur Mac).

Kurzes Handbuch mit Bildern: [docs/handbuch](docs/handbuch/README.md). Update-Weg, Absturzverhalten und Installer: [docs/verkaufsreife.md](docs/verkaufsreife.md).

## So arbeitest du damit

1. **Installieren**: Unter [Releases](https://github.com/larszu/lz-loops/releases/latest) liegen `LZ.Loops-<version>-arm64.dmg` (Mac mit Apple-Chip), `LZ.Loops-<version>-x64.dmg` (Mac mit Intel), `LZ.Loops.Setup.<version>.exe` (Windows) und `LZ.Loops-<version>.AppImage` (Linux). ffmpeg ist mitgeliefert; für H.264 kann ein separates, lokal installiertes ffmpeg notwendig sein (siehe Export).
   - **Mac**: DMG öffnen, LZ Loops auf „Programme“ ziehen. Die signierte und von Apple notarisierte App öffnet mit normalem Doppelklick.
   - **Windows**: Setup doppelklicken. Es installiert ohne Administratorrechte nur für dich und legt Verknüpfungen auf dem Desktop und im Startmenü an; entfernen über Einstellungen › Apps.
   - **Linux**: AppImage ausführbar machen (Dateieigenschaften oder `chmod +x`) und doppelklicken, keine Installation nötig.
   Ohne Installation: `npm install && npm run serve` startet das Studio im Browser unter http://127.0.0.1:4197 (dann wird das ffmpeg aus dem PATH verwendet).
2. **Look**: 13 eigene Looks, darunter Strom, Schleier, Lichter, Strahlen, Wellen, Nebel, Glas, Verlauf, Bodenschein, Kantenlicht, Lichtbalken, Spektral und Raum. Die Vorschaubilder zeigen deine aktuellen Farben. Statt eines Looks geht auch ein **eigenes Bild oder Video** (zum Beispiel eine Bildschirmaufnahme); Finish, Bildregler, Text und Kamera wirken darauf genauso. Ein Video läuft im Loop-Takt, nahtlos wird es, wenn die Loop-Länge der Videolänge entspricht. Das Bild bleibt auf diesem Rechner und steckt nicht im Loop-Code.
3. **Finish**: Nachbearbeitung über jedem Look (Klar, Glühen, Film, Prisma, Raster, LED, Zeilen, Stufen, Duoton) mit Stärke, dazu Helligkeit, Kontrast, Sättigung, Vignette und Korn.
4. **Farbe**: 2 bis 5 eigene Farben oder eine der Paletten.
5. **Bewegung**: Größe, Bewegung, Details, Verwirbelung, Weichheit, Loop-Länge (4–60 s) und Variante (würfeln).
6. **Text**: optionaler Titel mit sechs Behandlungen (Klar, Schein, Kontur, Gesperrt, Schatten, Band), Größe, Höhe, Stärke, Farbe.
7. **Kamera**: „Bildschirm abgefilmt“ aus [LZ Display Cam](https://github.com/larszu/lz-display-cam): der Loop sieht aus, als hätte jemand einen Monitor mit dem Handy gefilmt. Dasselbe Bildmodell wie das DCTL: Moiré aus Subpixelraster und Sensor (Panel- und Sensorauflösung einstellbar), Schwarzwert, Blickwinkel, Spiegelung eines Fensters, Refresh-Streifen, Handwackeln mit Rolling Shutter, Fokuspumpen, Verzeichnung, Farbsaum, Bloom, Vignette, Belichtung, Farbtemperatur, Sättigung, Sensorrauschen, Rahmen und Raumlicht. Looks: Handy dezent, Handy deutlich, Stativ sauber, Gerade von vorn, Makro auf die Pixel. Format des gefilmten Bildschirms wählbar (wie Ausgabe, 16:9, 16:10, 3:2, 4:3, 9:16). Der Titel liegt scharf über der Aufnahme.
8. **Bildschirm**: Full HD, 4K, hochkant, 21:9, 32:9 oder eine eigene Größe bis 8192 px. Die Größe einer LED-Wand ergibt sich aus Modulen × Pixeln je Modul. Bildrate 23,976–60.
9. **Ausgeben**: Video rendern (einzeln oder als Paket mit 3, 5 oder 10 Varianten) oder ein PNG-Standbild speichern. Die Dateien landen in `~/Movies/LZ Loops/` (Windows: `Videos\LZ Loops`) und werden nie überschrieben (`_001`, `_002`, …).

**Ausgabe** zeigt den Loop live in einem eigenen Fenster für einen zweiten Bildschirm (Doppelklick = Vollbild). Studio und Ausgabe laufen auf derselben Uhr.

**Code kopieren / Code einfügen**: Ein Design passt als Loop-Code (`LZL1.…`) in eine Nachricht. Wer ihn einfügt, bekommt genau dasselbe Design und kann es auf seinem Rechner rendern. **Meine Designs** sichert Designs im Browser.

## Eigene Hintergründe

Unter **Look → Hintergrund gestalten** kannst du mit Maus, Touch oder Stift zeichnen. Wähle die Farben vorher im Studio. Ohne KI erzeugt die App direkt aus deinen Strichen Lichtspuren, Farbnebel oder Bergketten. Eine leere Zeichenfläche erzeugt freie Formen. Mit **Neue Variante** bleibt deine Skizze erhalten. **Als Loop übernehmen** übergibt das Bild an das Studio. Der Regler **Bildbewegung** animiert es periodisch. Die KI erzeugt ein Einzelbild, die Bewegung berechnet das Studio selbst.

**Design sichern** merkt sich generierte Bilder auf diesem Gerät in IndexedDB. Der Loop-Code enthält keine Bilddaten. Für andere Geräte das Bild separat speichern. In Lyrics nimmt **Loop aus Studio** ein generiertes Bild mit ins Projekt.

### Bilddienste

Wähle unter **Erzeugung** den Dienst und gib eine Beschreibung und/oder Skizze an. Erst **Bild generieren** startet die Anfrage. Online-Dienste erhalten Beschreibung, Palette und gegebenenfalls die Zeichnung. Es können Kosten beim jeweiligen Anbieter entstehen. Ein Schlüssel aus dem Eingabefeld wird nur im Speicher des laufenden Studios gehalten. Alternativ kann der lokale Server die folgenden Umgebungsvariablen verwenden.

| Dienst | Schlüssel | Besonderheit |
|---|---|---|
| OpenAI | `OPENAI_API_KEY` | Images API, Generierung und Bearbeitung |
| Google Gemini | `GEMINI_API_KEY` | Modell mit Bildausgabe |
| xAI Grok | `XAI_API_KEY` | Imagine Images |
| Stability AI | `STABILITY_API_KEY` | Core oder Sketch Control |
| OpenRouter | `OPENROUTER_API_KEY` | FLUX und weitere Bildmodelle, Modell-ID anpassbar |
| Stable Diffusion WebUI | kein Schlüssel | lokal unter 127.0.0.1:7860 mit `--api` |
| Weitere kompatible Dienste | `LZ_LOOPS_IMAGE_KEY` | `LZ_LOOPS_IMAGE_BASE` auf die HTTPS-Basis inklusive API-Version setzen, z. B. mit Endung `/v1`. Erwartet `b64_json` und bei Skizzen Multipart-Edits. |

Modellzugang, unterstützte Formate und Bildbearbeitung hängen vom Anbieter ab. Für sehr breite LED-Wände wird das Bild mittig beschnitten. Lokal erzeugte Bilder haben bis zu 4096 Pixel an der langen Seite.

## Mehrere Displays und Projektoren

1. **Bildschirm** legt die Gesamtfläche fest. Für zwei Full-HD-Ausgänge nebeneinander wähle 3840 × 1080. Stelle die Monitore im Betriebssystem als erweiterten Schreibtisch ein.
2. **Displays** öffnen, Anzahl wählen und mit Reihe, Stapel, Raster oder Überall gleich beginnen. Die nummerierten Ausschnitte lassen sich verschieben, unten rechts aufziehen und über Prozentwerte genau eingeben. Die Anordnung bleibt lokal gespeichert.
3. Pro Ausgang einen Monitor oder ein verschiebbares Fenster wählen. **Aktuellen Look festhalten** weist einen eigenen Stand zu. Mit **Ganzes Bild** füllt dieser den Ausgang. **Studio folgen** synchronisiert wieder mit dem aktuellen Design.
4. **Testbild** einschalten und **Alle starten**. Ziehe die vier Ecken zum Ausrichten. Für zwei überlappende Beamer denselben Bildbereich in beiden Ausschnitten vorsehen und rechts bzw. links die weichen Kanten einstellen. Die Prozentwerte beziehen sich auf die jeweilige Ausgabe.
5. Testbild ausschalten. **Alles schwarz** schaltet die Ausgänge vorübergehend dunkel. Esc schließt ein Ausgabefenster, **Alle stoppen** schließt die ganze Gruppe. Im Browser können Pop-up-Berechtigungen nötig sein.

Alle Ausgänge verwenden die gemeinsame Uhr. Jedes Fenster rendert seine eigene Gesamtfläche, daher steigt die GPU-Last mit Auflösung und Anzahl der Ausgänge. Die Korrekturen gelten für die Live-Ausgabe. Der Videoexport schreibt weiterhin das gesamte Design ohne Projektionskorrektur.

## Lyrics für Resolume

In der Desktop-App oder bei laufendem lokalem Server öffnet **Lyrics** ein zweites Fenster. Das Loop-Studio bleibt bedienbar.

1. Wähle **Öffnen** für eine der drei Vorlagen oder richte ein neues Projekt mit Auflösung, Bildrate, Länge und Start-Timecode ein. Lade bei Bedarf die Audiodatei.
2. **Loop aus Studio** fügt das aktuelle Design mit Titel und Kamera als Hintergrund für die gesamte Projektlänge ein. Es wird als Kopie im Projekt gespeichert. Eigene Videos und Bilder sind im Loop-Code nicht enthalten. Ein Bild kannst du direkt als Hintergrund in Lyrics laden.
3. **Text importieren** liest Text, LRC, SRT und VTT. Zeilen mit Zeitangaben landen direkt auf der Timeline. Für ungetimten Text starte die Wiedergabe mit der Leertaste, drücke bei jeder neuen Zeile **T** und am Schluss **Umschalt+T**. Ein Doppelklick in eine Spur erzeugt einen Clip.
4. **Speichern** schreibt die Projektdatei unter Dokumente/LZ Loops/Lyrics/Projekte. Audio liegt separat in Medien. Beim Wechsel auf einen anderen Rechner musst du die Audiodatei mitnehmen und gegebenenfalls neu zuweisen.
5. **Exportieren** schreibt unter Exporte die gewählten Ebenen zusammen oder einzeln, die Cue-Liste als CSV und das Projekt. Für transparenten Text blende den Hintergrund aus oder exportiere die Ebenen einzeln. ProRes 4444 und PNG unterstützen Transparenz. HAP Alpha benötigt ein passendes ffmpeg. Die MP4-Vorschau enthält auf Wunsch das geladene Audio und wird nur für die Gesamtausgabe erzeugt.

**System prüfen** zeigt verfügbare Formate und optionale Programme an. Für den YouTube-Import werden yt-dlp und Deno benötigt, für Texterkennung Tesseract mit passendem Sprachpaket. Verwende nur Inhalte, für die du die nötigen Rechte hast. Den Datenordner im Browserbetrieb kannst du über `LZ_LOOPS_LYRICS_DATA` einstellen.

## Rollende Lyrics

Unter **Lyrics → Song bearbeiten → Lyrics-Ansicht** oder bei einer Textebene unter **Ebene** wählst du die Darstellung für die ganze Spur. Für den Einstieg eine LRC-Datei importieren oder mit **Audio-Timing** eine Zeile pro Phrase anlegen. Starte die Wiedergabe mit der Leertaste.

- **Scrollen · Spotify** hebt die aktuelle Zeile hervor. Vorige Zeilen verblassen nach oben, die nächsten stehen schon darunter. Ein Klick auf eine Nachbarzeile im Bild springt zu ihrem Einsatz.
- **Raum** versetzt die Zeilen seitlich und in der Tiefe. Im **Zoom-Tunnel** kommen die nächsten Zeilen aus der Ferne nach vorn.
- **Einzeltext** bleibt der Standard. Bestehende Projekte behalten ihre Darstellung.

**Zeilen und Bewegung** regelt die Anzahl und Deckkraft der Nachbarzeilen, Abstand, Übergangsdauer und Unschärfe. Kurze Lücken bis 350 ms werden zunächst überbrückt. Setze **Pausen bis (ms)** auf 0, um jede Lücke zu zeigen. Bei direkt aufeinanderfolgenden Zeilen ersetzt die Bewegung die einzelnen Fades. Bei Überlappungen hat der jüngste Einsatz Vorrang.

Die Ansicht wird im Projekt und im Ebenen-Preset gespeichert. Sie gilt für die Vorschau, die Videoausgabe und PNG-Sequenzen. Einzelne Clip-PNGs enthalten weiterhin nur den jeweiligen Clip. Für einen transparenten Export den Hintergrund ausblenden. Unter **Live → Lyrics-Ansicht** kannst du die Ansicht für die Ausgabe ändern, auch bei manuell eingegebenem Originaltext oder der Warteschlange. Bei freien Live-Untertiteln erscheint nur der aktuell erkannte Text.

Die Ansichten basieren auf [Worship Lyrics von Josh Nassar](https://github.com/JoshNassar94/propresenter-lyrics) und laufen lokal mit den Texten aus LZ Loops. Sie benötigen weder ProPresenter noch einen Spotify-Zugang.

## Zum Mitsingen

Unter **Lyrics → Audio laden → Audio-Timing** mit der Einteilung **Mitsingen · ganze Phrasen** erkennt ein lokales Whisper zusammenhängende Phrasen. Die Automatik berücksichtigt Pausen, Zeichensetzung, Wortgruppen, wiederkehrende Zeilen und die eingestellte Länge. Identische Zeilen können als Refrain erkannt werden. Die Abschnitte sind Vorschläge. Gesang, Chöre und Instrumentalpassagen können die Erkennung verfälschen. Wenn der Wortlaut feststeht, als Textquelle **Text einfügen** wählen und eine Phrase pro Zeile einfügen. Standardmäßig erscheinen die Zeilen 600 ms vor dem Einsatz. Über **Untertitel · kurz** bleibt die kürzere Aufteilung verfügbar.

**Song bearbeiten** öffnet die Abschnitte, die Zeilenauswahl und die Formate. Enter teilt am Cursor und verteilt die Zeit nach Textlänge. Rücktaste am Anfang verbindet mit der vorigen Zeile. Im Modus **Umbruch** erzeugt Enter einen Zeilenwechsel und Alt+Enter eine neue Einblendung. **Abschnitt ab hier** benennt den Rest eines Abschnitts um. **Timing ändern** führt zu den Start- und Endzeiten.

Neue Texte sind einzeilig und passen sich der verfügbaren Breite an. Eine Zeile im Vorschaubild ziehen oder per Doppelklick bearbeiten. Formatänderungen gelten zunächst für die ganze Spur. Für Ausnahmen vorher **Nur diese Zeile** wählen. Eigene Schriftdateien lassen sich mit **+ Schrift** laden. Ältere Projekte behalten ihre Umbrüche, bis du auf **Einzeilig** umstellst.

## Lokale MCP-Schnittstelle

**Lyrics → System prüfen → MCP-Konfiguration kopieren** liefert die lokale Konfiguration für einen stdio-Client mit Node.js 22 oder neuer. Im Quellprojekt zuerst `npm ci` ausführen und den Client mit dem Befehl `node` und dem absoluten Pfad zu `mcp/server.mjs` als Argument einrichten. Die Desktop-App enthält das Skript samt Abhängigkeiten unter `lz-mcp/mcp/server.mjs` im Ressourcenordner. Die App muss während der Generierung nicht laufen.

- `lz_list` findet gespeicherte Projekte oder bereits importierte Audiodateien. `lz_read` liest die erste sichtbare Gesangsspur. Beide unterstützen `offset` und `limit`.
- `lz_align` erzeugt aus einer Audio-ID und optionalen Textzeilen ein neues Projekt. Die lokale Whisper-Einrichtung ist dieselbe wie im Editor.
- `lz_catalog` liefert Looks, Parameter und Bildanbieter. `lz_loop` erzeugt Loop-Codes. `lz_compose` erstellt eine neue Projektdatei aus Zeiten, Texten, Abschnitten, Stil und optionalem Loop. Mit `base` entsteht eine bearbeitete Kopie. `lz_srt` liefert den Untertiteltext.
- `lz_image` wird nur über die Umgebungsvariable `LZ_LOOPS_MCP_IMAGES=1` im MCP-Prozess aktiviert. Schlüssel nur als Umgebungsvariablen setzen. Je nach Anbieter wird der Prompt extern verarbeitet und kann Kosten auslösen.

Beispiel für `lz_compose`

```json
{"title":"Abend","cues":[{"start":2,"end":6,"section":"Strophe 1","text":"Wir singen zusammen"}],"style":{"size":7,"y":82,"color":"#ffffff"},"loop":{"look":"strom","colors":["#101635","#26395e"]}}
```

Der verbundene Client kann Projektdaten lesen und neue Dateien anlegen. Mit `LZ_LOOPS_LYRICS_DATA` lässt sich ein eigener Arbeitsordner festlegen. Es gibt keinen Netzwerk-Listener und keinen Zugriff auf ungespeicherte Eingaben oder laufende Ausgabefenster. Ergebnisse in **Lyrics → Öffnen** auswählen.

## Audio-Timing und Live-Untertitel

In **Lyrics → Audio-Timing** wählst du eine gespeicherte Tonspur über das zuvor geladene Projektaudio. Die Erkennung läuft lokal. Für bestehende Texte wähle eine Ebene, die Warteschlange oder füge pro Einblendung eine Zeile ein. Alternativ erzeugt **Aus Audio transkribieren** neue Phrasen. Sprache wählen, **Audio analysieren**, dann zum Anhören auf die Zeilen klicken. Der Vorlauf verschiebt den Einsatz nach vorne. Der Nachlauf verlängert die Anzeige bis höchstens zur nächsten Zeile. Unsichere Wortzuordnungen sind mit „Prüfen“ markiert. Du kannst als SRT speichern oder eine neue Spur übernehmen. Die alte bleibt im Projekt ausgeblendet.

### Text früher anzeigen

Der Vorlauf einer Textspur verschiebt die Einsätze auf dem Bildraster und gilt für Vorschau und Export. Bei internem Timecode und LTC lässt sich der Wert separat anpassen. Ein schon eingestellter Vorlauf wird dabei ersetzt. Am Projektanfang ist kein negativer Start möglich.

Unter **Live-Vorlauf** stellst du 0 bis 4 Sekunden ein. Bei 0 wartet die Ausgabe auf den erkannten Originaltext. Ein lokales Regressionsmodell lernt aus den bisherigen Zeilenwechseln. Es nutzt die Zeitabstände einer vorhandenen Spur oder schätzt die Dauer aus der Silbenzahl. Es geht höchstens eine Zeile voraus und wartet dann auf die Bestätigung durch den Gesang. Bei Pausen, Wiederholungen und verzögerter Erkennung kann die Prognose ausbleiben oder falsch liegen. Den ersten spontanen Einsatz kann sie nicht vorhersagen.

Wenn dieselbe Aufnahme mitläuft, kannst du zusätzlich **Projektaufnahme zusätzlich im Eingang erkennen** aktivieren. Die App lernt dafür lokal kurze Klangmuster der Projektaufnahme (maximal 30 Minuten). Bei sicherem Treffer folgt der Text der erkannten Position, auch nach einem Sprung. Für eine andere Live-Version die Option ausgeschaltet lassen.

### Live mit festem Text

In **Lyrics → Live** die Steuerung wählen. **Originaltext · Gesang folgen** nutzt eine Textspur, die Warteschlange oder den unter **Originaltext eingeben** hinterlegten Text. Pro Einblendung eine Zeile schreiben und das Projekt speichern. Bei einer Textspur übernimmt die Ausgabe Format und Position. Audiointerface und Kanal auswählen, möglichst eine separate Gesangsspur einspeisen und **Starten** drücken. Die Automatik verwendet für Englisch und Deutsch auch den hinterlegten Text zur Sprachwahl. Bei anderen Sprachen und gemischten Songs die Sprache gezielt auswählen.

Die lokale Erkennung sucht unabhängig von Startzeiten im gesamten Text. So kann sie z. B. vom Ende der zweiten Strophe wieder an deren Anfang springen. Ähnliche Wörter zählen mit. Bei unklaren Treffern bleibt die letzte Zeile kurz stehen und wird dann ausgeblendet. Erkennungsfehler können trotzdem eine falsche Originalzeile auswählen. Die Verarbeitung braucht einige Sekunden. Kurze Zeilen, Hall und laute Musik erschweren den Abgleich. Bei Überlast werden ältere Audioblöcke verworfen. Für manuelle Einsätze die Pfeile oder die direkte Zeilenauswahl verwenden. **Freie Live-Untertitel** gibt dagegen den erkannten Wortlaut aus.

### Timecode

Beide Timecode-Modi verwenden die Start- und Endzeiten der gewählten Textspur. Im Projekt die Timecode-Rate und den Projektstart einstellen.

- **Timecode · Projekt abspielen** beginnt am vorgewählten Timecode, folgt dem Projektaudio und läuft ohne Audiodatei über eine interne Uhr. Ein Zeilensprung setzt die Abspielposition.
- **Timecode · LTC-Eingang** liest über einen eigenen Audiokanal den externen Timecode. Rate und Drop-Frame-Einstellung müssen zur Quelle passen. Sprünge werden ausgewertet. Wenn 300 ms kein gültiges Signal eintrifft, verschwindet die Einblendung. Der LTC-Leser stammt aus LZ Scopes.

Im Live-Dialog lässt sich die Folge der tatsächlich angezeigten Texte als SRT sichern. Vor dem nächsten Start speichern. Schließen beendet die Aufnahme und die Ausgänge.

### Key und Fill für die Live-Texte

Unter **Key und Fill** die beiden Ziele wählen und **Key & Fill starten** drücken. **Testbild** liefert drei farbige Flächen und eine halbtransparente weiße Fläche. Auf dem Key müssen drei weiße Flächen und eine graue Fläche erscheinen. Im Mischer Fill und Key zuweisen und „Premultiplied“ wählen. Schwarz im Key ist transparent. Die Textbilder werden in 1920 × 1080 erzeugt, auch wenn die Projektfläche ein anderes Seitenverhältnis hat.

- **Zwei Fenster / HDMI** erlaubt zwei Testfenster oder zwei verschiedene, im Betriebssystem erweiterte Displays. Für HDMI möglichst gleiche Auflösung und Bildrate verwenden. Escape schließt das Paar. Die beiden Desktop-Ausgänge sind nicht hardwareseitig synchronisiert.
- **DeckLink / UltraStudio** unterstützt auf dem Mac einen External Keyer auf einem passenden Gerät oder zwei getrennt ansprechbare Wiedergabeausgänge. Die Formatauswahl reicht von 1080p24 bis 1080p60 und umfasst 1080i50 und 1080i59,94. Die Karte muss das gewählte Format und BGRA unterstützen. Zwei unabhängige Ports werden parallel angesteuert, ohne garantierten Frame-Lock. Für eine Live-Produktion das Ergebnis am Mischer prüfen. Reine Recorder erscheinen nicht in der Liste.
- Für den lokalen Mac-Build vor dem Paketieren `sh scripts/build-deck.sh` ausführen. Das Skript nutzt wie LZ Scopes die DeckLink-SDK-Header und den Dispatch-Code. Standardpfad ist `../lz-scopes/vendor/decklink-sdk`, alternativ `DECKLINK_SDK_DIR`. Der Builder übernimmt einen vorhandenen Helfer aus `vendor/bin`. Ohne diesen Schritt bleibt die Display-Ausgabe verfügbar. Auf dem Ziel-Mac wird Blackmagic Desktop Video benötigt. Der Treiber gehört nicht zum Paket.


Beide Funktionen benötigen separat installiertes whisper.cpp mit `whisper-cli` sowie ein mehrsprachiges GGML-Modell unter `~/.cache/whisper-cpp/`, etwa `ggml-base.bin` für Live und `ggml-large-v3-turbo.bin` für Dateien. Auf dem Mac werden auch vorhandene Modelle von LZ Streamer erkannt. Eigene Pfade kannst du über `LZ_LOOPS_WHISPER`, `LZ_LOOPS_WHISPER_MODEL` und `LZ_LOOPS_LIVE_MODEL` festlegen. Bei mehrstimmigem Gesang oder lauter Begleitung die Worterkennung und die Einsätze gegenhören.

## Nahtlos, Bild für Bild

Die Zeit steckt in jedem Look nur als Kreisbewegung `cos/sin(2π · Phase · k)` mit ganzzahligem `k`. Ein Loop aus N Bildern rendert die Phasen 0, 1/N, …, (N−1)/N, deshalb wäre Bild N+1 wieder Bild 1. `tests/browser.mjs` prüft das für jeden Look mit jedem Finish (Phase 0 gegen Phase 1, einschließlich Korn).

Die Kamera hat eigene Zeitverläufe (Wackeln, Streifen, Fokuspumpen, Flackern). Jede ihrer Frequenzen wird auf ganze Umläufe je Loop gerundet, das Rauschen hängt an der Bildnummer im Loop. Damit schließt auch der abgefilmte Loop nahtlos; der Browsertest prüft jeden Kamera-Look bei 7 und 12 s.

## Formate

| Format | Datei | Wofür |
|---|---|---|
| ProRes 422 HQ | `.mov` | ProPresenter, Medienserver, Schnitt |
| HAP / HAP Q | `.mov` | Resolume, Millumin, Medienserver (GPU-Dekodierung) |
| DXV 3 | `.mov` | Resolume (normale Qualität, DXT1) |
| H.264 | `.mp4` | alles andere |
| PNG | `.png` | Folien, Standbild |

Geschrieben wird über **ffmpeg**: in der App über das mitgelieferte LGPL-ffmpeg (eigener Bau in lz-scopes, `LZS_FFMPEG_LICENSE=lgpl`, ohne GPL-Teile), im Browserbetrieb über das ffmpeg im PATH. Das Studio zeigt nur die Formate an, die dieses ffmpeg kann. Das mitgelieferte ffmpeg schreibt ProRes, HAP, HAP Q, HAP Alpha, DXV 3 und PNG selbst. **H.264** kommt ohne x264 vom System: VideoToolbox auf dem Mac, Media Foundation unter Windows, NVENC/AMF mit passender Grafikkarte; die App probiert beim ersten Export, welcher Encoder läuft (`electron/h264.cjs`). Wenn der mitgelieferte Encoder nicht läuft, prüft die App ein separat installiertes ffmpeg im PATH (Linux/macOS zusätzlich /usr/bin, /usr/local/bin und /opt/homebrew/bin; optional absoluter Pfad in `LZ_LOOPS_H264_FFMPEG`). Ein CPU-Encoder wie libx264 oder libopenh264 kann dann MP4 schreiben; das zusätzliche ffmpeg wird weder mitgeliefert noch automatisch installiert. Ohne lauffähigen Encoder erklärt die App die Nachinstallation und deaktiviert H.264, andere Formate bleiben verfügbar. Unter Linux ohne NVIDIA-GPU ist die Nachinstallation eines kompatiblen ffmpeg (z. B. aus der Paketverwaltung) erforderlich. Windows: kompatibles ffmpeg installieren und den bin-Ordner zum PATH hinzufügen; App danach neu starten. Farbraum Rec. 709, Videopegel.

## Free und Pro

LZ Loops startet als **Free**, ohne Ablauf und ohne Konto. In dieser Version sind alle Funktionen in Free enthalten, auch ProRes, HAP, DXV und Videos größer als 1920 × 1080. Eine Pro-Lizenz lässt sich schon einspielen.

Die Lizenz ist eine Datei (`.lzlizenz`). Du spielst sie unter **Free** bzw. **Pro** in der Kopfzeile ein (bei schmalem Fenster unter **Mehr**). Die Prüfung läuft offline, ohne Konto und ohne Bindung an einen Rechner. Ein Kauf enthält 12 Monate Updates. Versionen, die in dieser Zeit erscheinen, bleiben dauerhaft Pro.

Technik: Die Prüfbibliothek ist eine Vendor-Kopie aus `larszu/lz-lizenz` in `web/lizenz/`. Die Anbindung steckt in `web/lizenz-app.js`, die Tests in `tests/lizenz.test.mjs`. Beim Release setzt `scripts/release-datum.mjs` das Erscheinungsdatum aus dem Datum des Release-Tags. `scripts/lizenz-schluessel.mjs` (`npm run lizenz:schluessel`, läuft vor jedem `dist:*` und im Release-Workflow) bricht ab, wenn kein öffentlicher Produktivschlüssel eingetragen ist oder der Testschlüssel aus `lz-lizenz/testvektoren` drinsteht. Pro-Stellen fragen `darfFunktion()` mit den Funktionsnamen aus `lz-lizenz/katalog/produkte.json`. Ob Pro-Funktionen ohne Lizenz gesperrt sind, entscheidet allein der Schalter `lizenzpflicht` im Katalog (`web/lizenz/produkte.json`). Er steht auf `false`: Alles ist frei. Eingeschaltet sperrt er nur die Funktionen, nach denen die App fragt (`PRO_TEXTE` in `web/lizenz-app.js`): ProRes, HAP, DXV und Videos größer als 1920 × 1080.

## Aufbau

- `web/` – Studio (HTML, CSS, JavaScript-Module, WebGL2). `looks.js` enthält Looks, Finishes, Paletten und Regler, `renderer.js` den Renderer (mit Kamera in zwei Durchgängen: Inhalt in einen Zwischenpuffer im Format des Bildschirms, dann die Kamera), `displaycam.js` das Kameramodell als GLSL, `state.js` Zustand, Loop-Code und Titel.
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

Eine neue Version in `scripts/release-version.txt` auf main oder ein Tag `vX.Y.Z` baut über `.github/workflows/release.yml` die beiden dmg (arm64, x64), die exe und das AppImage und hängt sie zusammen mit den ffmpeg-Quellen an die Release. Öffentliche macOS-Releases benötigen Developer-ID-Signierung und Apple-Notarisierung; die Pipeline prüft beide Mac-Architekturen und die Update-Metadaten vor der Veröffentlichung. Lokale Entwicklungsbauten bleiben ohne Secrets ad hoc signiert; Windows-Releases werden unsigniert gebaut.

Fremdbestandteile und ihre Lizenzen: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Lizenz

Proprietär, alle Rechte vorbehalten. Die App darf genutzt werden, auch geschäftlich. Der Quellcode ist zur Einsicht veröffentlicht und nicht Open Source; Weitergabe und Bearbeitung brauchen eine Zustimmung. Nutzungsbedingungen: [LICENSE](LICENSE).
