# Projektstatus

Stand: **2026-12-26**, Version [v0.6.0](https://github.com/stefaneicher/disroop-sensor-playground/releases/tag/v0.6.0). Kurzer Überblick über das ganze Projekt. Die Einzelheiten stehen in [TODO.md](TODO.md) (Aufgaben), [IDEEN.md](IDEEN.md) (Ideen) und [JOURNAL.md](JOURNAL.md) (Verlauf).

## Läuft gerade

| Thema | Stand | Nächster Schritt | Wer |
|---|---|---|---|
| **Handy als Controller** | Relay läuft in Zürich, QR-Code im Ski und im Tennis, mit simuliertem Handy getestet | Mit echtem iPhone und Android spielen | Stefan |
| **Skicross** | Spiel fertig, mit 20 simulierten Handys getestet, mit der Tastatur spielbar | Relay neu ausrollen, dann mit echten Handys | Stefan |
| **Motion One** | Leiterplatte r4, Firmware und Gehäuse r5 sind digital geprüft, gebaut ist nichts | Toleranzkörper drucken und messen | Stefan |

## Backlog

Von oben nach unten in empfohlener Reihenfolge.

| Nr. | Aufgabe | Bereich | Wer |
|---|---|---|---|
| 1 | Mit echtem iPhone und Android testen, Verzögerung beim Spielen prüfen (Ziel unter 50 ms) | Handy | Stefan |
| 2 | Relay neu ausrollen: neue Schutzgrenzen und eigenes Dienstkonto, dazu damit Skicross, Ski-Stand und Tennis zu zweit Räume mit mehreren Handys bekommen | Handy | Stefan |
| 3 | Tennis und Ski mit dem echten Thingy spielen, Schwellen anpassen, Ausrichtung im Dashboard prüfen | Thingy | beide |
| 4 | Android-App v0.6.0 auf einem echten Handy prüfen, vor allem den Wechsel zwischen den Ansichten | Android | Stefan |
| 5 | Motion One: Gehäuse drucken, danach bei JLCPCB hochladen und das verbindliche Total ansehen | Motion One | Stefan |
| 6 | Sensoransicht der App auf HTML umstellen, gleiche Kopfzeile überall | Android | Claude |
| 7 | Motion One: Lücken aus dem Medizin-Gedankenspiel (Watchdog, Funk-Sicherheit, Version) | Motion One | beide |

## Umgesetzt

- **Webseite:** eine Seite von oben nach unten (Spiele, Mission, Steuerung, Bausteine), Motion One mit 3D-Modell im Vollbild und verlinkten Belegen, Sensoren, überall dieselbe Kopfzeile
- **Handy als Controller:** QR-Code scannen und spielen, Relay bei Google Cloud in Zürich
- **Ski:** Lauberhorn, Streif und Stelvio mit echtem Gelände, Fahrer mit richtiger Hocke
- **Skicross:** bis zu 20 Handys auf einem Bildschirm, Warteraum, Rennen und Rangliste laufen von selbst
- **Stand-Modus:** Ski mit Warteschlange und Tagesrangliste, Tennis zu zweit auf geteiltem Bildschirm, beides ohne Bedienung
- **Flutlicht-Kick:** Fussball sieben gegen sieben im Stadion, mit Saison, Wiederholung und Handy-Steuerung
- **Tennis:** neue Figur, Schläger trifft den Ball, Spiel bei Tageslicht, Testmodus zeigt die Bewegung live
- **Thingy:52:** Windows-Programm mit Dashboard, Android-App, Simulator
- **Motion One, digital:** Schaltplan auf einer Seite, Leiterplatte, Firmware mit Tests, Gehäuse, Preise geprüft
- **Kinder-Spielplatz:** 21 Familienspiele mit Zeitkonto, nur lokal
- **Qualität:** Tests für alle Bereiche laufen bei jedem Push, Veröffentlichung von exe und App automatisch

## Ideen

Noch nicht entschieden.

- **Kinder-Spielplatz** in der App und auf der Webseite
- **Firmware wie in der Medizintechnik:** mehrere Compiler, keine Warnungen, Conan und CMake
- **Eigene Domain** und neuer Name für das Repo (zurückgestellt, GitHub Pages reicht)

## Vision

**Eine Spielkonsole, die KI gebaut hat, bis in die physische Welt.** Besucher scannen einen QR-Code und spielen sofort mit, Motion One löst den Thingy:52 als eigener Controller ab. Mission, Ziele und Nachweise stehen in [docs/MISSION.md](docs/MISSION.md).
