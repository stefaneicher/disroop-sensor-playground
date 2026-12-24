# Ski – Lauberhorn und Streif

Abfahrt mit dem Thingy:52 als Lenker. Anleitung, Physik und Strecken: [docs/SKI.md](../../docs/SKI.md).

| Ordner | Inhalt |
|---|---|
| `src/` | Strecken, Physik, Szene, Fahrer, Ton, `main.ts` |
| `static/` | `index.html`, `ski.css` |
| `test/` | Unit-Tests |

Steuerung aus [`input/`](../../input/README.md), Kopfzeile aus `console/`. Texturen, `style.css` und den Build (three.js, Smoke) teilt sich Ski mit [`games/tennis/`](../games/tennis/README.md):
`./project tennis build` legt das Spiel unter `games/tennis/dist/ski/` ab, die Bridge liefert es unter `/ski/` aus.
