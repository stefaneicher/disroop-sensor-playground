# Upload-Anleitung JLCPCB – Motion One, Platinen r4 (2026-12-24)

Login, Upload, Warenkorb und Bezahlung macht nur der User. Das Gehäuse gehört nicht in diese Bestellung, der User druckt es selbst.
Erwartete Preise und Lagerbestände: [`ANGEBOTE_V1.md`](../../../sourcing/ANGEBOTE_V1.md), Abschnitt 000.

Es sind **zwei Platinen**, also zwei Uploads: Hauptplatine und Bedienplatine.

## A Hauptplatine (jlcpcb.com → „Order now“)

1. `motion-one_gerber_r4.zip` hochladen.
2. Optionen einstellen:

   | Option | Wert |
   |---|---|
   | Base Material / Layers | FR-4 / **4** |
   | Dimension | 70 × 25 mm (wird erkannt, prüfen) |
   | PCB Qty | **5** oder 10 |
   | PCB Thickness | **1.0 mm** (Standard ist 1.6, umstellen) |
   | Surface Finish | HASL (with lead) oder LeadFree HASL |
   | Via Covering | **Tented** („Plugged“ kostete am 2026-12-24 rund 16.55 USD mehr) |

3. „PCB Assembly“ einschalten: Economic, Assembly Side **Top**, Tooling holes „Added by JLCPCB“.
4. BOM `BOM_motion-one_JLC.csv` und CPL `CPL_motion-one_JLC.csv` hochladen.
5. Teileliste prüfen: 36 Positionen, 60 Bauteile, alle „matched“.
   - U1 **C356849** (Funkmodul E73) und U6 **C22459454** (ICM-45686) sind knapp, Bestand direkt vor der Bestellung ansehen.
   - C2764963 ist **kein** Ersatz für U1, diese Variante hat einen Antennenstecker statt der Antenne auf dem Modul.
   - J3, J4 und TP1–6 fehlen oder stehen auf „do not place“. Das ist richtig.
6. Vorschau „Component Placement“ prüfen. **Diese Prüfung ist noch NOT RUN**, sie geht erst nach dem Upload:
   - J2 (JST-SH, x 14.5 mm): Die Steckeröffnung zeigt zur langen Kante y = 0, die zwei kleinen Pads liegen zur Platinenmitte. CPL-Drehung 180° ist eine ANNAHME.
   - U1: Antenne zeigt zur Kante x = 70.
   - U6: Pin-1-Punkt deckt sich mit der Markierung.
   - Polung von D1–D5, U2–U5 und Q1–Q7.
   - J1 (USB-C) steht an der Kante x = 0 rund 0.6 mm über, der Hebel von SW1 ragt über die Kante y = 25. Beides ist Absicht.

## B Bedienplatine

1. `motion-one-ui_gerber_r4.zip` hochladen: **2** Lagen, 41 × 27 mm, **1.6 mm**, gleiche Menge, Tented.
2. PCB Assembly wie oben, BOM `BOM_motion-one-ui_JLC.csv`, CPL `CPL_motion-one-ui_JLC.csv`. Es sind 7 Positionen mit 10 Bauteilen.
3. In der Vorschau U2 (SRV05-4) genau ansehen: CPL-Drehung 270° ist eine ANNAHME.

## C Vor dem Bezahlen

- Lieferland auf **Schweiz** stellen, die Voreinstellung war USA.
- Beide Platinen im gleichen Warenkorb versenden, sonst fällt der Versand doppelt an.
- Total mit der Schätzung vergleichen: rund 250 USD für 5 Geräte, rund 360 USD für 10.
- Nützlich zur Kontrolle: Screenshots der Teileliste, der Vorschau (J2, U1, U6, U2 der Bedienplatine) und des Warenkorbs.
