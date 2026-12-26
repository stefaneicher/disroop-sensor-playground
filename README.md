# disroop Playground

**Die Spielkonsole, die KI gebaut hat.** Tennis, Ski, Skicross und Fussball laufen im Browser. Gesteuert wird mit Tastatur, Touch, Handy oder dem Sensor-Würfel Thingy:52, später mit dem eigenen Controller Motion One. Spiele, Bridge, App und der Entwurf des Controllers stammen von KI-Agenten, ein Mensch gibt die Richtung vor.

<img src="docs/img/ski-lauberhorn.png" width="49%" alt="Ski: Lauberhorn mit echtem Gelände an der Minsch-Kante, rechts die Zuschauer am Girmschbiel"> <img src="docs/img/tennis.png" width="49%" alt="Tennis bei Tageslicht in 3rd-Person-Ansicht">

| Du willst … | Hier entlang |
|---|---|
| spielen | [Playground öffnen](https://stefaneicher.github.io/disroop-sensor-playground/) |
| verstehen, worum es geht | [Startseite, von oben nach unten](https://stefaneicher.github.io/disroop-sensor-playground/#mission) |
| Mission, Anforderungen, Nachweise nachlesen | [docs/MISSION.md](docs/MISSION.md) |
| sehen, was fertig ist und was kommt | [Projektstatus](STATUS.md) |
| mitbauen | [Quickstart](#quickstart), dann [Entwicklung](docs/DEVELOPMENT.md) |

## In einer Minute spielen

**[Playground öffnen](https://stefaneicher.github.io/disroop-sensor-playground/)**, Spiel wählen, mit der Tastatur oder auf dem Handy mit dem Finger spielen. Es braucht keine Installation. Dort gibt es auch das [Sensor-Dashboard mit simulierten Werten](https://stefaneicher.github.io/disroop-sensor-playground/sensoren/) und [Motion One als 3D-Modell](https://stefaneicher.github.io/disroop-sensor-playground/devices/motion-one/media/presentation/). Die Steuerung steht in [Tennis](docs/TENNIS.md) und [Ski](docs/SKI.md).

## Die Controller

| Stufe | Controller | Stand |
|---|---|---|
| 1 | **Tastatur und Touch** | läuft |
| 2 | **Handy per QR-Code** | online, simuliert getestet, mit echtem Handy noch nicht, siehe [Relay](input/relay/README.md) |
| 3 | **Thingy:52** über Bluetooth LE, mit [Bridge](docs/THINGY.md) oder [Android-App](docs/THINGY.md#android-app-installieren) | läuft |
| 4 | **Motion One**, eigener Controller mit Leiterplatte, Firmware und Gehäuse | digitaler Entwurf, nicht gebaut, siehe [Projektstand](hardware/motion-one/management/PROJECT_STATE.md) |

## So hängt alles zusammen

```mermaid
flowchart LR
  T[Thingy:52<br/>Werksfirmware] -- Bluetooth LE --> E[thingy.exe<br/>Go, Windows]
  T -- Bluetooth LE --> A[Android-App<br/>Kotlin]
  E -- WebSocket, 100 Hz --> B[Spiele im Browser<br/>TypeScript, three.js]
  A -- WebView --> B
  K[Tastatur, Touch] --> B
  H[Handy per QR-Code] --> R[Relay<br/>Go, Zürich]
  R -.-> B
  M[Motion One] -. Entwurf .-> E
```

Die ganze Landschaft mit Entwicklung und Auslieferung steht in [KONZEPT_LANDSCHAFT.md](docs/KONZEPT_LANDSCHAFT.md).

## Quickstart

**Voraussetzungen**
- Windows 11 mit WSL2 (Ubuntu) und Docker in WSL
- Bluetooth-LE-Adapter unter Windows
- Thingy:52 mit Werksfirmware, geladen. Zum Aufwecken den Knopf drücken.

**Im Repo-Ordner unter WSL:**

```bash
./project image          # Devcontainer-Image bauen (einmalig, dauert einige Minuten)
./project build          # build/thingy.exe, build/thingy-linux, build/disroop-sensor-playground-debug.apk
./project bridge run     # thingy.exe auf Windows starten: Terminal-Live-Ansicht + Web-GUI
```

Dann im Browser http://localhost:8052 öffnen. `Strg+C` beendet die exe.

**Ohne Hardware:** `./project bridge run --sim` startet die exe mit dem Simulator.

**Tennis:** `./project play` (echter Thingy) oder `./project play --sim` baut alles, startet `thingy.exe tennis` und öffnet http://127.0.0.1:8052/tennis/. Mit dem Invoke-CLI: `./t tennis.play [--sim]`. Anleitung: [docs/TENNIS.md](docs/TENNIS.md).

**Erklärvideo:** `./project video build` nimmt Dashboard, Tennis, Ski und die Motion-One-Szenen auf, spricht den Text mit Kokoro und schneidet [marketing/video/sensor-playground-explainer.mp4](marketing/video/sensor-playground-explainer.mp4). Details: [marketing/video/README.md](marketing/video/README.md).

> Die exe läuft über WSL-Interop **unter Windows**, weil WSL kein Bluetooth hat. Der Port lauscht nur auf `127.0.0.1` von Windows. Aus WSL brauchst du deshalb `curl.exe` statt `curl`, siehe [Troubleshooting](docs/TROUBLESHOOTING.md).

## Kinder-Spielplatz

Familienspiele unter `games/kids-*`, Startseite mit wöchentlichem Zeitkonto pro Kind unter `console/kinder/`. Lokal starten: `python3 -m http.server` im Repo-Root, dann `http://localhost:8000/console/kinder/` öffnen. Details: [`docs/KONZEPT_KINDER_SPIELPLATZ.md`](docs/KONZEPT_KINDER_SPIELPLATZ.md).

## Ordner

| Ordner | Inhalt |
|---|---|
| [`console/`](console/README.md) | Webseite und gemeinsame Kopfzeile der Spiele |
| [`games/`](games/README.md) | Tennis, Ski, Skicross, Fussball, Familienspiele |
| [`input/`](input/README.md) | Steuerung: macht aus jedem Gerät dieselbe Bewegung, dazu Handy-Seite und Relay |
| [`hardware/`](hardware/README.md) | Thingy-Bridge (`thingy.exe` mit Dashboard), Android-App, Motion One |
| [`docs/`](docs/index.md) | Dokumentation von der Mission bis zum Protokoll |
| [`scripts/`](scripts/README.md), `project` | Bauen und Testen, lokal und in der CI |
| [`tasks/`](tasks/README.md), `t` | bequeme Befehle für den Alltag |
| `tests/` | Prüfungen, die zu keinem Programm gehören |
| [`marketing/video/`](marketing/video/README.md) | Erklärvideo |
| `.devcontainer/`, `.github/` | Container mit allen Werkzeugen; CI, Agenten-Rollen |

Motion One ist digital geprüft und noch nicht gebaut. Verbindlich ist der [Projektstand](hardware/motion-one/management/PROJECT_STATE.md).

## Lizenz

© 2026 Stefan Eicher. Alle Rechte vorbehalten, siehe [LICENSE](LICENSE). „Highway to Hell“ ist hier nur als grobe Tonfolge des Refrains enthalten (`hardware/thingy-bridge/shared/chorus.json`).
