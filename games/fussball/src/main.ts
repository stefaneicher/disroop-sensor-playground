/** Flutlicht-Kick: match, replay, season, camera and controls (keyboard, touch, gamepad, phone or Thingy). */
import * as THREE from 'three';
import { MotionController } from '../../../input/controller.ts';
import { MotionLink } from '../../../input/link.ts';
import type { MotionFrame } from '../../../input/motion.ts';
import { phoneMenu } from '../../../input/phoneui.ts';
import { TOUCH } from '../../../input/touch.ts';
import { Versus } from '../../../input/versus.ts';
import { showFps } from '../../tennis/src/fps.ts';
import { newSeason, next, played, restore, table, type Season } from './core/league.ts';
import { Act, LEVELS, Match, type Level, type MatchEvent, type Seat, type Team } from './core/match.ts';
import { Mirror, pack, packEvent, readEvent } from './core/mirror.ts';
import { BR, HL, HW } from './core/pitch.ts';
import { club, CLUBS, type Club } from './core/teams.ts';
import { tilt } from './core/tilt.ts';
import { Figure, type Look } from './figure.ts';
import { Sound } from './sound.ts';
import { footballMesh, Stadium } from './stadium.ts';

type Mode = 'menu' | 'play' | 'end';
const params = new URLSearchParams(location.search);
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const stage = $('stage');
const demo = params.has('demo');
const clamp = THREE.MathUtils.clamp;

const store = {
  get(key: string): unknown {
    try {
      return JSON.parse(localStorage.getItem(`kick.${key}`) ?? 'null');
    } catch {
      return null;
    }
  },
  set(key: string, v: unknown): void {
    try {
      localStorage.setItem(`kick.${key}`, JSON.stringify(v));
    } catch { /* private mode */ }
  },
};
const rivals = CLUBS.slice(1);
let rival = rivals.find((c) => c.id === store.get('rival')) ?? rivals[0]!;
const saved = store.get('level');
let level: Level = typeof saved === 'string' && Object.hasOwn(LEVELS, saved) ? (saved as Level) : 'junior';
let season: Season = restore(store.get('season')) ?? newSeason(Math.floor(Math.random() * 1e9));
let inSeason = false;

// ---- picture ----------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 1.5, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('preserve') });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
stage.prepend(renderer.domElement);
const camera = new THREE.PerspectiveCamera(27, 16 / 9, 0.5, 900);
const maxScale = Number(params.get('q')) || Math.min(window.devicePixelRatio || 1, 1.5);
let scale = maxScale;
let frameAvg = 1 / 60;
let judge = 3;
function resize(): void {
  renderer.setPixelRatio(scale);
  renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  camera.aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);
resize();
/** Coarser picture on slow computers, finer again when there is room. */
function adapt(real: number): void {
  if (params.has('q') || document.hidden) return;
  frameAvg += (real - frameAvg) * 0.05;
  if ((judge -= real) > 0) return;
  judge = 1.5;
  const want = frameAvg > 1 / 45 ? Math.max(Math.min(maxScale, 0.6), scale - 0.1) : frameAvg < 1 / 56 ? Math.min(maxScale, scale + 0.1) : scale;
  if (Math.abs(want - scale) < 0.01) return;
  scale = want;
  resize();
}

const sound = new Sound();
const ballMesh = footballMesh();
const marker = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xa3e635, transparent: true, opacity: 0.9, depthWrite: false }));
marker.position.y = 0.02;
let stadium!: Stadium;
let figures: Figure[] = [];
let built = '';

function build(clubs: [Club, Club]): void {
  if (built === clubs[1].id) return;
  built = clubs[1].id;
  for (const f of figures) f.dispose();
  stadium = new Stadium(clubs[0].shirt, clubs[1].shirt);
  figures = [];
  for (const c of clubs) for (const p of c.squad) {
    const keeper = p.role === 'G';
    figures.push(new Figure({
      ...p, shirt: keeper ? c.keeper : c.shirt, trim: keeper ? '#111827' : c.trim, shorts: keeper ? '#111827' : c.shorts, socks: keeper ? c.keeper : c.socks, number: keeper ? '#111827' : c.number,
      shoes: [0x111827, 0xf97316, 0xe5e7eb, 0x22d3ee, 0xfacc15, 0xec4899, 0x111827][(p.num * 3) % 7]!, keeper, stripes: !keeper && c.stripes, height: 0.97 + ((p.num * 7) % 9) * 0.009,
    }));
  }
  figures.push(new Figure({ shirt: '#0f172a', trim: '#e2e8f0', shorts: '#0f172a', socks: '#0f172a', number: '#ffffff', num: 0, name: '', skin: 0xe0b48a, hair: 0x374151, cut: 1, shoes: 0x111827 }));
  for (const f of figures) stadium.scene.add(f.root);
  stadium.scene.add(ballMesh, marker);
}

