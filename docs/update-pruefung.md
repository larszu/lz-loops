# Update-Pakete offline prüfen

Dieser Teil von [#18](https://github.com/larszu/lz-loops/issues/18) ist eine lokale Vorbereitung. Er startet keine Netzabfrage, installiert keine Software und ändert weder den öffentlichen Release-Workflow noch die Lizenzpflicht. Es ist noch kein Produktionsschlüssel für Updates in der App hinterlegt.

## Signiertes Manifest

Das Format folgt der Aufteilung von LZ Scopes in `payload` und `signature`. Die Signatur gilt für den unveränderten UTF-8-Text von `payload`. Dieser enthält Produkt, stabilen Kanal, Version, tatsächliches Veröffentlichungsdatum, Versionshinweise und sechs vollständige Pakete. Jedes Paket hat Betriebssystem, Architektur, Format, Dateinamen, Bytezahl und SHA-256. Unterstützt sind DMG und ZIP für macOS arm64 und x64, das NSIS-Setup für Windows x64 und das AppImage für Linux x64. Blockmaps und YAML-Dateien dienen der bestehenden Bauprüfung. Der neue Prüfer lädt keine Teilupdates.

Der isolierte Signierschritt benötigt die fertigen Pakete, die vorhandenen YAML-Dateien und Blockmaps gemeinsam in einem lokalen Ordner. Er prüft die bisherigen Metadaten über `verifyPlatform` und berechnet die Prüfsummen direkt über die Paketdateien. Ein **synthetisches** Beispiel für die Metadaten in `release.json` ist

```json
{"version":"1.0.0","date":"2027-01-15","packagedDate":"2027-01-15","notes":"Interner Test"}
```

Der vertrauenswürdige Bauprozess muss `packagedDate` aus dem eingebetteten Lizenzdatum aller Pakete ermitteln und `date` aus der freigegebenen Veröffentlichung. Das Skript vergleicht die gelieferten Daten. Es extrahiert sie selbst nicht aus den Installern. Bei einem abweichenden Datum muss der Bau vor der Freigabe korrigiert werden.

```sh
node scripts/update-manifest.mjs pakete release.json /pfad/zum/update-public.pem lz-loops-update.json < /privater/pfad/update-private.pem
```

Nur für isolierte Testbauten verwenden. Der private Ed25519-Schlüssel kommt über die Standardeingabe. Schlüssel außerhalb von Repository, App, Buildausgaben und Protokollen halten. Einen eigenen Update-Schlüssel getrennt von der Lizenzprüfung verwenden. Der Signierer prüft das Ergebnis gegen den separat bereitgestellten öffentlichen Schlüssel und überschreibt keine vorhandene Manifestdatei.

## Desktop-Prüfung

- `selectUpdate` erhält die Manifeste, einen unabhängig vertrauenswürdigen öffentlichen Ed25519-Schlüssel als Node-KeyObject, installierte Version, Plattform, Architektur, Paketformat und den Status aus der lokalen Lizenzprüfung im Hauptprozess. Die Auswahl erfolgt numerisch. Alte oder gleichlautende Versionen lösen kein Update aus. Fehlerhafte Manifeste brechen die Auswahl ab.
- Bei aktiver Lizenzpflicht entscheidet das signierte Datum einschließlich `updatesBis`. Auch nach Ablauf des Zeitraums ist ein damals abgedecktes Update möglich. Ohne bestätigte Berechtigung gibt es kein Angebot für ein geschütztes Paket. Der getrennte Wiederabruf alter Pakete gehört zum geschützten Download-Dienst.
- `stagePackage` übernimmt einen bereits autorisierten Datenstrom und ein privates Verzeichnis. Es prüft Länge und SHA-256 beim Schreiben. Erst nach vollständiger Prüfung erscheint der endgültige Name. Abbruch, Überlänge, beschädigte Daten oder ein belegter Dateiname lassen bestehende Dateien unverändert. Das Zielsystem muss Hardlinks unterstützen. `verifyPackage` prüft die gespeicherte Datei erneut vor der manuellen Übergabe.

## Prüfen und offene Integration

`node --test tests/update-manifest.test.mjs tests/release-gates.test.mjs` arbeitet mit Wegwerfschlüsseln und synthetischen Bytes. Der Test umfasst alle sechs Paketnamen und beide Mac-Architekturen, einen falschen Schlüssel, Manipulation, Abbruch, unterbrochene Übertragung, ein vorhandenes Ziel, falsche Plattform und den letzten abgedeckten Tag.

Vor einer Aktivierung fehlen ein freigegebener Vertrauensanker im installierten Paket, die private Signier- und Veröffentlichungsstrecke, der authentisierte Paketabruf gemäß [Download-Vertrag](https://github.com/larszu/lz-lizenz/blob/main/docs/geschuetzte-downloads.md), der Desktop-Dialog und die abwählbare automatische Suche. Der Browser bleibt außen vor. Keine automatische Übergabe während Ausgabe, Aufnahme, Rendering oder Export. Die vorhandenen Prüfungen für FFmpeg, Lizenztexte, Plattformsignaturen und Notarisierung bleiben separat erforderlich. Ein Pakettest mit echten Installern, Offline-Neustart, Bestandsprojekten und Wiederinstallation je Plattform steht aus.
