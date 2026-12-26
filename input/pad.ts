/** Pad page: the phone as controller. Reads the motion sensors (or touch) and sends MotionFrames to the relay. */
import { MotionController } from './controller.ts';
import { MAX_NAME } from './crowd.ts';
import type { MotionFrame } from './motion.ts';
import { phoneFrame, touchFrame, type PhoneReading } from './phone.ts';
import { pitchDeg } from './quat.ts';
import { loadRelay, type PadGame, type RelayConfig } from './room.ts';
import { TiltSteer, tuckFromPitch } from './steer.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const HOLD_MS = 220; // shorter = tap (start, jump), longer = tuck
const FRAME_MS = 15; // at most ~60 frames a second
const PARTY_MS = 32; // ~30 a second: up to 20 phones share the screen's connection

/** What the player does with the phone in each game. */
const GAMES: Record<PadGame, { hold: string; big: string; small: string; tilt: string; noSensor: string; lock: 'landscape' | 'portrait' }> = {
  ski: {
    hold: 'Halte das Handy quer, wie einen Lenker.', big: 'Halten = Hocke', small: 'Kurz tippen = Start und Sprung',
    tilt: 'Kippen = lenken · nach vorne neigen = Hocke', noSensor: 'Ohne Bewegungssensor: links und rechts drücken zum Lenken.', lock: 'landscape',
  },
  tennis: {
    hold: 'Halte das Handy hochkant wie einen Schlägergriff, die Oberkante zeigt zum Bildschirm. Halte es gut fest.', big: 'Schwingen = Schlag', small: 'Tippen = Start und Ball hochwerfen',
    tilt: 'Kippen = laufen', noSensor: 'Ohne Bewegungssensor: Mitte tippen schlägt, links und rechts drücken läuft.', lock: 'portrait',
  },
  kick: {
    hold: 'Halte das Handy quer und flach vor dir, wie ein Tablett.', big: 'Tippen = Pass', small: 'Halten und loslassen = Schuss. Ohne Ball: tippen = Tackling, halten = Spieler wechseln',
    tilt: 'Kippen = laufen, stark kippen = Sprint', noSensor: 'Ohne Bewegungssensor: links und rechts drücken läuft, Mitte tippen spielt.', lock: 'landscape',
  },
  duo: {
    hold: 'Halte das Handy hochkant wie einen Schlägergriff, die Oberkante zeigt zum Bildschirm. Halte es gut fest.', big: 'Gleich geht es los', small: 'Schwingen = Schlag, tippen = Ball hochwerfen',
    tilt: 'Kippen = laufen', noSensor: 'Ohne Bewegungssensor: Mitte tippen schlägt, links und rechts drücken läuft.', lock: 'portrait',
  },
  skicross: {
    hold: 'Halte das Handy quer, wie einen Lenker.', big: 'Bereit? Tippen!', small: 'Im Rennen: halten = Hocke, tippen = Sprung',
    tilt: 'Kippen = lenken · nach vorne neigen = Hocke', noSensor: 'Ohne Bewegungssensor: links und rechts drücken zum Lenken.', lock: 'landscape',
  },
};
let game: PadGame = 'ski';
let config: RelayConfig | null = null;
let ws: WebSocket | null = null;
let playing = false;
let screenOn = false;
let take = false;
let fresh = false; // started by the player, neutral position not sent yet
let retry = 500;
let sensors = false;
let screenAngle = 0;
let angles: { alpha: number; beta: number; gamma: number } | null = null;
let latest: MotionFrame | null = null;
let sentAt = 0;
let finger: { id: number; at: number; x: number } | null = null;
let steer = 0;
/** Party games: this phone's number and secret in the room, and its own neutral position. */
let place = { room: '', id: 0, key: '' };
const ctrl = new MotionController();
const tilt = new TiltSteer();
let tiltAt = 0;
const party = (): boolean => game === 'skicross';
/** Several people share the screen: each has a nickname and gets its own place back. */
const named = (): boolean => party() || game === 'duo';

const nick = (): string => $<HTMLInputElement>('name').value.trim();
const code = (): string => $<HTMLInputElement>('code').value.trim().toUpperCase();
const holding = (): boolean => finger !== null && performance.now() - finger.at > HOLD_MS;

function say(text: string, bad = false): void {
  $('state').textContent = text;
  $('state').classList.toggle('bad', bad);
}

function setGame(name: string | undefined): void {
  if (name && Object.hasOwn(GAMES, name)) game = name as PadGame;
  const g = GAMES[game];
  $('hold').textContent = g.hold;
  $('big').textContent = g.big;
  $('small').textContent = g.small;
  $('tilt').textContent = g.tilt;
  document.body.dataset.game = game;
  $('nick').hidden = !named();
}

/** Only works in full screen; iPhones never do it. */
async function lock(): Promise<void> {
  try {
    await (screen.orientation as { lock?: (o: string) => Promise<void> }).lock?.(GAMES[game].lock);
  } catch { /* turn it by hand */ }
}