// ---- match -------------------------------------------------------------------------

let mode: Mode = 'menu';
let match!: Match;
/** Our team: 1 only for the guest of a match on two devices. */
let me: Team = 0;
let versus: Versus | null = null;
let mirror: Mirror | null = null; // at the guest
const mine = (): Seat | null => match.seats[me];
/** The buttons: the guest's go to the host, which computes the match. */
const press = {
  pass(): void { mirror ? versus!.tell({ type: 'do', what: 'pass' }) : match.pressPass(me); },
  shot(): void { mirror ? versus!.tell({ type: 'do', what: 'shot' }) : match.pressShot(me); },
  release(power: number | null = null): void { mirror ? versus!.tell({ type: 'do', what: 'release', power }) : match.releaseShot(power, me); },
  cancel(): void { mirror ? versus!.tell({ type: 'do', what: 'cancel' }) : (match.charge = null); },
};
let joy = 0;
let tension = 0;
let time = 0;

function newMatch(playing: boolean, clubs: [Club, Club], final = false, two = false): void {
  me = 0;
  mirror = null;
  build(clubs);
  match = new Match({ clubs, seed: Math.floor(Math.random() * 1e9), level: two ? 'profi' : playing ? level : null, versus: two, final, half: Number(params.get('half')) || 150 });
  recorded = 0;
  replay = null;
  $('replay').hidden = true;
  document.body.classList.remove('replay');
  joy = 0;
  cut = true;
  $('h-home').textContent = clubs[0].short;
  $('h-away').textContent = clubs[1].short;
}
function setMode(m: Mode): void {
  mode = m;
  $('menu').hidden = m !== 'menu' || demo;
  $('season').hidden = true;
  $('end').hidden = m !== 'end';
  document.body.classList.toggle('menu', m !== 'play');
  const touch = m === 'play' && TOUCH && link.source !== 'phone' && link.source !== 'ble';
  $('touch').hidden = !touch;
  document.body.classList.toggle('touching', touch);
  $('msg').textContent = '';
}
function toMenu(): void {
  newMatch(false, [CLUBS[0]!, rival]);
  setMode('menu');
  showMenu();
}
function start(opponent: Club, league: boolean, final = false): void {
  sound.unlock();
  inSeason = league;
  newMatch(true, [CLUBS[0]!, opponent], final);
  setMode('play');
  banner(final ? 'Cupfinal' : `${CLUBS[0]!.name}`, `gegen ${opponent.name}`, 2600);
  joy = 0.6;
}

let bannerAt = 0;
function banner(big: string, small: string, ms: number): void {
  const b = $('banner');
  b.children[0]!.textContent = big;
  b.children[1]!.textContent = small;
  b.classList.add('on');
  bannerAt = performance.now() + ms;
}
let msgAt = 0;
function say(text: string, ms = 1600): void {
  if (mode !== 'play') return;
  $('msg').textContent = text;
  msgAt = performance.now() + ms;
}

const RESTARTS = { kickoff: 'Anstoss', throw: 'Einwurf', corner: 'Eckball', goalkick: 'Abstoss', free: 'Freistoss', penalty: 'Elfmeter' };
function onEvent(e: MatchEvent): void {
  if (versus?.playing && !mirror) outbox.push(packEvent(e));
  const loud = mode === 'play';
  if (e.type === 'net') stadium.bulge(e.x, e.y, e.z, e.speed);
  if (e.type === 'goal') {
    joy = e.team === me ? 1 : 0.35;
    goalFrame = recorded;
    if (loud) banner(e.team === me ? 'TOOOR!' : 'Tor', e.who ? `${e.minute}' ${e.who.info.name}` : `${e.minute}' Eigentor`, 2800);
    link.beep(e.team === me ? 'point' : 'miss');
  }
  if (!loud) return;
  switch (e.type) {
    case 'kick':
      sound.kick(e.speed);
      if (e.who === mine()?.ctrl) link.beep('hit');
      if (e.shot) tension = 1;
      break;
    case 'bounce': sound.bounce(e.speed); break;
    case 'post':
      sound.post();
      say('Aluminium!');
      joy = Math.max(joy, 0.45);
      break;
    case 'net': sound.net(); break;
    case 'tackle': sound.tackle(); break;
    case 'whistle': sound.whistle(e.n); break;
    case 'save':
      say(e.held ? `${e.who.info.name} hält` : `Parade von ${e.who.info.name}`);
      joy = Math.max(joy, 0.4);
      break;
    case 'miss': joy = Math.max(joy, 0.3); break;
    case 'foul':
      say(e.penalty ? 'Foul im Strafraum: Elfmeter' : `Foul von ${e.who.info.name}`, 2200);
      break;
    case 'restart':
      if (e.kind !== 'free' && e.kind !== 'penalty' && e.kind !== 'kickoff') say(`${RESTARTS[e.kind]} ${match.clubs[e.team].name}`);
      break;
    case 'half': banner('Halbzeit', `${match.score[0]} : ${match.score[1]}`, 3000); break;
    case 'end': finish(); break;
  }
}

