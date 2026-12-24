# disroop Playground

**Die Spielkonsole, die KI gebaut hat.** Tennis und Ski laufen im Browser. Gesteuert wird mit Tastatur, Touch oder dem Sensor-Würfel Thingy:52, später auch mit dem Handy und dem eigenen Controller Motion One. Spiele, Bridge, App und der Entwurf des Controllers stammen von KI-Agenten, ein Mensch gibt die Richtung vor.

<img src="docs/img/ski-streif.png" width="49%" alt="Ski: Streif mit verschneiten Tannen und Netzen"> <img src="docs/img/tennis.png" width="49%" alt="Tennis: Flutlicht-Platz in 3rd-Person-Ansicht">

## In einer Minute spielen

**[Playground öffnen](https://stefaneicher.github.io/disroop-sensor-playground/)**, Spiel wählen, mit der Tastatur oder auf dem Handy mit dem Finger spielen. Es braucht keine Installation. Die Steuerung steht in [Tennis](docs/TENNIS.md) und [Ski](docs/SKI.md).

## Die Controller

| Stufe | Controller | Stand |
|---|---|---|
| 1 | **Tastatur und Touch** | läuft |
| 2 | **Handy per QR-Code** | geplant, siehe [Konzept](docs/KONZEPT_HANDY_CONTROLLER.md) |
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
  H[Handy per QR-Code] -. geplant .-> B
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

## Projektstruktur

```
project                 CLI: ./project <befehl>, ruft scripts/<bereich>.sh auf
scripts/                bridge.sh, web.sh, tennis.sh, relay.sh, android.sh (Builds und Tests im Devcontainer)
.devcontainer/          Toolchain-Image (Go, Node, JDK 21, Android SDK, Chromium)
hardware/thingy-bridge/ Go: thingy.exe (BLE, Decoder, Telemetrie, TUI, HTTP/SSE, Lied, NFC)
  web/                  Web-Dashboard (TypeScript, kein Bundler), Tests, Mock-Server
  shared/               chorus.json (Lied), telemetry.example.json (Beispiel-Snapshot)
input/                  Gemeinsame Steuerung der Spiele: Verbindung, Lage, Kalibrierung, Schwung; Handy als Controller (`pad/`, `relay/`)
games/ski/              Ski (Lauberhorn, Streif), gebaut zusammen mit Tennis
console/                Startseite (GitHub Pages), gemeinsame Kopfzeile der Spiele, Kinder-Spielplatz
games/tennis/           Tennis: eigenes Spiel (TypeScript + three.js, kein Bundler), von der exe unter /tennis/ ausgeliefert
hardware/android/       Android-App (Kotlin, Compose) + reines Kotlin-Modul :protocol
docs/                   Protokoll-Vertrag, Schema, Architektur, Anleitungen
hardware/motion-one/    Eigener Controller „Disroop Motion One“: digitaler Entwurf, nicht hardwarevalidiert
build/                  Build-Ausgaben (nicht im Git)
```

## Motion One: aktueller Stand und Archiv

PCB/Firmware liegen auf r4, das Gehäuse auf r5: digital geprüft, noch nicht gedruckt. Verbindlich ist der
[Projektstand](hardware/motion-one/management/PROJECT_STATE.md), visuell aufbereitet im
[aktuellen Überblick](hardware/motion-one/media/presentation/index.html).
Die [V1-Baseline](hardware/motion-one/releases/V1_BASELINE/VERIFIKATIONSMATRIX.md) und
der r3-Zwischenbericht bleiben historische Nachweise, keine aktuelle Fertigungsfreigabe.

Das [Dateiaudit](docs/DATEI_AUDIT.html) bewertet Projektpfade, Referenzhinweise und
bytegleiche Duplikate. Erneut erzeugen: `node scripts/audit-files.mjs`.
Fehlende Textreferenzen allein rechtfertigen keine Löschung.

Nach Veröffentlichung auf `main` direkt als HTML:
[Projektüberblick](https://raw.githack.com/stefaneicher/disroop-sensor-playground/main/hardware/motion-one/media/presentation/index.html)
und [Dateiaudit](https://raw.githack.com/stefaneicher/disroop-sensor-playground/main/docs/DATEI_AUDIT.html).

## Dokumentation

Die Übersicht findest du in [docs/index.md](docs/index.md):

- [Thingy:52: Dashboard, Lied, NFC, Android-App](docs/THINGY.md)
- [Architektur](docs/ARCHITECTURE.md)
- [Bedienung](docs/USAGE.md)
- [Entwicklung](docs/DEVELOPMENT.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Protokoll-Vertrag](docs/protocol.md)
- [Tennis](docs/TENNIS.md) und [Ski](docs/SKI.md)
- [Konzept des Playgrounds](docs/KONZEPT_PLAYGROUND.md)
- READMEs der Bereiche: [bridge](hardware/thingy-bridge/README.md), [web](hardware/thingy-bridge/web/README.md), [input](input/README.md), [tennis](games/tennis/README.md), [ski](games/ski/README.md), [android](hardware/android/README.md)

## Lizenz

© 2026 Stefan Eicher. Alle Rechte vorbehalten, siehe [LICENSE](LICENSE). „Highway to Hell“ ist hier nur als grobe Tonfolge des Refrains enthalten (`hardware/thingy-bridge/shared/chorus.json`).
