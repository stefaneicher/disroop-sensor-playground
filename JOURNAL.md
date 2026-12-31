# Journal

## 2026-12-31 – Ski: spiegelndes Eis, weniger Pulver

- Auf eisigen Abschnitten spiegeln sich Bäume, Netze, Tore und Fahrer (La Konta, Steilhang, Traverse, Kernen-S, Ziel-S). Langsame Geräte lassen das weg.
- Der Schnee stäubte viel zu stark. Geradeaus staubt es jetzt fast nicht mehr, nur in Kurven und beim Bremsen.

## 2026-12-30 – Ski: Stelvio (Bormio) als dritte Strecke

- Neue Abfahrt Stelvio mit echtem Gelände (Regione Lombardia, OpenStreetMap), Start auf 2268 m, Ziel auf 1245 m, Bormio im Tal und die Cresta di Reit dahinter.
- Der Autopilot fährt sie in 110,6 s ohne Sturz und mit allen Toren, der Olympiasieg 2026 war 111,6 s.
- Bessere Grafik auf allen drei Abfahrten, Vorbild war das Video [«12 Words That Turned Boxes Into a Realistic Game»](https://www.youtube.com/shorts/Iab0PfYsIdQ): fehlende Techniken einzeln benennen und zuschalten. Neu sind Filmbild (HDR, Dunst, Bewegungsunschärfe, Überstrahlen, Farben), Schneelicht, Glitzern, Windfahnen, weitere Schatten, geformte Spuren und Pulverwolke. Ein Bild rechnet rund 20 % länger; auf langsamen Geräten schaltet das Spiel selbst zurück.
- Start mit Startstange, die aufschwingt, statt des Balkens in der Fahrspur. Bormio hat verputzte Häuser.
- Geprüft mit einer Kamerafahrt über die ganze Strecke neben dem Luftbild.
- Schnee auf allen Strecken: Das Foto für die Oberfläche war einseitig beleuchtet und kippte den Hang zur Sonne oder von ihr weg. Neben der Piste sah man darum eine harte Kante. Der Versatz ist jetzt abgezogen.
- Der Boden sticht an Streif und Stelvio hinter Sprüngen nicht mehr durch die Piste, und hinter dem Start klafft kein Loch mehr.

## 2026-12-28 – Tennis und Fussball zu zweit am eigenen Handy, Relay gehärtet, Sicherheitsprüfung

- Tennis und Fussball: wie im Skicross spielen zwei Geräte gegeneinander, jedes mit eigenem Bild. Das erste rechnet, das zweite zeigt und schickt die Eingaben. Verbindung und Warteraum stecken in `input/pair.ts` und `input/versus.ts`.
- Skicross: Der eigene Fahrer bleibt in der Bildmitte (vorher rutschte er im Hochformat bis an den Rand), die Ski sinken neben der Piste nicht mehr ein (vorher bis 37 cm, jetzt höchstens 4 cm).
- Relay: Grenzen pro Adresse für Verbindungen und falsche Codes, Tagesgrenze für den Verkehr, eigenes Dienstkonto ohne Rechte. Wirkt erst nach dem nächsten Ausrollen.
- Neuer Workflow `security.yml`, Actions auf Commits festgelegt, Renovate mit Sicherheitsupdates und Wartefrist.

## 2026-12-26 – Webseite: eine Kopfzeile, Handy-Code direkt ab der Startseite

- Startseite, Motion One und Sensoren haben dieselbe Kopf- und Fusszeile (`console/seite.css`). `scripts/check-kopf.mjs` prüft das bei jedem Bau der Webseite.
- Startseite: Der Knopf «Mit dem Handy steuern» öffnet das Spiel gleich mit dem Code (`?handy=1`). Vorher war er erst im Spielmenü zu finden.
- Motion One: Vollbild für das 3D-Modell, Regler und Teileliste liegen in der Ansicht. Die sechs Zahlen sind Kacheln mit Link auf den Beleg.
- Sensoren-Seite im Aussehen der Startseite, ohne fremde CSS-Pakete aus dem Netz.

## 2026-12-26 – Flutlicht-Kick als realistisches Fussballspiel, v0.6.0

- Neues Spiel `games/fussball`: sieben gegen sieben, Fernsehkamera, Stadion mit Publikum, Wiederholung in Zeitlupe, Einzelspiel und Saison mit Cupfinal.
- Gebaut mit three.js und eigenen Figuren statt mit Godot und Mixamo. So läuft es auf der Webseite, im Windows-Programm und in der App ohne eigenes Programm.
- Die Partie rechnet ohne Grafik und lässt sich darum prüfen: Bei gleich starken Computerteams fielen in 160 Partien 204 zu 208 Tore. Vorher hatte ein Team einen Vorteil, weil seine Spieler immer zuerst an der Reihe waren.
- Kopfzeile auf dem Handy hochkant: nur noch Symbole, der Name steht beim offenen Spiel. Fünf Namen hatten keinen Platz.
- Das Familienspiel `kids-flutlicht-kick` ist unverändert.

## 2026-12-26 – Stand-Modus für Ski und Tennis, Motion One ohne eckiges Loch

- Tennis zu zweit: zwei Handys, geteilter Bildschirm, Warteschlange (wer gewinnt, bleibt). Beide Seiten spielen nach denselben Regeln; in 120 Partien zwischen gleich starken Automaten gingen die Punkte 52 zu 48 aus.
- Ski hat einen Stand-Modus (Menü oder `?stand=1`): ein QR-Code für alle, Warteschlange auf den Handys, Tagesrangliste, keine Bedienung nötig. Wer nicht tippt, rückt ans Ende. Mit zwei simulierten Handys geprüft, braucht wie Skicross das neue Relay.
- Kopfzeile: Unter 1400 px Breite zeigt das Spiel nur noch den Spielstand und das Menü nur die Navigation. Mit Skicross als viertem Eintrag hatten sie sich überdeckt. Die Prüfung deckt jetzt auch die Desktop-Breite ab.
- Motion One: Die Oberschale hat keinen Servicedurchbruch mehr (Entscheid Stefan). Alle digitalen Prüfungen wiederholt.

## 2026-12-25 – Skicross mit bis zu 20 Handys

- Neues Spiel `games/skicross`: Warteraum mit QR-Code und Spitznamen, gemeinsames Rennen, Rangliste des Tages. Es läuft ohne Bedienung weiter, damit ist es zugleich der erste Teil des Stand-Modus.
- Die Strecke ist erfunden, liegt aber auf dem echten Gelände am Lauberhorn (1070 m, Siegerzeit rund 50 s).
- Test mit 20 simulierten Handys über das Relay, inklusive vollem Raum und Verbindungsabbruch. Auf der Webseite geht es mit vielen Handys erst, wenn das neue Relay ausgerollt ist.
- Fahrer lassen sich einfärben und mit weniger Zeichenaufrufen darstellen (`SkierModel.compact`).

## 2026-12-25 – Webseite auf einer Seite, Motion One mit echtem Schaltplan

- Startseite und Projektseite sind eine Seite: spielen, Mission, Steuern, Funktionsweise, Bausteine, Motion One, Entstehung. `projekt.html` leitet alte Links um, die Tabelle der Anforderungen steht nur noch in `docs/MISSION.md`.
- Motion One: der echte Schaltplan aus KiCad statt eines gezeichneten Blockbilds, Vorder- und Rückseite der Platine untereinander, frühere Stände nicht mehr verlinkt. Im 3D-Modell zoomen Mausrad und zwei Finger.

## 2026-12-25 – Relay online, Handy im Tennis, echte Streif

- Relay läuft bei Google Cloud Run in Zürich. Mit einem simulierten Handy am selben PC gemessen: 16 ms im Mittel über das Relay (20 Messungen, Maximum 29 ms).
- Das Relay kann jetzt Räume mit bis zu 24 Handys, als Grundlage für Skicross. Diese Version ist noch nicht ausgerollt.
- Tennis: QR-Code im Menü, das Handy ist hochkant der Schläger. Testmodus zeigt Spieler, Schlag und Tempo live, Menü und Kalibrierung passen auf kleine Handys. 60 Werte pro Sekunde reichen für den Schwung (Test).
- Ski: Streif mit echtem Gelände (Land Tirol, OpenStreetMap), Kitzbühel im Tal, Wilder Kaiser im Norden. Der Autopilot fährt sie in 110,2 s ohne Sturz, der Rekord ist 111,6 s.
- Behoben: Das Budget-Skript hätte bei einer noch nicht bereiten Budget-API ein zweites Budget anlegen können. Der Firmware-Job in der CI scheiterte an einem fehlenden Ausführungsrecht.

## 2026-12-25 – Motion-One-Werkzeuge auf Ubuntu 26.04 (Renovate #35)

- Altes und neues Image nebeneinander verglichen: Platinendaten gleich, Gehäuseprüfung, FEM und Slicing ohne Unterschied, der zählt. Details in `hardware/motion-one/management/TOOLCHAIN.md`.

## 2026-12-25 – Lauberhorn nach der Kamerafahrt, neuer Tennisschläger, v0.5.0

- Ski: Unebenheiten am Lauberhorn weg. Das Kernen-S hatte −17 bis +52 % Gefälle, weil das Höhenmodell dort einen Graben zeigt, jetzt 15 bis 18 %. Neu mit Querneigung und runden Absprungkanten (auch an der Streif). Ein Test verbietet Gegensteigung und kurze Buckel.
- Ski: Umgebung nach der Helmkamera-Fahrt von 2024: Sonne und Schatten vom Januarmittag, klarer Himmel, Berge im blauen Schatten, dichte rote Netze mit Banden, breite blaue Linien, Schneewand am Alpweg, Zuschauer am Girmschbiel, Tribüne im Ziel. Bandentexte sind eigene.
- Der Autopilot fährt das Lauberhorn in 134,1 s und die Streif in 114,1 s, beide ohne Sturz und mit allen Toren.
- Tennis: Die Holme des Schlägers liefen durch die Bespannung bis zur Spitze (Vorzeichenfehler). Schläger neu in echten Massen, Hände mit Fingern, der Ball liegt in der Handfläche.

## 2026-12-25 – Vollbild

- Startseite: «Vollbild» öffnet das gewählte Spiel bildschirmfüllend. In Tennis, Ski und Dashboard gibt es einen Knopf in der Kopfzeile und die Taste F.
- Auf dem Handy schaltet «Start» selbst ins Vollbild. iPhones erlauben das im Browser nicht.
- `phone-check.js` prüft jetzt auch die Kopfzeile im Menü.

## 2026-12-25 – Lauberhorn mit echtem Gelände, Sensoren und Motion One auf der Webseite, v0.4.0

- Ski: Das Lauberhorn folgt der echten Rennlinie. Höhen, Wald, 822 Gebäude, Wengernalpbahn und drei Sessellifte kommen aus offenen Daten von swisstopo und OpenStreetMap (`games/ski/dev/terrain.mjs`). Eiger, Mönch und Jungfrau stehen in ihrer echten Richtung.
- Ski-Physik: In Kurven, die enger sind als der Kantengriff erlaubt, driften die Ski und verlieren Tempo. Der Autopilot fährt das Lauberhorn in 136,5 s ohne Sturz und trifft alle 52 Tore (Rekord 142,6 s).
- Startseite: dritter Platz «Sensoren» öffnet das Dashboard mit simulierten Werten, die Karten Thingy:52 und Motion One sind anklickbar.
- Motion-One-Seite neu: 3D-Modell zum Drehen und Auseinanderziehen aus den r5-Gehäusedaten, Blockschaltbild, Leiterplatte mit erklärten Bauteilen, drei Kurven aus den ngspice-Simulationen. Offene Punkte bleiben sichtbar.
- Kopfzeile der Spiele: In schmalen Fenstern überlappte die Navigation den Spielstand.

## 2026-12-24 – Review des ganzen Projekts und Aufräumen

- Review aus sieben Rollen in `docs/REVIEW_2026-12-24.md`, Mission, Ziele und Anforderungen neu in `docs/MISSION.md`.
- Webseite: neue Seite «Projekt» mit fünf Ebenen, gleiche Navigation auf Startseite, Projekt und Motion One. Motion-One-Seite auf r5 nachgeführt.
- CI: neuer Bereich `repo` prüft tote Links, Familienspiele, `./t`, Doku und Firmware-Host-Tests von Motion One. Bisher lief davon nichts automatisch.
- GOAL, PROGRESS, RESUME, THREADS und der alte Plan liegen im Archiv `docs/archiv/`.

## 2026-12-24 – Handy als Controller: Relay, Pad-Seite, QR-Code (lokal)

- Neu `input/relay/` (Go): verbindet Bildschirm und Handy über einen Raum mit 4-stelligem Code, speichert nichts.
- Neu Pad-Seite: Handy quer halten, kippen lenkt, nach vorne neigen oder Finger halten ist die Hocke, kurz tippen startet und springt. Ohne Sensor lenkt Touch links und rechts.
- Ski-Menü zeigt QR-Code und Raum-Code, Badge «HANDY». Eigener QR-Generator (`input/qr.ts`), keine neue Abhängigkeit.
- `./project relay test` steuert Ski mit einem simulierten Handy. Offen: Hosting, echtes Handy, Tennis.

## 2026-12-24 – Ski und Tennis fotorealistischer, Schläger trifft den Ball, eine Kopfzeile

- Ski: Himmel, Schnee, Fels und Tannen aus Fotos (Poly Haven, CC0), Berge aus echten Höhendaten. Fahrer neu mit durchgehendem Körper, richtiger Hocke und gebogenen Stöcken. Verfolgerkamera hinkt bei Tempo nicht mehr nach. Ziel 0,62 statt 2,47 Mio. Dreiecke, der Smoke prüft es jetzt mit.
- Tennis (User: «laggt», Schläger trifft nicht): Die Schlaganimation begann bisher erst nach dem Ballkontakt. Neu wird der Treffpunkt vorausberechnet, die Mitte der Saiten liegt im Kontakt auf dem Ball. Vorhand, beidhändige Rückhand, Slice und Aufschlag haben eigene Wege.
- Tennis, Reaktion auf Tippen: Schwung startet im nächsten Bild, ein Tipp vor dem Aufschlag wirft den Ball. Gemessen in Chrome mit Handy-Format und 4-fach gedrosselter CPU: Median 74 ms bis zur sichtbaren Bewegung, Bildzeit 18 ms (vor dem Optimieren 100 ms und 30 ms). Auf einem echten Handy noch nicht gemessen.
- Tennis spielt jetzt bei Tageslicht statt Flutlicht. Spielbalance mit `dev/stats.ts` verglichen, praktisch gleich.
- Kopfzeile von Playground und Spiel zusammengelegt.

## 2026-12-24 – Handy-Ansicht, Ski-Kamera, Updates

- Handy (User-Screenshot): Kopfzeile überlappte, Schlag-Anzeige verdeckte die Spielfigur, Logo unlesbar. Neu schlanke Zeilen oben, Logo auf dunklem Grund, Menü auf GitHub Pages mit «Start» statt toter Links. Ski hat jetzt Touch-Steuerung.
- Neu `games/tennis/dev/phone-check.js`: prüft Startseite, Tennis und Ski in drei Handygrössen auf Überlappung und tote Menülinks. Vorher 21 Probleme, jetzt 0. Läuft in jedem `./project tennis test`.
- Ski: Felsen am Hundschopf stehen neben der Piste, die TV-Kamera sucht sich einen Platz mit freier Sicht (Bäume, Felsen, Zuschauer).
- Acht Renovate-Updates übernommen (three 0.188, TypeScript 7.1.2, Go-Module, GitHub Actions).
- «Kassette» auf der Startseite heisst jetzt «Spiel».

## 2026-12-24 – Ordner-Umbau, Schritt 5: `hardware/motion-one/`

- `devices/motion-one/` → `hardware/motion-one/`. Skripte und lebende Dokumente umgestellt, veröffentlichte Adresse unverändert.
- Bewusst unverändert (alte Pfade im Text): V1-Baseline, Logs, Handoffs, Prüfbelege, erzeugte Regulatory-Seiten, Firmware-Quellen und die drei Dateien mit Prüfsumme im V1-Manifest (`INTERFACES.json`, `REQUIREMENTS.md`, `TECHNISCHER_BERICHT_V1.md`).
- `gen_mo_sch_hier.py` musste den Pfad wechseln, seine Prüfsumme in `hierarchical_SHA256SUMS.txt` gilt für den Stand davor.

## 2026-12-24 – Ordner-Umbau, Schritt 4: `games/tennis/` und Startseite

- `tennis/` → `games/tennis/`, Startseite `index.html` → `console/index.html`.
- Neu `scripts/site.sh`: stellt die Pages-Seite zusammen (Workflow und lokal) und prüft die Links der Startseite. Öffentliche Adressen unverändert.

## 2026-12-24 – Ordner-Umbau, Schritt 3: `hardware/`

- `bridge/` → `hardware/thingy-bridge/` (mit `shared/`), `android/` → `hardware/android/`. Go-Modulpfad angepasst, App-Kennung unverändert. Alle `./project`-Befehle bleiben gleich.
- Verweise in `devices/motion-one` zeigen noch auf die alten Pfade, sie kommen mit dem letzten Schritt.

## 2026-12-24 – Ordner-Umbau, Schritt 2: `games/ski/` und `console/`

- Ski (Quellen, Seite, Tests) nach `games/ski/`, gemeinsame Kopfzeile nach `console/`. Build bleibt in `tennis/`, Adressen unverändert.
- Offen: `tennis/` → `games/tennis/` und Startseite → `console/` brauchen eine Änderung am Pages-Workflow.

## 2026-12-24 – Ordner-Umbau, Schritt 1: `input/`

- Entscheid: vorerst keine eigene Domain, GitHub Pages reicht. Repo-Name bleibt deshalb, der Ordner-Umbau läuft trotzdem.
- Verbindung, Lage, Kalibrierung und Schwung aus `tennis/src` nach `input/` verschoben, Tests mitgezogen. Tennis und Ski nutzen es gemeinsam. Der Einstieg im Build heisst neu `js/tennis/src/main.js`, die Adressen der Spiele sind gleich.
- Bridge-Smoke misst die Dauer des Ereignis-Stroms, statt 3 s anzunehmen (`curl` brauchte lokal 3.3 s, 33 Ereignisse waren korrekt).

## 2026-12-24 – disroop Playground: Startseite als Konsole, neue README

- `index.html` neu nach `docs/KONZEPT_PLAYGROUND.md`: Konsole mit Bildschirm und Kassetten (Demo läuft im Bildschirm), Controller-Leiter mit ehrlichem Stand, Weg der Bewegung, Making-of, Link für Firmen. Bilder in `tennis/static/vorschau/` und bei der Motion-One-Präsentation, beides veröffentlicht der Pages-Workflow schon.
- README erzählt den Playground, der Thingy-Teil liegt neu in `docs/THINGY.md`.
- Geprüft in Chrome (Desktop, 390 px Breite, Tennis-Demo). Kinderspiele bewusst nicht verlinkt (User). Offen: Domain, Repo-Umbenennung, Ordnerumbau, Handy-Controller.
- Beim Erneuern der Ski-Bilder gefunden, noch nicht behoben: Am Hundschopf (Lauberhorn) hängt ein Fels ins Bild der Verfolgerkamera, in der TV-Ansicht (Langentrejen) verdeckt eine Tanne die Kamera.

## 2026-12-24 – Motion One: Gehäuse r5 gebaut und geprüft

- Der erste r5-Bau fiel durch: Oberschale in den Platinenhaken, Stirnwände an der Nut nur 0.2–0.6 mm, weil sie der versetzten Lippe nicht folgten. Behoben und neu gebaut.
- Jetzt 0 Kollisionen, Wände ≥ 1.0 mm (eine Ausnahme 0.78 mm am Lippenende), Lippenspiel min 0.257 mm, Druckdateien dicht, Slice ohne Warnung auf einer Platte, 3.9 h und 81 g PETG (alles SIMULATION). Druck und Passprobe offen.
- Upload-Pakete neu (Platinen r4, Gehäuse r5), Anleitungen für beide Platinen. Details: `devices/motion-one/management/handoffs/mechanical-engineer/2026-12-24-r5.md`.

## 2026-12-24 – Motion One: Preise, Lager und Fertigungsdaten vor Bestellung

- Alle 43 Teile neu abgefragt, Platinen- und Versandpreise ohne Login gelesen, Gerber/BOM/CPL gegen die KiCad-Quelle geprüft: `devices/motion-one/sourcing/ANGEBOTE_V1.md` Abschnitt 000. ICM-45686 nur noch 163 Stück, E73 167. Nichts bestellt.

## 2026-11-28 – Flutlicht-Kick neu (Three.js)

- `games/kids-flutlicht-kick/index.html` neu geschrieben (three 0.160, Bloom): 7 gegen 7 auf Kleinfeld, Spielerwechsel, KI mit Formation/Pressing/Decken, Torhüter, Standardsituationen, Halbzeit, Einlauf, Tor-Wiederholung, Jubel-Effekte, Radar, Menü mit Demo-Spiel, drei Gegner und drei Hilfe-Stufen.
- Headless geprüft: KI gegen KI 2–6 Tore pro Spiel, keine JS-Fehler. Einfacher Test-Bot als Mensch: Junior 6:0, Profi 2:2, Legende 2:6. Screenshots Menü (Tablet, Handy quer), Spiel, Torjubel, Wiederholung.
- Nicht auf echtem Tablet getestet; Sound nur synthetisch.

## 2026-11-28 – Kinder-Spielplatz: ein Konto pro Gerät, Eltern-Code, Vorschaubilder

- Kinderauswahl entfernt: ein Zeitkonto pro Gerät. Eltern-Bereich mit festem Code (nur SHA-256 im Repo), +10 Min., Timer zurücksetzen, unbegrenzt spielen.
- Vorschaubilder `thumb.jpg` für alle 21 Spiele per Headless-Chrome (Bibliotheken lokal aus npm umgeleitet); alle Spiele luden ohne Fehler.
- Himmelsuhr vollständig: 162 Zusatzdateien (`dem/`, `sky/`) aus dem Artifact übernommen, Prüfsummen stichprobenweise verglichen.
- Weitere Anonymisierung: Dorf-Rallye heisst Hügelwil-Rallye (Titel, Banner), Regatta heisst See-Regatta (kein Club-Name mehr).
- 8 Tests grün. Startseite per Klicktest geprüft (falscher/richtiger Code, unbegrenzt, gesperrt bei 0 Min., Zurücksetzen). Nicht auf echtem Tablet getestet.

## 2026-11-27 – Kinder-Spielplatz mit Zeitkonto

- 21 Familienspiele (Three.js, je eine HTML-Datei) aus Claude-Artifacts nach `games/kids-*` übernommen, je mit `game.json` und `README.md` (Herkunft). Echte Vornamen, Ortsnamen und Vereinsbezüge durch erfundene ersetzt, weil das Repo öffentlich ist.
- Neue Startseite `console/kinder/`: Profile pro Kind, Spielauswahl nach Kategorie, Spiel im Vollbild mit Restzeit, Warnungen bei 5 und 1 Minute, Abpfiff bei 0. Eltern-Bereich hinter PIN: Namen, Minuten pro Kind, +10 Min. Bonus, Lernspiele zählen ja/nein, Übersicht der Woche.
- Zeitkonto-Logik in `console/kinder/zeitkonto.js`, 7 Tests in `tests/kids-zeitkonto.test.mjs` grün (`node --test`). Katalog über `scripts/kids-catalog.mjs`.
- Startseite per Headless-Chrome-Screenshot geprüft (1180×820 und 390×844). Spiele selbst laden Three.js vom CDN und wurden hier nicht gestartet; nicht auf echtem Tablet getestet.
- Zielbild «Flutlicht-Kick» als Profi-Spiel (Godot, Android) in `games/kids-flutlicht-kick/ZIELDESIGN.md`.
- Nicht in CI und nicht auf Pages eingebunden (siehe TODO).

## 2026-11-13 – Projektstand, Präsentationsarchiv und Dateiaudit

- Verbindlichen Motion-One-Stand in `management/PROJECT_STATE.md` abgeglichen:
  PCB/Firmware r4; Mechanikquellen r5, aber gespeicherte Mechanikergebnisse r4.
- Kollisions-Eingaben und Export-/Release-Kopien per SHA-256 verglichen;
  überholten Unterschalen-Hash in `explode.json` ausdrücklich als offenen Befund erfasst.
- Vollständiges Baseline-Manifest und Anbieter-Gerber geprüft: weitere
  Manifestabweichungen auch an geschützten Artefakten sowie nicht mehr zur
  heutigen r4-Quelle passende Anbieter-Gerber ausgewiesen, nicht überschrieben.
- Aktuellen Projektüberblick angelegt; r3-Präsentation und weitere ältere
  Präsentationen unter denselben URLs als Archiv gekennzeichnet.
  Startseite, README und Status-Einstiege darauf ausgerichtet.
- Reproduzierbares Dateiaudit mit Einzelpfaden, Referenzhinweisen, SHA-256-
  Duplikaten und konservativen Empfehlungen erstellt. Fehlende Textreferenzen
  sind keine Löschfreigabe; lokale ignorierte Inhalte nur aufgelistet.
- Keine CAD-/PCB-/Firmwarequellen oder historischen Baselines gelöscht oder neu
  gebaut. Vorbestehende lokale Änderung am Baugruppen-Viewer nicht angefasst.

| Zeit | Was | Ergebnis |
|---|---|---|
| 2026-11-06 21:05 | Neues Projekt `thingy52-live` angelegt | Abgespalten vom Blinky-Repo |
| 2026-11-06 21:05 | Werksfirmware analysiert (Nordic-Thingy52-FW) | Alle Sensoren und der Lautsprecher sind per BLE erreichbar. NFC-Inhalt ist per BLE beschreibbar, kein Flashen nötig. |
| 2026-11-06 21:05 | Idee als Lavish-Plan zusammengefasst | `docs/plan.html` |
| 2026-11-06 21:10 | Plan freigegeben: Werksfirmware/BLE, Repo öffentlich, Paket `ch.disroop.thingylive`, AI als Projektmanager, TDD | Repo auf öffentlich gestellt |
| 2026-11-06 21:12 | Protokoll aus Nordic-FW extrahiert (UUIDs, Q-Formate, NFC-Raw, Speaker) | Details in RESUME.md |
| 2026-11-06 21:14 | `shared/chorus.json` erzeugt | 24 Noten |
| 2026-11-06 21:15 | Neue Vorgabe: alles im Devcontainer bauen | eingeplant |
| 2026-11-06 21:18 | BLE-Machbarkeit: PowerShell geht nicht (WinRT-Events) → Go-Scanner mit tinygo bluetooth | läuft |
| 2026-11-06 21:20 | PROGRESS.md angelegt, RESUME.md mit vollem State | |
| 2026-11-06 21:12 | BLE-Scan mit Go-exe (tinygo bluetooth) | Thingy gefunden: E3:58:08:1B:53:5F, −43 dBm ✅ |
| 2026-11-06 21:25 | Devcontainer, ./project, protocol.md, Schema, ENGINEERING.md | committed e62a051 |
| 2026-11-06 21:28 | Agents bridge, web, android parallel gestartet | 🔄 |
| 2026-11-06 21:40 | Agent web fertig: 56 Unit-Tests grün, Smoke OK, Screenshots | committed |
| 2026-11-06 22:53 | NFC schreiben scheitert: Thingy hat FW v2.1.0 (TCS 0107 = 02 01 00), NFC-Char 0109 gibt es erst ab v2.2.0 → User macht DFU-Update per nRF-Thingy-App | wartet auf User |
| 2026-11-06 23:25 | NFC | DFU auf FW v2.2.0 erfolgreich (0107=02 02 00), NFC-Tag auf AAR ch.disroop.thingylive geschrieben+verifiziert, Backup build/nfc-backup.hex |
| 2026-11-07 11:45 | Thingy Tennis als eigenes Programm `tennis/` (three.js, TS ohne Bundler), WebSocket `/api/motion` 100 Hz, `/api/beep`, `thingy.exe tennis`, Sim-Schwünge | Tests grün (Go, 36 TS-Unit, Smokes), Doku docs/TENNIS.md |
| 2026-11-07 12:20 | Bug: `thingy.exe tennis` am echten Thingy, BLE bricht alle 2–10 s ab (10 Hz stabil). Experimente mit `--skip` am Thingy: 100 Hz mit allen Abos → 5 Abbrüche/60 s, nur ~15 Frames/s; ohne Euler, ohne Kompass oder ohne beide → 0 Abbrüche, 100 Frames/s. Ursache: 4 Ströme × 100 Hz = 400 Notifications/s überlasten den Link | Fix: Spielmodus (Euler + Kompass abbestellen, dann 100 Hz; Rückweg umgekehrt; nach Reconnect Rate erst nach den Abos), `--motion-hz`, Fehler der Durchsatz-Verbindungsparameter wird geloggt. Hardware: 100,0 Frames/s, 5 min + 2,5 min ohne Abbruch, 134 Beeps, Euler danach wieder live |
| 2026-11-07 16:30 | Bug: im Tennis-Spielmodus Mikrofon per Dashboard eingeschaltet → 3 s später „BLE: Windows meldet Verbindungsabbruch“. ADPCM-Strom (0504) plus 100 Hz Quaternion/Raw überlastet den Link wie zuvor Euler/Kompass | Fix: Mikrofon im Spielmodus gesperrt (`POST /api/mic` → 409, `sound.mic_blocked`, Schalter im Dashboard grau mit Tooltip); war es an (auch `--mic`), schaltet die Bridge es beim Spielstart zuerst aus und danach wieder ein |
| 2026-11-07 17:30 | Thingy Ski (`tennis/src/ski/`): Lauberhorn (Russisprung, Hundschopf, Minschkante, Kernen-S, Wasserstation, Hanneggschuss, Ziel-S) und Streif (Mausefalle, Steilhang, Hausbergkante, Traverse, Zielschuss) in three.js, mit Toren, Netzen, Publikum, Wixi-Lift und Ton; in der Android-App per WebView | docs/SKI.md, Smoke `ski-smoke.js` |
| 2026-11-07 18:40 | FPS-Anzeige unten links (Tennis, Ski) | `tennis/src/fps.ts` |
| 2026-11-07 19:10 | Bug: Ski oft nur 30 FPS, ruckelt, Lenkung nervös. Ursachen: 14 000 Instanzen ohne Culling (auch im Schattenpass), DPR 2, PCFSoft, `preserveDrawingBuffer`; fixe 60-Hz-Physik ohne Interpolation; Roll ungefiltert | Fix: Chunks à 160 m mit Distanz-Culling, adaptive Render-Skala, variable Teilschritte, Tiefpass + Totzone + Expo-Kurve für die Lenkung. Lauberhorn ~350k statt >1 Mio Dreiecke |
| 2026-11-07 19:20 | Android-UI dem Web angeglichen (Header, Pills „🎾 Tennis“/„⛷ Ski“, Kartenstil, Kompass-HSI, ⓘ-Dialoge) | Agent android-ski, 0c38ca9 |
| 2026-11-07 19:40 | Recherche: Thingy-Darstellung im Dashboard wirkt 180° gedreht. Würfel/Kompass nutzen absoluten Yaw (Magnetometer unkalibriert, 78 µT); LED im CSS-Würfel oben rechts | Korrektur wartet auf Kompass-Test des Users (Heading bei USB zum User, ferne Kante nach Norden) |
| 2026-11-07 20:30 | Umbenennung: Repo `thingy52-live` → `disroop-thingy-arcade`, Android `ch.disroop.thingylive` → `ch.disroop.thingyarcade`, Go-Modul, Docker-Image/-Volume, APK, Titel „Thingy Arcade by Disroop“; README in drei Teile (Sensorübersicht, Tennis, Skiabfahrt) | NFC-Tag muss neu geschrieben werden (`thingy.exe nfc`), alte App deinstallieren |
| 2026-11-07 21:15 | Erneute Umbenennung: `disroop-thingy-arcade` → `disroop-sensor-playground` (Repo, Ordner, Go-Modul, Android `ch.disroop.sensorplayground`, Docker, APK, Titel „Sensor Playground by Disroop“) | Grund: Repo wird Playground für Sensoren, Spiele und ein späteres eigenes Device |
| 2026-11-07 21:40 | Master-Prompt für eigenen Controller „Disroop Motion One“ (`devices/motion-one/`): Analyse des Vacuum-Master-Prompts (203x Uplink), Prompt mit Thingy-kompatiblem BLE-Profil, IMU 100 Hz, USB-C-LiPo, JLCPCB-PCBA, elektrischer Analyse, 3MF-Gehäuse, Anleitungen, Marketingvideo | Prompt bereit, noch nicht ausgeführt |
| 2026-11-07 21:50 | Master-Prompt in zwei Teile geteilt: `PROMPT_1_ENTWICKLUNG.md` (Gerät) und `PROMPT_2_MARKTAUFTRITT.md` (Marketingvideo nach dem fal.ai-Verfahren aus dem Vacuum-Video, Produktseite DE/EN/FR/IT auf GitHub Pages mit Live-Demo der Spiele, Thingy:52-Variante, Stripe-Kauf im Testmodus, Warteliste, Preis = 4 × Herstellkosten). Vorab-Smoke-Test `preflight.sh`: bereit sind Docker, gh, Copilot CLI, GitHub MCP, KiCad 10.0.7, FreeCAD 1.1, Blender 5.2.3; fehlen Playwright MCP, Slicer, ffmpeg/pandoc/ngspice/xelatex im Image, GitHub Pages | `LICENSE`: © 2026 Stefan Eicher, alle Rechte vorbehalten |
| 2026-11-07 21:55 | Vorab-Setup Schritt 1: Playwright MCP eingerichtet und getestet (JLCPCB-Teileseite per MCP geladen). Drucker-Hypothese Bambu Lab P2S Combo mit Bambu Studio in Prompt 1. VS-Code-Farben im Disroop-Stil (`.vscode/settings.json`) | Slicer-Installation wartet auf User |
| 2026-11-07 22:30 | Spielnamen ohne „Thingy“: überall nur noch „Tennis“ und „Ski“ (Code, Doku, App). Prompt 1 nach Lavish-Review: Sensorik als Vorschlag, 2–3 Bestücker-Angebote mit Preis/Lieferbarkeit, Stückzahl 2–5 (max. 10), Best Practices je Disziplin, Gyro-Bereich aus menschlichen Winkelgeschwindigkeiten | Tests bridge/tennis/python grün |

## 2026-11-07 23:30 – Werkzeug-Image

- `disroop-motion-one-tools` (devices/motion-one/docker): KiCad 10, FreeCAD 1.1.4, Blender 5.2.3, Bambu Studio 02.09 (P2S-Profile), ngspice, pandoc+xelatex, ffmpeg, trimesh; alles headless.
- `./project hw image|smoke|sh|run`; Smoke-Test 8/8 PASS (echter P2S-G-Code).
- preflight.sh prüft das Image samt Smoke-Test; Windows-Programme nur noch optional. Prompt 1 und PREFLIGHT.md verweisen darauf.

## 2026-11-07 23:30 Motion One: Prompt 1 gestartet
- Inspektion: WSL2, 12 Kerne, 7 GB RAM, keine GPU; Werkzeug-Image ok, es fehlten CadQuery/Gmsh/CalculiX und eine Firmware-Toolchain.
- 5 Custom Agents (`.github/agents/`), 9 Skills (`.github/skills/`), Projektstruktur und Management-Dateien unter `devices/motion-one/` angelegt.
- Werkzeug-Image um CadQuery, Gmsh und CalculiX erweitert (Build läuft).

## 2026-11-08 06:35 Motion One: V1-Entwürfe und Integrationsrunde
- Pflicht-Smokes §5 abgeschlossen. Systeme/Anforderungen PASS; PCB, Firmware und Mechanik haben V1-Artefakte, aber sind wegen Schnittstellen- bzw. Hardwarefragen PARTIAL.
- PCB: 4-Lagen-KiCad, ERC 0, DRC 0 Fehler/0 unverbunden, Gerber/BOM/CPL und SPICE-Paket; Bestückungspreis inkl. Versand bleibt teilweise geschätzt.
- Firmware: Zephyr-App/UF2, 32/32 Host-Tests; `PINOUT_V1.json` inzwischen vorhanden, DTS-Abgleich und Rebuild gestartet. Keine Hardwaretests.
- Mechanik: ergonomisches Gehäuse, STL/3MF, Toleranzkörper und PETG-Slices vorhanden. FEM-Netzkonvergenz PARTIAL; Kollision mit finalem Board-STEP und Schnittstellenrevision werden erneut geprüft.
- Resume für Motion One auf `devices/motion-one/management/RESUME.md` berichtigt; Root-RESUME.md gehört zu älteren Thingy-Aufgaben.
- Integrationsrunde: pcb-engineer richtet PCB an mechanischen Änderungswünschen aus; mechanical-engineer integriert Board-STEP; firmware-engineer mappt das echte Pinout. Keine Bestellung, kein Flashen, kein Druck auf Hardware.

## 2026-11-08 Android: Verbindungs-Halter
- `ConnectionHub` + `SensorApp` + `ConnectionHubTest` (FakeConnection) neu; `TennisActivity` nutzt den Hub. Siehe android/README.md.
- NICHT gebaut/getestet: kein Android SDK/Gradle-Cache (~/.gradle fehlt). Tests nicht gelaufen.
- Offen: B (Sensorseite als HTML), C (Header als header.js/css), ViewModel auf Hub umstellen.

## 2026-11-08 Ski Querformat
Ski: kompakte Querformat-HUD, zweispaltiges Menü mit grossen Touch-Zielen, Testmodus mit Live-Anzeigen, Bewegungsgrenzen (src/ski/limits.ts) mit Alarmrahmen und Ton. Unit-Tests grün, Menü-Screenshot 844x390 geprüft (Software-GL, 1 FPS); echtes Gerät nicht getestet.

## 2026-11-08 Tennis: Bewegungsgrenzen, Testmodus, Handy
- `tennis/src/core/limits.ts` (Konstanten, `checkLimits`, `AlarmGate`) + `test/limits.test.ts`; `limitsui.ts` (roter Rand + Ton `Sfx.alarm`, Testmodus-Panel, Menüknopf «Testmodus»), Querformat-CSS, Touch-Steuerung.
- Typecheck und 55 Unit-Tests grün. Nicht per Playwright/844x390 geprüft. Grafik/Spieler-Arm nicht angefasst. Ski nicht angefasst.

## 2026-11-08 Android: Hub komplett, Header
- ThingyViewModel/MainActivity nutzen ConnectionHub (Profil SIMULATOR neu); Tests angepasst.
- tennis/static/header.js/.css (Status, Gerät, Akku) in index.html und ski/index.html eingebunden; TennisActivity sendet __thingyHeader.
- NICHT gebaut/getestet (kein SDK). B (Sensorseite als HTML) offen, Compose bleibt.

## 2026-11-08 Konzept Handy-Controller
- Neu: `docs/KONZEPT_HANDY_CONTROLLER.md` (QR-Code → Handy als Controller per Gyro, Relay, Stand-Modus). Aufgaben in `TODO.md` unter «Handy-Controller». Noch kein Code.

## 2026-11-08 Konzept Playground
- Neu: `docs/KONZEPT_PLAYGROUND.md` (Framing, Publikum, Leiter, Zielstruktur, Umbauschritte). Skicross für bis zu 20 Handys im Handy-Konzept ergänzt. TODO erweitert. Noch kein Code.

## 2026-11-08 Konzept Systemlandschaft
- Neu: `docs/KONZEPT_LANDSCHAFT.md` (Bausteine, Lücken, Reihenfolge; Ranglisten ohne DB). Alle drei Playground-Konzepte in `IDEEN.md` referenziert. Umsetzung später.

## 2026-11-08 Konzept Playground erweitert
- `docs/KONZEPT_PLAYGROUND.md`: Konsolen-Bild, Ordner-Tabelle alt → neu, Checkliste Repo-Umbenennung (Pages-Domain zuerst, applicationId bleibt), Aufbau Startseite und README. TODO ergänzt. Umsetzung später.

## 2026-11-09 Motion One Release 1 (V1 Baseline)
- Bericht-PDF, REPRODUCE, DEMO_RUNBOOK, Verifikationsmatrix (0 PASS / 17 PARTIAL / 26 NOT RUN), SHA-256-Manifest, `releases/V1_BASELINE/`, Pre-release `motion-one-v1.0`. Widersprüche: `releases/V1_BASELINE/BEKANNTE_WIDERSPRUECHE.md`. Nichts bestellt, gedruckt oder geflasht.