function finish(): void {
  const [a, b] = match.score;
  if (versus?.playing) {
    const [own, their] = me ? [b, a] : [a, b];
    if (own > their) joy = 1;
    setTimeout(() => versus?.done(own > their ? 'Sieg!' : own === their ? 'Unentschieden' : 'Verloren', `${match.clubs[0].short} ${a} : ${b} ${match.clubs[1].short}.`), 2600);
    return;
  }
  if (a > b) joy = 1;
  const final = inSeason && next(season).kind === 'final';
  if (inSeason) {
    season = played(season, a, b);
    store.set('season', season);
  }
  $('e-title').textContent = final ? (a > b ? 'Cupsieger!' : 'Final verloren') : a > b ? 'Sieg!' : a === b ? 'Unentschieden' : 'Verloren';
  $('e-score').textContent = `${match.clubs[0].short} ${a} : ${b} ${match.clubs[1].short}`;
  $('e-goals').textContent = match.scorers.map((s) => `${s.minute}' ${s.name} (${match.clubs[s.team].short})`).join(' · ');
  const [p, q] = match.stats;
  const share = Math.round((100 * p.ball) / Math.max(1, p.ball + q.ball));
  const rows: [string | number, string, string | number][] = [[`${share} %`, 'Ballbesitz', `${100 - share} %`], [p.shots, 'Schüsse', q.shots], [p.onTarget, 'davon aufs Tor', q.onTarget], [p.corners, 'Eckbälle', q.corners], [p.fouls, 'Fouls', q.fouls]];
  $('e-stats').replaceChildren(...rows.map(row));
  $('e-again').textContent = inSeason ? 'Zur Tabelle' : 'Nochmals';
  setTimeout(() => { if (mode === 'play' && match.phase === 'end') setMode('end'); }, 2600);
}
function row(cells: readonly (string | number)[]): HTMLTableRowElement {
  const tr = document.createElement('tr');
  for (const c of cells) tr.insertCell().textContent = String(c);
  return tr;
}

// ---- menus ---------------------------------------------------------------------------

function showMenu(): void {
  $('m-opp-v').textContent = rival.name;
  $('m-level-v').textContent = { junior: 'Junior', profi: 'Profi', legende: 'Legende' }[level];
}
function showSeason(): void {
  $('menu').hidden = true;
  $('end').hidden = true;
  $('season').hidden = false;
  const n = next(season);
  $('s-next').textContent = n.kind === 'day' ? `Spieltag ${n.day} von 6: ${club(n.opponent).name}` : n.kind === 'final' ? `Cupfinal gegen ${club(n.opponent).name}` : n.kind === 'out' ? 'Der Final findet ohne den FC Bergsee statt. Nächste Saison!' : season.final![0] > season.final![1] ? 'Cupsieger! Glückwunsch.' : 'Final verloren. Nächste Saison!';
  $('s-play').hidden = n.kind !== 'day' && n.kind !== 'final';
  $('s-table').replaceChildren(...table(season).map((r, i) => {
    const tr = row([i + 1, club(r.id).name, r.played, `${r.goals}:${r.against}`, r.points]);
    tr.classList.toggle('us', r.id === CLUBS[0]!.id);
    return tr;
  }));
}
const click = (id: string, f: () => void): void => {
  $(id).addEventListener('click', () => {
    $(id).blur();
    f();
  });
};
click('m-start', () => start(rival, false));
click('m-season', showSeason);
click('m-opp', () => {
  rival = rivals[(rivals.indexOf(rival) + 1) % rivals.length]!;
  store.set('rival', rival.id);
  toMenu();
});
click('m-level', () => {
  const all = Object.keys(LEVELS) as Level[];
  level = all[(all.indexOf(level) + 1) % all.length]!;
  store.set('level', level);
  showMenu();
});
click('s-play', () => {
  const n = next(season);
  if (n.kind === 'day' || n.kind === 'final') start(club(n.opponent), true, n.kind === 'final');
});
click('s-new', () => {
  season = newSeason(Math.floor(Math.random() * 1e9));
  store.set('season', season);
  showSeason();
});
click('s-back', toMenu);
click('e-menu', toMenu);
click('e-again', () => {
  if (!inSeason) return start(match.clubs[1], false);
  toMenu();
  showSeason();
});

