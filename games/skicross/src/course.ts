/** Skicross course: a planned run on the real ground of the Lauberhorn, with rollers, jumps and banked turns. */
import type { CourseDef } from '../../ski/src/track.ts';
import { SKICROSS_BANK, SKICROSS_LINE } from './line.ts';

export const SKICROSS: CourseDef = {
  id: 'skicross',
  ground: 'lauberhorn',
  title: 'Skicross',
  place: 'Wengen · Schweiz',
  facts: [],
  drop: 303,
  runout: 95,
  drag: 2.1,
  goldTime: 62,
  skyline: 'bernese',
  line: SKICROSS_LINE,
  bank: SKICROSS_BANK,
  sections: [
    { name: 'Startrampe', length: 60, slope: 0, turn: 0, width: 30, nets: 'high', props: [{ kind: 'startHouse', at: 0.02, side: 0 }] },
    { name: 'Startwellen', length: 75, slope: 0, turn: 0, width: 28, nets: 'high', rollers: { count: 4, height: 0.8 } },
    { name: 'Erste Steilkurve', length: 70, slope: 0, turn: 0, width: 26, nets: 'high', props: [{ kind: 'stand', at: 0.5, side: -1, size: 50 }] },
    { name: 'Doppelsprung', length: 60, slope: 0, turn: 0, width: 24, nets: 'high', jump: { at: 0.35, drop: 1.8, gap: 16, kick: 0.9 } },
    { name: 'Linksbogen', length: 80, slope: 0, turn: 0, width: 24, nets: 'high' },
    { name: 'Wellenbahn', length: 70, slope: 0, turn: 0, width: 24, nets: 'high', rollers: { count: 4, height: 1 } },
    { name: 'Rechtsbogen', length: 75, slope: 0, turn: 0, width: 24, nets: 'high', props: [{ kind: 'stand', at: 0.5, side: 1, size: 50 }] },
    { name: 'Tafelsprung', length: 65, slope: 0, turn: 0, width: 24, nets: 'high', jump: { at: 0.3, drop: 2.4, gap: 20, kick: 1.1 } },
    { name: 'Waldkurve', length: 85, slope: 0, turn: 0, width: 24, nets: 'high' },
    { name: 'Dreierwelle', length: 60, slope: 0, turn: 0, width: 24, nets: 'high', rollers: { count: 3, height: 1.1 } },
    { name: 'Steilhang', length: 90, slope: 0, turn: 0, width: 24, nets: 'high' },
    { name: 'Grosser Sprung', length: 70, slope: 0, turn: 0, width: 26, nets: 'high', jump: { at: 0.3, drop: 2.6, gap: 24, kick: 1.2 }, props: [{ kind: 'stand', at: 0.6, side: -1, size: 60 }] },
    { name: 'Letzte Kurve', length: 90, slope: 0, turn: 0, width: 26, nets: 'high' },
    { name: 'Zielhang', length: 120, slope: 0, turn: 0, width: 28, nets: 'high', props: [{ kind: 'stand', at: 0.7, side: 1, size: 80 }, { kind: 'finish', at: 1, side: 0 }] },
    { name: 'Auslauf', length: 95, slope: 0, turn: 0, width: 34, props: [{ kind: 'stand', at: 0.4, side: -1, size: 80 }] },
  ],
};
