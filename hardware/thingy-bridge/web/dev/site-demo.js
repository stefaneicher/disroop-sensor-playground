// Dashboard auf der Webseite ohne Bridge: ersetzt Datenstrom und Befehle durch den Simulator, alles im Browser.
// scripts/site.sh kopiert diese Datei neben die index.html des Dashboards und lädt sie vor js/app.js.
import { createSim } from './sim.js';
import chorus from './chorus.js';

const sim = createSim({ chorus, startTs: Date.now() - 20_000 });
const now = () => Date.now();
const listeners = new Set();
const log = (msg) => listeners.forEach((l) => l('log', { msg }));

globalThis.EventSource = class {
  static CLOSED = 2;
  readyState = 1;
  #on = {};
  #emit = (type, data) => this.#on[type]?.forEach((fn) => fn({ data: JSON.stringify(data) }));
  #timer = setInterval(() => this.#emit('telemetry', sim.snapshot(now())), 100);
  constructor() {
    listeners.add(this.#emit);
    setTimeout(() => {
      this.#emit('open');
      log('Vorführung gestartet, alle Werte sind simuliert');
    });
  }
  addEventListener(type, fn) { (this.#on[type] ??= []).push(fn); }
  close() { this.readyState = 2; clearInterval(this.#timer); listeners.delete(this.#emit); }
};

const commands = {
  '/api/song': (b) => { sim.song(b.action, b.volume, now()); log(b.action === 'play' ? 'Lied startet (hier ohne Ton)' : 'Lied gestoppt'); },
  '/api/mic': (b) => { sim.mic(b.enabled); log(b.enabled ? 'Mikrofon ein (simuliert)' : 'Mikrofon aus'); },
  '/api/led': (b) => { sim.led(b); log(`LED gesetzt auf ${b.r}, ${b.g}, ${b.b}`); },
};
const realFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (url, init) => {
  if (!commands[url]) return realFetch(url, init);
  commands[url](JSON.parse(init.body));
  return new Response(null, { status: 204 });
};

// Schnellmodus der 3D-Ansicht: 100 Bilder pro Sekunde, wie /api/motion (docs/protocol.md)
globalThis.WebSocket = class extends EventTarget {
  #timer = setInterval(() => {
    const { motion: m } = sim.snapshot(now());
    const v = (o) => [o.x, o.y, o.z];
    const q = m.quaternion;
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ t: now(), q: [q.w, q.x, q.y, q.z], gyro: v(m.gyro_dps), accel: v(m.accel_g) }) }));
  }, 10);
  constructor() { super(); setTimeout(() => this.dispatchEvent(new Event('open'))); }
  close() { clearInterval(this.#timer); this.dispatchEvent(new Event('close')); }
};
