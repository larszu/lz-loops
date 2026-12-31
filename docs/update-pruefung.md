# Desktop-Updates prüfen und manuell installieren

Dieser Teil von [#18](https://github.com/larszu/lz-loops/issues/18) ist nur für interne Testbauten vorbereitet. Öffentliche Builds und der Browser haben keine Update-Suche. Der öffentliche Release-Workflow und die Lizenzpflicht bleiben unverändert. Es ist noch kein Produktionsschlüssel für Updates in der App hinterlegt.

## Signiertes Manifest

Das Format folgt der Aufteilung von LZ Scopes in `payload` und `signature`. Die Signatur gilt für den unveränderten UTF-8-Text von `payload`. Dieser enthält Produkt, stabilen Kanal, Version, tatsächliches Veröffentlichungsdatum, Versionshinweise und sechs vollständige Pakete. Jedes Paket hat Betriebssystem, Architektur, Format, Dateinamen, Bytezahl und SHA-256. Unterstützt sind DMG und ZIP für macOS arm64 und x64, das NSIS-Setup für Windows x64 und das AppImage für Linux x64. Blockmaps und YAML-Dateien dienen der bestehenden Bauprüfung. Der neue Prüfer lädt keine Teilupdates.

## Paketdatum und Prüfsummen abgleichen

Auf jedem nativen Baurechner nach der Paketprüfung ein Bauprotokoll erzeugen. Das Ausgabeverzeichnis muss genau eine Architektur mit der entpackten App und den fertigen Installationsdateien enthalten. Der letzte Parameter bezeichnet den tatsächlich gebauten Git-Commit. Beispiel für Linux mit Bash außerhalb von GitHub Actions

```sh
node scripts/update-record.mjs release linux-x64 "$(git rev-parse HEAD)" > linux-x64.json
```

Diesen Schritt für `linux-x64`, `win32-x64`, `darwin-arm64` und `darwin-x64` mit dem jeweiligen Zielnamen ausführen. Die JSON-Dateien in UTF-8 ohne BOM speichern. Das Werkzeug liest Version und Lizenzdatum aus der entpackten `app.asar`, vergleicht das Lizenzmodul byteweise mit der MCP-Kopie und berechnet Größe und SHA-256 der fertigen Installationsdateien. Es nimmt nur die bisherige öffentliche Lizenzkonfiguration an. Die interne Paid-Preview bleibt ausgeschlossen.

Der Signierschritt erwartet alle vier Protokolle mit dem jeweiligen Zielnamen und der Endung `.json` zusammen mit den sechs Paketen, den vorhandenen YAML-Dateien und Blockmaps in einem vertrauenswürdigen lokalen Ordner. Er berechnet die Prüfsummen erneut und vergleicht Version, Commit und Lizenzdatum aller vier Bauten mit der Freigabe. Ein manuell eingetragenes `packagedDate` reicht nicht mehr. Synthetisches Beispiel für `release.json`

```json
{"version":"1.0.0","date":"2027-01-15","commit":"0123456789abcdef0123456789abcdef01234567","notes":"Interner Test"}
```

```sh
node scripts/update-manifest.mjs pakete release.json /pfad/zum/update-public.pem lz-loops-update.json < /privater/pfad/update-private.pem
```

Die Protokolle sind keine signierten Herkunftsnachweise. Die Baurechner und die Übertragung zum Signierer müssen vertrauenswürdig sein. Das Werkzeug entpackt die finalen Installer nicht erneut. Die Freigabe muss das tatsächliche Veröffentlichungsdatum festlegen und bei einer Verschiebung einen Neubau veranlassen.

Die Pull-Request-CI übergibt die vier Protokolle als Job-Ausgaben an `update-rehearsal`. Der Test verwendet das im Quellstand hinterlegte Datum, signiert den vollständigen Paketsatz mit einem flüchtigen Testschlüssel und prüft die Auswahl aller sechs Pakete am letzten abgedeckten Tag. Er lädt keine Installer hoch und veröffentlicht kein Manifest. Der öffentliche Release-Workflow bleibt unverändert.

Nur für isolierte Testbauten verwenden. Der private Ed25519-Schlüssel kommt über die Standardeingabe. Schlüssel außerhalb von Repository, App, Buildausgaben und Protokollen halten. Einen eigenen Update-Schlüssel getrennt von der Lizenzprüfung verwenden. Der Signierer prüft das Ergebnis gegen den separat bereitgestellten öffentlichen Schlüssel und überschreibt keine vorhandene Manifestdatei.

## Desktop-Prüfung

- `selectUpdate` erhält die Manifeste, einen unabhängig vertrauenswürdigen öffentlichen Ed25519-Schlüssel als Node-KeyObject, installierte Version, Plattform, Architektur, Paketformat und den Status aus der lokalen Lizenzprüfung im Hauptprozess. Die Auswahl erfolgt numerisch. Alte oder gleichlautende Versionen lösen kein Update aus. Fehlerhafte Manifeste brechen die Auswahl ab.
- Bei aktiver Lizenzpflicht entscheidet das signierte Datum einschließlich `updatesBis`. Auch nach Ablauf des Zeitraums ist ein damals abgedecktes Update möglich. Ohne bestätigte Berechtigung gibt es kein Angebot für ein geschütztes Paket. Der getrennte Wiederabruf alter Pakete gehört zum geschützten Download-Dienst.
- `stagePackage` übernimmt einen bereits autorisierten Datenstrom und ein privates Verzeichnis. Es prüft Länge und SHA-256 beim Schreiben. Erst nach vollständiger Prüfung erscheint der endgültige Name. Abbruch, Überlänge, beschädigte Daten oder ein belegter Dateiname lassen bestehende Dateien unverändert. Das Zielsystem muss Hardlinks unterstützen. `verifyPackage` prüft die gespeicherte Datei erneut vor der manuellen Übergabe.

## Interner Desktop-Bau

Beim Aufruf von `electron-builder` mit `--publish never` lassen sich zwei Werte zusammen setzen.

- `LZ_LOOPS_UPDATE_ORIGIN` ist die feste HTTPS-Origin des geprüften Dienstes, ohne abschließenden Schrägstrich, Pfad, Zugangsdaten oder Suchparameter.
- `LZ_LOOPS_UPDATE_PUBLIC_KEY` ist der öffentliche Ed25519-Schlüssel im Format SPKI/DER, Base64 ohne Zeilenumbrüche. Er muss zum öffentlichen PEM des Signierschrittes gehören.

Der Bau prüft beide Werte und bindet sie in das Paket ein. Zur Laufzeit werden keine Umgebungsvariablen zur Wahl des Dienstes ausgewertet. Das laufende Studio erhält weder Schlüsselmaterial noch ein frei wählbares Download-Ziel. Der öffentliche Release-Job lehnt diese Testkonfiguration ab. Ohne beide Werte bleibt die Funktion ausgeblendet.

1. Im Studio unter **Updates** (kleine Fenster unter **Mehr**) die Suche manuell starten. **Beim Start nach Updates suchen** ist anfangs ausgeschaltet. Diese Einstellung gilt pro Benutzerprofil. Beim Start mit aktivierter Suche gibt es maximal einen Abruf, ohne Dialog, Download oder Neustart.
2. Die Suche lädt nur `GET /updates/lz-loops/stable.json` von der eingebauten Origin. Erwartet wird ein JSON-Array von höchstens 256 signierten Manifesten, insgesamt höchstens 2 MiB. Die App sendet dabei keine Lizenz. Die Auswahl erfolgt lokal. Der Dialog zeigt Version, Kanal, Datum, Änderungen, System, Architektur, Paketformat und Größe.
3. **Herunterladen** öffnet eine native Rückfrage. Öffentliche Testpakete stammen von `/updates/lz-loops/v<VERSION>/<DATEINAME>`. Im internen Paid-Preview wird nach Zustimmung die lokal erneut geprüfte Lizenz im Anfragekörper an den [geschützten Dienst](https://github.com/larszu/lz-lizenz/blob/main/docs/geschuetzte-downloads.md) übermittelt. Nur bei Übereinstimmung der Paketdaten mit dem Manifest folgt der Paketabruf. Weiterleitungen und Ausweichen auf öffentliche Pakete sind ausgeschlossen.
4. Eine neue Untermappe im Download-Ordner hält das geprüfte Paket. **Abbrechen** verwirft den angefangenen Download. **Im Ordner anzeigen** prüft die gespeicherte Datei und gegebenenfalls die Berechtigung erneut. Die App startet weder das Paket noch einen Neustart. Bei laufender Ausgabe, geöffneten Lyrics, aktiver Audiowiedergabe oder Export warten, bis der Betrieb beendet ist. Arbeit sichern, App beenden und erst dann manuell installieren.

## Reproduzierbare Tests

- `node --test tests/desktop-updates.test.mjs tests/update-manifest.test.mjs tests/release-gates.test.mjs` prüft mit synthetischen Daten die Signaturen, alle sechs Paketnamen, den letzten abgedeckten Tag, Anfragen, Berechtigungswechsel, Offline-Betrieb, Abbruch, erneutes Lesen und Manipulationen.
- `node tests/desktop-updates.mjs` nutzt eine temporäre Electron-Kopie. Netzwerkantworten, native Bestätigung und Dateimanager werden simuliert. Unter Linux ohne Bildschirm mit `xvfb-run -a -s '-screen 0 1600x1000x24' node tests/desktop-updates.mjs` starten.
- `xvfb-run -a node tests/linux-upgrade.mjs ALT.AppImage NEU.AppImage` startet zwei **vertrauenswürdige, selbst gebaute**, frei nutzbare x64-Testpakete nach dem Entpacken mit demselben isolierten Profil. Prüft den Wechsel auf die höhere Version und zurück, Studioport, Entwurf, Design, Lyrics, FFmpeg und Lizenzdateien. Der Test braucht kein FUSE und ersetzt die Prüfung des nativen AppImage-Starts nicht.

### Abnahme vor einer Freigabe

In einem separaten Benutzerprofil die ältere Version installieren, Entwurf, Design und Lyrics mit eigenem Testmaterial speichern, Pfade und Versionsnummern dokumentieren. Eine Ausgabe und einen Export starten. Prüfen, dass weder Suche noch Dateiübergabe den Betrieb unterbricht. Nach Abschluss mit ungültiger Signatur, unterbrochener Verbindung und manuellem Abbruch testen. Der bestehende Stand muss offline wieder starten. Anschließend eine freigegebene höhere Version laden, prüfen, speichern, die App beenden und das passende Paket verwenden.

| Paket | Manuelle Prüfung |
| --- | --- |
| macOS DMG, jeweils arm64 und x64 | Signatur, Notarisierung und Architektur mit `scripts/verify-mac-release.sh` prüfen. DMG öffnen und App in Programme ersetzen. Gatekeeper-Prüfung beim Start beachten. |
| macOS ZIP, jeweils arm64 und x64 | Eigenen Testlauf je ZIP durchführen. Verifiziertes Archiv entpacken, signierte App prüfen und über die alte Kopie in Programme ziehen. |
| Windows x64 NSIS | Herausgeber und freigegebenen Signaturstatus prüfen. Setup als derselbe Benutzer mit bisherigem Installationspfad ausführen. Verknüpfungen und Deinstallation prüfen. Keine Sicherheitswarnung umgehen. |
| Linux x64 AppImage | Altes Paket behalten. Geprüftes neues AppImage ausführbar machen und direkt starten. Auch die Rückkehr zum alten Paket testen. |

Nach jedem Wechsel Version und Architektur, Offline-Neustart, Bestandsdaten, Lizenzstatus, Ausgabe und Probeexport prüfen. `node scripts/check-h264-package.mjs PFAD` prüft FFmpeg und echte Exporte am entpackten Paket. Es gibt derzeit kein gesondertes Portable-Setup.

Für den Produktivbetrieb fehlen die Freigabe von Dienst und Vertrauensanker, die geschützte Signier- und Veröffentlichungsstrecke mit belegtem Erscheinungsdatum, ein Ende-zu-Ende-Test gegen den bereitgestellten Dienst und die native Abnahme der tatsächlich veröffentlichten Pakete. Diese Schritte sind separat zu prüfen.
