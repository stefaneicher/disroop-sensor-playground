# Ski – Lauberhorn, Streif und Stelvio

Abfahrt mit dem Thingy:52 als Lenker. Anleitung, Physik und Strecken: [docs/SKI.md](../../docs/SKI.md).

| Ordner | Inhalt |
|---|---|
| `src/` | Strecken, Physik, Szene, Fahrer, Ton, `main.ts` |
| `static/` | `index.html`, `ski.css` |
| `dev/terrain.mjs`, `dev/terrain-streif.mjs`, `dev/terrain-stelvio.mjs` | machen aus offenen Geodaten das Gelände der drei Strecken (Ergebnis ist eingecheckt), Gemeinsames in `dev/geo.mjs` |
| `test/` | Unit-Tests |

Steuerung aus [`input/`](../../input/README.md), Kopfzeile aus `console/`. Texturen, `style.css` und den Build (three.js, Smoke) teilt sich Ski mit [`games/tennis/`](../tennis/README.md):
`./project tennis build` legt das Spiel unter `games/tennis/dist/ski/` ab, die Bridge liefert es unter `/ski/` aus.

## Stand-Modus

Für Messe und Vortrag: im Menü «Stand-Modus» wählen oder die Seite mit `?stand=1` öffnen (Piste mit `&course=streif` oder `&course=stelvio`). Alle scannen denselben Code und fahren nacheinander. Das Handy zeigt, wer dran ist; wer 25 Sekunden nicht tippt, rückt ans Ende. Nach dem Ziel steht die Zeit in der Rangliste des Tages, dann ist die nächste Person dran. Esc bricht eine Fahrt ab. Das Relay muss Räume mit vielen Handys kennen.

## Herkunft der Bilder und Höhendaten (`static/assets/`)

| Datei | Quelle | Lizenz |
|---|---|---|
| `sky.webp` | Poly Haven, «Kloofendal 48d Partly Cloudy (Pure Sky)», auch im Tennis | CC0 |
| `snow-n.webp` | Poly Haven, «Snow 02» | CC0 |
| `rock.webp`, `rock-n.webp` | Poly Haven, «Marble Cliff 05» | CC0 |
| `trees.webp` | Poly Haven, «Fir Sapling Medium», mit Schnee in Blender gerendert | CC0 |
| `relief-bernese.webp`, `relief-kaiser.webp`, `relief-ortles.webp` | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen, AWS Open Data), Zoom 12, Höhe in 2-m-Stufen | [Quellenangaben](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| `terrain-lauberhorn.png` | swissALTI3D (2025) und Waldflächen aus swissTLM3D, © swisstopo | [frei mit Quellenangabe](https://www.swisstopo.admin.ch/de/nutzungsbedingungen-kostenlose-geodaten-und-geodienste) |
| `lauberhorn.json`, `src/lauberhorn-line.ts` | Rennlinie, Gebäude, Bahn und Lifte: © OpenStreetMap-Mitwirkende; Höhen: © swisstopo | [ODbL](https://www.openstreetmap.org/copyright) |
| `terrain-streif.png` | Gelände- und Oberflächenmodell 5 m, © Land Tirol, auf 8 m umgerechnet; Wald = Oberfläche mehr als 4 m über dem Gelände | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de) |
| `streif.json`, `src/streif-line.ts` | Rennlinie, Gebäude und Lifte: © OpenStreetMap-Mitwirkende; Höhen: © Land Tirol | [ODbL](https://www.openstreetmap.org/copyright) |
| `terrain-stelvio.png` | DTM 5x5 (2015) und Carta forestale, © Regione Lombardia, auf 8 m umgerechnet | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de) |
| `stelvio.json`, `src/stelvio-line.ts` | Rennlinie, Gebäude und Lifte: © OpenStreetMap-Mitwirkende; Höhen: © Regione Lombardia | [ODbL](https://www.openstreetmap.org/copyright) |
