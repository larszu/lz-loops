# LZ Loops – Handbuch

LZ Loops gestaltet nahtlose, abstrakte Motion-Loops und rendert sie in genau der Größe deines Bildschirms, deiner LED-Wand oder deines Projektors. Dazu gehört ein Lyrics-Editor für Liedtexte mit Timeline, Audio-Timing, Live-Ausgabe und Key/Fill. Die Oberfläche ist deutsch.

Dieses Handbuch beschreibt die Grundbedienung. Der [Schnellstart](../start/README.md) zeigt den Weg vom Loop zum ersten Song und die [Einrichtung von MCP](../start/README.md#mcp). Details zu Audio-Timing, Timecode und Key/Fill stehen im [technischen Archiv](https://github.com/larszu/lz-loops/blob/b16b479a2026215aef94e132d9e5d5291abe802c/README.md).

## Systemvoraussetzungen

| | |
|---|---|
| macOS | macOS 13 Ventura oder neuer, Apple-Chip (arm64) oder Intel (x64). |
| Windows | Windows 10 oder 11, x64. Für Windows auf ARM gibt es kein Paket. |
| Linux | x64, AppImage; aktuelle, noch unterstützte Fassungen von Ubuntu, Fedora oder Debian. |
| Grafik | WebGL2. Die GPU-Last steigt mit Auflösung und Zahl der Ausgänge. |
| Arbeitsspeicher, GPU-Leistung | nicht geprüft; es gibt keine gemessene Mindestangabe. |
| Optional | Blackmagic Desktop Video und eine DeckLink- oder UltraStudio-Karte für Key/Fill über SDI (nur macOS); ein Audioeingang für Live-Untertitel und LTC; whisper.cpp für Audio-Timing; yt-dlp und Deno für den YouTube-Import; Tesseract für Texterkennung. |

Die Mindestversionen der Betriebssysteme stammen aus Electron 45, auf dem die App läuft. Die Installer für Windows und Linux entstehen in der Release-Pipeline und sind auf echter Hardware nicht geprüft.

## Installieren

Unter [Releases](https://github.com/larszu/lz-loops/releases/latest) liegen:

- `LZ.Loops-<version>-arm64.dmg` für Apple-Chips oder `LZ.Loops-<version>-x64.dmg` für Intel-Macs öffnen. Dann LZ Loops in den Programme-Ordner ziehen. Die App ist signiert und von Apple notarisiert, sie öffnet mit normalem Doppelklick.
- `LZ.Loops.Setup.<version>.exe` für Windows: Der Installer zeigt zuerst die Lizenzbedingungen und fragt nach dem Installationsordner.
- `LZ.Loops-<version>.AppImage` für Linux: ausführbar machen und starten.

Alle Pakete enthalten FFmpeg. Für H.264 brauchst du einen funktionierenden System-Encoder oder ein separat installiertes kompatibles FFmpeg.

## Das Studio

![Studio mit Look-Auswahl](bilder/studio.png)

Links läuft die Vorschau des Loops, darunter Abspielposition, Größe, Bildrate und Länge. Rechts wählst du in acht Bereichen:

1. **Look** – einer der eigenen Looks oder **Eigenes Bild oder Video**. **+ Hintergrund gestalten** erzeugt aus einer Skizze einen eigenen Hintergrund.
2. **Finish** – Nachbearbeitung wie Glühen, Film, Raster oder LED, dazu Helligkeit, Kontrast, Sättigung, Vignette und Korn.
3. **Farbe** – 2 bis 5 eigene Farben oder eine Palette.
4. **Bewegung** – Größe, Bewegung, Details, Verwirbelung, Weichheit, Loop-Länge (4–60 s) und Variante.
5. **Text** – optionaler Titel mit Behandlung, Größe, Höhe und Farbe.
6. **Kamera** – „Bildschirm abgefilmt“: der Loop sieht aus wie ein mit dem Handy gefilmter Monitor.
7. **Bildschirm** – Full HD, 4K, hochkant, 21:9, 32:9 oder eine eigene Größe bis 8192 px, Bildrate 23,976–60.
8. **Ausgeben** – Video rendern (einzeln oder als Paket mit Varianten) oder ein PNG-Standbild speichern.

Die Dateien landen in `Filme/LZ Loops` (Windows: `Videos\LZ Loops`) und werden nie überschrieben; jede neue Datei bekommt eine fortlaufende Nummer.

In der Kopfzeile:

- **Ausgabe** öffnet den Loop in einem eigenen Fenster für einen zweiten Bildschirm, Doppelklick schaltet auf Vollbild.
- **Code kopieren** / **Code einfügen** tauscht ein Design als kurzen Loop-Code aus.
- **A**, **☀**, **☾** stellt die Oberfläche automatisch, hell oder dunkel.

**Design sichern** legt bis zu 50 Designs im lokalen Profil ab. Derselbe Name aktualisiert das vorhandene Design. Bei voller Liste entfernst du zuerst ein Design oder kopierst den Loop-Code. Sichere eigene Bild- und Videodateien separat. Der Code enthält diese Dateien nicht.

## Mehrere Displays und Projektoren

![Displays einrichten](bilder/displays.png)

**Displays** teilt die Gesamtfläche auf mehrere Ausgänge auf. Ausschnitte verschiebst du in der linken Karte oder gibst sie in Prozent ein. Rechts passt du je Ausgang die vier Ecken, Drehung, Helligkeit und weiche Kanten für überlappende Beamer an. **Testbild** hilft beim Ausrichten, **Alle starten** öffnet alle Ausgänge, **Alles schwarz** schaltet sie dunkel.

Nach einem Neustart bleiben alle Ausgänge geschlossen. Prüfe vor dem Start die Zielbildschirme. Wenn du zuerst **Alles schwarz** aktivierst, bleibt das Bild auch beim Öffnen dunkel, bis du den Haken entfernst. Trennt sich ein fest zugewiesener Bildschirm, schließt die Desktop-App dessen Ausgabefenster. Öffne **Displays** nach dem Anschließen erneut und starte den Ausgang von Hand.

## Lyrics

![Lyrics-Editor](bilder/lyrics.png)

**Lyrics** öffnet den Editor für Liedtexte in einem zweiten Fenster. Oben stehen Speichern, Live, Exportieren und die Projektverwaltung, links die Vorschau, rechts die Eigenschaften von Song, Projekt, Ebene und Clip, unten die Timeline mit Audio, Text- und Hintergrundspuren. **Audio laden**, **Audio-Timing** und **Text importieren** füllen die Timeline. **Live** gibt Texte während des Gottesdienstes oder der Veranstaltung aus, auch als Key und Fill.

### Eine frühere Fassung wiederherstellen

Wenn du ein Lyrics-Projekt unter demselben Namen erneut speicherst, bewahrt LZ Loops die letzte abweichende Fassung neben der Projektdatei auf. Das gilt auch für die automatischen Sicherungen. Ein Klick auf **Speichern** ohne Änderungen behält die vorhandene Vorgängerversion.

1. Speichere offene Änderungen und wähle **Lyrics → Öffnen → Vorherige Fassungen**. Der Bereich erscheint, sobald es eine Vorgängerversion gibt.
2. Wähle die Sicherung anhand von Dateiname und Sicherungszeit. Sie öffnet sich als Kopie mit einer eigenen Kennung. Prüfe Text, Zeiten und Medien.
3. Klicke **Speichern**, um die Kopie als neues Projekt abzulegen. Die bisherige Projektdatei bleibt erhalten.

Pro Datei gibt es eine Vorgängerversion mit der Endung `.lyricstudio.json.lz-prev`. Sie verweist auf dieselben lokalen Medien. Für den Wechsel auf einen anderen Rechner kannst du ein Projektpaket anlegen. Änderungen seit der letzten erfolgreichen Sicherung können bei einem Absturz verloren gehen.

### Ein Lyrics-Projekt mitnehmen

1. Lade das Projekt und warte, bis das Audio vollständig geladen ist. Öffne **Lyrics → Öffnen → Projektpaket** und klicke **Paket speichern**. Wähle einen Zielordner. Die App legt darin einen neuen Ordner an.
2. Kopiere den vollständigen neuen Ordner auf den Zielrechner. Er enthält das Projekt mit eingebetteten Bildern und Schriften, gegebenenfalls das lokale Audio, Hinweise zu Nutzungsrechten und Prüfsummen. Installiere benötigte Systemschriften auch auf dem Zielrechner. Gib nur Inhalte weiter, für die du die passenden Rechte hast.
3. Wähle **Paket öffnen** und den Ordner, in dem `Paket.json` liegt. LZ Loops prüft die Dateien und öffnet das Projekt als Kopie. Prüfe die Wiedergabe und speichere die Kopie unter einem neuen Namen.

Der Bereich erscheint in Umgebungen mit Unterstützung für die lokale Ordnerauswahl. **Als Datei herunterladen** sichert weiterhin nur die Projektdatei. Bewahre dann auch den zugehörigen Medienordner auf. Ein Projektpaket enthält keine Softwarelizenz. Die Prüfsummen erkennen unvollständige Kopien. Öffne nur Pakete aus vertrauenswürdigen Quellen.

## Free und Pro

![Lizenzdialog](bilder/lizenz.png)

LZ Loops startet als **Free**, ohne Ablauf und ohne Konto. In dieser Version sind alle Funktionen in Free enthalten, auch ProRes, HAP, DXV und Videos größer als 1920 × 1080.

Die Lizenz ist eine Datei (`.lzlizenz`). Ein Klick auf **Free** bzw. **Pro** in der Kopfzeile öffnet den Lizenzdialog; dort wählst du die Datei oder fügst ihren Text ein und drückst **Lizenz einspielen**. Die Prüfung läuft offline, ohne Konto und ohne Bindung an einen Rechner. Ein Kauf enthält 12 Monate Updates; Versionen aus dieser Zeit bleiben dauerhaft Pro. **Lizenz entfernen** setzt die App auf Free zurück.

## Updates

Die App sucht nicht selbst nach Updates. Neue Versionen gibt es unter [Releases](https://github.com/larszu/lz-loops/releases/latest); die neue Version über die alte installieren.

## Wenn etwas hängt

- **Ein Fenster stürzt ab** (Grafiktreiber, Speicher): LZ Loops meldet „Dieses Fenster ist abgestürzt“ und bietet **Neu laden** oder **Schließen** an. Was seit dem letzten Speichern geändert wurde, kann fehlen.
- **Ein Format fehlt beim Rendern**: Das Studio zeigt nur Formate an, die das mitgelieferte ffmpeg schreiben kann. **Lyrics › System prüfen** listet Formate und optionale Programme.
- **Ausgabe ruckelt**: kleinere Bildschirmgröße wählen oder weniger Ausgänge gleichzeitig öffnen.

## Lizenz und Fremdbestandteile

Die Nutzungsbedingungen zeigt der Windows-Installer vor der Installation an. Im Programmordner liegen unter `legal/` die Lizenz (`LICENSE.txt`), die Lizenztexte aller mitgelieferten Fremdbestandteile (`THIRD_PARTY_NOTICES.txt`) und unter `legal/ffmpeg/` die Lizenzen und das Quelltextangebot für FFmpeg (LGPL-3.0 oder neuer). Übersicht: [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).

Die Bilder in diesem Handbuch erzeugt `node scripts/handbuch-bilder.mjs` aus dem laufenden Studio.
