# Ski – Lauberhorn, Streif und Stelvio

Abfahrtsspiel im Browser (three.js) und in der Android-App, gesteuert mit dem Thingy:52.
Der Thingy wird wie ein Lenker flach in der Hand gehalten, Ladebuchse zu dir.

- Bridge: `http://127.0.0.1:8052/ski/` (`/ski` und `/tennis/ski/` leiten dorthin um)
- Android: Pill „⛷ Ski“ im Header
- Quellcode: `games/ski/` (Build über `games/tennis/`)

## Steuerung

| Eingabe | Thingy | Tastatur | Steuerkreis (Finger oder Maus) |
|---|---|---|---|
| Lenken | seitlich kippen (Roll, gefiltert ca. 70 ms, 3° Totzone, voller Einschlag bei ca. 32°) | ← → / A D (kurz tippen wenig, halten mehr) | Punkt nach links oder rechts ziehen |
| Hocke | Nase nach unten kippen (ab 6°, voll bei 28°) oder Knopf halten | ↓ / S | Punkt nach unten |
| Bremse (Ski quer) | – | ↑ / W | Punkt nach oben |
| Sprung | Ruck > 2,1 g oder Knopf kurz | Leertaste | Knopf «Sprung» |
| Kamera | – | C (Verfolger / Cockpit / TV) | im Menü |
| Vollbild | – | F oder Knopf in der Kopfzeile, Esc beendet | geht beim Start von selbst an (iPhone: nicht möglich) |
| Ton aus | – | M | – |

**Steuerkreis:** Er liegt unten links, solange weder Thingy noch Handy steuert. Finger, Maus und Pfeiltasten bewegen denselben Punkt, beim Loslassen geht er in die Mitte.

**Kurvenhilfe:** Der Fahrer nimmt sanfte Kurven selbst und richtet sich beim Loslassen entlang der Piste aus. Sie lenkt höchstens mit 60 % Einschlag, enge Kurven muss man selbst lenken oder anbremsen. Sie gilt für jede Steuerung, auch im Skicross, aber nicht für Autopilot, Rekord-Ghost und Computergegner.

Knopf lang drücken kalibriert die Neutrallage. Unten links steht die Bildrate und die Render-Auflösung in Prozent.

## Strecken

| | Lauberhorn (Wengen) | Streif (Kitzbühel) | Stelvio (Bormio) |
|---|---|---|---|
| Länge | 4480 m (im Spiel 3850 m waagrecht gemessen, entlang der Pistenmitte) | 3312 m (im Spiel 3000 m, ebenso) | 3442 m (im Spiel 3180 m, ebenso) |
| Höhendifferenz | 1028 m | 860 m | 1023 m |
| Rekord | 2:22,58 | 1:51,58 | 1:51,61 (Olympiasieg 2026) |
| Schlüsselstellen | Russisprung, Hundschopf, Minsch-Kante, Canadian Corner, Kernen-S, Wasserstation (Tunnel), Hanneggschuss, Silberhornsprung, Österreicherloch, Ziel-S, Zielsprung | Mausefalle, Karussell, Steilhang, Brückenschuss, Gschöss, Alte Schneise, Seidlalmsprung, Lärchenschuss, Hausbergkante, Traverse, Zielschuss | La Rocca, Canalino Sertorelli, Fontana Lunga, Pian dell'Orso, Carcentina, Ciuk, San Pietro, La Konta, Feleit |
| Umgebung | Eiger, Mönch, Jungfrau, Sessellift „Wixi“ beim Start, Wengernalpbahn | Wilder Kaiser, Hahnenkammbahn | Bormio im Tal, Cresta di Reit, Gondelbahn Bormio 2000 |

**Lauberhorn: echtes Gelände.** Linie, Höhen, Wald, 822 Gebäude, die Wengernalpbahn und drei Sessellifte stammen aus offenen Geodaten (swisstopo, OpenStreetMap). Die Linie weicht höchstens 16 m von der Karte ab, weil enge Ecken zu fahrbaren Bögen geglättet sind. Die Schlüsselstellen liegen auf ihrer veröffentlichten Höhe, ein Test prüft das auf 14 m genau. Eiger, Mönch und Jungfrau stehen in ihrer echten Himmelsrichtung.

