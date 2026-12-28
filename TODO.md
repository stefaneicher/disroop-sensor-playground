# To-do

Konkrete, offene Aufgaben für das ganze Repo. Ideen ohne Entscheid stehen in [`IDEEN.md`](IDEEN.md).

**Regeln**
- Neue Aufgabe: unten eintragen (`- [ ]`, Bereich in Klammern, kurzer Satz).
- Erledigt: `- [x]` setzen und das Datum anhängen, Details gehören in `JOURNAL.md`.
- Den Überblick mit Reihenfolge führt [`STATUS.md`](STATUS.md). Ändert sich hier etwas Wichtiges, dort nachführen.
- Den Detailstand von Motion One führt dessen `PROJECT_STATE.md`. Hier nur das, was man nicht verlieren darf.

## Offen

### Thingy / Spiele
- [ ] (Dashboard) Ausrichtung prüfen: Heading und Pitch-Vorzeichen, dann Würfel, LED-Position und 3D-Modell korrigieren.
- [x] (NFC) Tag neu schreiben und Tap prüfen — 2026-11-09 gemäss PROGRESS, Meilenstein 11.
- [ ] (Tennis/Ski) Mit echten Bewegungen live testen, Schwellen nachjustieren.
- [x] (Ski, 2026-12-27) Steuerkreis unten links für Tastatur, Maus und Touch, Bremse, Kurvenhilfe. Im Browser geprüft.
- [ ] (Ski) Steuerkreis und Stärke der Kurvenhilfe (`HELP_MAX` in `games/ski/src/physics.ts`) am echten Handy und mit dem Thingy fahren und nachstellen.
- [x] (Ski, 2026-12-24) Fels am Hundschopf verdeckt die Verfolgerkamera, Tanne verdeckt die TV-Kamera bei Langentrejen (gefunden 2026-12-24).
- [x] (Release, 2026-12-25) Version v0.4.0 mit exe und apk.
- [x] (Release, 2026-12-25) Version v0.5.0 mit exe und apk.
- [x] (Release, 2026-12-26) Version v0.6.0 mit exe und apk.
- [x] (Ski, 2026-12-25) Lauberhorn mit echtem Gelände, Pistenbreiten und Bergen in der richtigen Richtung.
- [x] (Ski, 2026-12-25) Streif ebenso aus offenen Geodaten (Land Tirol, Generator `games/ski/dev/terrain-streif.mjs`).

### Android-App: WebViews, Spiele, Verbindung (User, 2026-11-08)
Status aller Punkte: **offen**.
- [ ] (Android/Architektur) Die ganze App mit HTML-WebViews bauen, auch die Sensordatenansicht (heute nativ mit Compose). BLE bleibt nativ in Kotlin, das HTML bekommt die Daten wie bei Tennis und Ski per `evaluateJavascript` und `ThingyNative`.
- [ ] (Android/UI, teilweise 2026-11-08: header.js/css in Tennis+Ski eingebunden, Sensorseite noch Compose, ungetestet) Einen konstanten Header über alle Ansichten, am besten der Header der Sensordatenansicht, auch bei Tennis und Ski.
- [x] (Ski, 2026-11-08, Layout per Screenshot 844x390 geprüft, nicht auf echtem Handy) Auf dem Handy im Querformat verbessern: Anzeigen sind zu gross, man sieht nicht gut, wo der Skifahrer ist.
- [x] (Tennis, 2026-12-24: neue Figur, Schläger trifft den Ball, Tageslicht; auf echtem Handy noch nicht getestet) Grafik deutlich verbessern, vor allem den Spieler mit dem Arm. Auch das Spielen auf dem Handy ist schwierig. — Teilweise 2026-11-08: Touch-Bedienung (Aussenfünftel = laufen, Mitte = Schlag), grössere Touch-Ziele. Grafik/Arm NICHT verbessert; nicht im Browser getestet.
- [x] (Ski 2026-11-08, Tennis 2026-12-25, per Screenshot) (Tennis/Ski) Menü-Screens im Querformat auf dem Handy sind schlecht bedienbar, Auswahl verbessern.
- [x] (Ski 2026-11-08, Tennis 2026-12-25, ohne echtes Gerät geprüft) (Tennis/Ski) Kalibriermodus und Testmodus: zeigt live, wie die Bewegung des Geräts auf den Spieler wirkt.
- [x] (Ski 2026-11-08, Tennis 2026-12-25, ohne echtes Gerät geprüft) (Tennis/Ski) Bewegungsgrenzen: Dreht man das Gerät in einer Weise, die der Spieler (Mensch) nicht machen kann, gibt es Alarm oder Ton. So lernt man den möglichen Bewegungsradius.
- [ ] (Verbindung, teilweise 2026-11-08: ConnectionHub, alle Ansichten migriert, ungebaut/ungetestet) Klären, ob die Verbindung bei jedem Wechsel zwischen Ansichten abbrechen und neu aufgebaut werden muss (heute trennt `TennisActivity.onStop`). Alternative: eine dauerhafte Verbindung (z. B. Service oder gemeinsamer Halter), die alle Ansichten nutzen.


