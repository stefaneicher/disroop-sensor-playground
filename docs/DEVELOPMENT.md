# Entwicklung

## Devcontainer

Builds und Tests laufen **nur** im Image aus [.devcontainer/Dockerfile](../.devcontainer/Dockerfile). Das Image basiert auf Debian trixie und enthält:
- Go 1.27.3 + staticcheck + gcc (für `-race`) + Unity (Firmware-Tests von Motion One)
- Node 26.13.0
- OpenJDK 21
- Android SDK (platform 37.1, build-tools 36.1.0)
- Chromium

So nutzt du das Image:
- **CLI:** `./project …` startet für jeden Schritt einen Container (`docker run --rm`, Repo unter `/workspace`, eigene UID). Fehlt das Image, baut `./project` es automatisch. Neu bauen: `./project image`.
- **Caches** liegen im Docker-Volume `disroop-sensor-playground-cache` (`/opt/cache`): Go-Build, Go-Module, Gradle. Leeren mit `docker volume rm disroop-sensor-playground-cache`.
- **VS Code:** „Reopen in Container“ ([devcontainer.json](../.devcontainer/devcontainer.json)) mit den Extensions Go, Kotlin und Gradle.

Lokal brauchst du nur WSL2 und Docker. Installiere keine Toolchains lokal.

## VS Code: Disroop-Farben

`.vscode/settings.json` färbt VS Code für dieses Projekt in den Disroop-Farben des Dashboards (Grau-Blau `#111827`,
Limette `#a3e635`, Petrol `#2aa5a1`). Grundlage ist das eingebaute Theme „Default Dark Modern“; die Farben gelten nur in
diesem Ordner, auch im Devcontainer.

## Regeln (Kurzfassung von [ENGINEERING.md](ENGINEERING.md))

- **TDD:** Zuerst ein fehlschlagender Test, dann die minimale Implementierung, dann refactoren. Decoder testest du mit den Bytes aus [protocol.md](protocol.md).
- **Ports & Adapters:** Hardware liegt hinter Interfaces (Go `device.Device`, Android `ThingyConnection`). Die Logik läuft ohne Gerät.
- **Simulator first:** Jede App hat eine Simulator-Quelle (`source: "sim"`), und jede App hat einen Smoke-Test gegen den Simulator.
- **Verträge:** [protocol.md](protocol.md), [telemetry.schema.json](telemetry.schema.json) und [hardware/thingy-bridge/shared/chorus.json](../hardware/thingy-bridge/shared/chorus.json) sind verbindlich. Änderst du sie, passt du alle drei Clients an.
- Jeder Bereich hat ein Skript `scripts/<bereich>.sh`, siehe [scripts/](../scripts/README.md).

## Tests je Bereich

| Bereich | Befehl | Was läuft |
|---|---|---|
| alles | `./project test` | repo → bridge → web → tennis → relay → android |
| Repo | `./project repo test` | tote Links, Shell-Syntax, Zeitkonto der Familienspiele, `./t`, Doku und Firmware-Host-Tests von Motion One |
| Bridge (Go) | `./project bridge test` | `gofmt -l`, `go vet` + `staticcheck` (Linux **und** `GOOS=windows`), `go test -race ./...`, Build, Smoke |
| Bridge-Smoke | `./project bridge smoke` | [hardware/thingy-bridge/scripts/smoke.sh](../hardware/thingy-bridge/scripts/smoke.sh): siehe unten |
| Web-Unit | `./project web unit` | `node --test hardware/thingy-bridge/web/test/` |
| Web-Smoke | `./project web smoke` | [dev/smoke.js](../hardware/thingy-bridge/web/dev/smoke.js): Mock-Server + headless Chromium (CDP) |
| Tennis | `./project tennis test` | Build, `tsc` strikt, `node --test` in `input/test/` und den vier Spielen, Smoke im headless Chromium (Software-WebGL), Handy-Prüfung der Pages-Seite (`games/tennis/dev/phone-check.js`) |
| Relay | `./project relay test` | `gofmt`, `go vet`, `staticcheck`, `go test -race` in `input/relay/`, dann steuert ein simuliertes Handy Ski und Tennis, 20 Handys fahren Skicross, dazu Ski-Stand, Tennis zu zweit und Fussball (`games/tennis/dev/pad-smoke.js`) |
| Android | `./project android test` | `./gradlew test :app:lintDebug` (JUnit `:protocol` + `:app`, Lint mit `abortOnError`) |

Einzelne Go-Tests im Container:

```bash
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/workspace -v disroop-sensor-playground-cache:/opt/cache \
  -e GOMODCACHE=/opt/cache/gomod -e GOFLAGS=-buildvcs=false -w /workspace/hardware/thingy-bridge disroop-sensor-playground-dev \
  bash -c 'cp shared/chorus.json internal/song/ && go test ./internal/thingy -run Decode -v'
```

`hardware/thingy-bridge/internal/song/chorus.json` ist eine gitignorierte Kopie von `hardware/thingy-bridge/shared/chorus.json`, weil `go:embed` die Datei im Modul braucht. `scripts/bridge.sh` kopiert sie vor jedem Build und Test.

### Smoke-Tests

