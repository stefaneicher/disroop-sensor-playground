# Handoff mechanical-engineer: Oberschale r5 ohne Servicedurchbruch (2026-12-26)

## Status
**PARTIAL.** Oberschale neu gebaut, alle digitalen Prüfungen wiederholt. Gedruckt oder gemessen ist nichts (NOT RUN).

## Entscheid
Stefan, 2026-12-25: Das eckige Loch (6 × 5 mm) über J4 entfällt, `SERVICE_J4 = None`. J4 (Tag-Connect) wird vor dem Schliessen des Gehäuses programmiert. Spätere Updates laufen über USB-C, für SWD muss das Gehäuse offen sein.

## Prüfungen
| Punkt | Ergebnis | Label |
|---|---|---|
| Kollision | 0, Schieber in 3 Stellungen 0.0 mm³ | SIMULATION, PASS |
| Wand Oberschale | min 1.0 mm | SIMULATION, PASS |
| Wand Unterschale | wie bisher: min 1.0 mm, Ausnahme 0.78 mm am Lippenende (x 68.5) | SIMULATION, PASS mit Ausnahme |
| Lippenspiel | min 0.273 mm, p5 0.301 | SIMULATION, PASS |
| Dichtheit der fünf Druckteile | alle dicht | PASS mit Nachbesserung (`fix_pinch.py`) |
| Slice PETG | rc 0 | SIMULATION, PASS |
| Druck, Passprobe | nicht gelaufen | NOT RUN |

Volumen Oberschale (Netz): 21199 → 21259 mm³. Unterschale, Taste, Lichtleiter und Schieber: Geometrie unverändert. Belege wie bisher in `mechanics/cad/*_r5.json` und `logs/mech-r5/`, Anbieterpaket und 3D-Modell der Webseite neu erzeugt.