// ---- controls ------------------------------------------------------------------------

const keys = new Set<string>();
const RUN: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const live = (): boolean => mode === 'play' && !replay && !(versus?.pair && (!versus.playing || versus.away));
function skipReplay(): boolean {
  if (!replay) return false;
  if (mirror) {
    versus!.tell({ type: 'do', what: 'skip' });
    return true;
  }
  endReplay();
  return true;
}
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest?.('input')) return;
  sound.unlock();
  if (mode === 'play' && (e.key.startsWith('Arrow') || e.key === ' ')) e.preventDefault();
  if (e.repeat) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  keys.add(k);
  if (versus?.pair) { // the lobby has buttons, a running match is not left by accident
    if (!versus.playing || k === 'Escape') return;
  }
  if (k === 'Escape') {
    if (mode === 'play' || !$('season').hidden || mode === 'end') toMenu();
  } else if (k === 'm') sound.muted = !sound.muted;
  else if (mode === 'play' && (k === ' ' || k === 'Enter' || k === 's') && skipReplay()) keys.delete(k);
  else if (live() && k === ' ') press.pass();
  else if (live() && (k === 's' || k === 'Enter')) press.shot();
});
window.addEventListener('keyup', (e) => {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (keys.delete(k) && (k === 's' || k === 'Enter') && live()) press.release();
});
window.addEventListener('blur', () => keys.clear());

// touch: stick anywhere on the left, two buttons on the right
const stick = { x: 0, z: 0, id: -1 };
const joyBox = $('joy');
const knob = joyBox.firstElementChild as HTMLElement;
const moveStick = (e: PointerEvent): void => {
  const r = knob.getBoundingClientRect();
  let [x, z] = [(e.clientX - r.left - r.width / 2) / 45, (e.clientY - r.top - r.height / 2) / 45];
  const l = Math.hypot(x, z);
  if (l > 1) [x, z] = [x / l, z / l];
  Object.assign(stick, { x, z });
  knob.style.setProperty('--x', `${50 + x * 36}%`);
  knob.style.setProperty('--y', `${50 + z * 36}%`);
};
joyBox.addEventListener('pointerdown', (e) => {
  sound.unlock();
  if (skipReplay()) return;
  stick.id = e.pointerId;
  joyBox.setPointerCapture(e.pointerId);
  moveStick(e);
});
joyBox.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) moveStick(e); });
for (const t of ['pointerup', 'pointercancel'] as const) joyBox.addEventListener(t, (e) => {
  if (e.pointerId !== stick.id) return;
  Object.assign(stick, { x: 0, z: 0, id: -1 });
  knob.style.setProperty('--x', '50%');
  knob.style.setProperty('--y', '50%');
});
$('t-pass').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!skipReplay() && live()) press.pass();
});
$('t-shot').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!skipReplay() && live()) press.shot();
});
for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) $('t-shot').addEventListener(t, () => press.release());

// phone or Thingy: tilt = run, tap = pass, hold and let go or swing = shot
const ctrl = new MotionController();
let down = false;
let downAt = 0;
const link = new MotionLink(onFrame);
function onFrame(f: MotionFrame): void {
  const first = !ctrl.latest;
  const out = ctrl.feed(f);
  if (first) ctrl.calibrate();
  const phone = link.source === 'phone';
  if (f.button && !down) {
    down = true;
    downAt = f.t;
    if (live()) press.shot();
  } else if (!f.button && down) {
    down = false;
    // the button of the Thingy does both; the phone tells a tap by itself
    if (!phone && f.t - downAt < 220) {
      press.cancel();
      tap();
    } else if (live()) press.release();
  }
  if (live()) for (const s of out.swings) if (match.modeOf(me) === 'attack') press.release(clamp((s.speedKmh - 40) / 90, 0.3, 1));
}
function tap(): void {
  sound.unlock();
  if (mode === 'menu') versus?.pair || start(rival, false);
  else if (mode === 'end') $('e-again').click();
  else if (versus?.pair && !versus.playing) return;
  else if (!skipReplay()) press.pass();
}
link.start();

