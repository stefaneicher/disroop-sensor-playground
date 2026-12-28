# input – gemeinsame Steuerung

Alles zwischen Controller und Spiel. Reines TypeScript ohne three.js, wird von jedem Spiel direkt importiert.

| Datei | Inhalt |
|---|---|
| `link.ts` | Verbindung zur Bridge (WebSocket `/api/motion`) oder zur Android-App (`window.ThingyNative`) |
| `motion.ts` | `MotionFrame`: ein Bild der Bewegung, Prüfung der Daten ([Protokoll](../docs/protocol.md)) |
| `quat.ts` | Rechnen mit Lagen (Quaternionen) |
| `calibration.ts`, `wizard.ts` | Nullstellung, geführte Kalibrierung, Drift-Überwachung |
| `swing.ts` | Schwung-Erkennung |
| `phone.ts` | Rechnet Handysensoren in `MotionFrame` um (auch Querformat und iOS) |
| `pad.ts`, `pad/` | Handy-Seite: Sensoren oder Touch lesen, an das Relay senden |
| `room.ts`, `phoneui.ts`, `qr.ts` | Bildschirm-Seite: Raum öffnen, Menü mit QR-Code, Latenz messen |
| `pair.ts`, `versus.ts` | Zwei Geräte, ein Spiel (Skicross, Tennis, Fussball): Verbindung; Einladung, Bereit, Revanche, Abbruch |
| `crowd.ts` | Raum für viele Handys (Skicross, Ski-Stand, Tennis zu zweit): Namen, Plätze, schlanke Eingabe oder ganze Bewegungen |
| `steer.ts` | Lenken und Hocke aus der Neigung |
| [`relay/`](relay/README.md) | Go-Programm, das Handy und Bildschirm verbindet. Läuft bei Google Cloud Run |
| `touch.ts` | Erkennt Handys und Tablets, damit die Spiele Touch-Hinweise zeigen |
| `controller.ts` | Setzt alles zusammen: Frames hinein, Neigung, Schwung und Taster heraus |

Handy und Motion One sollen dieselben `MotionFrame` liefern, dann brauchen die Spiele keine Änderung. Tastatur und Touch liegen heute noch in den Spielen.

Prüfen: `./project tennis test` (Build, Typen, Unit-Tests, Smoke).
