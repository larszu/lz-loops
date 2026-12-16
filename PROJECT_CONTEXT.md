# PROJECT_CONTEXT – lz-loops

Stand 2026-12-16 · erzeugt aus Issues, PRs, Doku, git log, Memory (keine Chats) · Verifikationsstatus je Punkt: getestet / nur gebaut / unklar

## Zweck, Zielgruppe, Reife, Version
- Studio für nahtlose abstrakte Motion-Loops (Gottesdienst, Bühne, LED-Wand) im Browser, Export in Bildschirmgröße als ProRes, HAP, DXV, H.264, PNG; dazu Lyrics-Editor (Timeline, Audio-Timing, Live-Ausgabe, Key/Fill, Resolume-Export) (README).
- Zielgruppe: Technik- und Medienteams in Gemeinden, Veranstaltungen, Theater (README). Idee: eigener Nachbau eines kommerziellen Loop-Studios (Altar Loops) mit eigenen Grundlagen (Memory: lz-loops; Nutzerwunsch).
- Repo öffentlich einsehbar, Lizenz proprietär, Nutzung auch geschäftlich erlaubt (README, LICENSE). Hinweis: Memory führt das Repo noch als "privat" (Stand 10.12.).
- Version: v0.2.0 (Latest, 2026-12-13); v0.1.0 steht als Draft (gh release). Desktop-App: macOS arm64, Windows x64, Linux AppImage (README).
- Reife: sehr jung (17 Commits flach, 7 PRs, seit 2026-12-10), Vorabversion 0.x.

