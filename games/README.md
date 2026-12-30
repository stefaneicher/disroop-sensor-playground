# Spiele

| Ordner | Spiel |
|---|---|
| [`tennis/`](tennis/README.md) | Tennis gegen die CPU |
| [`skicross/`](skicross/README.md) | Rennen für bis zu 20 Handys auf einem Bildschirm |
| [`ski/`](ski/README.md) | Abfahrt am Lauberhorn, auf der Streif und der Stelvio |
| [`fussball/`](fussball/README.md) | Flutlicht-Kick, sieben gegen sieben mit Saison |
| `kids-*/` | 21 Familienspiele, je eine Datei, siehe [Kinder-Spielplatz](../docs/KONZEPT_KINDER_SPIELPLATZ.md) |

**Gut zu wissen:** Tennis, Ski, Skicross und Fussball haben einen gemeinsamen Build. Er liegt in `games/tennis/` (`package.json`, `dev/`) und nimmt die anderen drei, die Kopfzeile aus `console/` und die Handy-Seite aus `input/pad/` mit. `./project tennis test` prüft deshalb alle vier.

Die Bewegung kommt für alle aus [`input/`](../input/README.md).
