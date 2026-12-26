# Tennis

Tennis im Browser, der **Thingy:52 ist der Schläger**. Ein eigenes Programm im Repo (`games/tennis/`). Die Bridge liefert es unter
http://127.0.0.1:8052/tennis/ aus, die Bewegungsdaten kommen über den schnellen WebSocket `/api/motion` (100 Hz).
Ohne Thingy spielst du mit der Tastatur, und der Simulator schwingt für Demos.

![Tennis](img/tennis.png)
*Demo-Rally, 3rd-Person-Kamera (`./project tennis screenshot`).*

## Starten

| Was | Befehl |
|---|---|
| Echter Thingy | `./t tennis.play` oder `./project play` oder direkt `build\thingy.exe tennis` unter Windows |
| Simulator (ohne Hardware) | `./t tennis.play --sim` (Port 8060) oder `./project play --sim` oder `thingy.exe tennis --sim` |
| Bridge läuft schon | http://127.0.0.1:8052/tennis/ öffnen (`./t tennis.open`) |
| Nur Tastatur | `/tennis/` öffnen, auch ohne verbundenen Thingy |

`thingy.exe tennis` startet die Bridge wie gewohnt (Terminal-Anzeige, Dashboard) und öffnet zusätzlich das Spiel im
Standardbrowser (`--no-browser` verhindert das). Im Tennis-Modus startet der Taster das Lied nicht.

Nützliche URL-Parameter: `?demo=1` (Autopilot spielt), `?cam=first|tv`, `?diff=leicht|schwer`.

## So spielst du

1. **Kalibrieren:** Den Thingy wie einen Schläger in neutraler Haltung halten (Vorhand-Seite zeigt nach rechts) und den
   **Taster kurz drücken**. Der erste Frame kalibriert automatisch, lang drücken (≥ 0,8 s) kalibriert jederzeit neu.
2. **Start:** im Menü `Start` oder Taster kurz drücken.
3. **Laufen:** Du läufst automatisch zum Ball. **Neigen** (links/rechts kippen) steuert zusätzlich seitlich
   (Totzone 8°, volle Geschwindigkeit ab 30°).
4. **Schlagen:** Schwingen, wenn der Ball ankommt. Den Aufschlag wirft das Spiel nach 1 s selbst hoch (oder Taster),
   schlagen am besten ~0,6 s nach dem Wurf.

| Bewegung | Wirkung |
|---|---|
| Schwung schneller als ~350 °/s | Schlag (mit Hysterese: Ende unter 200 °/s) |
| Schwunggeschwindigkeit | Tempo: 350 °/s ≈ 60 km/h … 1200 °/s ≈ 160 km/h; über 150 km/h geht leicht ins Aus |
| Drehrichtung um die Hochachse | Vorhand oder Rückhand |
| Schlägerfläche geöffnet (Roll ≥ 28° gegenüber Kalibrierung) | Slice (Rückwärtsdrall, flacher und langsamer) |
| Timing: früh / genau / spät | cross / Mitte / longline (Vorhand früh = links); ganz am Rand des Fensters geht's seitlich ins Aus |

### Handy als Schläger

Im Menü «Mit dem Handy steuern» wählen und den QR-Code scannen (läuft über das [Relay](../input/relay/README.md)).
Das Handy hochkant wie einen Schlägergriff halten, Oberkante zum Bildschirm: schwingen schlägt, kippen läuft, tippen startet und wirft den Ball hoch.
«Neutral stellen» kalibriert. Ohne Bewegungssensor schlägt ein Tipp in die Mitte. Bisher nur mit simuliertem Handy getestet.

**Testmodus** (im Menü): Der Spieler auf dem Platz folgt dem Controller live. Die Anzeige nennt Neigung, erkannten Schlag und Tempo, unmögliche
Drehungen werden rot.

### Tastatur und Maus (ohne Thingy)

| Taste | Funktion |
|---|---|
| Handy: Tippen in der Mitte / am Rand halten | Schlag / laufen |
| Leertaste / Klick | Schlag (Vorhand oder Rückhand je nach Ballseite), im Menü: Start |
| ↑ / ↓ gedrückt halten | harter Schlag / Slice |
| ← / → | seitlich laufen |
| C | Kamera: 3rd-Person → 1st-Person → TV |
| K | kalibrieren |
| M | Ton aus/an |
| F | Vollbild ein und aus (auf dem Handy schaltet `Start` von selbst um) |
| Esc | im Vollbild: Vollbild beenden, sonst Menü |