## Entscheidungen (Datum, Quelle, wer)
- 2026-12-10: Eigenes Studio statt Fremdprodukt; Ablauf Look, Finish, Farbe, Bewegung, Text, Bildschirm; Loop-Code `LZL1.` (Memory: lz-loops; Nutzer-Auftrag, KI-Umsetzung).
- 2026-12-10: Nahtlosigkeit nur über ganzzahlige Phasenfaktoren (cos/sin(TAU*phase*k)); jeder Look x Finish wird auf Phase 0 = 1 geprüft (Memory: lz-loops, tests/browser.mjs).
- 2026-12-10: Desktop-App mit dmg, exe, AppImage bei jedem Release (PR #2); Export-Fehler werden gemeldet statt Timeout (PR #1).
- 2026-12-10: Kamera "Bildschirm abgefilmt" aus lz-display-cam und eigenes Bild/Video als Quelle (PR #3).
- 2026-12-13: Version 0.2.0: Mitsingtexte mit lernendem Vorlauf, LTC, Key/Fill, DeckLink, MCP, mehrere Displays, Hintergründe aus Skizzen (Commit 4df367d, 0e47457).
- 2026-12-15: README mit Zielgruppe, Systemvoraussetzungen, Lizenz (PR #5).
- 2026-12-16: Free/Pro mit lz-lizenz: Free H.264 und PNG bis 1920x1080, Pro ProRes/HAP/DXV und größer; Lizenzdatei .lzlizenz, offline geprüft, ohne Kopierschutz, 12 Monate Updates (PR #6, README). Server prüft Formate bewusst nicht (PR #6).
- 2026-12-16: Release-Signierung per Secrets (PR #8).
- Server in Standardbibliothek-Node, Port 4197, Ausgabe ~/Movies/LZ Loops, nie überschreiben (_001) (Memory: lz-loops, README).

## Abgelehnt oder verworfen (mit Grund)
- Kopierschutz oder Rechnerbindung: bewusst nicht, "kein Kopierschutz-Theater" (PR #6).
- Kachelung über 8192 px: nicht umgesetzt, Grenze 8192 px (Memory: lz-loops; Altar wirbt mit 12K).
- HAP im mitgelieferten ffmpeg: fehlt, weil ohne Snappy gebaut (README, Memory).
- Geschlossene Issues "not planned": keine vorhanden (nur #4 offen, sonst keine Issues).

## Bekannte Bugs und Grenzen
- Mac-App nicht notariell beglaubigt: Rechtsklick > Öffnen beim ersten Start (README); Signierung per Secrets vorbereitet (PR #8), Secrets nicht belegt gesetzt.
- Videoexport schreibt das gesamte Design ohne Projektionskorrektur (README, Mehrere Displays).
- GPU-Last steigt mit Auflösung und Anzahl der Ausgänge (README).
- Exportgrenze 8192 px; sehr breite LED-Wände: KI-Bild mittig beschnitten, lokale Bilder bis 4096 px (README).
- In CI läuft Export im Software-WebGL, daher Vorschau während Export pausieren (Memory: lz-loops).
- Loop-Code enthält keine Bild-/Videodaten (README).
- Pro-Katalog nennt weitere Pro-Funktionen (alle Looks, Mitsingtexte, LTC, Key/Fill, DeckLink, Videowand, MCP, Wasserzeichen), gesperrt sind bisher nur Format und Größe (PR #6).

## Verifikationsstand je Kernfunktion
| Funktion | Stand | Beleg |
|---|---|---|
| Looks x Finishes, Naht (Phase 0) | getestet | tests/browser.mjs, Memory |
| Export H.264/ProRes/DXV/PNG | getestet (CI, Software-WebGL) | CI main grün (Run 49812565877), PR #1 |
| HAP-Export | unklar, ffmpeg kann es nicht | README |
| Kamera "Bildschirm abgefilmt", eigenes Bild/Video | getestet (Browserprüfung) | PR #3, Commit 4ca0f6f |
| Lyrics-Editor, Audio-Timing (whisper), Live-Untertitel | nur gebaut/Browserprüfung; ohne Realeinsatz | Commits 0e47457, c573038 |
| LTC, Key/Fill, DeckLink (nur Mac), MCP | nur gebaut, Hardware unklar | Commit 4df367d, README |
| Mehrere Displays/Projektoren, Kantenblend | nur gebaut/Browserprüfung, Anlage unklar | README |
| Free/Pro-Schranke, Lizenzdialog | getestet (73 Tests, 10 Dialoge x 5 Größen) | PR #6 |
| Desktop-App dmg/exe/AppImage | gebaut; Start auf Windows/Linux unklar | PR #2, Release v0.2.0 |
| Signierung/Notarisierung | nur gebaut (Workflow) | PR #8 |

## Abhängigkeiten zu anderen LZ-Repos
- lz-lizenz: Prüfbibliothek als Vendor-Kopie in web/lizenz/ (PR #6, web/lizenz/HERKUNFT.md).
- lz-display-cam: Bildmodell der Kamera, dasselbe wie das DCTL (README).
- lz-scopes: mitgeliefertes GPLv3-ffmpeg (README).
- resolume-lyrics/studio: Exportprinzip als Vorbild (Memory: lz-loops).
- lz-presenter/Key-Fill-Ausgabe: unbelegt.

## Offene Punkte (Issues)
- #4 "bibeltexte": Inhalt nur ein Link zu ariascreen.com (Ideenablage ohne Beschreibung); Umfang unbelegt.
- Release v0.1.0 steht als Draft (Löschen/Veröffentlichen unentschieden, unbelegt).
- Release-Notizen v0.2.0 nennen nur PR #2 und #3, nicht den Funktionsumfang aus Commit 4df367d.

## Widersprüche Doku/Code
- PR #6 trägt den Titel "(nicht mergen)" und den Text "erst wenn Preise, Rechtstexte und Produktivschlüssel stehen; SCHLUESSEL ist leer", wurde aber am 2026-12-16 10:40 UTC gemergt; in web/lizenz-app.js ist SCHLUESSEL mit einem Schlüssel (lz-2027-a) belegt, README beschreibt Free/Pro als gültig. Ob Preise und Rechtstexte stehen: unbelegt.
- package.json 0.2.0 entspricht dem Release; kein Widerspruch.
- Memory nennt das Repo privat, GitHub zeigt PUBLIC.
