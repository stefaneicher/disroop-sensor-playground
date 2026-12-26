# Mission, Ziele, Anforderungen

Der Einstieg von oben: warum es den Playground gibt, was er können muss und womit das nachgewiesen ist. Die Kurzfassung für Besucher steht auf der [Startseite](https://stefaneicher.github.io/disroop-sensor-playground/#mission).

## 1. Mission

**Zeigen, dass KI nicht nur Software baut, sondern bis in die physische Welt reicht:** eine Spielkonsole, bei der Spiele, Funk, App und ein eigener Controller von KI-Agenten stammen. Ein Mensch gibt die Richtung vor und entscheidet.

## 2. Ziele

| Ziel | Für wen | Woran man es merkt |
|---|---|---|
| **Z1 Mitspielen** | alle | Seite öffnen, sofort spielen |
| **Z2 Bewegung statt Tasten** | Besucher, Vortrag | Das Gerät in der Hand steuert das Spiel |
| **Z3 Kette bis zur Hardware** | Firmen | Vom Spiel bis zur Leiterplatte ist jede Stufe einsehbar |
| **Z4 Nachvollziehbar gebaut** | Entwickler | Jeder Schritt ist automatisch geprüft und wiederholbar |

## 3. Anforderungen

Stand: **erfüllt** = läuft automatisch geprüft, **teilweise** = geprüft, aber nicht unter echten Bedingungen, **offen** = kein Nachweis.

| Nr. | Ziel | Anforderung | Stand | Nachweis |
|---|---|---|---|---|
| P-01 | Z1 | Tennis und Ski laufen im Browser ohne Installation, auch auf dem Handy | erfüllt | Browser-Test und Handy-Prüfung in jedem CI-Lauf |
| P-02 | Z1 | Die Abfahrten in Ski zeichnen höchstens 900 000 Dreiecke pro Bild | erfüllt | Ski-Test in der CI, Ziel 0,62 Mio.; Skicross mit 20 Fahrern liegt darüber (bis 1,24 Mio.) |
| P-03 | Z2 | Spiele kennen nur ein Bewegungsformat, egal woher es kommt | erfüllt | Tests in `input/test` |
| P-04 | Z2 | Der Thingy:52 liefert mindestens 50 Bewegungen pro Sekunde | erfüllt | Bridge-Test mit Simulator, am echten Gerät 100 pro Sekunde gemessen (November 2026) |
| P-05 | Z2 | Das Handy wird per QR-Code zum Controller | teilweise | Relay online (Zürich), Test mit simuliertem Handy; echtes Handy offen |
| P-06 | Z2 | Verzögerung Handy bis Bildschirm unter 50 ms | teilweise | 16 ms im Mittel über das Relay in Zürich, mit zwei Programmen am selben PC gemessen (2026-12-25); echtes Handy offen |
| P-07 | Z3 | Motion One spricht dieselbe Funksprache wie der Thingy:52 | teilweise | Firmware-Tests ohne Gerät in der CI; noch keine Hardware gebaut |
| P-08 | Z4 | Alles lässt sich ohne Hardware testen | erfüllt | Simulator in Bridge, Web und Android |
| P-09 | Z4 | Bauen und Testen läuft nur im Container, lokal und in der CI gleich | erfüllt | `.devcontainer/Dockerfile`, `ci.yml` |
| P-10 | Z4 | Handy-Steuerung braucht kein Konto und speichert keine Bewegungsdaten | erfüllt | Das Relay hält Räume nur im Arbeitsspeicher |

Motion One hat eigene, detaillierte Anforderungen: [REQUIREMENTS.md](../hardware/motion-one/management/REQUIREMENTS.md).

## 4. Bausteine

| Baustein | Aufgabe | Ordner | Vertiefung |
|---|---|---|---|
| Konsole | Startseite, Kopfzeile der Spiele | [`console/`](../console/README.md) | [Konzept](KONZEPT_PLAYGROUND.md) |
| Spiele | Tennis, Ski, Skicross, Fussball, Familienspiele | [`games/`](../games/README.md) | [Tennis](TENNIS.md), [Ski](SKI.md) |
| Eingabe | macht aus jedem Gerät dieselbe Bewegung | [`input/`](../input/README.md) | [Handy-Controller](KONZEPT_HANDY_CONTROLLER.md) |
| Geräte | Thingy-Bridge, Android-App, Motion One | [`hardware/`](../hardware/README.md) | [Architektur](ARCHITECTURE.md), [Projektstand Motion One](../hardware/motion-one/management/PROJECT_STATE.md) |
| Werkzeuge | Container, Befehle, Pipelines | [`scripts/`](../scripts/README.md) | [Entwicklung](DEVELOPMENT.md) |

## 5. Verträge

Was sich zwei Bausteine teilen, steht genau einmal: [Protokoll](protocol.md), [Telemetrie-Schema](telemetry.schema.json), [Lied](../hardware/thingy-bridge/shared/chorus.json).
