# Ski – Lauberhorn und Streif

Abfahrt mit dem Thingy:52 als Lenker. Anleitung, Physik und Strecken: [docs/SKI.md](../../docs/SKI.md).

| Ordner | Inhalt |
|---|---|
| `src/` | Strecken, Physik, Szene, Fahrer, Ton, `main.ts` |
| `static/` | `index.html`, `ski.css` |
| `dev/terrain.mjs` | macht aus offenen Geodaten das Lauberhorn-Gelände (Ergebnis ist eingecheckt) |
| `test/` | Unit-Tests |

Steuerung aus [`input/`](../../input/README.md), Kopfzeile aus `console/`. Texturen, `style.css` und den Build (three.js, Smoke) teilt sich Ski mit [`games/tennis/`](../tennis/README.md):
`./project tennis build` legt das Spiel unter `games/tennis/dist/ski/` ab, die Bridge liefert es unter `/ski/` aus.

## Herkunft der Bilder und Höhendaten (`static/assets/`)

| Datei | Quelle | Lizenz |
|---|---|---|
| `sky.webp` | Poly Haven, «Kloofendal 48d Partly Cloudy (Pure Sky)», auch im Tennis | CC0 |
| `snow-n.webp` | Poly Haven, «Snow 02» | CC0 |
| `rock.webp`, `rock-n.webp` | Poly Haven, «Marble Cliff 05» | CC0 |
| `trees.webp` | Poly Haven, «Fir Sapling Medium», mit Schnee in Blender gerendert | CC0 |
| `relief-bernese.webp`, `relief-kaiser.webp` | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen, AWS Open Data), Zoom 12, Höhe in 2-m-Stufen | [Quellenangaben](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| `terrain-lauberhorn.png` | swissALTI3D (2025) und Waldflächen aus swissTLM3D, © swisstopo | [frei mit Quellenangabe](https://www.swisstopo.admin.ch/de/nutzungsbedingungen-kostenlose-geodaten-und-geodienste) |
| `lauberhorn.json`, `src/lauberhorn-line.ts` | Rennlinie, Gebäude, Bahn und Lifte: © OpenStreetMap-Mitwirkende; Höhen: © swisstopo | [ODbL](https://www.openstreetmap.org/copyright) |
