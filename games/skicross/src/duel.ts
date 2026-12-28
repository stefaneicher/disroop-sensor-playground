/** What two devices tell each other around a shared race. */
import { cleanName } from '../../../input/crowd.ts';
import { Pair } from '../../../input/pair.ts';
import type { RelayConfig } from '../../../input/room.ts';
import { unpack, type Remote } from './wire.ts';

export interface Go {
  n: number;
  /** Start row: number and name, as the host sees them. */
  line: [number, string][];
}

export interface DuelEvents {
  /** Code, connection or an error changed. */
  change(): void;
  /** The other device came, came back or went. */
  other(on: boolean): void;
  hello(name: string, ready: boolean): void;
  go(m: Go): void;
  /** Final order from the host: number and time (0 = still on the way). */
  result(n: number, order: [number, number][]): void;
  riders(n: number, riders: Map<number, Remote>): void;
}

const pairs = <T>(v: unknown, ok: (x: unknown) => x is T): [number, T][] | null =>
  Array.isArray(v) && v.length <= 12 && v.every((p) => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && ok(p[1])) ? (v as [number, T][]) : null;
const isText = (x: unknown): x is string => typeof x === 'string';
const isTime = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;

export class Duel extends Pair {
  /** Without a code: opens a room as host. */
  constructor(config: RelayConfig, code: string, on: DuelEvents) {
    super(config, code, '../skicross/', {
      change: () => on.change(),
      other: (here) => on.other(here),
      frame: (text) => {
        const p = unpack(text);
        if (!p) return;
        for (const r of p.riders.values()) r.age = this.latency;
        on.riders(p.n, p.riders);
      },
      message: (m) => {
        if (m.type === 'hello') on.hello(cleanName(m.name), m.ready === true);
        else if (m.type === 'go' && !this.host && isTime(m.n)) {
          const line = pairs(m.line, isText);
          if (line) on.go({ n: m.n, line: line.map(([id, name]) => [id, cleanName(name)]) });
        } else if (m.type === 'result' && !this.host && isTime(m.n)) {
          const order = pairs(m.order, isTime);
          if (order) on.result(m.n, order);
        }
      },
    });
  }
}
