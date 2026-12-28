/** Tennis: wires the motion link, controller, game core, arena, HUD, menu and sounds. */
import { MotionController } from '../../../input/controller.ts';
import { DIFFICULTIES, type Difficulty } from './core/cpu.ts';
import { Autopilot, Game, YOU, type GameEvent, type GameSwing } from './core/game.ts';
import { Mirror, pack, readEvent, readSwing, turned } from './core/mirror.ts';
import type { MotionFrame } from '../../../input/motion.ts';
import { Sfx } from './audio.ts';
import { Hud, type Badge } from './hud.ts';
import { showFps } from './fps.ts';
import { MotionLink } from '../../../input/link.ts';
import { phoneMenu } from '../../../input/phoneui.ts';
import { ThingyPreview } from './gfx/thingymodel.ts';
import { checkLimits } from './core/limits.ts';
import { LimitMonitor } from './limitsui.ts';
import { Arena, CAMERAS, CAMERA_LABEL, type CameraMode } from './scene.ts';
import { TOUCH } from '../../../input/touch.ts';
import { Duo } from './duo.ts';
import { Versus } from '../../../input/versus.ts';

type Mode = 'menu' | 'calibrate' | 'test' | 'play' | 'demo' | 'duo' | 'versus';

const params = new URLSearchParams(location.search);
const demo = params.has('demo');
const $ = (id: string): HTMLElement => document.getElementById(id)!;

const stage = $('stage');
const arena = new Arena(stage);
const hud = new Hud();
const sfx = new Sfx();
const ctrl = new MotionController();
const calCanvas = document.getElementById('cal-3d') as HTMLCanvasElement | null;
const calPreview = calCanvas ? new ThingyPreview(calCanvas) : null;
const pendingSwings: GameSwing[] = [];
const keys = new Set<string>();

/** Somebody plays with the controls of this device. */
const playing = (): boolean => mode === 'play' || mode === 'versus';

let mode: Mode = demo ? 'demo' : 'menu';
let difficulty: Difficulty = (DIFFICULTIES as string[]).includes(params.get('diff') ?? '') ? (params.get('diff') as Difficulty) : 'mittel';
let game = new Game({ difficulty, seed: 52 });
let pilot: Autopilot | null = new Autopilot(3);
let serveRequest = false;
let lastFrameAt = 0;
let hintUntil = performance.now() + 10000;

arena.camera_mode = (CAMERAS as string[]).includes(params.get('cam') ?? '') ? (params.get('cam') as CameraMode) : 'third';

function onFrame(f: MotionFrame): void {
  lastFrameAt = performance.now();
  if (!ctrl.latest) {
    ctrl.feed(f);
    ctrl.calibrate(); // first pose = neutral until the player calibrates
    return;
  }
  const out = ctrl.feed(f);
  const late = link.source === 'phone' ? Math.min(100, link.phone?.latencyMs ?? 0) : 0; // way through the network
  for (const s of out.swings) {
    if (mode === 'test') limits.swing(s);
    if (!playing()) continue;
    pendingSwings.push({ t: game.t - (s.ageMs + late) / 1000, speedKmh: s.speedKmh, side: s.side, kind: s.kind });
  }
  if (link.source === 'phone') return; // the hand rests on the display, taps come separately
  if (out.button === 'long') calibrateNow();
  if (out.button === 'short') press();
}

/** Short press of the Thingy button or tap on the phone. */
function press(): void {
  if (mode === 'calibrate') calibrateNow(true);
  else if (mode === 'menu') startMatch();
  else if (mode === 'play' && game.phase === 'over') startMatch();
  else serveRequest = true;
}

const limits = new LimitMonitor(stage, ctrl, () => sfx.alarm(), () => calibrateNow(), () => setMode('menu'));
const link = new MotionLink(onFrame);
showFps();
link.start();
let duo: Duo | null = null; // ?duo: two people, two phones
if (!params.has('duo')) void phoneMenu(new URL('./', document.baseURI), link, 'tennis', {
  calibrate: () => calibrateNow(mode === 'calibrate'),
  tap: (touch) => (touch && playing() ? keySwing() : press()),
}, 'Hochkant halten wie einen Schlägergriff: schwingen schlägt, kippen läuft.');

function live(): boolean {
  return link.open && performance.now() - lastFrameAt < 1000;
}

function badge(): Badge {
  if (!live()) return 'off';
  return link.source === 'sim' ? 'sim' : link.source === 'phone' ? 'phone' : 'live';
}

