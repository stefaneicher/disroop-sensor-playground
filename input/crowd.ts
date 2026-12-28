/** The big screen's side of a relay room with many phones (party games): each phone has a number that stays its own. */
import { parseFrame, type MotionFrame } from './motion.ts';
import type { RelayConfig } from './room.ts';

/** What a phone in a party game sends: ready-made steering, about 30 times a second. */
export interface PadSteer {
  steer: number;
  tuck: number;
}

export type CrowdMessage =
  | { type: 'room'; code: string; key: string; pads: number[] | null }
  | { type: 'pad'; id: number; on: boolean }
  | { type: 'hello'; from: number; name: string }
  | { type: 'tap'; from: number; touch: boolean }
  | { type: 'frame'; from: number; frame: MotionFrame }
  | { type: 'calibrate'; from: number; frame: MotionFrame }
  | { type: 'pong'; from: number; n: number }
  | { type: 'steer'; from: number; steer: number; tuck: number };

export const MAX_NAME = 12;

/** Nicknames come from strangers: one line, no control or direction characters, short. */
export function cleanName(v: unknown): string {
  return typeof v === 'string' ? [...v.normalize('NFC').replace(/[\p{C}\p{Z}\s]+/gu, ' ').trim()].slice(0, MAX_NAME).join('').trim() : '';
}

const unit = (v: unknown, min: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(1, v)) : null);

export function parseCrowd(text: string): CrowdMessage | null {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof o !== 'object' || o === null) return null;
  const from = Number.isInteger(o.from) && (o.from as number) > 0 ? (o.from as number) : 0;
  switch (o.type) {
    case 'room':
      if (typeof o.code !== 'string' || typeof o.key !== 'string') return null;
      return { type: 'room', code: o.code, key: o.key, pads: Array.isArray(o.pads) ? o.pads.filter((n): n is number => Number.isInteger(n)) : null };
    case 'pad': return Number.isInteger(o.id) ? { type: 'pad', id: o.id as number, on: o.on === true } : null;
    case 'hello': return from ? { type: 'hello', from, name: cleanName(o.name) } : null;
    case 'tap': return from ? { type: 'tap', from, touch: o.touch === true } : null;
    case 'pong': return from && typeof o.n === 'number' ? { type: 'pong', from, n: o.n } : null;
    case 'calibrate': {
      const frame = parseFrame(JSON.stringify(o.frame ?? null));
      return from && frame ? { type: 'calibrate', from, frame } : null;
    }
    case undefined: {
      const frame = from && o.q ? parseFrame(text) : null;
      if (frame) return { type: 'frame', from, frame };
      const steer = unit(o.s, -1);
      const tuck = unit(o.k, 0);
      return from && steer !== null && tuck !== null ? { type: 'steer', from, steer, tuck } : null;
    }
    default: return null;
  }
}

export interface CrowdEvents {
  /** A phone came, came back or went. */
  pad(id: number, on: boolean): void;
  hello(id: number, name: string): void;
  tap(id: number, touch: boolean): void;
  steer?(id: number, v: PadSteer): void;
  /** Games that need the whole movement (tennis). */
  frame?(id: number, f: MotionFrame): void;
  calibrate?(id: number, f: MotionFrame): void;
  /** Code or connection changed. */
  change(): void;
}

export class Crowd {
  code = '';
  ended = false;
  /** The relay knows only one phone per room: it has to be deployed again. */
  outdated = false;
  open = false;
  readonly config: RelayConfig;
  private readonly game: string;
  private readonly max: number;
  private readonly on: CrowdEvents;
  private key = '';
  private closed = false;
  private ws: WebSocket | null = null;
  private retry = 500;

  constructor(config: RelayConfig, on: CrowdEvents, game: string, max = 20) {
    this.config = config;
    this.on = on;
    this.game = game;
    this.max = max;
    this.connect();
  }

  get padUrl(): string {
    return `${this.config.pad}#${this.code}-${this.game}`;
  }

  /** Leaves the room for good. */
  close(): void {
    this.closed = true;
    this.ws?.close();
  }

  /** To one phone, or to all with 0. */
  tell(id: number, m: { type: string; [k: string]: unknown }): void {
    // the relay looks for "to" at the very beginning
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ to: id, ...m }));
  }

  private n = 0;
  private pings = new Map<number, number>();
  private trips = new Map<number, number[]>();

  /** Asks a phone for an answer, to measure its way through the network. */
  ping(id: number): void {
    this.pings.set(++this.n, performance.now());
    this.pings.delete(this.n - 40);
    this.tell(id, { type: 'ping', n: this.n });
  }

  /** Way phone -> screen in ms (middle of the last 9), 0 = not measured yet. */
  latencyMs(id: number): number {
    const t = this.trips.get(id);
    return t ? [...t].sort((a, b) => a - b)[t.length >> 1]! : 0;
  }

  private trip(id: number, n: number): void {
    const at = this.pings.get(n);
    if (at === undefined) return;
    this.pings.delete(n);
    this.trips.set(id, [...(this.trips.get(id) ?? []).slice(-8), (performance.now() - at) / 2]);
  }

  private connect(): void {
    if (this.closed) return;
    const q = this.code ? `&code=${this.code}&key=${this.key}` : '';
    const ws = new WebSocket(`${this.config.url}/api/room?max=${this.max}${q}`);
    this.ws = ws;
    ws.onmessage = (e) => {
      const m = typeof e.data === 'string' ? parseCrowd(e.data) : null;
      if (m) this.take(m);
    };
    ws.onclose = (e) => {
      this.open = false;
      if (this.closed) return;
      if (e.code === 4404) this.code = this.key = ''; // expired while nobody played: a stand needs a new room by itself
      this.ended = e.code === 4410;
      this.on.change();
      if (this.ended || this.outdated) return;
      setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(15000, this.retry * 2);
    };
  }

  private take(m: CrowdMessage): void {
    if (m.type === 'steer') this.on.steer?.(m.from, m);
    else if (m.type === 'frame') this.on.frame?.(m.from, m.frame);
    else if (m.type === 'calibrate') this.on.calibrate?.(m.from, m.frame);
    else if (m.type === 'pong') this.trip(m.from, m.n);
    else if (m.type === 'tap') this.on.tap(m.from, m.touch);
    else if (m.type === 'hello') this.on.hello(m.from, m.name);
    else if (m.type === 'pad') {
      if (m.on) this.tell(m.id, { type: 'game', game: this.game }); // the code may have been typed in
      this.on.pad(m.id, m.on);
    }
    else {
      if (!m.pads) {
        this.outdated = true;
        this.ws?.close();
        return;
      }
      this.code = m.code;
      this.key = m.key;
      this.open = true;
      this.retry = 500;
      this.on.change();
      for (const id of m.pads) this.on.pad(id, true);
      this.tell(0, { type: 'game', game: this.game });
    }
  }
}
