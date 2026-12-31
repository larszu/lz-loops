# Verkaufsreife: Lizenzen, Updates, Absturzverhalten, Installer

Technischer Stand für den Verkauf von LZ Loops. Bedienung: [Handbuch](handbuch/README.md).

## Drittlizenzen

`node scripts/notices.mjs` (läuft in jedem `npm run dist:*`) schreibt `vendor/legal/`, das electron-builder als `<resources>/legal/` ins Paket legt. `afterPack` in `electron-builder.cjs` bricht ab, wenn eine der Pflichtdateien fehlt.

| Datei im Paket | Inhalt |
|---|---|
| `legal/LICENSE.txt` | eigene Lizenz (`LICENSE`) |
| `legal/THIRD_PARTY_NOTICES.txt` | Simplex-Rauschen (MIT), Public Sans und Poppins (OFL 1.1), DejaVu Sans (Bitstream Vera), DeckLink-SDK-Header, alle npm-Pakete aus `dependencies` samt Unterabhängigkeiten mit vollem Lizenztext |
| `legal/LICENSE.electron.txt`, `legal/LICENSES.chromium.html` | Electron und Chromium |
| `legal/ffmpeg/` | LGPL-3.0 (mit dem GPL-3.0-Text, auf dem sie aufbaut) und weitere Lizenztexte des ffmpeg-Baus, `SOURCE.txt` mit Quelltextangebot |

Übersicht für Menschen: [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). `tests/notices.test.mjs` schlägt fehl, wenn ein ausgeliefertes npm-Paket dort fehlt, keinen Lizenztext hat oder unter GPL/AGPL/LGPL steht.

Bewertung der ausgelieferten Teile:

- **ffmpeg (LGPL-3.0-or-later, statisch, ohne x264/x265)**: seit 0.2.2 der LGPL-Bau aus lz-scopes (`LZS_FFMPEG_LICENSE=lgpl`). Er läuft als eigenes Programm (`resources/ffmpeg/ffmpeg[.exe]`), wird per Prozess aufgerufen und nicht gelinkt und lässt sich durch einen eigenen Bau ersetzen. H.264 kommt aus dem mitgelieferten System-Encoder (VideoToolbox, Media Foundation, NVENC, AMF), sofern ein Probe-Encode funktioniert. Andernfalls kann der Nutzer ein kompatibles FFmpeg auf seinem Rechner separat installieren, z. B. mit CPU-H.264. Dieses externe Programm wird nicht mitgeliefert oder automatisch installiert. Ohne lauffähigen Encoder erklärt die Oberfläche die nötige Einrichtung; ein eigenständiges H.264-Paket für Rechner ohne Hardwareencoder ist damit noch nicht sichergestellt. Pflichten: Lizenztexte (erfüllt), Quellarchive samt Bauskript an jeder Release (`release.yml`, Job `sources`). `scripts/ffmpeg-fetch.mjs` lehnt Bauten mit `--enable-gpl`, `--enable-nonfree`, x264 oder x265 ab.
- **DeckLink-SDK-Header (nur macOS)**: Blackmagic stellt die Include-Dateien und `DeckLinkAPIDispatch.cpp` unter eine freie Lizenz (Weitergabe und Bearbeitung erlaubt, Hinweis in Quelltextkopien); `bin/lz-deck-out` ist übersetzter Objektcode, der Hinweis liegt trotzdem bei. Der Treiber Blackmagic Desktop Video ist nicht im Paket; der Nutzer installiert ihn selbst. Die Header kommen als geprüfte Kopie aus obsproject/obs-studio (`scripts/decklink-sdk.json`, Git-Blob-Hashes).
- **npm**: `@modelcontextprotocol/server` und `@modelcontextprotocol/core` (Apache-2.0, ohne NOTICE-Datei), `zod` (MIT).
- **Schriften**: OFL 1.1 erlaubt das Einbetten in Software mit Lizenztext (erfüllt).
- **Nicht im Paket**: electron-builder und Playwright (Bauwerkzeuge), whisper.cpp, yt-dlp, Deno, Tesseract (installiert der Nutzer selbst).

## Update-Kanal

