# Flutlicht-Kick

Fussball sieben gegen sieben im Stadion. Läuft im Browser, im Windows-Programm und in der App. Clubs, Namen und Banden sind erfunden.

![Flutlicht-Kick: Spielszene aus der Fernsehkamera](../../docs/img/fussball.png)

## Spielen

| | Laufen | Pass / Tackling | Schuss / Spieler wechseln | Sprint |
|---|---|---|---|---|
| Tastatur | Pfeile | Leertaste | S oder Enter halten und loslassen | Shift |
| Touch | Stick links | Knopf | Knopf halten und loslassen | Stick ganz ausziehen |
| Handy | quer und flach halten, kippen | tippen | halten und loslassen | stark kippen |
| Thingy:52 | kippen | Taste kurz | Taste lang oder ausholen | stark kippen |
| Gamepad | linker Stick | A | B oder X | Schultertaste rechts |

Bei «Pass / Tackling» und «Schuss / Spieler wechseln» gilt das Erste, wenn dein Team den Ball hat, sonst das Zweite. Gesteuert wird immer der Spieler mit dem grünen Ring.

- **Einzelspiel** gegen einen von drei Gegnern, drei Schwierigkeiten, zweimal 2,5 Minuten.
- **Saison:** sechs Spieltage, die besten zwei spielen den Cupfinal. Der Stand bleibt in diesem Browser gespeichert.
- Nach jedem Tor läuft eine Wiederholung in Zeitlupe. Pass oder Schuss überspringt sie.

**Regeln:** Einwurf, Eckball, Abstoss, Freistoss und Elfmeter gibt es, Abseits und Karten nicht. Steht es im Final unentschieden, entscheidet das nächste Tor.

## Aufbau

| Datei | Inhalt |
|---|---|
| `src/core/match.ts` | die Partie ohne Grafik: Ball, Laufwege, Zweikämpfe, Goalie, Regeln |
| `src/core/pitch.ts`, `teams.ts`, `league.ts` | Masse und Flugbahn, Clubs, Saison |
| `src/core/tilt.ts` | gekipptes Handy als Stick |
| `src/figure.ts` | Spielerfigur mit Lauf, Schuss, Kopfball, Grätsche, Parade |
| `src/stadium.ts`, `src/sound.ts` | Stadion, Netz, Publikum, Ton |
| `src/main.ts` | Kamera, Wiederholung, Menü, Steuerung |

Beide Teams spielen nach denselben Regeln. Zwischen gleich starken Computerteams fielen in 160 Partien 204 zu 208 Tore.

Gebaut und geprüft wird mit `./project tennis test`. `games/tennis/dev/fussball-smoke.js` spielt dabei ein Tor, die Wiederholung und einen ganzen Spieltag durch.

Das Familienspiel [`kids-flutlicht-kick`](../kids-flutlicht-kick/README.md) ist ein eigenes Spiel und bleibt, wie es ist.

Gemessen am Entwicklungs-PC (1280 × 720, 2026-12-26): 60 Bilder pro Sekunde bei 0,55 bis 0,73 Mio. Dreiecken pro Bild. Wird es langsam, sinkt die Auflösung von selbst.

## Zu zweit, jeder am eigenen Gerät

«Zu zweit, jeder am eigenen Handy» öffnet ein Spiel für zwei; das andere Handy kommt mit Link (`?duell=<code>`), QR-Code oder Code dazu. Das erste Gerät spielt den FC Bergsee nach rechts, das zweite den gewählten Gegner nach links. Beide Teams sind gleich stark.

Das erste Gerät rechnet das Spiel (`src/core/match.ts`, `versus: true`), das zweite zeigt es (`src/core/mirror.ts`) und schickt Laufrichtung und Knöpfe. Ist ein Gerät weg, wartet das Spiel.
