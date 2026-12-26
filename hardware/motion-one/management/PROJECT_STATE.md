# Verbindlicher Projektstand Disroop Motion One

Stand: **2026-12-24**. Gesamtstatus **PARTIAL**. Diese Datei ist der Einstieg für den
aktuellen, durch Repository-Belege abgesicherten Stand. Handoffs, Logs und die
V1-Baseline bleiben historische Nachweise; ältere Übersichten sind keine neueren Freigaben.

## Revisionen und Grenzen

| Bereich | Aktueller Quellenstand | Vorhandener Ergebnisstand | Status / Beleg |
|---|---|---|---|
| PCB / Schaltplan | Hauptplatine r4, Schaltplan r4-C; optionale UI-Platine separat | Integration vom 2026-11-09: Netzlistenvergleich MATCH, ERC ohne Fehler, keine offenen Verbindungen; Hauptplatine mit zwei DRC-Warnungen [QUELLE: `electronics/exports/pruefbelege_schaltplan_r4/hierarchy-integration.json`] | PARTIAL: digitale Prüfung, keine Hardware-/Fertigungsfreigabe |
| Firmware | r4-Pinmap und UI-Erweiterung | 69 Host-Tests ohne Fehler [BERECHNUNG: Summe der acht Testprogramme in `logs/fw-pinmap/unit-tests.log`]; Pinchecks im selben Log; FLASH 161100 B / RAM 37604 B [QUELLE: `logs/fw-pinmap/app-build.log`] | PARTIAL: gespeicherter Build, keine erneute Ausführung bei diesem Abgleich; Hardware NOT RUN |
| Mechanik | r5, Neubau 2026-12-24, Oberschale ohne Servicedurchbruch 2026-12-26 | 0 Kollisionen, Wände ≥ 1.0 mm (Lippenende bei x 68.5: 0.78), Lippenspiel min 0.273 mm, alle Druckdateien dicht [SIMULATION: `mechanics/cad/collision_r5.json`, `wall_schnitt_r5.json`, `final_checks_r5.json`]; Details im [Handoff](handoffs/mechanical-engineer/2026-12-24-r5.md) und [Nachtrag](handoffs/mechanical-engineer/2026-12-26-r5-ohne-servicedurchbruch.md) | PARTIAL: Druck und Passprobe NOT RUN |
| Anleitungen / Media | r4-Drafts, PDFs und Renderings vorhanden | `docs/assembly/`, `docs/user/`, `media/renders/`; ältere Bilder und eingebettete Modelle stellen keinen r5-Nachweis dar | PARTIAL: nicht am Muster validiert |
| Release | `releases/V1_BASELINE/` vorhanden | Historischer r4-Snapshot mit Manifest und bekannten Widersprüchen | PARTIAL: unverändert aufbewahren; nicht durch laufende Quellen ersetzen |
| Beschaffung | Preise, Lager und Fertigungsdaten geprüft 2026-12-24 | Alle Teile lieferbar, Schätzung rund 250 USD für 5 und 360 USD für 10 Geräte (PCBA inkl. Versand und MWST) [QUELLE/ANNAHME: `sourcing/ANGEBOTE_V1.md` Abschnitt 000] | PARTIAL: Rotation in der Bestückervorschau und verbindliches Total erst nach Upload durch den User |
| Hardware / Bestellung | Kein neuer Durchführungsnachweis im Repository | Letzter dokumentierter Stand: nichts bestellt, gedruckt oder geflasht | NOT RUN: physische Funktion, Laden, Temperatur, BLE, Latenz und Passung nicht bestätigt |

Die **r5-Parameter sind Vorgaben, keine gemessenen Ergebnisse**:
`LIP_D0 = 2.4 mm`, `GROOVE_CLR = 0.30 mm`
[ANNAHME: `scripts/mechanics/params.py`]. Alte r4-Messwerte dürfen damit nicht
als r5-Nachweis weiterverwendet werden.

## Abgleich vorhandener Dateien am 2026-11-13

> Historisch. Seit 2026-12-24 erledigt: r5-Neubau samt Hashes, `explode.json` und die Anbieterpakete (`manufacturing/upload/`, alte Stände in `archiv_r3/`).

- Die Eingangs-Hashes in `mechanics/cad/collision_r4.json` stimmen mit allen darin
  genannten Dateien unter `mechanics/assembly_stl/` überein
  [BERECHNUNG: SHA-256-Vergleich, reproduzierbar mit `node scripts/audit-files.mjs`].
  Das gespeicherte Gesamtergebnis ist **PARTIAL**, nicht eine r5-Freigabe.
- `mechanics/assembly_stl/explode.json` enthält für `unterschale_glatt.stl` einen
  abweichenden Hash. Die Metadaten stammen vor der dokumentierten STL-Reparatur;
  vor einem neuen Export gemeinsam neu erzeugen. Das alte `watertight: false`
  nicht unbesehen als aktuellen Befund übernehmen.