let padDown = [false, false];
function controls(): void {
  const i = mine()?.input;
  if (!i) return;
  if (!live()) return void Object.assign(i, { x: 0, z: 0, sprint: false });
  let [x, z, sprint] = [0, 0, keys.has('Shift')];
  for (const [k, v] of Object.entries(RUN)) if (keys.has(k)) [x, z] = [x + v[0], z + v[1]];
  if (stick.id >= 0) [x, z, sprint] = [stick.x, stick.z, Math.hypot(stick.x, stick.z) > 0.94];
  if (ctrl.latest && link.open && link.source && link.source !== 'sim' && !x && !z) {
    const t = tilt(ctrl.calibration.relative(ctrl.latest.q));
    [x, z, sprint] = [t.x, t.z, t.sprint];
  }
  const g = navigator.getGamepads?.().find((p) => p?.connected);
  if (g) {
    const [ax, az] = [g.axes[0] ?? 0, g.axes[1] ?? 0];
    if (Math.hypot(ax, az) > 0.2) [x, z] = [ax, az];
    sprint ||= !!g.buttons[7]?.pressed || !!g.buttons[5]?.pressed;
    const now = [!!g.buttons[0]?.pressed, !!g.buttons[1]?.pressed || !!g.buttons[2]?.pressed];
    if (now[0] && !padDown[0]) press.pass();
    if (now[1] && !padDown[1]) press.shot();
    if (!now[1] && padDown[1]) press.release();
    padDown = now;
  }
  Object.assign(i, { x, z, sprint });
}

// ---- recording and replay ----------------------------------------------------------------

const PEOPLE = 15;
const FIELDS = 12;
const FRAME = PEOPLE * FIELDS + 3;
const KEEP = 540;
const tape = new Float32Array(KEEP * FRAME);
let recorded = 0;
let goalFrame = 0;
let replay: { at: number; to: number; sg: number; z: number } | null = null;
const looks: Look[] = Array.from({ length: PEOPLE }, () => ({ x: 0, z: 0, vx: 0, vz: 0, face: 0, ph: 0, act: 0, t: 0, ax: 0, ay: 0, az: 0, side: 1 }));
const ballAt = new THREE.Vector3();

function record(): void {
  const o = (recorded++ % KEEP) * FRAME;
  match.players.forEach((p, i) => tape.set([p.x, p.z, p.vx, p.vz, p.face, p.ph, p.act, p.t, p.ax, p.ay, p.az, p.side], o + i * FIELDS));
  const r = match.ref;
  tape.set([r.x, r.z, r.vx, r.vz, r.face, r.ph, 0, 0, 0, 0, 0, 1], o + 14 * FIELDS);
  tape.set([match.ball.x, match.ball.y, match.ball.z], o + PEOPLE * FIELDS);
}
/** Reads the tape at a broken frame number: slow motion needs the pictures in between. */
function read(at: number): void {
  const n = Math.floor(at);
  const k = at - n;
  const a = (n % KEEP) * FRAME;
  const b = ((n + 1) % KEEP) * FRAME;
  const mix = (i: number): number => tape[a + i]! + (tape[b + i]! - tape[a + i]!) * k;
  looks.forEach((l, i) => {
    const o = i * FIELDS;
    const same = tape[a + o + 6] === tape[b + o + 6];
    l.x = mix(o);
    l.z = mix(o + 1);
    l.vx = mix(o + 2);
    l.vz = mix(o + 3);
    const [f0, f1] = [tape[a + o + 4]!, tape[b + o + 4]!];
    l.face = f0 + Math.atan2(Math.sin(f1 - f0), Math.cos(f1 - f0)) * k;
    l.ph = mix(o + 5);
    l.act = tape[a + o + 6] as Look['act'];
    l.t = same ? mix(o + 7) : tape[a + o + 7]!;
    for (const [j, key] of ['ax', 'ay', 'az', 'side'].entries()) l[key as 'ax'] = tape[a + o + 8 + j]!;
  });
  ballAt.set(mix(PEOPLE * FIELDS), mix(PEOPLE * FIELDS + 1), mix(PEOPLE * FIELDS + 2));
}
function startReplay(): void {
  versus?.tell({ type: 'replay', on: true });
  const to = Math.min(recorded - 2, goalFrame + 50);
  replay = { at: Math.max(0, recorded - KEEP + 2, goalFrame - 190), to, sg: Math.sign(match.ball.x) || 1, z: match.ball.z };
  $('replay').hidden = false;
  document.body.classList.add('replay');
  cut = true;
}
function endReplay(): void {
  replay = null;
  $('replay').hidden = true;
  document.body.classList.remove('replay');
  if (!mirror) match.kickoff();
  versus?.tell({ type: 'replay', on: false });
  cut = true;
}

