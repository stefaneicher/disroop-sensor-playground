# Relay für «Handy als Controller»

Kleines Go-Programm, das die Bewegung vom Handy an das Spiel auf dem grossen Bildschirm weiterreicht. Es speichert nichts,
Räume gibt es nur im Arbeitsspeicher. **Noch nirgends gehostet:** `input/pad/relay.json` enthält eine leere Adresse, deshalb
fehlt der Menüpunkt «Mit dem Handy steuern» auf GitHub Pages und in der Bridge.

```
./project relay serve   # Spiele + Relay auf http://localhost:8070/tennis/static/ski/
./project relay test    # Unit-Tests, dann simulierte Handys gegen das Ski-Spiel
./project relay image   # Docker-Image disroop-relay
```

Hosting: Google Cloud Run, Region Zürich.

1. In der [Google Cloud Console](https://console.cloud.google.com) ein Projekt anlegen und ein Rechnungskonto verknüpfen.
2. In der [Cloud Shell](https://shell.cloud.google.com) ausführen (lädt nur die nötigen Ordner):

   ```
   git clone --depth 1 --filter=blob:none --sparse https://github.com/stefaneicher/disroop-sensor-playground.git
   cd disroop-sensor-playground && git sparse-checkout set scripts input/relay
   bash scripts/relay-deploy.sh <projekt-id>
   ```
3. Die ausgegebene Adresse mit `wss://` statt `https://` in `input/pad/relay.json` eintragen.

Ein echtes Handy kann `localhost` nicht nutzen: Browser geben Bewegungssensoren nur über HTTPS frei.

| Adresse | Wer | Zweck |
|---|---|---|
| `/api/room` | Bildschirm | öffnet einen Raum, Antwort `{"type":"room","code","key","pad"}`; mit `?code=&key=` zurück in den eigenen Raum |
| `/api/pad?code=K7Q2` | Handy | tritt bei; `&take=1` löst ein anderes Handy ab |
| `/health` | Hosting | `ok` |

- Bewegung läuft als `MotionFrame` ([protocol.md](../../docs/protocol.md)). Staut sich etwas, zählt nur das Neueste.
- Weitere Nachrichten: `tap`, `calibrate`, `buzz` (Vibration), `ping`/`pong` (Latenz), `pad`/`screen` (Gegenseite da oder weg).
- Schluss-Codes: 4404 kein Raum, 4409 besetzt, 4410 abgelöst, 4429 zu viele Nachrichten.
- Grenzen: 1 Bildschirm und 1 Handy pro Raum, 200 Räume, 150 Nachrichten/s, 1 KB pro Nachricht, Ende nach 30 min ohne Nachricht
  oder 2 min ohne Bildschirm. Fremde Webseiten werden abgelehnt (`ORIGINS`, Standard `stefaneicher.github.io`).
- Es darf nur **eine** Instanz laufen, weil die Räume im Arbeitsspeicher liegen.
