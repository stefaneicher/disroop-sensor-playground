/** Connection to the bridge (or, inside the Android app, to the native BLE bridge `window.ThingyNative`): /api/motion (WebSocket), /api/state (source), /api/beep (hit feedback). */
import { parseFrame, type MotionFrame } from './motion.ts';
import type { PhoneRoom } from './room.ts';

export type LinkStatus = 'connecting' | 'open' | 'closed';
export type Source = 'ble' | 'sim' | 'phone' | null;

/** Injected by the Android app (TennisActivity); it pushes frames and link state into the page. */
interface NativeBridge { beep(kind: string): void }
declare global {
  interface Window {
    ThingyNative?: NativeBridge;
    __thingyFrame?: (frame: unknown) => void;
    __thingyLink?: (source: Source, text: string) => void;
  }
}
export const isNative = (): boolean => typeof window !== 'undefined' && window.ThingyNative !== undefined;

// the games live under /tennis/ and /tennis/ski/; the API sits at the bridge root
const base = (): URL => new URL(/\/(ski|skicross|fussball)\//.test(location.pathname) ? '../..' : '..', location.href);

export class MotionLink {
  status: LinkStatus = 'connecting';
  /** Room with a phone as controller, if the player opened one. */
  phone: PhoneRoom | null = null;
  private wired: Source = null;
  private phoneAt = -Infinity;
  frames = 0;
  private ws: WebSocket | null = null;
  private retry = 500;
  private lastBeep = 0;

  private readonly onFrame: (f: MotionFrame) => void;

  constructor(onFrame: (f: MotionFrame) => void) {
    this.onFrame = onFrame;
  }

  private get phoneActive(): boolean {
    return performance.now() - this.phoneAt < 1000;
  }

  /** Who moves the player right now; a phone that sends has priority over the Thingy. */
  get source(): Source {
    return this.phoneActive ? 'phone' : this.wired;
  }

  /** A controller could be sending. */
  get open(): boolean {
    return this.phoneActive || this.status === 'open';
  }

  phoneFrame(f: MotionFrame): void {
    this.phoneAt = performance.now();
    this.frames++;
    this.onFrame(f);
  }

  start(): void {
    if (isNative()) return this.startNative();
    if (location.protocol === 'file:') {
      this.status = 'closed';
      return;
    }
    this.connect();
    void this.pollSource();
    setInterval(() => void this.pollSource(), 5000);
  }

  private startNative(): void {
    this.status = 'open';
    document.documentElement.classList.add('native');
    window.__thingyFrame = (raw) => {
      const f = parseFrame(JSON.stringify(raw));
      if (!f) return;
      this.frames++;
      this.onFrame(f);
    };
    window.__thingyLink = (source) => {
      this.wired = source;
    };
  }

  private connect(): void {
    const u = base();
    u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    u.pathname = '/api/motion';
    const ws = new WebSocket(u);
    this.ws = ws;
    this.status = 'connecting';
    ws.onopen = () => {
      this.status = 'open';
      this.retry = 500;
    };
    ws.onmessage = (m) => {
      const f = typeof m.data === 'string' ? parseFrame(m.data) : null;
      if (!f || this.phoneActive) return;
      this.frames++;
      this.onFrame(f);
    };
    ws.onclose = () => {
      this.status = 'closed';
      this.ws = null;
      setTimeout(() => this.connect(), this.retry);
      this.retry = Math.min(8000, this.retry * 2);
    };
  }

  private async pollSource(): Promise<void> {
    try {
      const r = await fetch(new URL('/api/state', base()), { cache: 'no-store' });
      const s = (await r.json()) as { connected?: boolean; device?: { source?: string } };
      this.wired = s.device?.source === 'sim' ? 'sim' : s.connected ? 'ble' : null;
    } catch {
      this.wired = null;
    }
  }

  /** Short tone + LED on the Thingy (rate-limited here and in the bridge). */
  beep(kind: 'hit' | 'point' | 'miss'): void {
    if (this.phoneActive) {
      this.phone?.buzz(kind === 'miss' ? 180 : 60);
      return;
    }
    const now = performance.now();
    if (this.status !== 'open' || now - this.lastBeep < 120) return;
    this.lastBeep = now;
    if (window.ThingyNative) {
      window.ThingyNative.beep(kind);
      return;
    }
    fetch(new URL('/api/beep', base()), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }) }).catch(
      () => undefined,
    );
  }
}
