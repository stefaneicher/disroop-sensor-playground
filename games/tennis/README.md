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