Öffentliche Builds werden weiter manuell von der Release-Seite aktualisiert. Die vorhandenen Blockmaps und YAML-Dateien enthalten keine vertrauenswürdige Signatur des Veröffentlichungstermins. Für interne Desktop-Tests gibt es eine [abschaltbare Suche mit signiertem Katalog](update-pruefung.md). Sie ist ohne fest eingebauten Dienst und öffentlichen Update-Schlüssel inaktiv. Eine geprüfte Datei lässt sich im Download-Ordner anzeigen. Die Installation bleibt manuell. Produktionssignierung, Freigabe und Plattformabnahme stehen aus.

## Lokale Daten beim Neustart

Die Desktop-App merkt sich den Port in `userData/studio-port`. Ist er belegt, lauscht der eigene Server vorübergehend auf einem freien Port. Electron leitet Studio-Anfragen intern dorthin und behält für alle Fenster die gespeicherte Adresse bei. Damit haben Entwürfe, Designs, Display-Zuordnungen und Bilder in IndexedDB weiterhin denselben Ursprung. Beim nächsten Start versucht die App wieder den gespeicherten Port. Die [interne Vorschau](paid-preview.md) verwahrt die Lizenz zusätzlich unabhängig vom Port im Profil.

Diese Änderung führt getrennte Datenbestände früherer Versionen nicht nachträglich zusammen. Im separaten Webbrowser hängt der Speicher weiterhin von Profil und Adresse ab. Lyrics-Projektdateien liegen unter `Dokumente/LZ Loops/Lyrics`.

## Absturzverhalten

- **Fenster stürzt ab** (`render-process-gone`, z. B. Grafiktreiber, Speicher, Renderer beendet): `electron/main.cjs` zeigt „Dieses Fenster ist abgestürzt.“ mit Grund und den Knöpfen **Neu laden** und **Schließen**. Geprüft mit `webContents.forcefullyCrashRenderer()` in der Desktop-App: Dialog erscheint, **Neu laden** lädt das Studio neu.
- **Fehler im Hauptprozess** (`uncaughtException`): Electron zeigt seinen eigenen Fehlerdialog („A JavaScript error occurred in the main process“, englisch) mit Stacktrace; die App läuft weiter, soweit der Fehler das zulässt.
- **JavaScript-Fehler im Studio**: Das Studio ist ohne Framework geschrieben (kein React, also keine ErrorBoundary). Fehler einzelner Aktionen erscheinen als Hinweis in der Oberfläche, wo der Code sie abfängt (Export, Lizenz, Medien); ein globaler Fehlerhinweis für nicht abgefangene Fehler fehlt.
- **ffmpeg bricht ab**: Der Server löscht die unvollständige Datei und meldet den Fehler mit den letzten Zeilen der ffmpeg-Ausgabe.

## Installer und Lizenzfenster

| Paket | Lizenzfenster | Inhalt |
|---|---|---|
| Windows (NSIS, `oneClick: false`) | ja | `build/LICENSE-ENTWURF.txt`: gemeinsamer EULA-ENTWURF (Lizenzbedingungen Fassung 0.2 vom 22.12.2026 aus larszu/lz-lizenz, `rechtstexte/`), deutsch und englisch, als Entwurf gekennzeichnet; UTF-8 mit BOM für NSIS |
| macOS (DMG, ZIP) | nein | DMG ohne `license` |
| Linux (AppImage) | nein | AppImage hat kein Lizenzfenster |

Der Entwurf ersetzt im Installer die bisherige `LICENSE` (Gratis-Nutzungsrecht ohne Free/Pro). `legal/LICENSE.txt` im Paket und `LICENSE` im Repo sind weiterhin dieser alte Text. Welche Fassung für die Verkaufsversion gilt, entscheidet die Endfassung der Lizenzbedingungen.

## Free/Pro

Prüfbibliothek: Vendor-Kopie von `pakete/lizenz-ts` aus larszu/lz-lizenz in `web/lizenz/`, Anbindung `web/lizenz-app.js`, Lizenzdialog in `web/index.html`, Tests `tests/lizenz.test.mjs`. Die Lizenzpflicht ist im öffentlichen Katalog ausgeschaltet. Die [interne Vorschau](paid-preview.md) prüft Lizenzdatei, Exportformate, Auflösung und den Zugang zu Lyrics, Videowand und MCP lokal. In der internen Vorschau enthält Free Strom, Verlauf und die Text-Timeline. H.264 und PNG bis Full HD tragen nur beim Free-Export ein Wasserzeichen. Die Freigabe für den Verkauf steht aus ([#11](https://github.com/larszu/lz-loops/issues/11)).
