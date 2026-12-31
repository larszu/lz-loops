# Fremdbestandteile (Third-party notices)

Die Installer liefern die vollständigen Lizenztexte als `legal/THIRD_PARTY_NOTICES.txt` mit (macOS: `LZ Loops.app/Contents/Resources/legal/`, Windows und Linux: `resources/legal/`), daneben `LICENSE.txt`, die Electron- und Chromium-Lizenzen und unter `legal/ffmpeg/` die ffmpeg-Lizenzen mit Quelltextangebot. `node scripts/notices.mjs` erzeugt den Ordner neu (`npm run notices`, läuft in jedem `dist:*`); es nimmt alle npm-Pakete aus `dependencies` samt Unterabhängigkeiten auf und bricht bei GPL/AGPL/LGPL oder fehlendem Lizenztext ab. `tests/notices.test.mjs` prüft, dass jedes dieser Pakete unten in der Tabelle steht.

| Teil | Herkunft | Lizenz |
|---|---|---|
| Scrollansichten in `web/scroll-lyrics.mjs` | [Worship Lyrics von Josh Nassar](https://github.com/JoshNassar94/propresenter-lyrics) | MIT, siehe `licenses/propresenter-lyrics.txt` |
| 4D-Simplex-Rauschen in `web/looks.js` (`snoise`, `grad4`, `permute`, `taylorInvSqrt`) | Ian McEwan, Stefan Gustavson, Ashima Arts – github.com/stegu/webgl-noise | MIT |
| Public Sans (`web/fonts/`) | USWDS | SIL Open Font License 1.1, siehe `web/fonts/OFL.txt` |
| Poppins Bold (`web/fonts/Poppins-Bold.ttf`) | Indian Type Foundry / The Poppins Project Authors | SIL Open Font License 1.1, siehe `web/fonts/Poppins-OFL.txt` |
| DejaVu Sans Bold (`web/fonts/DejaVuSans-Bold.ttf`) | DejaVu fonts team, Bitstream | Bitstream-Vera-Lizenz, siehe `web/fonts/DejaVu-LICENSE.txt` |
| ffmpeg (nur in den Installern) | eigener statischer LGPL-Bau aus larszu/lz-scopes (`scripts/ffmpeg-builds.json`, ohne `--enable-gpl`, ohne x264/x265), mit libsrt (MPL-2.0), mbedTLS (Apache-2.0), snappy (BSD-3-Clause), NVIDIA-/AMD-Encoder-Headern (MIT) | LGPL-3.0-or-later, Quellen an jeder Release |
| Electron (nur in den Installern) | electronjs.org | MIT, Chromium-Lizenzen in `legal/` |
| `@modelcontextprotocol/server`, `@modelcontextprotocol/core` (MCP-Schnittstelle) | npm, Anthropic PBC | Apache-2.0 |
| `zod` | npm, Colin McDonnell | MIT |
| `pngjs` (PNG-Exporte mit Wasserzeichen) | npm, Luke Page, Kuba Niegowski und Mitwirkende | MIT |
| DeckLink-SDK-Header (nur macOS, übersetzt in `bin/lz-deck-out`) | Blackmagic Design, Kopie aus obsproject/obs-studio (`scripts/decklink-sdk.json`) | freie Lizenz der SDK-Header, siehe `licenses/decklink-sdk-headers.txt` |
| Logo (`web/brand/`) | Lars Zumpe Medienproduktion | alle Rechte vorbehalten |

Werkzeuge nur zum Bauen und Prüfen (electron-builder, Playwright) und optionale Programme, die du selbst installierst (whisper.cpp, yt-dlp, Deno, Tesseract, Blackmagic Desktop Video), liegen nicht im Paket.

Alle Looks, Finishes und die übrige Software sind eigene Arbeit. Von altarloops.com wurde nur die öffentliche Produktbeschreibung als Ideenquelle gelesen, kein Code und keine Gestaltung übernommen.
