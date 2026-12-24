# Thingy:52 im Playground

Der Nordic Thingy:52 ist der erste Hardware-Controller des Playgrounds. Er schickt seine Sensordaten per Bluetooth live an Dashboard, Spiele und Android-App. Installation und Start stehen im [Quickstart](../README.md#quickstart).

> **Was ist der Thingy:52?** Ein etwa 6 × 6 cm grosses Entwicklungsboard von Nordic Semiconductor im Gummigehäuse. Es enthält einen nRF52832-Chip mit Bluetooth LE und NFC, eine Bewegungseinheit (Beschleunigung, Gyro, Kompass), Temperatur-, Feuchte- und Luftdrucksensor, Gas- und Farbsensor, Mikrofon, Lautsprecher, eine RGB-LED und einen Taster. Foto und Datenblatt: [Nordic Thingy:52 – Produktseite](https://www.nordicsemi.com/Products/Development-hardware/Nordic-Thingy-52), [Werksfirmware auf GitHub](https://github.com/NordicSemiconductor/Nordic-Thingy52-FW).

### 1. Sensorübersicht mit Verwendungszwecken

Alle Sensorwerte laufen per Bluetooth LE live ins Terminal, in ein Web-Dashboard und in eine Android-App. Zu jedem Sensor erklärt das Dashboard, wofür man ihn braucht (ⓘ). Der Thingy spielt dazu „Highway to Hell“, die LED blinkt mit.

![Web-Dashboard](img/dashboard.png)
*Web-Dashboard im Simulator-Modus (`thingy.exe --sim`). Mobile-Ansicht: [docs/img/dashboard-mobile.png](img/dashboard-mobile.png)*

<img src="img/android-live-top.png" width="240" alt="Android-App: Verbindung, Lied & LED, Umgebung"> <img src="img/android-live-motion.png" width="240" alt="Android-App: Bewegung"> <img src="img/android-live-sound.png" width="240" alt="Android-App: Kompass & Lage, Mikrofon & Taster">

*Android-App im Simulator-Modus. Die Bilder erzeugt `./project android screenshots`.*

### 2. Tennis

<img src="img/tennis.png" width="640" alt="Tennis: Flutlicht-Platz in 3rd-Person-Ansicht">

*Tennis im Browser, der Thingy ist der Schläger: `thingy.exe tennis` (live) oder `thingy.exe tennis --sim`. In der Android-App über „🎾 Tennis“. Mehr in [docs/TENNIS.md](TENNIS.md).*

### 3. Skiabfahrt

<img src="img/ski-lauberhorn.png" width="640" alt="Ski: Lauberhorn-Abfahrt mit Netzen, Toren und Publikum">

*Abfahrt auf Lauberhorn und Streif, der Thingy ist der Lenker: kippen = lenken, Nase runter = Hocke, Ruck = Sprung. http://127.0.0.1:8052/ski oder in der Android-App über „⛷ Ski“. Mehr in [docs/SKI.md](SKI.md).*

> **Thingy:52-Pfad: keine Firmware, kein Flashen, kein Debugger.** Für den Thingy wird keine eigene Firmware gebaut. Der Thingy läuft unverändert mit der Nordic-Werksfirmware (v2.x). Bridge und Android-App sind **BLE-Clients**:
> - **Empfangen:** Sie abonnieren die GATT-Notifications des Thingy (Sensordaten) und dekodieren sie.
> - **Senden:** Sie schreiben Befehle in GATT-Characteristics: Ton für das Lied, LED-Farbe, Sensor-Intervalle, NFC-Inhalt.
>
> Das hat Grenzen: Es geht nur, was die Werksfirmware anbietet. So ist z. B. die Mikrofon-Abtastrate fest auf 16 kHz. Deshalb ist die Lautstärkemessung standardmässig aus, sie würde die BLE-Verbindung überlasten.
>
> ```
> Thingy:52 (Werks-FW) ──BLE──▶ thingy.exe (Windows) ──▶ Terminal + Web-Dashboard :8052
>                      ──BLE──▶ Android-App ch.disroop.sensorplayground (direkt, Start per NFC)
> ```

Das separate Motion-One-Teilprojekt enthält dagegen eigene Firmwareentwürfe.

## Features

- **`thingy.exe`** (Go, Windows): verbindet sich per BLE mit dem Thingy und zeigt alle Werte live im Terminal:
  - Beschleunigung, Gyro, Kompass, Kurs, Euler-Winkel, Lage, Tippen, Schritte
  - Temperatur, Feuchte, Luftdruck, eCO₂/TVOC, Farbe
  - Mikrofonpegel, Taster, Akku, RSSI
- **Web-Dashboard** auf http://localhost:8052. Es ist in die exe eingebettet und bekommt die Daten live per Server-Sent Events. Es zeigt Charts, 3D-Lage und Kompass, und du kannst damit das Lied und die LED steuern.
- **Lied:** „Highway to Hell“ (Refrain, 24 Noten) über den Thingy-Lautsprecher. Die LED-Farbe folgt der Tonhöhe. Starten und stoppen geht per Taster am Thingy, im Dashboard oder in der App.
- **NFC:** `thingy.exe nfc` schreibt einen Android Application Record auf den NFC-Tag des Thingy. Hältst du das Handy an den Thingy, öffnet sich die App.
- **Android-App** `ch.disroop.sensorplayground`: verbindet sich direkt per BLE und zeigt dieselben Werte. Sie hat einen eingebauten Simulator.
- **Tennis** (`games/tennis/`, eigenes Programm): Tennis-Spiel mit three.js, der Thingy ist der Schläger. Schwung = Schlag, Neigen = laufen. Die Bridge liefert die Bewegung mit 100 Hz per WebSocket und spielt das Spiel unter `/tennis/` aus. Ohne Thingy mit Tastatur oder im Simulator spielbar. Dazu **Ski** (`games/tennis/src/ski/`): Lauberhorn und Streif in 3D, siehe [docs/SKI.md](SKI.md).
- **Simulator** (`--sim`) für Demos, Tests und CI ohne Hardware.
- **Alles im Docker-Devcontainer:** Lokal wird ausser Docker nichts installiert.

## Android-App installieren

1. APK bauen mit `./project android build`. Das ergibt `build/disroop-sensor-playground-debug.apk`. Ein GitHub-Release mit fertiger APK ist geplant, siehe [Releases](https://github.com/stefaneicher/disroop-sensor-playground/releases).
2. Installieren:
   - **Sideload:** APK aufs Handy kopieren, öffnen und „Unbekannte Apps installieren“ erlauben.
   - **adb (Windows):** `adb install -r build\disroop-sensor-playground-debug.apk`
3. Beim ersten Start die Berechtigung „Geräte in der Nähe“ (Bluetooth) erteilen.

Die APK ist mit einem öffentlich eingecheckten Demo-Schlüssel signiert. Neuinstallationen über lokale und CI-Builds hinweg funktionieren deshalb. Für den produktiven Einsatz ist sie nicht gedacht.

## NFC: Handy an den Thingy halten

```bash
./project bridge nfc             # Backup nach build/nfc-backup.hex, dann AAR "ch.disroop.sensorplayground" schreiben
./project bridge nfc --restore   # Original-Inhalt (Nordic-App) aus dem Backup zurückschreiben
```

Der Thingy nimmt nur **eine** BLE-Verbindung an. Während `nfc` läuft, müssen `thingy.exe` und die App getrennt sein.