- Die aktuellen Exportdateien `SCHALTPLAN_r4.pdf`, `kicad_quellen_r4.zip` und
  `pruefbelege_r4.zip` sind bytegleich mit ihren entsprechenden Kopien in der
  V1-Baseline [BERECHNUNG: SHA-256-Vergleich im Dateiaudit].
  Die ältere Handoff-Notiz „Kopieren noch NOT RUN“ ist damit nicht mehr der lokale Stand.
- **Kopiengleichheit ist keine Manifestgültigkeit:** Der vollständige
  SHA-256-Abgleich des Baseline-Manifests meldet auch Abweichungen an
  geschützten Artefakten (u. a. PDF/Prüfbelege und KiCad-Quellen-ZIP).
  Diese Dateien wurden bei diesem Abgleich nicht verändert. Separat weichen
  veränderliche Quelldokumente ab; `REPRODUCE.md` und `management/metrics.json`
  wurden hier bewusst aktualisiert. Details und erwartete/aktuelle Hashes stehen
  im Dateiaudit. Ursache/Revision und gegebenenfalls Text-Zeilenenden klären,
  nicht das historische Manifest passend neu schreiben.
- Die beiden Anbieter-Gerber mit r3-Dateinamen sind bytegleich miteinander,
  aber nicht mit `manufacturing/pcba/motion-one_gerber_r4.zip`.
  `mk_upload.py` kopiert r4-Eingaben weiterhin unter r3-Namen; die konkrete
  Inhaltsrevision ist deshalb nicht aus dem Namen ableitbar. Nach gemeinsamer
  Freigabe neu paketieren, nicht ungeprüft hochladen.
- Der r3-Zwischenbericht bleibt unter seiner bisherigen URL als **historischer
  Snapshot** erreichbar. Der [aktuelle Überblick](../media/presentation/index.html)
  unterscheidet Quellenrevision und Ergebnisrevision ausdrücklich.
- Das [Dateiaudit](../../../docs/DATEI_AUDIT.html) führt jeden versionierten und
  nicht ignorierten neuen Projektpfad mit Hash, Referenzhinweisen, Duplikaten und
  konservativer Empfehlung auf. Fehlende Textreferenzen beweisen keine Nichtnutzung.

## Offene Integrationsgates

| Gate | Stand |
|---|---|
| r5-CAD, Baugruppen-/Druckexport, Kollisions- und PCB-Körperprüfung | PASS (SIMULATION, 2026-12-26), Hashes in `collision_r5.json` passen zu den STL |
| Wandstärke und Lippe/Nut | PASS (SIMULATION): min 1.0 mm, Spiel min 0.273 mm; Ausnahme 0.78 mm auf 0.7 mm Länge am Lippenende neben J5 [`mechanics/cad/wall_schnitt_r5.json`]. Messung am Druck NOT RUN |
| PCB-Körper / USB-C | PARTIAL: Zählung geklärt (40/40 je STEP-Körper, das verschmolzene STL hat Berührkanten); Steckprobe mit echtem Kabel offen |
| Schieber / Lichtleiter / Kabel | PARTIAL: r4-Simulationsbelege vorhanden; reale Hebel-/Kabelmaße, Passprobe und Zugentlastung offen |
| Slicer / FEM | Slice r5 PASS (SIMULATION): keine Warnung, 3.9 h, 81 g PETG. FEM NOT RUN, bleibt gemäss dokumentiertem Entscheid pausiert |
| Hardware, Lade- und Fertigungssicherheit | NOT RUN; weder Druck noch Bestellung oder Flashen durch diese Dokumentation freigegeben |
| Baseline-Provenienz / Anbieterpakete | PARTIAL: Anbieterpakete neu aus r4-Platinen und r5-Gehäuse erzeugt; Manifestabweichungen an geschützten Artefakten offen, historische Bytes/Manifeste nicht überschreiben |

## Statuspflege und Archivgrenze

Aktuelle Entscheidungen und Belege zuerst hier eintragen. `management/RESUME.md`
verweist für die Fortsetzung hierher; alte datierte Abschnitte dort sowie
`THREADS.json`, Journal und Release-Dateien sind Verlauf, keine Live-Agentenliste.
`management/metrics.json` enthält weiterhin explizit historische V1-/r4-Kennzahlen;
für den aktuellen Stand nicht ohne Prüfung übernehmen.

Beim Abgleich vom 2026-11-13 wurden keine CAD-/PCB-/Firmwarequellen neu gebaut oder
historische Nachweise gelöscht. Doppelte Release-Kopien sind beabsichtigte
Snapshots, keine automatisch entbehrlichen Dateien.
