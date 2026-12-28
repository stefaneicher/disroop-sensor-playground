# tennis – Tennis und Ski

Tennis-Spiel im Browser mit dem Thingy:52 als Schläger (three.js, TypeScript ohne Bundler). Spielanleitung, Sensor-Mapping
und Architektur: [docs/TENNIS.md](../../docs/TENNIS.md).

```bash
./project tennis build       # dist/ (tsc + static + three.js lokal) → hardware/thingy-bridge/internal/tennisapp/dist
./project tennis test        # build + typecheck + Unit-Tests + Smoke (headless Chromium)
./project tennis screenshot  # docs/img/tennis.png
./t tennis.play --sim        # Bridge im Simulator starten und das Spiel öffnen
```

| Ordner | Inhalt |
|---|---|
| `src/core/` | deterministischer Spielkern ohne three.js (Physik, Regeln, CPU) |
| [`input/`](../../input/README.md) | gemeinsame Steuerung: Verbindung, Kalibrierung, Schwung |
| `src/` | Browser: Szene, HUD, Audio, `main.ts` |
| `static/` | `index.html` (Importmap), `style.css`, Logo |
| `test/` | `node --test` Unit-Tests (`.ts` direkt per Type-Stripping) |
| `dev/` | `build.js` (Build für Tennis, Ski, Kopfzeile und Handy-Seite), `smoke.js` (headless Chromium, Screenshot), `motion-rate.js`, `stats.ts` |
## Zu zweit, jeder am eigenen Gerät

«Zu zweit, jeder am eigenen Handy» öffnet ein Match für zwei. Das andere Handy kommt mit Link (`?duell=<code>`), QR-Code oder Code dazu, beide tippen «Bereit». Jede Person sieht sich vorne, gewonnen hat, wer zuerst drei Spiele mit zwei Vorsprung hat (bei 3:3 Tiebreak).

Das erste Gerät rechnet das Match (`src/core/game.ts`), das zweite zeigt es (`src/core/mirror.ts`) und schickt Schläge mit der Zeit, zu der die Person sie gesehen hat. So verschiebt die Laufzeit im Netz das Timing nicht. Ist ein Gerät weg, wartet das Spiel.

## Zu zweit an einem Bildschirm

Im Menü «Zu zweit mit zwei Handys» wählen oder die Seite mit `?duo=1` öffnen. Beide scannen denselben Code, geben einen Spitznamen ein und tippen: bereit. Der Bildschirm ist geteilt, jede Person sieht den Platz von hinter der eigenen Figur. Gespielt wird ein kurzer Satz auf zwei Spiele. Bis zu sechs Handys können sich anmelden: Wer gewinnt, bleibt auf dem Platz, die nächste Person kommt dazu. Bricht eine Verbindung ab, wartet das Match zehn Sekunden. Das Relay muss Räume mit vielen Handys kennen.

