# Relay für «Handy als Controller»

Kleines Go-Programm, das die Bewegung vom Handy (oder von bis zu 24 Handys) an das Spiel auf dem grossen Bildschirm weiterreicht. Es speichert nichts,
Räume gibt es nur im Arbeitsspeicher. **Läuft seit 2026-12-25 bei Google Cloud Run in Zürich**, die Adresse steht in `input/pad/relay.json`
(leere Adresse = kein Menüpunkt «Mit dem Handy steuern»).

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

Aktualisieren nach einer Änderung am Relay: in der Cloud Shell `git pull` und das Skript noch einmal starten. Adresse und Budget bleiben.

Ein echtes Handy kann `localhost` nicht nutzen: Browser geben Bewegungssensoren nur über HTTPS frei.

| Adresse | Wer | Zweck |
|---|---|---|
| `/api/room` | Bildschirm | öffnet einen Raum, Antwort `{"type":"room","code","key","pad"}`; mit `?code=&key=` zurück in den eigenen Raum; `?max=20` öffnet einen Raum für viele Handys |
| `/api/pad?code=K7Q2` | Handy | tritt bei; `&take=1` löst ein anderes Handy ab; mit vielen Handys bringt `&id=3&pad=<key>` nach einem Abbruch den eigenen Platz zurück |
| `/health` | Hosting | `ok` |

- Bewegung läuft als `MotionFrame` ([protocol.md](../../docs/protocol.md)). Staut sich etwas, zählt nur das Neueste.
- Raum für viele Handys: Jedes bekommt eine Nummer (`{"type":"screen","on","id","key"}`). Seine Nachrichten kommen mit `"from":3` beim Bildschirm an, der Bildschirm schreibt mit `{"to":3,"type":…}` zurück, `0` heisst an alle. Bei Stau zählt pro Handy nur das Neueste.
- Weitere Nachrichten: `game` (welches Spiel, bestimmt Haltung und Texte auf dem Handy), `tap`, `calibrate`, `buzz` (Vibration), `ping`/`pong` (Latenz), `pad`/`screen` (Gegenseite da oder weg).
- Schluss-Codes: 4404 kein Raum, 4403 alle Plätze belegt, 4409 besetzt, 4410 abgelöst, 4429 zu viele Nachrichten.
- Grenzen: 1 Bildschirm und 1 Handy pro Raum (mit `max` bis 24), 200 Räume, 150 Nachrichten/s, 1 KB pro Nachricht, Ende nach 30 min ohne Nachricht
  oder 2 min ohne Bildschirm. Pro Adresse (IPv6: pro /64-Netz) 60 Verbindungen, 120 neue pro Minute und 20 falsche Codes in 10 Minuten, sonst HTTP 429. Zusammen 380 Verbindungen,
  64 KB/s pro Verbindung und 3 GB ausgehend pro 24 Stunden. Fremde Webseiten werden abgelehnt (`ORIGINS`, Standard `stefaneicher.github.io` und der eigene Rechner für die Bridge).
- Der Dienst ist absichtlich ohne Anmeldung erreichbar, sonst müsste sich jedes Handy anmelden. Schutz im Raum: ein zufälliger Code zum Beitreten, dazu ein
  geheimer Schlüssel für die Rückkehr. Die Herkunftsprüfung hält fremde Webseiten ab, keine eigenen Programme; die Grenzen oben und eine einzige Instanz begrenzen die Kosten.
- Das Relay läuft unter einem eigenen Dienstkonto ohne Rechte: Wer es übernähme, käme damit nicht an andere Dinge im Google-Projekt. Der Budget-Alarm schickt nur eine E-Mail, er schaltet nichts ab.
- Der Tageszähler liegt im Arbeitsspeicher: Startet die Instanz neu, beginnt er bei null.
- Es darf nur **eine** Instanz laufen, weil die Räume im Arbeitsspeicher liegen.