// ---- menu ---------------------------------------------------------------

function show(id: string, on: boolean): void {
  $(id).hidden = !on;
}

function setMode(m: Mode): void {
  mode = m;
  document.body.classList.toggle('split', m === 'duo');
  show('menu', m === 'menu' && !duo);
  show('cal', m === 'calibrate');
  limits.open(m === 'test');
  document.body.classList.toggle('testing', m === 'test');
  pilot = m === 'menu' || m === 'demo' ? new Autopilot(3) : null;
}

function startMatch(): void {
  sfx.unlock();
  game = new Game({ difficulty, seed: Math.floor(Math.random() * 1e9) });
  pendingSwings.length = 0;
  setMode('play');
  hud.say(`Match gegen CPU (${difficulty}) – viel Glück!`, performance.now(), 2000);
}

function calibrateNow(back = false): void {
  if (!live() || !ctrl.calibrate()) {
    hud.say(TOUCH ? 'Kein Controller verbunden – Touch-Steuerung' : 'Kein Controller verbunden – Tastatur-Modus', performance.now());
    if (mode === 'calibrate') $('cal-live').textContent = 'Kein Controller verbunden. Thingy einschalten oder im Menü das Handy verbinden.';
    return;
  }
  hud.say('Kalibriert ✓', performance.now());
  if (back) setMode('menu');
}

function cycleCamera(): void {
  const i = CAMERAS.indexOf(arena.camera_mode);
  arena.camera_mode = CAMERAS[(i + 1) % CAMERAS.length]!;
  $('m-cam-v').textContent = CAMERA_LABEL[arena.camera_mode];
}

$('m-duo').hidden = TOUCH;
$('m-duo').addEventListener('click', () => { location.search = '?duo=1'; });
$('m-start').addEventListener('click', startMatch);
$('m-diff').addEventListener('click', () => {
  difficulty = DIFFICULTIES[(DIFFICULTIES.indexOf(difficulty) + 1) % DIFFICULTIES.length]!;
  $('m-diff-v').textContent = difficulty;
});
$('m-cam').addEventListener('click', cycleCamera);
$('m-test').addEventListener('click', () => {
  sfx.unlock();
  game = new Game({ difficulty, seed: 52 }); // the player stands still, only the racket follows
  setMode('test');
});
$('m-cal').addEventListener('click', () => setMode('calibrate'));
$('cal-ok').addEventListener('click', () => calibrateNow(true));
$('cal-back').addEventListener('click', () => setMode('menu'));
$('m-diff-v').textContent = difficulty;
$('m-cam-v').textContent = CAMERA_LABEL[arena.camera_mode];

// ---- keyboard / mouse fallback -------------------------------------------

/** Seconds from tap or key to the contact: the time a real forward swing takes. */
const TAP_LEAD = 0.12;

function keySwing(): void {
  if (!playing()) return;
  if (game.phase === 'over') {
    if (mode === 'play') startMatch();
    return;
  }
  const slice = keys.has('ArrowDown');
  const side = game.expect?.who === 'player' ? game.expect.side : 'forehand';
  // the tap starts the forward swing, the ball is met TAP_LEAD later; count the time since the last frame as well
  pendingSwings.push({ t: game.t + Math.max(0, Math.min(0.05, (performance.now() - last) / 1000)), lead: TAP_LEAD, speedKmh: keys.has('ArrowUp') ? 145 : 115, side, kind: slice ? 'slice' : side });
}

window.addEventListener('keydown', (e) => {
  sfx.unlock();
  if (e.repeat && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  keys.add(e.key);
  if (versus?.pair) {
    if ((e.target as HTMLElement).closest?.('input')) return;
    if (e.key === ' ' && mode === 'versus') {
      if (!versus.playing) return; // the result has buttons
      e.preventDefault();
      keySwing();
    } else if (e.key === 'm' || e.key === 'M') sfx.muted = !sfx.muted;
    else if (e.key === 'c' || e.key === 'C') cycleCamera();
    return;
  }
  if ((e.target as HTMLElement).closest?.('input')) return;
  if (duo) {
    if (e.key === 'Escape') {
      if (duo.club.playing) duo.finish(null);
      else location.search = '';
    }
    else if (e.key === 'm' || e.key === 'M') sfx.muted = !sfx.muted;
    return;
  }
  if (e.key === ' ') {
    e.preventDefault();
    if (mode === 'menu') startMatch();
    else keySwing();
  } else if (e.key === 'c' || e.key === 'C') cycleCamera();
  else if (e.key === 'k' || e.key === 'K') calibrateNow(mode === 'calibrate');
  else if (e.key === 'Enter' && mode === 'calibrate') calibrateNow(true);
  else if (e.key === 'Escape') setMode(mode === 'menu' ? 'play' : 'menu');
  else if (e.key === 'm' || e.key === 'M') sfx.muted = !sfx.muted;
  if (e.key.startsWith('Arrow')) e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.key));
stage.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  if (!(e.target instanceof HTMLCanvasElement)) return;
  // touch: outer fifths run left/right while held, the middle swings
  const x = e.clientX / window.innerWidth;
  if (e.pointerType === 'touch' && (x < 0.2 || x > 0.8)) {
    const k = x < 0.2 ? 'ArrowLeft' : 'ArrowRight';
    keys.add(k);
    const up = () => {
      keys.delete(k);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  } else keySwing();
});