// ---- camera ------------------------------------------------------------------------------

const eye = new THREE.Vector3(0, 20, 50);
const look = new THREE.Vector3();
const wantEye = new THREE.Vector3();
const wantLook = new THREE.Vector3();
let fov = 22;
let cut = true;

function moveCamera(dt: number): void {
  const upright = camera.aspect < 1;
  let speed = 2.6;
  let f = upright ? 34 : 22;
  if (replay) {
    // low behind the goal, a little to the side of the ball
    const first = replay.at < goalFrame - 75;
    wantEye.set(replay.sg * (HL + 3), first ? 3.4 : 2.3, replay.z > 0 ? -4.6 : 4.6);
    wantLook.copy(ballAt).setY(Math.max(0.8, ballAt.y));
    f = first ? 36 : 48;
    speed = 7;
  } else if (match.phase === 'goal' && match.scorer && match.t > 0.9) {
    const s = match.scorer;
    wantEye.set(s.x * 0.8, 3.2, s.z > 0 ? s.z - 9 : s.z + 10);
    wantLook.set(s.x, 1.2, s.z);
    f = 32;
    speed = 3;
  } else if (match.restart?.kind === 'penalty') {
    const d = match.restart.team ? -1 : 1;
    wantEye.set(d * (HL - 21), 3.4, 1.6);
    wantLook.set(d * HL, 0.9, 0);
    f = 30;
  } else {
    // television camera high on the stand: follows a little ahead of the ball
    const b = match.ball;
    const o = match.owner;
    const x = clamp(b.x + (o ? o.vx * 0.9 : b.vx * 0.25), -HL + 9, HL - 9);
    wantEye.set(x * 0.72, upright ? 25 : 17.5, HW + (upright ? 32 : 25));
    wantLook.set(x, 0, b.z * 0.55 - 1);
    f += clamp((HW - b.z) * 0.02, 0, 0.8);
  }
  const k = cut ? 1 : 1 - Math.exp(-dt * speed);
  eye.lerp(wantEye, k);
  look.lerp(wantLook, k);
  fov += (f - fov) * k;
  cut = false;
  camera.position.copy(eye);
  camera.lookAt(look);
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
}

// ---- drawing -------------------------------------------------------------------------------

const turn = new THREE.Vector3();
const lastBall = new THREE.Vector3();
const radar = ($('radar') as HTMLCanvasElement).getContext('2d')!;
function drawRadar(): void {
  const [W, H] = [204, 132];
  const X = (x: number): number => ((x + HL + 2) / (2 * HL + 4)) * W;
  const Z = (z: number): number => ((z + HW + 2) / (2 * HW + 4)) * H;
  radar.clearRect(0, 0, W, H);
  radar.fillStyle = 'rgba(12, 40, 20, .75)';
  radar.fillRect(0, 0, W, H);
  radar.strokeStyle = 'rgba(255, 255, 255, .45)';
  radar.strokeRect(X(-HL), Z(-HW), X(HL) - X(-HL), Z(HW) - Z(-HW));
  radar.beginPath();
  radar.moveTo(X(0), Z(-HW));
  radar.lineTo(X(0), Z(HW));
  radar.stroke();
  const dot = (x: number, z: number, r: number, colour: string): void => {
    radar.fillStyle = colour;
    radar.beginPath();
    radar.arc(X(x), Z(z), r, 0, 7);
    radar.fill();
  };
  for (const p of match.players) {
    if (p === mine()?.ctrl) dot(p.x, p.z, 6.5, '#ffffff');
    dot(p.x, p.z, 4, match.clubs[p.team].shirt);
  }
  dot(match.ball.x, match.ball.z, 2.6, '#ffffff');
}

