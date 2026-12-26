/** The big screen's side of the relay: opens a room, receives the phone's motion, answers with vibration. */
import { parseFrame, type MotionFrame } from './motion.ts';

/** relay.json next to the games: where the relay runs. Empty = no phone control on this site. */
export interface RelayConfig {
  /** Websocket address, or "self" when the relay serves this page. */
  url: string;
  /** Address of the pad page; default: pad/ next to the games. */
  pad?: string;
}

export function relayUrl(c: RelayConfig, page: string): string {
  if (c.url !== 'self') return c.url.replace(/\/$/, '');
  const u = new URL(page);
  return `${u.protocol === 'https:' ? 'wss' : 'ws'}://${u.host}`;
}

export async function loadRelay(root: URL): Promise<RelayConfig | null> {
  try {
    const r = await fetch(new URL('relay.json', root), { cache: 'no-cache' });
    const c = (await r.json()) as RelayConfig;
    return c.url ? { url: relayUrl(c, location.href), pad: new URL(c.pad ?? 'pad/', root).href } : null;
  } catch {
    return null;
  }
}

/** How the pad page looks and is held. */
export type PadGame = 'ski' | 'tennis' | 'skicross' | 'duo' | 'kick';

/** Messages of the pad besides motion frames. */
export type PadMessage =
  | { type: 'pad'; on: boolean }
  | { type: 'room'; code: string; key: string; pad: boolean }
  /** `touch`: the phone has no motion sensors, the tap has to do everything. */
  | { type: 'tap'; touch: boolean }
  | { type: 'calibrate'; frame: MotionFrame }
  | { type: 'pong'; n: number };

export function parsePad(text: string): PadMessage | null {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (typeof o !== 'object' || o === null) return null;
  switch (o.type) {
    case 'pad': return { type: 'pad', on: o.on === true };
    case 'room': return typeof o.code === 'string' && typeof o.key === 'string' ? { type: 'room', code: o.code, key: o.key, pad: o.pad === true } : null;
    case 'tap': return { type: 'tap', touch: o.touch === true };
    case 'pong': return typeof o.n === 'number' ? { type: 'pong', n: o.n } : null;
    case 'calibrate': {
      const frame = parseFrame(JSON.stringify(o.frame ?? null));
      return frame && { type: 'calibrate', frame };
    }
    default: return null;
  }
}

export interface RoomEvents {
  frame(f: MotionFrame): void;
  /** The player holds the phone in the neutral position. */
  calibrate(f: MotionFrame): void;
  tap(touch: boolean): void;
  /** Code, connection or latency changed. */
  change(): void;
}

export class PhoneRoom {
  code = '';
  /** A phone is in the room. */
  phone = false;
  /** The relay ended the room (nobody played) or another tab took it; open() starts a new one. */
  ended = false;
  /** Way phone -> screen in ms (half the round trip, middle of the last 9), 0 = not measured yet. */
  latencyMs = 0;
  readonly config: RelayConfig;
  private readonly game: PadGame;
  private readonly on: RoomEvents;
  private key = '';
  private ws: WebSocket | null = null;
  private retry = 500;
  private pings = new Map<number, number>();
  private trips: number[] = [];
  private n = 0;

  constructor(config: RelayConfig, on: RoomEvents, game: PadGame) {
    this.config = config;
    this.game = game;
    this.on = on;
    this.open();
    setInterval(() => this.ping(), 1000);
  }

  open(): void {
    this.ended = false;
    this.code = this.key = '';
    this.connect();
  }

  get padUrl(): string {
    return `${this.config.pad}#${this.code}-${this.game}`;
  }

  buzz(ms: number): void {
    if (this.phone) this.send({ type: 'buzz', ms });
  }

  private send(m: { type: string; [k: string]: unknown }): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private ping(): void {
    if (!this.phone) return;
    this.pings.set(++this.n, performance.now());
    this.pings.delete(this.n - 10);
    this.send({ type: 'ping', n: this.n });
  }

  private connect(): void {
    const q = this.code ? `?code=${this.code}&key=${this.key}` : '';
    const ws = new WebSocket(`${this.config.url}/api/room${q}`);
    this.ws = ws;
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      const f = parseFrame(e.data);
      if (f) this.on.frame(f);
      else this.control(parsePad(e.data));
    };
    ws.onclose = (e) => {
      this.phone = false;
      // no reconnect: a forgotten tab must not keep the relay awake
      this.ended = e.code === 4404 || e.code === 4410;
      this.on.change();
      if (this.ended) return;
      setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(8000, this.retry * 2);
    };
  }

  private control(m: PadMessage | null): void {
    if (!m) return;
    if (m.type === 'tap') this.on.tap(m.touch);
    else if (m.type === 'calibrate') this.on.calibrate(m.frame);
    else if (m.type === 'pong') {
      const t = this.pings.get(m.n);
      if (t === undefined) return;
      this.pings.delete(m.n);
      this.trips = [...this.trips.slice(-8), (performance.now() - t) / 2];
      this.latencyMs = [...this.trips].sort((a, b) => a - b)[this.trips.length >> 1]!;
      this.on.change();
    } else {
      if (m.type === 'room') {
        this.code = m.code;
        this.key = m.key;
        this.retry = 500;
        this.phone = m.pad;
      } else this.phone = m.on;
      if (this.phone) this.send({ type: 'game', game: this.game }); // the code may have been typed in, without the address
      this.trips = [];
      this.latencyMs = 0;
      this.on.change();
    }
  }
}