// ---- loop ----------------------------------------------------------------

function onEvent(e: GameEvent, now: number): void {
  hud.event(e, now);
  if (mode === 'duo') duo?.event(e);
  if (mode === 'versus') outbox.push(turned(e));
  if (e.type === 'hit') {
    sfx.hit(Math.max(0, Math.min(1, (e.speedKmh - 50) / 110)));
    if (e.who === 'player' && playing()) link.beep('hit');
  } else if (e.type === 'bounce') sfx.bounce();
  else if (e.type === 'net') sfx.net();
  else if (e.type === 'point') {
    sfx.crowd(e.winner === 'player' ? 1 : 0.4);
    if (playing()) link.beep(e.winner === 'player' ? 'point' : 'miss');
  }
}

// ---- two devices, one match --------------------------------------------------

let versus: Versus | null = null;
let mirror: Mirror | null = null; // at the guest
let outbox: GameEvent[] = []; // for the guest
let far = { steer: 0, swings: [] as GameSwing[], serve: false }; // what the guest does
let sentAt = 0;
let overAt = 0;
const GAMES = 3; // to win; a whole set takes too long on a phone

if (!demo && !params.has('duo')) versus = new Versus(new URL('./', document.baseURI), $('m-duo'), {
  page: '../',
  title: 'Tennis zu zweit',
  invite: 'Spiel gegen mich Tennis:',
  start: ({ other }, host) => {
    sfx.unlock();
    const names = { player: YOU, cpu: other };
    mirror = host ? null : new Mirror(names, GAMES);
    game = mirror?.game ?? new Game({ names, seed: Math.floor(Math.random() * 1e9), gamesPerSet: GAMES, firstServer: Math.random() < 0.5 ? 'player' : 'cpu' });
    pendingSwings.length = 0;
    outbox = [];
    far = { steer: 0, swings: [], serve: false };
    overAt = 0;
    setMode('versus');
    hud.say(`Match gegen ${other}: ${GAMES} Spiele gewinnen`, performance.now(), 2600);
  },
  frame: (text) => {
    if (mirror) return mirror.take(text, versus!.latency);
    const v = Number(text);
    if (Number.isFinite(v)) far.steer = Math.max(-1, Math.min(1, v));
  },
  message: (m) => {
    if (mirror) {
      if (m.type !== 'events' || !Array.isArray(m.list)) return;
      for (const e of m.list.slice(0, 20).map(readEvent)) if (e) {
        mirror.event(e);
        onEvent(e, performance.now());
      }
      outbox = [];
    } else if (m.type === 'serve') far.serve = true;
    else if (m.type === 'swing') {
      const s = readSwing(m, game.t);
      if (s && far.swings.length < 4) far.swings.push(s);
    }
  },
});