let draw = (dt: number): void => {
  if (replay) read(replay.at);
  else {
    match.players.forEach((p, i) => Object.assign(looks[i]!, { x: p.x, z: p.z, vx: p.vx, vz: p.vz, face: p.face, ph: p.ph, act: p.act, t: p.t, ax: p.ax, ay: p.ay, az: p.az, side: p.side }));
    Object.assign(looks[14]!, match.ref, { act: Act.none });
    ballAt.set(match.ball.x, match.ball.y, match.ball.z);
  }
  looks.forEach((l, i) => figures[i]!.update(l, dt, time));
  // the ball rolls as far as it moves
  turn.copy(ballAt).sub(lastBall);
  const d = Math.hypot(turn.x, turn.z);
  if (d > 1e-4 && d < 2) ballMesh.rotateOnWorldAxis(new THREE.Vector3(turn.z / d, 0, -turn.x / d), d / BR);
  lastBall.copy(ballAt);
  ballMesh.position.copy(ballAt);
  const c = mine()?.ctrl;
  marker.visible = mode === 'play' && !replay && !!c && match.phase === 'play';
  if (c) marker.position.set(c.x, 0.02, c.z);
  moveCamera(dt);
  // the camera is far away: the shadow map covers what it looks at
  stadium.update(dt, joy, { x: look.x * 0.98, z: clamp(look.z, -8, 8) });
  renderer.render(stadium.scene, camera);
}

let hudAt = 0;
function hud(now: number): void {
  if (bannerAt && now > bannerAt) {
    $('banner').classList.remove('on');
    bannerAt = 0;
  }
  if (msgAt && now > msgAt) {
    $('msg').textContent = '';
    msgAt = 0;
  }
  const charge = mine()?.charge ?? null;
  $('power').hidden = charge === null || mode !== 'play';
  if (charge !== null) ($('power').firstElementChild as HTMLElement).style.width = `${charge * 100}%`;
  if (now - hudAt < 120) return;
  hudAt = now;
  $('h-score').textContent = `${match.score[0]} : ${match.score[1]}`;
  $('h-clock').textContent = `${match.minute()}'`;
  $('h-half').textContent = match.half === 3 ? 'Verlängerung' : `${match.half}. Halbzeit`;
  const src = link.source;
  $('badge').textContent = mode === 'menu' ? 'DEMO' : src === 'phone' ? 'HANDY' : src === 'ble' ? 'THINGY' : TOUCH ? 'TOUCH' : 'TASTATUR';
  $('badge').className = `badge ${src === 'phone' || src === 'ble' ? 'live' : ''}`;
  if (mode !== 'play') return;
  drawRadar();
  const c = mine()?.ctrl;
  $('me-name').textContent = c?.info.name ?? '';
  $('me-num').textContent = c ? String(c.info.num) : '';
  $('me-stamina').style.width = `${(c?.stamina ?? 1) * 100}%`;
  const attack = match.modeOf(me) === 'attack';
  $('t-pass').textContent = attack ? 'Pass' : 'Tackling';
  $('t-shot').textContent = attack ? 'Schuss' : 'Wechsel';
}

function step(dt: number): void {
  time += dt;
  if (replay) {
    replay.at += dt * 60 * (replay.at > goalFrame - 75 ? 0.35 : 0.75);
    if (replay.at >= replay.to) {
      if (mirror) replay.at = replay.to; // the host goes on
      else endReplay();
    }
    return;
  }
  if (mirror) {
    mirror.step(dt);
    record();
  } else {
    for (const e of match.step(dt)) onEvent(e);
    record();
  }
  if (match.phase === 'goal' && !mirror) {
    if (match.t > 4.2) {
      if (mode === 'play') startReplay();
      else {
        match.kickoff();
        cut = true;
      }
    }
  } else if (match.phase === 'end' && mode === 'menu' && match.t > 3) newMatch(false, [CLUBS[0]!, rival]);
  const near = Math.max(0, 1 - (HL - Math.abs(match.ball.x)) / 20);
  tension = Math.max(near * 0.7, tension - dt * 0.6);
  if (match.phase === 'play') joy = Math.max(0, joy - dt * 0.35);
}

// ---- two devices, one match ----------------------------------------------------------------

let outbox: Record<string, unknown>[] = []; // for the guest
let sentAt = 0;