function send(m: object): void {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

const round = (f: MotionFrame): MotionFrame => JSON.parse(JSON.stringify(f, (_k, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v))) as MotionFrame;

function push(f: MotionFrame): void {
  latest = round(f);
  const now = performance.now();
  if (party()) return pushSteer(latest, now);
  // a slow network must not queue old movements
  if (!playing || now - sentAt < FRAME_MS || !ws || ws.bufferedAmount > 1000) return;
  sentAt = now;
  send(latest);
}

/** Party games: the phone itself turns the movement into steering, that keeps the messages small. */
function pushSteer(f: MotionFrame, now: number): void {
  ctrl.feed(f);
  const s = tilt.update(ctrl.roll(), Math.min(0.1, (now - tiltAt) / 1000));
  tiltAt = now;
  if (!playing || now - sentAt < PARTY_MS || !ws || ws.bufferedAmount > 300) return;
  sentAt = now;
  const k = f.button ? 1 : ctrl.calibration.done ? tuckFromPitch(pitchDeg(ctrl.calibration.relative(f.q))) : 0;
  send({ s: Math.round(s * 100) / 100, k: Math.round(k * 100) / 100 });
}

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// ---- sensors ----------------------------------------------------------------------

function angleNow(): number {
  if (game === 'tennis' || game === 'duo') return 0; // the axes belong to the phone itself, however the page is turned
  return screen.orientation?.angle ?? ((window as { orientation?: number }).orientation ?? 0);
}

function onOrientation(e: DeviceOrientationEvent): void {
  if (e.alpha === null || e.beta === null || e.gamma === null) return;
  angles = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
}

function onMotion(e: DeviceMotionEvent): void {
  const a = e.accelerationIncludingGravity;
  if (!angles || !a || a.x === null || a.y === null || a.z === null) return;
  if (!sensors) {
    sensors = true;
    document.body.classList.remove('touch');
  }
  const r = e.rotationRate;
  const reading: PhoneReading = {
    t: Date.now(), ...angles, rate: { alpha: r?.alpha ?? 0, beta: r?.beta ?? 0, gamma: r?.gamma ?? 0 },
    accel: [a.x, a.y, a.z], screenAngle, button: holding(),
  };
  push(phoneFrame(reading));
}

/** iOS asks the user, and only after a tap. */
async function allowSensors(): Promise<boolean> {
  type Ask = { requestPermission?: () => Promise<string> };
  try {
    for (const c of [window.DeviceMotionEvent, window.DeviceOrientationEvent] as (Ask | undefined)[]) {
      if (!c) return false;
      if (c.requestPermission && (await c.requestPermission()) !== 'granted') return false;
    }
  } catch {
    return false;
  }
  window.addEventListener('deviceorientation', onOrientation);
  window.addEventListener('devicemotion', onMotion);
  return true;
}

// without sensors: left and right third steer, the middle is the button
setInterval(() => {
  if (!playing || sensors) return;
  const x = finger ? finger.x / window.innerWidth : 0.5;
  const want = x < 1 / 3 ? -1 : x > 2 / 3 ? 1 : 0;
  steer += (want - steer) * 0.25;
  push(touchFrame(Date.now(), steer, want === 0 && holding()));
}, 1000 / 60);

// ---- relay --------------------------------------------------------------------------

function connect(): void {
  if (!config) return;
  const mineAgain = named() && place.id && place.room === code() ? `&id=${place.id}&pad=${place.key}` : '';
  const mine = new WebSocket(`${config.url}/api/pad?code=${encodeURIComponent(code())}${take ? '&take=1' : ''}${mineAgain}`);
  ws = mine;
  mine.onmessage = (e) => {
    let m: { type?: string; on?: boolean; n?: number; ms?: number; game?: string; id?: number; key?: string; text?: string; big?: string; colour?: string };
    try {
      m = JSON.parse(String(e.data)) as typeof m;
    } catch {
      return;
    }
    if (m.type === 'ping') send({ type: 'pong', n: m.n });
    else if (m.type === 'buzz') navigator.vibrate?.(Math.min(400, Number(m.ms) || 0));
    else if (m.type === 'game') {
      if (m.game === game) return;
      setGame(m.game);
      void lock();
      screenAngle = angleNow();
    } else if (m.type === 'you') {
      // the big screen tells this phone its colour, place and what to do
      if (m.big) $('big').textContent = m.big;
      if (m.text !== undefined) $('small').textContent = m.text;
      if (m.colour && /^#[0-9a-f]{6}$/i.test(m.colour)) field.style.borderColor = $('state').style.color = m.colour;
    } else if (m.type === 'screen') {
      screenOn = m.on === true;
      if (m.id && m.key) {
        place = { room: code(), id: m.id, key: m.key };
        storage()?.setItem('place', JSON.stringify(place));
        send({ type: 'hello', name: nick() });
      }
      retry = 500;
      take = true; // from now on a reconnect of this phone may replace its own old connection
      say(screenOn ? 'Verbunden' : 'Der Bildschirm ist weg, warte …', !screenOn);
      // only once: a reconnect in the middle of a turn must not change the neutral position
      if (fresh && screenOn) {
        fresh = false;
        setTimeout(calibrate, 300); // the first sensor values need a moment
      }
    }
  };
  mine.onclose = (e) => {
    if (ws !== mine) return;
    ws = null;
    screenOn = false;
    if (e.code === 4404) return stop('Diesen Raum gibt es nicht (mehr). Bitte den Code am Bildschirm neu scannen.');
    if (e.code === 4403) return stop('Der Raum ist voll. Schau zu und versuch es nach dem Rennen wieder.');
    if (e.code === 4409) {
      $('start').textContent = 'Trotzdem übernehmen';
      take = true;
      return stop('Es spielt schon ein anderes Handy.');
    }
    if (e.code === 4410) {
      take = false;
      return stop('Ein anderes Handy hat übernommen.');
    }
    if (!playing) return;
    say('Verbindung verloren, versuche es wieder …', true);
    setTimeout(connect, retry);
    retry = Math.min(8000, retry * 2);
  };
}

function stop(why: string): void {
  playing = false;
  document.body.classList.remove('playing');
  $('why').textContent = why;
}

/** The current position becomes neutral; also takes over how the screen is turned now. */
function calibrate(): void {
  screenAngle = angleNow();
  const f = latest;
  if (!f) return;
  // the frame after the next sensor event has the right axes
  const wait = performance.now();
  const go = (): void => {
    if (latest !== f || performance.now() - wait > 300) {
      if (party()) {
        ctrl.feed(latest!);
        ctrl.calibrate();
      } else send({ type: 'calibrate', frame: latest });
      navigator.vibrate?.(30);
      say('Neutral gestellt');
    } else setTimeout(go, 10);
  };
  go();
}

async function start(): Promise<void> {
  if (code().length !== 4) {
    $('why').textContent = 'Bitte den Code vom Bildschirm eingeben (4 Zeichen).';
    return;
  }
  if (named()) {
    try {
      localStorage.setItem('nick', nick());
    } catch { /* private mode */ }
  }
  $('why').textContent = '';
  $('start').textContent = 'Los geht’s';
  const ok = await allowSensors(); // first: iOS accepts the question only right after the tap
  document.body.classList.toggle('touch', !sensors);
  $('mode').textContent = ok ? '' : GAMES[game].noSensor;
  try {
    await document.documentElement.requestFullscreen?.();
  } catch { /* iPhone */ }
  await lock();
  void keepAwake();
  screenAngle = angleNow();
  playing = fresh = true;
  document.body.classList.add('playing');
  say('Verbinde …');
  connect();
}

async function keepAwake(): Promise<void> {
  try {
    await navigator.wakeLock?.request('screen');
  } catch { /* not supported */ }
}
document.addEventListener('visibilitychange', () => {
  if (playing && !document.hidden) void keepAwake();
});

// ---- surface --------------------------------------------------------------------------

const field = $('field');
field.addEventListener('pointerdown', (e) => {
  if (finger) return;
  finger = { id: e.pointerId, at: performance.now(), x: e.clientX };
  field.classList.add('down');
});
field.addEventListener('pointermove', (e) => {
  if (finger?.id === e.pointerId) finger.x = e.clientX;
});
for (const type of ['pointerup', 'pointercancel'] as const) {
  field.addEventListener(type, (e) => {
    if (finger?.id !== e.pointerId) return;
    const middle = sensors || Math.abs(finger.x / window.innerWidth - 0.5) < 1 / 6;
    if (type === 'pointerup' && middle && !holding()) send({ type: 'tap', touch: !sensors });
    finger = null;
    field.classList.remove('down');
  });
}
$('start').addEventListener('click', () => void start());
$('neutral').addEventListener('click', calibrate);
/** Address from the QR code: #K7Q2-tennis */
function readHash(): void {
  $<HTMLInputElement>('code').value = location.hash.slice(1, 5).toUpperCase();
  setGame(location.hash.slice(6));
}
try {
  place = { ...place, ...(JSON.parse(storage()?.getItem('place') ?? '{}') as object) };
  $<HTMLInputElement>('name').value = localStorage.getItem('nick') ?? '';
} catch { /* private mode */ }
$<HTMLInputElement>('name').maxLength = MAX_NAME;
readHash();
window.addEventListener('hashchange', readHash);

config = await loadRelay(new URL('../', location.href));
if (!config) {
  $('why').textContent = 'Die Handy-Steuerung ist auf dieser Seite noch nicht eingerichtet.';
  $<HTMLButtonElement>('start').disabled = true;
}