- **Bridge** (`hardware/thingy-bridge/scripts/smoke.sh`) startet `thingy-linux --sim --no-tui` und prüft:
  - `/healthz`
  - `/api/state`: alle Schema-Pflichtfelder vorhanden, `source = sim`
  - SSE: 3–32 `telemetry`-Events in 3 s
  - `POST /api/song` play/stop, `POST /api/led`
  - MIME-Typ von `/`
  - `POST /api/beep` (204, unbekannte Art 400), `/tennis/` samt lokalem three.js
  - WebSocket `/api/motion` mit ≥ 50 Frames/s (`games/tennis/dev/motion-rate.js`)
  - Tennis-Smoke (SIM-Badge, Motion-Frames im Browser) und Dashboard-Smoke im headless Chromium gegen die echte Bridge
  - sauberes Beenden bei `SIGINT`

  Das Log liegt in `build/smoke-bridge.log`.
- **Web** (`hardware/thingy-bridge/web/dev/smoke.js`, Optionen `--url`, `--screenshot`): lädt das Dashboard, wartet auf Live-Werte, bedient Lied und LED und schlägt bei jedem JS-Fehler fehl.
- **Android** (`SimulatorSmokeTest`): Simulator-Rohbytes → echte Decoder → Reducer → ViewModel-State, auf der JVM.
- **Hardware:** Diese Tests brauchen einen echten Thingy und laufen nicht in der CI, siehe [hardware-smoke.md](hardware-smoke.md).

## Sensor end-to-end hinzufügen

Beispiel: eine neue Notify-Characteristic `EF68040X`.

1. **Vertrag:**
   - [docs/protocol.md](protocol.md): Zeile mit Format und Einheit, falls nötig die Startsequenz anpassen.
   - [docs/telemetry.schema.json](telemetry.schema.json): neues Feld, nullable.
   - [hardware/thingy-bridge/shared/telemetry.example.json](../hardware/thingy-bridge/shared/telemetry.example.json): Beispielwert ergänzen.
2. **Go-Decoder** (`hardware/thingy-bridge/internal/thingy`):
   - Test in `decode_test.go` mit Beispiel-Bytes zuerst, dann `DecodeXyz` in `decode.go`.
   - UUID in `uuids.go` und in `NotifyChars` eintragen.
3. **Snapshot + Session:**
   - Feld in `internal/telemetry/snapshot.go`, inkl. `Clone`.
   - `case` in `internal/app/handle.go` (`apply`), dazu ein Test in `session_test.go`.
4. **Simulator:** In `internal/device/sim/sim.go` die rohen Firmware-Bytes erzeugen und senden. So deckt der Smoke-Test das Feld ab.
5. **Terminal:** Zeile in `internal/tui/tui.go` (`Render`) + `tui_test.go`.
6. **Web** (`hardware/thingy-bridge/web`):
   - Wert in `dev/sim.js` erzeugen.
   - Formatierung und Logik in einem reinen Modul unter `src/` mit Test in `test/`.
   - Element in `static/index.html`, Ausgabe in `view.ts`.
   - Zum Schluss `./project web test`.
7. **Android** (`hardware/android/protocol`, dann `hardware/android/app`):
   - `ThingyUuids`, Decoder in `ThingyDecoders` + `DecodersTest`
   - `TelemetryEvent` und Mapping in `NotificationDecoder`
   - Feld in `Snapshot` + `reduce` (`SnapshotTest`)
   - `NotificationEncoder` für den Simulator, `SimulatedThingy` emittiert den Wert
   - Abo in `StartSequence`, falls nötig
   - Anzeige in `ui/ThingyScreen.kt`
8. **Alles prüfen:** `./project test`, dann mit Hardware `./project bridge run` und die App.

## CI

- **`ci.yml`** läuft bei jedem Push und Pull Request: je Bereich ein Job im Devcontainer-Image, der `./project <bereich> test` aufruft. `bridge` und `android` legen `thingy.exe` und die APK als Artifact ab. Der Job `firmware` baut die Firmware von Motion One mit Zephyr (lokal: `./project hw fw "bash hardware/motion-one/firmware/smoke.sh build/firmware"`), eine Compiler-Warnung bricht ab. Ein Tag `v*` erzeugt daraus ein GitHub-Release.
- **`pages.yml`** baut bei jedem Push auf `main` die Webseite (`scripts/site.sh`) und bricht bei toten Links ab.
- **`security.yml`** prüft bei jedem Pull Request, auf `main` und jeden Montag: CodeQL (Fehlermuster im eigenen Code), govulncheck und OSV-Scanner (bekannte Lücken in fremden Paketen),
  gitleaks (Zugangsdaten in der ganzen Geschichte; geprüfte Fehlalarme stehen in `.gitleaksignore`) und zizmor (die Workflows selbst). CodeQL-Funde stehen unter «Security → Code scanning». Nicht abgedeckt: die Android-App. CodeQL kennt Kotlin 2.5 noch nicht, und ihre Gradle-Pakete prüft nur Renovate.
- **Renovate** schlägt Updates montags als Pull Request vor, Sicherheitsupdates sofort. Neue Versionen warten drei Tage, falls eine Veröffentlichung manipuliert ist. Actions sind auf ihren Commit festgelegt, Renovate hält sie aktuell.

## Commits

Commits gehen direkt auf `main`, in kleinen Schritten. Aufgaben stehen in [TODO.md](../TODO.md), Erledigtes kommt ins [JOURNAL.md](../JOURNAL.md). Im Multi-Agent-Betrieb committet nur der Manager.