### Kinder-Spielplatz (User, 2026-11-27, Konzept: [`docs/KONZEPT_KINDER_SPIELPLATZ.md`](docs/KONZEPT_KINDER_SPIELPLATZ.md))
- [x] (Spiele) 21 Familienspiele aus Claude-Artifacts als `games/kids-*` mit `game.json` übernommen — 2026-11-27
- [x] (Konsole) Startseite `console/kinder/` mit Profilen, Zeitkonto (30 Min. pro Kind, Woche ab Samstag), Eltern-PIN — 2026-11-27
- [ ] (Test) Startseite auf dem Tablet prüfen (Touch, Vollbild, Warnungen, Abpfiff).
- [x] (CI, 2026-12-24) `tests/kids-zeitkonto.test.mjs` läuft in `./project repo test`.
- [ ] (Pages) Entscheiden, ob `console/kinder` und `games/kids-*` über Pages laufen sollen; dann Workflow erweitern.
- [ ] (Android) Kinder-Startseite als Einstieg in der App, Zeitkonto nativ speichern, Spiele nur über die Startseite.
- [x] (Flutlicht-Kick, 2026-12-26) Realistisches Fussballspiel in `games/fussball`, im Browser statt mit Godot. Offen: Test mit echtem Handy und Thingy.

### Handy-Controller per QR-Code (User, 2026-11-08, Konzept: [`docs/KONZEPT_HANDY_CONTROLLER.md`](docs/KONZEPT_HANDY_CONTROLLER.md))
Stand 2026-12-25: Ski und Tennis laufen mit simulierten Handys (`./project relay test`), das Relay läuft bei Google Cloud Run. Noch kein echtes Handy getestet.
- [x] (Pad, 2026-12-24, nur simuliert getestet) Pad-Seite `/pad`: Sensor-Freigabe per Tipp (iOS), Querformat, `deviceorientation`/`devicemotion` → `MotionFrame`, Touch = Taster, Vibration als Feedback.
- [x] (Relay, 2026-12-24, `input/relay/`) Kleines Go-Relay im Docker-Image: Räume mit Code, wss, Pad → Bildschirm, Ablauf nach Inaktivität, Tests mit Fake-Pads.
- [x] (Spiele, 2026-12-24) `MotionLink` um Quelle `phone` und Relay-Modus erweitern, Header-Badge «Handy».
- [x] (Ski, 2026-12-24) QR-Code und Raum-Code im Menü.
- [x] (Tennis, 2026-12-25) QR-Code und Raum-Code im Menü, Handy hochkant als Schläger, nur simuliert getestet.
- [ ] (Ski) Achsen-Mapping und Kalibrierprofil fürs Handy, live mit iPhone und Android testen.
- [x] (Tennis, 2026-12-25) 60 Hz reichen: Tempo auf 6 %, Treffpunkt auf 12 ms genau (Test in `input/test/controller.test.ts`). Mit echtem Handy noch zu bestätigen.
- [ ] (Latenz) Latenz Handy → Bildschirm über das echte Netz messen, Ziel unter 50 ms. Anzeige im Ski-Menü ist da, lokal unter 1 ms.
- [x] (Stand) Stand-Modus: Skicross, Ski und Tennis zu zweit laufen ohne Bedienung (2026-12-26). Offen: Test mit echten Handys.
- [ ] (Skicross) Rennen zu zweit am eigenen Handy (gebaut 2026-12-28, mit zwei simulierten Handys geprüft): mit zwei echten Handys über Mobilfunk testen.
- [ ] (Tennis, Fussball) Zu zweit am eigenen Handy (gebaut 2026-12-28, mit zwei simulierten Handys geprüft): mit zwei echten Handys über Mobilfunk testen.
- [ ] (Skicross) Eigener Fahrer unsichtbar (User, 2026-12-28): Kamera hält ihn jetzt in der Bildmitte, Ski sinken am Rand nicht mehr ein. Die Ursache liess sich ohne echtes Handy nicht sicher nachstellen, deshalb dort prüfen.
- [ ] (Relay/Sicherheit) Gehärtetes Relay neu ausrollen (`scripts/relay-deploy.sh`): Grenzen pro Adresse, eigenes Dienstkonto ohne Rechte. Vorher gelten sie nicht.
- [ ] (Android/Sicherheit) Kotlin in `security.yml` aufnehmen, sobald CodeQL Kotlin 2.5 unterstützt (Stand 2026-12-28: bis 2.4). Es braucht dann einen Build statt `build: none`.
- [ ] (GitHub/Sicherheit) In den Einstellungen des Repos einschalten: Dependabot alerts, Secret scanning mit Push protection, Schutz für `main`.
- [x] (Skicross) Mehrspieler-Skicross bis 20 Handys: Warteraum, Rennen, Strecke, Rangliste (2026-12-25). Offen: Test mit echten Handys, Relay neu ausrollen, optional Turnier.
- [x] (Ski, 2026-12-24: 0,62 Mio., Smoke prüft das Ziel) Im Ziel am Lauberhorn 2,47 Mio. Dreiecke pro Bild (Budget 0,9 Mio.): Zuschauer in der Ferne vereinfachen, sonst ruckelt es auf Handys. Der Smoke prüft nur zwei Stellen, das Ziel aufnehmen.
- [ ] (Umbau, zurückgestellt: vorerst reicht GitHub Pages) Eigene Domain für Pages, dann Repo in `disroop-playground` umbenennen (Checkliste in `docs/KONZEPT_PLAYGROUND.md`).
- [x] (Umbau, 2026-12-24) Ordner schrittweise umbauen (Tabelle alt → neu in `docs/KONZEPT_PLAYGROUND.md`).
- [x] (Präsentation) Neue README und Konsolen-Startseite nach `docs/KONZEPT_PLAYGROUND.md` — 2026-12-24. QR-Code folgt mit dem Handy-Controller.
- [x] (Story) Animierte Übersichtszeichnung (Leiter + Architektur) für die Landingpage — 2026-12-24, vereinfacht als „Der Weg einer Bewegung“.
- [x] (Hosting, 2026-12-25) Entschieden (User, 2026-12-24): Google Cloud Run, Zürich. Läuft, Adresse in `input/pad/relay.json`. Nach Änderungen am Relay in der Cloud Shell neu starten (`input/relay/README.md`).