/** One picture of the shared match: the host computes, the guest reports what its player does. */
function shared(now: number, dt: number, steer: number, swings: GameSwing[]): void {
  const v = versus!;
  const due = now - sentAt > 33;
  if (mirror) {
    for (const s of swings) v.tell({ type: 'swing', t: s.t, lead: s.lead ?? 0, kmh: Math.round(s.speedKmh), side: s.side, kind: s.kind });
    if (serveRequest) v.tell({ type: 'serve' });
    if (due) v.send(steer.toFixed(2));
    if (!v.away) mirror.step(dt);
  } else {
    if (!v.away && v.playing) for (const e of game.update(dt, { steer, swings, serve: serveRequest, rival: far })) onEvent(e, now);
    far.swings = [];
    far.serve = false;
    v.events(outbox);
    if (due || outbox.length) v.send(pack(game));
    outbox = [];
  }
  if (due) sentAt = now;
  if (game.phase !== 'over') overAt = 0;
  else if (!overAt) overAt = now;
  else if (now - overAt > 2500) v.done(game.score.winner === 'player' ? 'Gewonnen!' : 'Verloren', `${game.score.games[0]} : ${game.score.games[1]}.`);
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const keySteer = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  const steer = Math.max(-1, Math.min(1, keySteer + (playing() ? ctrl.steer() : 0)));
  const swings = pilot ? pilot.swings(game, dt) : pendingSwings.splice(0);
  duo?.step(dt);
  versus?.tick(now);
  const two = mode === 'duo' ? duo : null;
  if (mode === 'versus') shared(now, dt, steer, swings);
  else if (mode !== 'calibrate' && mode !== 'test') {
    for (const e of game.update(dt, two ? { ...two.input('player'), rival: two.input('cpu') } : { steer, swings, serve: serveRequest })) onEvent(e, now);
  }
  serveRequest = false;
  if (pilot && game.phase === 'over') game = new Game({ difficulty, seed: Math.floor(Math.random() * 1e9) });

  limits.update(now, playing());
  const b = duo ? 'phone' : badge();
  hud.badge(b);
  hud.camera(CAMERA_LABEL[arena.camera_mode]);
  hud.roll(ctrl.latest ? ctrl.roll() : null);
  const hint =
    b === 'off'
      ? TOUCH ? 'Tippen = Schlag · am Rand halten = laufen' : 'Kein Thingy: Leertaste/Klick schlägt, ←/→ laufen. Start mit „thingy tennis“ (live) oder „--sim“.'
      : now < hintUntil
        ? b === 'phone' ? 'Schwingen = schlagen, kippen = laufen, tippen = Ball hochwerfen. «Neutral stellen» auf dem Handy kalibriert neu.' : 'Thingy wie einen Schläger halten. Neigen = laufen, schwingen = schlagen. Knopf lang drücken = neu kalibrieren.'
        : '';
  hud.hint(playing() ? hint : '');
  if (mode === 'calibrate') calPreview?.render(ctrl.preview(), ctrl.latest && ctrl.calibration.done ? checkLimits(ctrl.calibration.relative(ctrl.latest.q)).level : 'ok');
  if (mode === 'calibrate' && live()) $('cal-live').textContent = `Neigung: ${ctrl.roll().toFixed(0)}°`;
  const status =
    b === 'live' ? 'Thingy verbunden (LIVE)' : b === 'phone' ? 'Handy verbunden' : b === 'sim' ? 'Simulator verbunden (SIM)' : TOUCH ? 'Tippen schlägt, am linken oder rechten Rand halten läuft' : 'Kein Thingy – Tastatur: Leertaste schlägt, ←/→ laufen';
  if ($('m-status').textContent !== status) $('m-status').textContent = status;
  if (game.phase === 'over' && mode === 'play') hud.update(game, now, TOUCH ? 'Tippen = neues Match' : 'Leertaste/Knopf = neues Match');
  else hud.update(game, now, mode === 'demo' ? 'Demo' : two || mode === 'versus' ? '' : 'Bereit');

  arena.render(
    {
      ball: game.ball.p,
      ballVisible: true,
      player: game.player,
      cpu: game.cpu,
      t: game.t,
      strokes: game.strokes,
      holder: game.phase === 'serve' && game.tossAge < 0 ? game.server : null,
      racket: two ? two.racket('player') : live() && !duo ? ctrl.racket() : null,
      ...(two && { rival: { racket: two.racket('cpu') } }),
    },
    dt,
  );
  requestAnimationFrame(frame);
}

document.body.classList.toggle('demo', demo);
if (params.has('duo') && !TOUCH) {
  duo = new Duo(new URL('./', document.baseURI), {
    time: () => game.t,
    start: (names) => {
      sfx.unlock();
      game = new Game({ names, seed: Math.floor(Math.random() * 1e9), gamesPerSet: 2 });
      setMode('duo');
    },
    stop: () => {
      game = new Game({ difficulty, seed: Math.floor(Math.random() * 1e9) });
      setMode('menu');
    },
  });
}
setMode(mode);
if (params.has('nohint')) hintUntil = 0;
requestAnimationFrame(frame);
(window as unknown as { tennis: object }).tennis = { game: () => game, link, mode: () => mode, arena, input: () => ({ steer: ctrl.steer(), source: link.source }), duo: () => duo, versus: () => versus };
