/** Connection between two devices for a shared race, through a relay room for two: the host opens it, the guest joins with the code. */
import { cleanName } from '../../../input/crowd.ts';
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

export class Duel {
  readonly host: boolean;
  code: string;
  open = false;
  /** The other device is in the room. */
  paired = false;
  /** Why it cannot go on, empty = fine. */
  problem = '';
  /** One way through the network in seconds. */
  latency = 0.05;
  private readonly config: RelayConfig;
  private readonly on: DuelEvents;
  private key = '';
  private ws: WebSocket | null = null;
  private retry = 500;
  private timer = 0;
  private joined = false;
  private trips: number[] = [];

  /** Without a code: opens a room as host. */
  constructor(config: RelayConfig, code: string, on: DuelEvents) {
    this.config = config;
    this.host = !code;
    this.code = code.toUpperCase();
    this.on = on;
    this.connect();
    // back from the messenger where the link was sent: do not wait for the next try
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.open && !this.problem && this.ws?.readyState === WebSocket.CLOSED) this.connect();
    });
  }

  /** Address for the other phone. */
  get url(): string {
    return new URL(`../skicross/?duell=${this.code}`, this.config.pad).href;
  }

  control(m: { type: string; [k: string]: unknown }): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  send(text: string): void {
    // a slow line: skip instead of queueing old positions
    if (this.ws?.readyState === WebSocket.OPEN && this.ws.bufferedAmount < 2000) this.ws.send(text);
  }

  /** Called while the page is visible only: a forgotten tab must not keep the relay awake. */
  ping(): void {
    if (this.paired) this.control({ type: 'ping', at: Math.round(performance.now()) });
  }

  private connect(): void {
    clearTimeout(this.timer);
    const path = this.host ? `room${this.code ? `?code=${this.code}&key=${this.key}` : ''}` : `pad?code=${encodeURIComponent(this.code)}${this.joined ? '&take=1' : ''}`;
    const ws = new WebSocket(`${this.config.url}/api/${path}`);
    this.ws = ws;
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') this.take(e.data);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.open = false;
      this.pair(false);
      if (e.code === 4404) this.problem = this.host ? 'Der Raum ist abgelaufen.' : 'Diesen Code gibt es nicht (mehr). Lass dir einen neuen Link schicken.';
      else if (e.code === 4409) this.problem = 'In diesem Rennen sind schon zwei Geräte.';
      else if (e.code === 4410) this.problem = 'Dieses Rennen ist in einem anderen Fenster offen.';
      this.on.change();
      if (this.problem) return;
      this.timer = window.setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(8000, this.retry * 2);
    };
  }

  private pair(on: boolean): void {
    if (on === this.paired) return;
    this.paired = on;
    this.trips = [];
    this.on.other(on);
  }

  private take(text: string): void {
    if (!text.startsWith('{"type"')) {
      const p = unpack(text);
      if (p) {
        for (const r of p.riders.values()) r.age = this.latency;
        this.on.riders(p.n, p.riders);
      }
      return;
    }
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return;
    }
    if (m.type === 'room' && this.host && isText(m.code) && isText(m.key)) {
      this.code = m.code;
      this.key = m.key;
      this.up(m.pad === true);
    } else if (m.type === 'screen' && !this.host) {
      this.joined = true;
      this.up(m.on === true);
    } else if (m.type === 'pad' && this.host) {
      this.pair(m.on === true);
      this.on.change();
    } else if (m.type === 'ping') this.control({ type: 'pong', at: m.at });
    else if (m.type === 'pong' && isTime(m.at)) {
      this.trips = [...this.trips.slice(-8), Math.min(0.5, Math.max(0, performance.now() - m.at) / 2000)];
      this.latency = [...this.trips].sort((a, b) => a - b)[this.trips.length >> 1]!;
    } else if (m.type === 'hello') this.on.hello(cleanName(m.name), m.ready === true);
    else if (m.type === 'go' && !this.host && isTime(m.n)) {
      const line = pairs(m.line, isText);
      if (line) this.on.go({ n: m.n, line: line.map(([id, name]) => [id, cleanName(name)]) });
    } else if (m.type === 'result' && !this.host && isTime(m.n)) {
      const order = pairs(m.order, isTime);
      if (order) this.on.result(m.n, order);
    }
  }

  private up(paired: boolean): void {
    this.open = true;
    this.retry = 500;
    this.pair(paired);
    this.on.change();
  }
}