Zählweise wie im Tennis: 15/30/40, Einstand, Vorteil, Spiel; ein Satz bis 6 (zwei Spiele Vorsprung, Tiebreak bei 6:6).
Schwierigkeit `leicht`/`mittel`/`schwer` ändert Laufgeschwindigkeit, Reaktion, Reichweite und Fehlerquote der CPU.

## Schlag und Ballkontakt

- Das Spiel sagt den Treffpunkt voraus. Die Figur läuft so hin, dass der Ball seitlich vor dem Körper liegt, und holt früh aus.
- Der Schläger wird aus dem Ball berechnet (`gfx/stroke.ts`): Im Kontakt liegt die Mitte der Saiten auf dem Ball, der Ball fliegt genau dort los. Vorhand, beidhändige Rückhand, Slice und Aufschlag haben eigene Wege. Bei tiefen Bällen geht die Figur in die Knie.
- Der Schläger hat echte Masse (Länge ca. 70 cm, Kopf 26 × 34 cm, 16 × 19 Saiten), die Finger umschliessen den Griff (`gfx/racket.ts`, `gfx/hand.ts`).
- Tippen oder Leertaste startet den Schwung sofort, der Kontakt folgt nach 0,12 s. Optimal ist der Tipp also kurz bevor der Ball da ist. Auch ohne Ball schwingt der Schläger.
- Mit dem Thingy führt deine Bewegung den Arm, nur im Kontakt zieht das Spiel den Schläger auf den Ball.

## Sensor-Mapping

| Thingy | Kanal | im Spiel |
|---|---|---|
| Quaternion `EF680404` | `q` | Schlägerhaltung (Modell folgt `q0⁻¹ ⊗ q`), Roll → Slice, Neigung → Steuern |
| Gyroskop `EF680406` | `gyro` | Schwung erkennen, Tempo, Vor-/Rückhand (Drehung um die Welt-Hochachse) |
| Beschleunigung `EF680406` | `accel` | mitgeschickt, derzeit ungenutzt |
| Taster `EF680302` | `button` | kurz: kalibrieren / Start / Aufschlag, lang: neu kalibrieren |
| Lautsprecher + LED | `POST /api/beep` | Treffer (grün, hoher Ton), Punkt (lime), Fehler (rot, tiefer Ton) |

Thingy-Achsen: Z nach oben, für three.js wird `(w,x,y,z)` zu `(w,x,z,−y)`.

## Architektur

```
Thingy ──BLE 100 Hz──▶ thingy.exe ──WebSocket /api/motion──▶ input/link.ts ──▶ input/controller.ts (Kalibrierung, Schwung, Taster)
                                  ◀──POST /api/beep──────────           │
                                  ──GET /tennis/ (embed)──▶ Browser     ▼
                                                              core/game.ts (Physik, Regeln, CPU)  ──▶ scene.ts (three.js) + hud.ts + audio.ts
```

- **`input/`**: gemeinsame Steuerung aller Spiele, siehe [input](../input/README.md): `link` (WebSocket mit Reconnect,
  LIVE/SIM-Badge aus `/api/state`), `motion` (Frame-Parser), `quat`, `calibration`, `wizard`, `swing` (Schwungdetektor), `controller`.
- **`games/tennis/src/core/`**: reiner, deterministischer TypeScript-Spielkern ohne three.js (Unit-Tests in `games/tennis/test/`):
  `court` · `limits` · `physics`
  (Schwerkraft, Luftwiderstand, Magnus/Drall, Absprung, Netz, Bisektion für Zielschläge) · `scoring` · `cpu` · `game`
  (Zustandsmaschine Aufschlag → Rally → Punkt, Autopilot für Demo/Menü) · `rng`.
- **`games/tennis/src/`**: Browser-Teil – `scene.ts` (Stadion bei Tageslicht mit Himmelsfoto, Schatten, 3 Kameras; auf Handys einfacheres Profil,
  Auflösung sinkt unter 45 FPS bis 60 %), `gfx/stroke.ts` (Schlägerweg), `gfx/humanoid.ts` (Figur), `hud.ts`, `audio.ts` (WebAudio: Schlag, Aufsprung, Netz, Publikum), `main.ts`.
- **Kein Bundler:** `tsc` übersetzt nach `games/tennis/dist/js`, `three` (npm, Version fest) wird nach `dist/vendor/three` kopiert
  und per Importmap geladen – das Spiel läuft offline.
- **Bridge:** `./project tennis build` kopiert `games/tennis/dist` nach `hardware/thingy-bridge/internal/tennisapp/dist`, das per `go:embed` in die
  exe kommt. Motion-Hub `hardware/thingy-bridge/internal/motion`, Endpunkte in [protocol.md](protocol.md).

