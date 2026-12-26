# Werkzeuge

`./project <bereich> <befehl>` ruft `scripts/<bereich>.sh` im Container auf. Die CI benutzt dieselben Befehle.

| Skript | Bereich |
|---|---|
| `bridge.sh` | `thingy.exe` |
| `web.sh` | Dashboard |
| `tennis.sh` | Tennis und Ski |
| `relay.sh`, `relay-deploy.sh` | Handy als Controller: testen, bei Google Cloud Run einrichten |
| `android.sh` | Android-App |
| `repo.sh` | das Repo selbst: Links, Familienspiele, Firmware-Tests von Motion One, `./t` |
| `video.sh` | Erklärvideo |
| `site.sh` | stellt die Webseite zusammen |
| `sensoren-seite.mjs` | Teil von `site.sh`: Dashboard mit Simulator statt Bridge |
| `check-links.mjs` | findet tote Links in Dokumenten und Seiten |
| `audit-files.mjs` | erzeugt das [Dateiverzeichnis](../docs/DATEI_AUDIT.html) |
| `kids-catalog.mjs` | erzeugt den Katalog der Familienspiele |

`./t` ist die bequeme Bedienung für den Alltag (Demo, Gerät suchen, Lied), siehe [tasks/](../tasks/README.md). Sie ruft `./project` auf.
