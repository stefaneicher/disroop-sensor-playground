# Spiele

| Ordner | Spiel |
|---|---|
| [`tennis/`](tennis/README.md) | Tennis gegen die CPU |
| [`skicross/`](skicross/README.md) | Rennen für bis zu 20 Handys auf einem Bildschirm |
| [`ski/`](ski/README.md) | Abfahrt am Lauberhorn und auf der Streif |
| `kids-*/` | 21 Familienspiele, je eine Datei, siehe [Kinder-Spielplatz](../docs/KONZEPT_KINDER_SPIELPLATZ.md) |

**Gut zu wissen:** Tennis und Ski haben einen gemeinsamen Build. Er liegt in `games/tennis/` (`package.json`, `dev/`) und nimmt Ski, die Kopfzeile aus `console/` und die Handy-Seite aus `input/pad/` mit. `./project tennis test` prüft deshalb beide Spiele.

Die Bewegung kommt für beide aus [`input/`](../input/README.md).