### IEC-62304-Gedankenspiel „Klasse C“ (User, 2026-11-08), siehe `hardware/motion-one/regulatory/`
- [x] (Doku) SRS, SAD, SDD, SOUP, Risiko, Rückverfolgbarkeit, Lückenanalyse, Skill-Vorschläge und HTML-Seite mit Code-Links aus dem Code erstellt, 2026-11-08. Entwurf, nicht freigegeben. Am 2026-12-22 aus dem geschlossenen PR #2 zurückgeholt.
- [ ] (Doku) OPEN-01: Zweckbestimmung bestätigen oder ersetzen (heute angenommen).
- [ ] (Doku) OPEN-02: Normen beschaffen (kostenpflichtig) und FDA-Leitfäden von Hand laden; `fda.gov` war aus der Sitzung nicht erreichbar.
- [ ] (Doku) Bedeutung von „SCD“ klären (gelesen als Detailentwurf).
- [x] (CI, 2026-12-24) `regulatory/build_site.py --check` läuft in `./project repo test`.
- [ ] (Firmware) P1-Befunde aus `08_Luecken.md`: Watchdog und Fehlerzustand (GAP-05), Version und UDI (GAP-14), BLE-Sicherheit (GAP-13), ICM-Datenblattabgleich (GAP-12).
- [x] (CI, 2026-12-25) Firmware-Build in der CI, Job `firmware` (GAP-20).
- [ ] (Skills) Skills und Agent-Profil aus `09_Skills.md` anlegen, falls gewünscht.
- [ ] (Prozess) `hardware/motion-one/regulatory/10_Prozessanforderungen.md` mit dem User iterieren (MC/DC, GoogleTest/ZTest, Gherkin, Anforderungssprache), entschieden sind MC/DC, GoogleTest und die Compiler Clang, ARM-GCC, IAR; offen sind Versionen, IAR-Lizenz, Modulumfang (OPEN-10, 11, 13, 14, 15). Nichts umsetzen, bevor entschieden ist.
- [ ] (Toolchain) Compiler-Matrix mit Warnungen als Fehler, Conan 2 und modernem CMake, siehe `IDEEN.md`.

### Motion One (siehe `hardware/motion-one/management/RESUME.md`)
- [x] (Firmware) r4-Pinmap integrieren und Host-Build prüfen — gespeicherte Belege vom 2026-11-09, abgeglichen 2026-11-13; kein Hardwaretest.
- [x] (Mechanik) r5 neu gebaut und digital geprüft — 2026-12-24, siehe `hardware/motion-one/management/handoffs/mechanical-engineer/2026-12-24-r5.md`.
- [x] (Mechanik) Unterschale: dünne Stellen verstärkt, Slice ohne Warnung — 2026-12-24.
- [ ] (Mechanik) Toleranzkörper drucken und messen, danach Gehäuse drucken (User).
- [ ] (Docs/Media) Vorhandene r4-Drafts und Renderings nach integrierter Revision und Passprobe aktualisieren; nicht als r5 darstellen.
- [x] (Sourcing) Preise, Lager und Fertigungsdaten geprüft, Uploadpakete neu — 2026-12-24.
- [ ] (Sourcing) Bei JLCPCB hochladen, Drehung der Bauteile in der Vorschau prüfen, verbindliches Total ansehen (User).
- [x] (Release) Historische V1-Baseline angelegt — 2026-11-09; keine Fertigungsfreigabe.
- [ ] (Integration) Offene Gates aus `hardware/motion-one/management/PROJECT_STATE.md` schliessen.
- [ ] (Dateien) Manuell ausgewiesene Aufräumkandidaten aus `docs/DATEI_AUDIT.html` auf Werkzeug-/Reproduktionsbedarf prüfen; Release-/Prüfbelege erhalten.

## Erledigt