**Piste wie im Rennen:** Das Höhenmodell zeigt auch Gräben und Wege, die im Rennen mit Schnee oder Brücken überbaut sind. Der Generator gleicht sie aus: lange Wellen, nirgends bergauf, dazu die Querneigung des Hangs. Ein Test prüft das. Vorbild für Netze, blaue Linien, Banden, Schneewand am Alpweg, Zuschauer am Girmschbiel und Licht war die [Helmkamera-Fahrt von 2024 (ORF)](https://www.youtube.com/watch?v=5TXK2zOgx5k). Die Sonne steht wie an einem Januarmittag.

Pistenbreiten sind mit Luftbild und Karte geschätzt, veröffentlicht sind nur drei: Hundschopf 5 m (im Spiel 9 m), Alpweg 3 m (im Spiel 7 m), Wasserstation 9 m.

**Streif: echtes Gelände.** Höhen und Wald stammen vom Land Tirol (Gelände- und Oberflächenmodell 5 m), Rennlinie, 2766 Gebäude und drei Bahnen aus OpenStreetMap. Die Linie weicht höchstens 24 m von der Karte ab, am meisten hinter der Hausbergkante. Die Kante der Mausefalle ist im Spiel bis 92 % steil (offiziell 85 %). Vor dem Seidlalmsprung steigt der echte Hang kurz an, dort gleicht im Spiel Schnee die Senke aus. Pistenbreiten sind geschätzt.

**Stelvio: echtes Gelände.** Höhen (5 m) und Waldkarte stammen von der Regione Lombardia, Rennlinie, 1765 Gebäude und vier Bahnen aus OpenStreetMap. Die Linie weicht höchstens 4 m von der Karte ab und liegt auf dem Luftbild von 2021 genau in der Schneise. Start (2268 m) und Ziel (1245 m) sind die der Olympischen Spiele 2026. Entlang der Piste gemessen ist die Strecke rund 80 m kürzer als die offiziellen 3442 m, vermutlich weil die Rennlinie weitere Bögen macht als die Pistenmitte. Die Schlüsselstellen prüft ein Test auf 14 m genau. Pistenbreiten und Sprungkanten sind geschätzt: Das Höhenmodell zeigt den Sommerhang, nicht die gebauten Sprünge.

Quellen: © swisstopo (swissALTI3D, swissTLM3D), © Land Tirol (Geländemodell, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de)), © Regione Lombardia (DTM 5x5 von 2015, Carta forestale, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de)), © OpenStreetMap-Mitwirkende (ODbL), lauberhorn.ch, bluewin.ch, Wikipedia (Lauberhornrennen, Streif), Kitzbüheler Ski Club (Rennstrecke Streif, PDF), Wikipedia (Stelvio ski course), skiworldcup.bormio.eu und in-lombardia.it (Pistenplan Stelvio, PDF), bergbahnen.org (Wixi).

## Technik

- Physik (`physics.ts`): Hangabtrieb, Gleitreibung `MU = 0.02`, Luftwiderstand stehend/Hocke, Schwung kostet Tempo, Sprünge an Kanten. Kalibriert auf Siegerzeiten (Autopilot-Test in `games/tennis/test/ski.test.ts`).
- Gelände (`terrain.ts`, erzeugt mit `node games/ski/dev/terrain.mjs`, `terrain-streif.mjs` und `terrain-stelvio.mjs`): Höhenraster 8 m über 4 × 4 km, in Kacheln mit drei Feinheitsstufen; die Piste liegt als feines Band darin.
- Kurvenhilfe und Bremse (`helpedSteer` und `brake` in `physics.ts`), Steuerkreis (`stick.ts`). Ein Test prüft, dass es ohne Lenken keine Goldmedaille gibt.
- Physik in engen Kurven: Reicht der Kantengriff nicht, driften die Ski und verlieren Tempo.
- Welt (`world.ts`): Gelände entlang der Mittellinie, Bäume, Netze, Tore, Zuschauer, Lifte, Tunnel.
- Kulisse (`scenery.ts`): echte Berge aus Höhendaten (Berner Alpen, Wilder Kaiser, Ortlergruppe), Fels/Schnee/Wald nach Hang und Höhe, dazu ein Himmelsfoto, das auch das Licht liefert.
- Material (`materials.ts`): Schnee, Fels und Tannen aus Fotos. Quellen und Lizenzen: [games/ski](../games/ski/README.md).
- Filmbild (`post.ts`): Die Szene wird in HDR gezeichnet, danach kommen Dunst im Tal, Bewegungsunschärfe (der Fahrer bleibt scharf), Überstrahlen, Nachschärfen, Farbabstimmung sowie Randabdunklung und Korn dazu. Einzeln abschalten zum Vergleichen: `?off=haze,blur,bloom,sharp,grade,lens`, alles aus mit `?low`.
- Schnee: blaues Licht im Schatten, warme Schattenkanten, glitzernde Kristalle, vom Wind getriebener Schnee, Spuren mit Rand. Pulver stäubt nur in Kurven und beim Bremsen. Echte Schatten reichen 85 m weit um den Fahrer.
- Spiegelndes Eis (`mirror.ts`): Wo ein Abschnitt `icy` hat, wird die Umgebung in halber Auflösung ein zweites Mal gespiegelt gezeichnet. Welche Stellen eisig sind, ist geschätzt (La Konta, Steilhang, Traverse, Kernen-S, Ziel-S und andere), am Griff der Kanten ändert es nichts. Handys bekommen es erst, wenn das Spiel sechs Sekunden flüssig läuft; wird es zu langsam, fällt es als Erstes weg. Abschalten: `?off=mirror`.
- Fahrer (`skier.ts`): durchgehende Haut über einem Skelett, Hocke mit Händen vor dem Gesicht und gebogenen Abfahrtsstöcken unter den Armen.
 
  Bäume, Netzpfosten und Randstangen sind in Abschnitte von 160 m geteilt, damit Frustum-Culling (auch im Schattenpass) wirkt; alles hinter dem Nebel (2400 m) wird nicht gezeichnet.
- Bildrate (`main.ts`): Die Physik läuft in Teilschritten ≤ 1/60 s, die genau die Bildzeit ergeben (kein Ruckeln bei 75–144 Hz). Fällt die Bildrate unter ca. 50 FPS, sinkt die Render-Auflösung schrittweise (bis 65 %), mit Reserve steigt sie wieder. Reicht das nicht, fällt das Filmbild weg (`quality.ts`). `?q=1` fixiert die Auflösung.
- Smoke (`games/tennis/dev/ski-smoke.js`): rendert drei Stellen am Lauberhorn (auch das Ziel) und eine am Stelvio headless, mit `--shots` auch die Streif, prüft JS-Fehler, Fortschritt und ein Budget von höchstens 900 000 Dreiecken pro Bild.