## Entwickeln und testen

```bash
./project tennis test        # build + typecheck + Unit-Tests + headless-Chromium-Smoke (Software-WebGL)
./project tennis screenshot  # docs/img/tennis.png
./project bridge test        # u. a. /api/motion ≥ 50 Hz und Tennis-Smoke gegen die echte Bridge im Simulator
```

`node games/tennis/dev/stats.ts` (im Devcontainer) spielt viele Autopilot-Rallys und zeigt
Gewinnschläge/Fehler je Schwierigkeit – hilfreich beim Balancing.

## Fehlerbehebung

**Verbindung bricht im Spiel alle paar Sekunden ab** („BLE: Windows meldet Verbindungsabbruch“, dann Reconnect-Schleife):
Bei 100 Hz schafft die BLE-Verbindung nicht alle Motion-Werte zugleich. Bis zur Bridge vom 07.11.2026 brach sie deshalb
im Spiel nach 2–10 s ab. Die Bridge schaltet darum in den **Spielmodus**, sobald das Spiel `/api/motion` öffnet: Sie
abonniert nur noch Quaternion und Raw Motion mit hoher Rate. Euler und Kompass pausieren, Euler und Kurs im Dashboard stehen
während des Spiels still. Gemessen am echten Thingy (FW v2.2.0, Windows 11): 100 Frames/s, 5 min ohne Abbruch, mit
Beeps. Bricht die Verbindung trotzdem ab (schwaches Funksignal, viele andere BLE-Geräte):

- Bridge neu bauen bzw. aktuelle `thingy.exe` verwenden; im Log muss beim Spielstart „Spielmodus: Motion-Frequenz …“ stehen.
- Rate senken: `thingy.exe tennis --motion-hz 50`. Das Spiel braucht mindestens 50 Hz.
- Mikrofon: Im Spielmodus ist es gesperrt. Die Bridge schaltet es beim Spielstart aus und danach wieder ein, falls es an war.
- Steht im Log „Verbindungsparameter „Durchsatz“ nicht übernommen“, nutzt Windows ein langes Verbindungsintervall
  (Windows 10 kennt die Voreinstellung nicht). Dann hilft vor allem eine niedrigere Rate.

**Mikrofon-Schalter im Dashboard ist grau** („im Spielmodus gesperrt (Bluetooth-Bandbreite)“): Das ist Absicht. Mikrofon
plus 100-Hz-Motion brach die Verbindung ab („Mikrofon ein“, 3 s später „BLE: Windows meldet Verbindungsabbruch“). Solange
ein Spiel `/api/motion` offen hat, lehnt die Bridge `POST /api/mic` mit 409 ab. Nach dem Spiel ist der Schalter wieder frei,
und ein vorher eingeschaltetes Mikrofon läuft wieder.

## Grenzen

- Die Werks-Firmware liefert höchstens ~100–200 Hz (Standard 100 Hz, `--motion-hz`); BLE-Latenz (≈ 30–60 ms) wird nicht ausgeglichen, das Schlagfenster ist
  deshalb großzügig (±0,25 s).
- Vor-/Rückhand hängt an der Haltung bei der Kalibrierung; nach dem Umgreifen neu kalibrieren (Taster lang drücken).
- Nur Einzel, ein Satz, eine Person gegen die CPU. Kein Mehrspieler.
- Der Software-Renderer im Headless-Test ist langsam; der Smoke prüft deshalb Spielzeit statt Bildrate.

## Android-App

Die App enthält das Spiel (`games/tennis/dist` als Assets, Pill „🎾 Tennis“ im Header). `TennisActivity` zeigt es in einer WebView und liest den Thingy direkt per BLE (Spielmodus: 100 Hz, nur Quaternion und Raw). Frames kommen per `window.__thingyFrame`, Beeps/LED gehen per `ThingyNative.beep` an den Thingy. Der Thingy hat nur eine Verbindung: PC-Bridge und App nicht gleichzeitig. Die Pill „⛷ Ski“ startet dieselbe `TennisActivity` mit dem Intent-Extra `game=ski` und lädt `ski/index.html` (Lauberhorn und Streif, siehe [SKI.md](SKI.md)); relative Pfade wie `../js` lösen sich gegen `https://tennis.local/ski/` auf. Die APK gibt es als Artifact `disroop-sensor-playground-debug` im CI-Lauf auf main (bzw. am Release bei Tag `v*`).
