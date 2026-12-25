// Packs the evidence for the Motion One page: node hardware/motion-one/scripts/presentation.mjs
// mechanics/assembly_stl/*.stl -> modell.bin + modell.json, electronics/spice/*.csv -> simulation.json (in media/presentation)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = (name) => join(root, 'media/presentation', name);

const PARTS = [ // file, name, colour, explosion in mm, text
  ['unterschale_glatt', 'Unterschale', '#d9dee6', [0, 0, -34], 'Untere Hälfte des Griffs, mit Auflagen für die Platine und Fach für den Akku.'],
  ['akku', 'Akku', '#7aa2d6', [0, 0, -14], 'Lithium-Polymer-Akku der Grösse 503040, angenommen mit 500 mAh.'],
  ['motor', 'Vibrationsmotor', '#e0a458', [0, 26, -16], 'Flacher Motor mit 8 mm Durchmesser, spürbar beim Treffer.'],
  ['pcb_r4', 'Leiterplatte', '#2f8f5b', [0, 0, 12], '70 × 25 mm, vier Lagen, 60 Bauteile.'],
  ['schieber', 'Schiebeschalter', '#f0b35b', [0, 34, 22], 'Mechanischer Hauptschalter: trennt den Akku.'],
  ['oberschale', 'Oberschale', '#eef1f5', [0, 0, 38], 'Obere Hälfte mit Daumenmulde. Das eckige Loch neben der Taste ist der Servicezugang: Darunter liegen die Kontakte, über die der Prozessor das erste Mal programmiert wird. Die kleinen Löcher lassen den Ton des Summers hinaus.'],
  ['lichtleiter', 'Lichtleiter', '#a3e635', [0, 0, 58], 'Transparentes Teil, bringt das Licht der Status-LED nach aussen.'],
  ['tastenkappe', 'Taste', '#a3e635', [0, 0, 64], 'Eine einzige Taste, unter dem Daumen.'],
];
const chunks = [];
let at = 0;
const push = (typed) => {
  const b = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  const pad = Buffer.alloc((4 - (b.length % 4)) % 4);
  chunks.push(b, pad);
  const start = at;
  at += b.length + pad.length;
  return start;
};
const parts = PARTS.map(([file, name, colour, explode, text]) => {
  const b = readFileSync(join(root, `mechanics/assembly_stl/${file}.stl`));
  const seen = new Map();
  const pos = [];
  const index = [];
  for (let i = 0; i < b.readUInt32LE(80); i++) {
    const t = [0, 1, 2].map((k) => {
      const q = [0, 4, 8].map((c) => Math.round(b.readFloatLE(84 + i * 50 + 12 + k * 12 + c) * 100)); // 0.01 mm
      const key = q.join();
      if (!seen.has(key)) {
        seen.set(key, pos.length / 3);
        pos.push(...q);
      }
      return seen.get(key);
    });
    if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) index.push(...t);
  }
  const wide = pos.length / 3 > 65535;
  return { file, name, colour, explode, text, position: push(Int16Array.from(pos)), vertices: pos.length / 3, index: push(wide ? Uint32Array.from(index) : Uint16Array.from(index)), indices: index.length, wide };
});
writeFileSync(out('modell.bin'), Buffer.concat(chunks));
writeFileSync(out('modell.json'), JSON.stringify(parts));

/** Column pairs (time, value) of an ngspice file, thinned to the extremes of each time slice so that no spike is lost. */
function series(file, column, slices = 170) {
  const rows = readFileSync(join(root, `electronics/spice/${file}.csv`), 'utf8').trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
  const end = rows.at(-1)[0];
  const buckets = Array.from({ length: slices }, () => null);
  for (const r of rows) {
    const k = Math.min(slices - 1, Math.floor((r[0] / end) * slices));
    const p = [r[0] * 1000, r[column * 2 + 1]];
    const c = (buckets[k] ??= { lo: p, hi: p });
    if (p[1] < c.lo[1]) c.lo = p;
    if (p[1] > c.hi[1]) c.hi = p;
  }
  return buckets.filter(Boolean).flatMap((c) => (c.lo === c.hi ? [c.lo] : [c.lo, c.hi].sort((a, d) => a[0] - d[0]))).map(([t, v]) => [+t.toFixed(4), +v.toFixed(4)]);
}
writeFileSync(out('simulation.json'), JSON.stringify([
  { id: 'usb', titel: 'USB-Kabel abziehen', text: 'Das Kabel wird bei 1 ms eingesteckt und bei 6 ms abgezogen. Die Versorgung des Funkmoduls darf dabei nicht einbrechen.', ergebnis: 'Sie bleibt bei 3,3 V.', kurven: [['Spannung am USB-Anschluss', series('powerpath', 0)], ['Spannung hinter der Umschaltung', series('powerpath', 1)], ['Versorgung des Funkmoduls', series('powerpath', 3)]] },
  { id: 'motor', titel: 'Motor und Summer zugleich', text: 'Der Summer pfeift ab 0,5 ms mit 2,7 kHz, der Motor zieht von 2 bis 4 ms zusätzlich Strom. Der Akku ist mit 3,5 V schon recht leer.', ergebnis: 'Die Versorgung sinkt kurz auf 3,07 V.', kurven: [['Spannung am Akku-Schalter', series('buzzer_motor', 0)], ['Versorgung des Funkmoduls', series('buzzer_motor', 1)], ['Spannung am Motor-Transistor', series('buzzer_motor', 2)]] },
  { id: 'start', titel: 'Einschalten', text: 'Der Schiebeschalter schliesst, die Kondensatoren laden sich auf.', ergebnis: 'Nach 0,16 ms liegen 3,0 V an.', kurven: [['Spannung am Akku-Schalter', series('inrush', 0)], ['Versorgung des Funkmoduls', series('inrush', 1)]] },
]));
console.log(`modell.bin ${(at / 1024).toFixed(0)} KB, ${parts.reduce((a, p) => a + p.indices / 3, 0)} Dreiecke`);
