# Projektstatus

Stand: **2026-12-25**, Version [v0.5.0](https://github.com/stefaneicher/disroop-sensor-playground/releases/tag/v0.5.0). Kurzer Überblick über das ganze Projekt. Die Einzelheiten stehen in [TODO.md](TODO.md) (Aufgaben), [IDEEN.md](IDEEN.md) (Ideen) und [JOURNAL.md](JOURNAL.md) (Verlauf).

## Läuft gerade

| Thema | Stand | Nächster Schritt | Wer |
|---|---|---|---|
| **Handy als Controller** | Handy-Seite, Relay und QR-Code im Ski-Menü sind gebaut und mit simuliertem Handy getestet | Google-Cloud-Projekt mit aktiver Abrechnung wählen (Limit erreicht), Relay starten | Stefan, dann Claude |
| **Motion One** | Leiterplatte r4, Firmware und Gehäuse r5 sind digital geprüft, gebaut ist nichts | Toleranzkörper drucken und messen | Stefan |

## Backlog

Von oben nach unten in empfohlener Reihenfolge.

| Nr. | Aufgabe | Bereich | Wer |
|---|---|---|---|
| 1 | Relay-Adresse eintragen, mit echtem iPhone und Android testen, Verzögerung messen (Ziel unter 50 ms) | Handy | beide |
| 2 | QR-Code auch ins Tennis-Menü, prüfen, ob das Handy für den Schwung reicht | Tennis | Claude |
| 3 | Tennis und Ski mit dem echten Thingy spielen, Schwellen anpassen, Ausrichtung im Dashboard prüfen | Thingy | beide |
| 4 | Android-App v0.5.0 auf einem echten Handy prüfen, vor allem den Wechsel zwischen den Ansichten | Android | Stefan |
| 5 | Tennis auf dem Handy: Menü im Querformat, Kalibriermodus und Bewegungsgrenzen wie beim Ski | Tennis | Claude |
| 6 | Streif mit echtem Gelände wie das Lauberhorn | Ski | Claude |
| 7 | Motion One: Firmware-Build in die automatischen Tests | Motion One | Claude |
| 8 | Motion One: Gehäuse drucken, danach bei JLCPCB hochladen und das verbindliche Total ansehen | Motion One | Stefan |
| 9 | Sensoransicht der App auf HTML umstellen, gleiche Kopfzeile überall | Android | Claude |
| 10 | Motion One: Lücken aus dem Medizin-Gedankenspiel (Watchdog, Funk-Sicherheit, Version) | Motion One | beide |

## Umgesetzt

- **Webseite:** Startseite mit Tennis, Ski und Sensoren, Projektseite, Motion One als 3D-Modell, Vollbild
- **Ski:** Lauberhorn mit echtem Gelände und Umgebung nach einer Kamerafahrt, Streif (Gelände frei gestaltet), Fahrer mit richtiger Hocke
- **Tennis:** neue Figur, Schläger trifft den Ball, Spiel bei Tageslicht
- **Thingy:52:** Windows-Programm mit Dashboard, Android-App, Simulator
- **Motion One, digital:** Schaltplan, Leiterplatte, Firmware mit Tests, Gehäuse, Preise geprüft
- **Kinder-Spielplatz:** 21 Familienspiele mit Zeitkonto, nur lokal
- **Qualität:** Tests für alle Bereiche laufen bei jedem Push, Veröffentlichung von exe und App automatisch

## Ideen

Noch nicht entschieden.

- **Skicross** mit bis zu 20 Handys
- **Stand-Modus** für Messe und Vortrag: grosser QR-Code, Rangliste, Tennis 1:1 mit zwei Handys
- **Flutlicht-Kick** als realistisches Fussballspiel mit Godot
- **Kinder-Spielplatz** in der App und auf der Webseite
- **Firmware wie in der Medizintechnik:** mehrere Compiler, keine Warnungen, Conan und CMake
- **Eigene Domain** und neuer Name für das Repo (zurückgestellt, GitHub Pages reicht)

## Vision

**Eine Spielkonsole, die KI gebaut hat, bis in die physische Welt.** Besucher scannen einen QR-Code und spielen sofort mit, Motion One löst den Thingy:52 als eigener Controller ab. Mission, Ziele und Nachweise stehen in [docs/MISSION.md](docs/MISSION.md).
