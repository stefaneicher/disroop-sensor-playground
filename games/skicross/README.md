# Skicross

Ein Rennen für bis zu 20 Handys auf einem Bildschirm. Läuft auf der Webseite, im Windows-Programm und in der App (dort ohne Handys, mit Finger).

## So läuft es

1. Seite am grossen Bildschirm öffnen. Links steht der QR-Code, dahinter fahren Computergegner als Vorführung.
2. Handys scannen den Code, Spitzname eingeben, «Los geht's», dann tippen: bereit.
3. Sind alle bereit, startet das Rennen nach 3 Sekunden, sonst 20 Sekunden nach dem ersten. «Rennen starten» oder Enter startet sofort.
4. Quer halten: kippen lenkt, nach vorne neigen oder Finger halten ist die Hocke, tippen ist der Sprung. Das Handy zeigt den Platz und vibriert bei Berührungen.
5. Nach dem Ergebnis geht es von selbst weiter. Die Rangliste des Tages bleibt nur in diesem Browser und beginnt jeden Morgen neu.

So braucht ein Messestand niemanden, der bedient. Unpassende Namen ersetzt ein Klick auf den Namen im Warteraum.

## Zu zweit, jeder am eigenen Gerät

«Zu zweit, jeder am eigenen Handy» öffnet ein Rennen für zwei. Das andere Handy kommt mit Link (`?duell=<code>`), QR-Code oder Code dazu, beide tippen «Bereit».
Jedes Gerät zeigt das ganze Rennen mit eigener Kamera und rechnet den eigenen Fahrer selbst, darum lenkt es sich ohne Verzögerung. Das erste Gerät rechnet auch die
Computergegner und entscheidet das Ergebnis. Positionen gehen 20-mal pro Sekunde über einen Relay-Raum für ein Handy (`src/duel.ts`, `src/wire.ts`), das kann auch die ältere Relay-Version.
Bricht die Verbindung ab, fährt nach 1,5 s der Computer für den anderen weiter, bis er wieder da ist. Ist die Seite länger als 2 min weg, verfällt der Raum.

## Regeln im Rennen

- Unter 8 Personen füllen Computergegner auf.
- Fährt nur eine Person mit, folgt die Kamera ihr wie beim Ski. Bei mehreren zeigt sie das ganze Feld.
- Am Bildschirm steuert man wie beim [Ski](../../docs/SKI.md): Steuerkreis unten links, Pfeiltasten oder WASD (hoch = Bremse), Leertaste oder Knopf für den Sprung. Die Kurvenhilfe gilt für alle Personen, nicht für Computergegner.
- Berührungen schieben zur Seite, dahinter gibt es Windschatten.
- Wer mehr als 48 m zurückliegt, wird ans Ende des Felds geholt. So sind immer alle im Bild.
- Verliert ein Handy die Verbindung, fährt der Computer weiter. Kommt es zurück, übernimmt es seinen Fahrer wieder.

## Aufbau

| Datei | Inhalt |
|---|---|
| `src/race.ts` | Rennen ohne Grafik: Feld, Berührung, Windschatten, Reihenfolge |
| `src/course.ts`, `src/line.ts` | erfundene Strecke auf dem echten Gelände am Lauberhorn, 1070 m, 9 Kurven und Hindernisse |
| `src/duel.ts`, `src/wire.ts` | zwei Geräte, ein Rennen: Verbindung und Nachrichten |
| `src/main.ts` | Warteraum, Kamera, Anzeigen |
| `src/ranking.ts` | Rangliste des Tages |
| `dev/line.mjs` | erzeugt `src/line.ts` aus dem Höhenmodell (`node --experimental-strip-types games/skicross/dev/line.mjs`) |

Fahrer, Piste, Schnee und Physik kommen aus [Ski](../ski/README.md), die Räume aus [`input/crowd.ts`](../../input/crowd.ts). Das Relay muss Räume mit vielen Handys kennen, sonst meldet die Seite das und es geht nur mit der Tastatur.

Gemessen am Entwicklungs-PC (1280 × 720, 2026-12-25): 29 bis 46 Bilder pro Sekunde mit 20 Fahrern, 38 bis 48 mit 8. Mit 20 Fahrern sind es bis 1,24 Mio. Dreiecke pro Bild, mehr als die Grenze von 0,9 Mio. für die Abfahrten (P-02). Wird es langsam, sinkt die Auflösung von selbst; `?q=0.6` setzt sie von Hand.
