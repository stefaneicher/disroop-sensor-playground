# Präsentationen

**Aktueller Einstieg:** [Projektüberblick](index.html), abgeglichen am 2026-12-24. 3D-Modell und Kurven
(`modell.bin`, `modell.json`, `simulation.json`) erzeugt `node hardware/motion-one/scripts/presentation.mjs` aus den
STL- und ngspice-Dateien; `platine-*.webp` sind Renderings aus der KiCad-Datei (`kicad-cli pcb render`).
`schaltplan.webp` ist die Seite aus `electronics/exports/SCHALTPLAN_r4_EINE_SEITE.pdf` (`pdftoppm -r 150`), `scripts/site.sh` legt das PDF daneben.
Verbindlicher Status: [PROJECT_STATE.md](../../management/PROJECT_STATE.md).
Die folgenden datierten Seiten bleiben als historische Dokumente im Repo, die Übersichtsseite verlinkt sie nicht mehr.

| Datei | Inhalt | Stand |
|---|---|---|
| [ZWISCHENBERICHT_2026-11-08_r3.html](ZWISCHENBERICHT_2026-11-08_r3.html) | Historischer Snapshot; eingebettete Geometrie und Preis-/Aufgabenstände nicht aktuell | ARCHIV: r3, Fügestelle noch v1 |

Eigenständige HTML-Datei (STL eingebettet, three.js per CDN – Internet nötig). Im Browser öffnen; Zahlen sind QUELLE/BERECHNUNG/ANNAHME, siehe BOM_V1 und ANGEBOTE_V1.

- [Gehäusefertigung: Warum SLS PA12 (2026-11-08)](https://stefaneicher.github.io/disroop-sensor-playground/hardware/motion-one/media/presentation/GEHAEUSE_FERTIGUNG_SLS_2026-11-08.html)

## Weitere Seiten (2026-11-08)
- [PCB r3 – Funktion, Schaltplan, 3D](https://stefaneicher.github.io/disroop-sensor-playground/hardware/motion-one/media/presentation/pcb_r3/) (`pcb_r3/`)
- [Erweiterung r4 – Stecker, Daumenstick, Touch (Vorschlag Q-04)](https://stefaneicher.github.io/disroop-sensor-playground/hardware/motion-one/media/presentation/erweiterung_r4/) (`erweiterung_r4/`)