function shared(now: number): void {
  const v = versus;
  if (!v) return;
  v.tick(now);
  if (!v.playing) return;
  v.events(outbox.splice(0));
  if (now - sentAt < 33) return;
  sentAt = now;
  const i = mine()!.input;
  v.send(mirror ? `${i.x.toFixed(2)},${i.z.toFixed(2)},${i.sprint ? 1 : 0}` : pack(match));
}
if (!demo) versus = new Versus(new URL('../', document.baseURI), $('m-season'), {
  page: '../fussball/',
  title: 'Fussball zu zweit',
  invite: 'Spiel gegen mich Fussball:',
  choice: () => ({ rival: rival.id }),
  start: ({ other }, host, choice) => {
    sound.unlock();
    inSeason = false;
    const guest = rivals.find((c) => c.id === choice.rival) ?? rivals[0]!;
    newMatch(true, [CLUBS[0]!, guest], false, true);
    outbox = [];
    if (!host) {
      me = 1;
      mirror = new Mirror(match);
    }
    setMode('play');
    banner(match.clubs[me].name, `Du spielst nach ${host ? 'rechts' : 'links'}, gegen ${other}`, 3200);
    joy = 0.6;
  },
  frame: (text) => {
    if (mirror) return mirror.take(text, versus!.latency);
    const [x, z, sprint] = text.split(',').map(Number);
    const l = Math.hypot(x!, z!);
    if (Number.isFinite(l)) Object.assign(match.seats[1]!.input, { x: x! / Math.max(1, l), z: z! / Math.max(1, l), sprint: sprint === 1 });
  },
  message: (m) => {
    if (mirror) {
      if (m.type === 'events' && Array.isArray(m.list)) {
        for (const v of m.list.slice(0, 30)) {
          const e = readEvent(match, v);
          if (e) onEvent(e);
        }
      } else if (m.type === 'replay') {
        if (m.on === true && !replay && recorded > 60) startReplay();
        else if (m.on !== true && replay) endReplay();
      }
      return;
    }
    if (m.type !== 'do') return;
    if (m.what === 'skip') return void (replay && endReplay());
    if (replay) return;
    if (m.what === 'pass') match.pressPass(1);
    else if (m.what === 'shot') match.pressShot(1);
    else if (m.what === 'release') match.releaseShot(typeof m.power === 'number' && Number.isFinite(m.power) ? clamp(m.power, 0, 1) : null, 1);
    else if (m.what === 'cancel') match.seats[1]!.charge = null;
  },
});

let last = performance.now();
let acc = 0;
function frame(now: number): void {
  const real = clamp((now - last) / 1000, 0, 0.1);
  last = now;
  adapt(real);
  controls();
  // fixed steps: the match is the same on every computer
  acc += real;
  const wait = !!versus?.playing && versus.away;
  while (acc >= 1 / 60 - 1e-4) {
    acc -= 1 / 60;
    if (!wait) step(1 / 60);
  }
  shared(now);
  sound.crowd(tension, joy, real, mode === 'play');
  draw(real);
  hud(now);
  requestAnimationFrame(frame);
}

showFps(() => `${Math.round(scale * 100)} %`);
toMenu();
if (demo) document.body.classList.add('demo');
else void phoneMenu(new URL('../', document.baseURI), link, 'kick', {
  calibrate: (f) => {
    ctrl.feed(f);
    ctrl.calibrate();
    if (mode === 'menu' && !versus?.pair) start(rival, false);
  },
  tap,
}, 'Kippen = laufen, tippen = Pass, halten und loslassen = Schuss.');
requestAnimationFrame(frame);

declare global {
  interface Window {
    fussball?: unknown;
  }
}
window.fussball = {
  mode: () => mode,
  match: () => match,
  replay: () => replay,
  /** Test hooks: run ahead, look at one player from close by. */
  skip: (s: number) => { for (let i = 0; i < s * 60; i++) step(1 / 60); cut = true; },
  start: () => start(rival, false),
  versus: () => versus,
  me: () => me,
  studio: (acts: Partial<Look>[], from: [number, number, number], at: [number, number, number], zoom = 30) => {
    // still picture of posed figures, for looking at the anatomy
    draw = () => {
      looks.forEach((l, i) => {
        const p = acts[i];
        figures[i]!.root.visible = !!p;
        if (!p) return;
        Object.assign(l, { x: 0, z: 0, vx: 0, vz: 0, face: 0, ph: 0, act: 0, t: 0, ax: 0, ay: BR, az: 0, side: 1 }, p);
        figures[i]!.update(l, 0, 0);
      });
      ballMesh.position.set(acts[0]?.ax ?? 0, acts[0]?.ay ?? BR, acts[0]?.az ?? 0);
      marker.visible = false;
      camera.position.set(...from);
      camera.lookAt(...at);
      camera.fov = zoom;
      camera.updateProjectionMatrix();
      stadium.update(0, 0, { x: at[0], z: at[2] });
      renderer.render(stadium.scene, camera);
    };
  },
  stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, fps: Math.round(1 / frameAvg), scale }),
} satisfies Record<string, unknown>;

