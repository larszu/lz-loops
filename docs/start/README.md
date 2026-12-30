# LZ Loops · Vom Hintergrund zum ersten Einsatz

[English](en.md) · [Download v0.3.0](https://github.com/larszu/lz-loops/releases/tag/v0.3.0) · [MCP einrichten](#mcp) · [Handbuch](../handbuch/README.md)

Du bereitest den Beginn einer Veranstaltung vor. Der Hintergrund läuft zwölf Sekunden lang, alle vier Sekunden wechselt der Text. Dafür brauchst du nur die beiden Editoren von LZ Loops. Dein eigener MCP-Client kann dir denselben Entwurf als neue Projektdatei anlegen.

## Den Loop gestalten

1. Wähle im Studio **Look → Schleier** aus den 13 Looks. Unter **Farbe** stellst du dunkles Blau und Türkis ein. Setze die Länge unter **Bewegung** auf zwölf Sekunden.
2. Wähle unter **Bildschirm** die Pixelmaße der LED-Wand oder des Projektors. Prüfe mit **Ausgabe** auf einem zweiten Bildschirm, wie der Loop am Übergang aussieht.
3. **Code kopieren** sichert die Designparameter zum Wiederverwenden. Eigene Bild- und Videodateien musst du separat aufbewahren.

![Loop-Studio mit Vorschau, Look-Auswahl und Ausgabe für den zweiten Bildschirm](../screenshots/studio-dunkel.png)

## Drei Zeilen timen

Öffne **Lyrics**. Speichere einen eventuell offenen Entwurf, wähle **Neu** und stelle unter **Projekt → Länge (s)** zwölf Sekunden ein. Klicke **Loop aus Studio**. Füge über **Text importieren** diese drei Zeilen ein.

```text
Der Saal wird leise
Die Bühne wird blau
Der Abend beginnt
```

Wähle **Direkt auf die Timeline**, stelle bei Abspielposition null vier Sekunden je Zeile ein und klicke **Importieren**. Prüfe die Wechsel bei Sekunde 4 und 8. Unter **Song bearbeiten → Lyrics-Ansicht** kannst du auch rollende Zeilen ausprobieren. Speichere das Projekt. Mit **Live** öffnest du die Ausgabesteuerung, mit **Exportieren** erstellst du Dateien für die weitere Produktion.

![Abendlicht im Lyrics-Editor mit drei viersekündigen Clips über dem Loop Schleier](abend.png)

*So sieht die mit MCP erzeugte Variante im Editor aus. Die Endung des Projektnamens wird bei jeder Kopie neu vergeben.*

## MCP

Der lokale Server für das Model Context Protocol (MCP) läuft über die Standardein- und -ausgabe (stdio). Du brauchst Node.js ab Version 22 und einen Client mit stdio-Unterstützung.

1. Wähle **Lyrics → System prüfen → MCP-Konfiguration kopieren**. Übernimm den Eintrag für `lz-loops` in deinen Client. Falls dein Client ein anderes Format verwendet, übertrage Befehl, Argumente und Umgebungsvariablen aus `command`, `args` und `env`. Halte lokale Pfade privat.
2. Verbinde den Client und rufe `lz_catalog` mit `{}` auf. Du solltest 13 Looks sehen, darunter `schleier`. Mit `lz_loop` erhältst du einen Code für **Code einfügen**.
3. Verwende den Inhalt von [abend.json](abend.json) als Argumente für `lz_compose`. Der Aufruf legt eine neue Datei an. Öffne sie unter **Lyrics → Öffnen**. Die JSON-Beispieldatei selbst enthält nur die Werkzeugparameter.
4. Übergebe den zurückgegebenen Dateinamen als `file` an `lz_read` oder `lz_srt`, um die Zeiten zu prüfen. Für eine Variante mit größerer Schrift rufe `lz_compose` mit `base` (dieser Dateiname), einem neuen `title` und `style` mit `size` 9 auf. Das Original bleibt erhalten.

`lz_list` findet gespeicherte Projekte und importiertes Audio. `lz_align` braucht zusätzlich eine lokale Whisper-Einrichtung. MCP kann gespeicherte Inhalte lesen und neue Dateien anlegen. Die Live-Ausgabe steuerst du selbst in der App.

**Datenschutz und Kosten.** Verbinde nur vertrauenswürdige Clients. Prüfe vorab, welche Daten dein Agent an seinen Anbieter weitergibt und was er kostet. Für das Beispiel brauchst du keinen Bilddienst. Erst mit `LZ_LOOPS_MCP_IMAGES=1` im MCP-Prozess erscheint `lz_image`. Externe Anbieter können den Prompt verarbeiten und Gebühren berechnen. Verwende dafür nur eigene Schlüssel in der lokalen Umgebung.

## Vor dem Einsatz

- Die Oberfläche ist deutsch. Die öffentliche [Version 0.3.0 vom 28.12.2026](https://github.com/larszu/lz-loops/releases/tag/v0.3.0) ist kostenlos. v0.2.2 ist älter, v0.2.3 war ein Entwurf. Wähle das passende Paket für macOS (Apple-Chip oder Intel), Windows x64 oder Linux x64 (AppImage).
- Prüfe WebGL2 und die tatsächliche Ausgabe auf deinem Rechner. **System prüfen** zeigt verfügbare Encoder und optionale Werkzeuge an. H.264 erfordert einen geeigneten Encoder. Teste Key/Fill mit deinen Ausgängen, bei DeckLink mit kompatibler Hardware und Treiber auf macOS.
- Verwende nur eigene oder freigegebene Texte, Medien und Aufnahmen. Prüfe die Rechte für Import, Projektion, Stream und Export getrennt.
- [Geplant](https://github.com/larszu/lz-loops/issues/27) sind unter anderem Ablaufpläne, ein privater Bühnenmonitor und eine Tablet-Fernsteuerung. Diese Funktionen gehören nicht zu v0.3.0.
