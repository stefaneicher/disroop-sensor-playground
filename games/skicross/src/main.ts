/** Skicross on the big screen: up to 20 phones join with a QR code, computer racers fill the field. Runs unattended at a stand. */
import * as THREE from 'three';
import { cleanName, Crowd } from '../../../input/crowd.ts';
import { qrSvg } from '../../../input/qr.ts';
import { loadRelay, type RelayConfig } from '../../../input/room.ts';
import { TOUCH } from '../../../input/touch.ts';
import { loadAssets } from '../../ski/src/assets.ts';
import { SkiSfx } from '../../ski/src/sfx.ts';
import { SkierModel } from '../../ski/src/skier.ts';
import { Spray } from '../../ski/src/spray.ts';
import { Stick, stickKeys, stickUi } from '../../ski/src/stick.ts';
import { Track } from '../../ski/src/track.ts';
import { SkiTracks } from '../../ski/src/tracks.ts';
import { SUN, World } from '../../ski/src/world.ts';
import { skyLight } from '../../tennis/src/gfx/sky.ts';
import { showFps } from '../../tennis/src/fps.ts';
import { SKICROSS } from './course.ts';
import { Duel, type Go } from './duel.ts';
import { PACK, Race, type Rider } from './race.ts';
import { addPoints, dayRanking, pointsFor } from './ranking.ts';
import { BOT, LOCAL, pack, RIVAL, swap, waiting } from './wire.ts';

type Mode = 'lobby' | 'count' | 'race' | 'result';
interface Player {
  id: number;
  name: string;
  on: boolean;
  ready: boolean;
}

const MAX = 20;
const FIELD = 8; // computer racers fill up to this many
const WAIT_S = 20; // after the first "ready"
const LATE_S = 15; // for the others once the winner is in the finish
const RESULT_S = 14;
const BOT_NAMES = ['Flocke', 'Pulver', 'Kante', 'Gämse', 'Firn', 'Lawine', 'Murmel', 'Zapfen', 'Juchzer', 'Schuss', 'Tanne', 'Föhn'];
const COLOURS = ['#2563eb', '#dc2626', '#f59e0b', '#16a34a', '#9333ea', '#0891b2', '#db2777', '#65a30d', '#ea580c', '#475569', '#7c3aed', '#0d9488', '#be123c', '#ca8a04', '#1d4ed8', '#15803d', '#c026d3', '#0369a1', '#b45309', '#4d7c0f'];

const params = new URLSearchParams(location.search);
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const stage = $('stage');
const demo = params.has('demo'); // only the computer race, for the start page
const colourOf = (id: number): string => (id >= BOT ? '#94a3b8' : id === LOCAL ? '#a3e635' : id === RIVAL ? '#f97316' : COLOURS[(id - 1) % COLOURS.length]!);

// ---- picture ---------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ antialias: window.devicePixelRatio < 1.5, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('preserve') });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
stage.prepend(renderer.domElement);
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, 9000);
const maxScale = Number(params.get('q')) || Math.min(window.devicePixelRatio || 1, 1.5);
let scale = maxScale;
let frameAvg = 1 / 60;
let judge = 3; // seconds until the next look at the frame rate

function resize(): void {
  renderer.setPixelRatio(scale);
  renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  camera.aspect = stage.clientWidth / Math.max(1, stage.clientHeight);
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);
resize();

/** Coarser picture below ~42 FPS, finer again above ~55; looks every second and a half. */
function adaptQuality(real: number): void {
  if (params.has('q') || document.hidden) return;
  frameAvg += (real - frameAvg) * 0.05;
  if ((judge -= real) > 0) return;
  judge = 1.5;
  const next = frameAvg > 1 / 42 ? Math.max(Math.min(maxScale, 0.6), scale - 0.1) : frameAvg < 1 / 55 ? Math.min(maxScale, scale + 0.1) : scale;
  if (Math.abs(next - scale) < 0.01) return;
  scale = next;
  resize();
}

const track = new Track(SKICROSS);
const assets = await loadAssets(renderer.capabilities.getMaxAnisotropy());
const world = new World(track, assets, skyLight(renderer, SUN.clone().normalize(), assets.sky, 0xdfe8f2));
const spray = new Spray(2600);
world.scene.add(spray.points);
const sfx = new SkiSfx();

interface Figure {
  model: SkierModel;
  tracks: SkiTracks;
  tag: HTMLElement;
  pitch: number;
  tuck: number;
  /** Skis across while braking, 0..1, and to which side. */
  brake: number;
  side: number;
}
const figures = new Map<number, Figure>();

function figure(r: Rider): Figure {
  let f = figures.get(r.id);
  if (!f) {
    const colour = colourOf(r.id);
    const tag = document.createElement('div');
    tag.className = 'tag';
    tag.style.background = colour;
    $('tags').append(tag);
    f = { model: new SkierModel(r.id >= BOT ? r.id - BOT + 1 : r.id === LOCAL ? 1 : r.id, colour, r.id >= BOT ? '#e2e8f0' : colour).compact(), tracks: new SkiTracks(), tag, pitch: 0, tuck: 0, brake: 0, side: 1 };
    f.model.root.rotation.order = 'YXZ';
    figures.set(r.id, f);
    world.scene.add(f.model.root, f.tracks.mesh);
  }
  f.tag.textContent = r.name;
  return f;
}

// ---- players ---------------------------------------------------------------------

const players = new Map<number, Player>();
let crowd: Crowd | null = null;
let race = new Race(track);
let mode: Mode = 'lobby';
let clock = 0; // counts down in lobby (once somebody is ready), count and result; in the race after the winner
let counted = 0;
let time = 0;

const phones = (): Player[] => [...players.values()].filter((p) => p.id !== LOCAL);
const present = (): Player[] => [...players.values()].filter((p) => p.on);

/** Tells a phone what to show; nothing happens for the player at the computer. */
function you(id: number, big: string, text = ''): void {
  if (id < LOCAL) crowd?.tell(id, { type: 'you', big, text, colour: colourOf(id) });
}

function join(id: number, name: string): void {
  const old = players.get(id);
  const p: Player = { id, name: name || old?.name || (id === LOCAL ? 'Du' : `Handy ${id}`), on: true, ready: old?.ready ?? false };
  players.set(id, p);
  const r = race.riders.find((x) => x.id === id);
  if (r) r.name = p.name;
  if (mode === 'race' && r) you(id, `Hallo ${p.name}`, 'Weiter geht’s');
  else you(id, 'Bereit? Tippen!', mode === 'race' || mode === 'count' ? 'Du bist im nächsten Rennen dabei' : `${p.name}: Farbe wie der Rand`);
  showPlayers();
}

function leave(id: number): void {
  const p = players.get(id);
  if (!p) return;
  p.on = p.ready = false;
  const r = race.riders.find((x) => x.id === id);
  if (r && mode !== 'lobby') r.bot = true; // the computer brings the abandoned racer home
  else players.delete(id);
  showPlayers();
}

function ready(id: number): void {
  const p = players.get(id);
  if (!p?.on || mode === 'count') return;
  if (id === RIVAL) p.ready = true;
  if (mode === 'race') {
    if (id === RIVAL) return;
    const r = race.riders.find((x) => x.id === id);
    if (r && !r.place) r.input.jump = true;
    else p.ready = true;
    return;
  }
  p.ready = true;
  if (duel) {
    if (id === LOCAL) greet();
    if (duel.host && mode === 'lobby' && present().length === 2 && present().every((x) => x.ready)) startCount();
    showPlayers();
    return;
  }
  you(id, 'Bereit!', mode === 'result' ? 'Gleich geht es weiter' : 'Es geht los, sobald alle da sind');
  if (mode === 'lobby') {
    if (clock <= 0) clock = WAIT_S;
    if (present().every((x) => x.ready)) clock = Math.min(clock, 3);
  }
  showPlayers();
}

function steerPhone(id: number, steer: number, tuck: number): void {
  const r = race.riders.find((x) => x.id === id);
  if (!r || (mode !== 'race' && mode !== 'count')) return;
  r.bot = false;
  r.input.steer = steer;
  r.input.tuck = tuck;
}

function showPlayers(): void {
  const list = present();
  $('l-count').textContent = list.length ? `${list.length} von ${MAX} dabei` : 'Noch niemand da';
  $('l-list').replaceChildren(...list.map((p) => {
    const li = document.createElement('li');
    li.className = p.ready ? 'ready' : '';
    const dot = document.createElement('i');
    dot.style.background = colourOf(p.id);
    const name = document.createElement('b');
    name.textContent = p.name;
    li.append(dot, name);
    // for the host: one click replaces a name that does not belong on a big screen
    li.title = 'Klick: Namen ersetzen';
    li.onclick = () => {
      p.name = p.id === LOCAL ? 'Du' : `Handy ${p.id}`;
      showPlayers();
    };
    return li;
  }));
  ($('l-start') as HTMLButtonElement).disabled = list.length === 0;
  $('l-local').hidden = players.has(LOCAL);
  if (duel) showDuel();
}

// ---- the evening ------------------------------------------------------------------

function field(demo: boolean): Race {
  const next = new Race(track);
  const list = demo ? [] : present();
  // everybody somewhere else in the row each time
  const order = [...list].sort(() => Math.random() - 0.5);
  for (const p of order) next.add(p.id, p.name);
  for (let i = 0; next.riders.length < FIELD; i++) next.add(BOT + i, BOT_NAMES[(i + Math.floor(time)) % BOT_NAMES.length]!, true);
  if (list.length) next.riders.sort(() => Math.random() - 0.5);
  return lineUp(next);
}

function lineUp(next: Race): Race {
  next.line();
  for (const f of figures.values()) {
    f.model.root.visible = false;
    f.tracks.clear();
    f.tag.hidden = true;
  }
  for (const r of next.riders) figure(r).model.root.visible = true;
  world.resetCrowds();
  camS = 0;
  return next;
}

function setMode(m: Mode): void {
  mode = m;
  document.body.dataset.mode = m;
  $('menu').hidden = m !== 'lobby' || demo;
  $('result').hidden = m !== 'result';
  $('places').hidden = m !== 'race';
  $('count').textContent = '';
}

function toLobby(): void {
  setMode('lobby');
  clock = 0;
  for (const p of [...players.values()]) if (!p.on) players.delete(p.id);
  race = field(true);
  showPlayers();
  showDay();
  for (const p of players.values()) if (p.ready) ready(p.id);
}

function startCount(): void {
  if (!present().length) return;
  sfx.unlock();
  race = field(false);
  if (duel) {
    race.riders.forEach((r) => { if (r.id === RIVAL) r.remote = waiting(r); });
    duel.control({ type: 'go', n: ++heat, line: race.riders.map((r) => [r.id, r.id === LOCAL ? myName() : r.name]) });
  }
  countDown(3.6);
}

function countDown(seconds: number): void {
  for (const p of players.values()) {
    p.ready = false;
    if (p.on) you(p.id, 'Achtung …', 'Quer halten, gleich geht es los');
  }
  stick.reset();
  setMode('count');
  clock = seconds;
  counted = 4;
}

let shownPlace = new Map<number, number>();
let winnerAt = 0;

function finishRace(): void {
  // whoever is still on the way gets the place of the moment
  const order = race.order();
  if (duel?.host) duel.control({ type: 'result', n: heat, order: order.map((r) => [r.id, r.place ? r.state.t : 0]) });
  showResult(order);
}

function showResult(order: Rider[]): void {
  setMode('result');
  clock = RESULT_S;
  $('r-list').replaceChildren(...order.slice(0, 10).map((r, i) => row(i + 1, r.name, colourOf(r.id), r.place ? `${r.state.t.toFixed(2)} s` : 'unterwegs', r.id >= BOT)));
  for (const [i, r] of order.entries()) {
    if (r.id >= BOT) continue;
    const pts = pointsFor(i + 1);
    addPoints(r.name, pts);
    you(r.id, `${i + 1}. Platz`, `${pts} Punkte · tippen = nochmal`);
  }
  showDay();
  sfx.cheer(1.2);
}

function row(n: number, name: string, colour: string, right: string, quiet = false): HTMLElement {
  const li = document.createElement('li');
  if (quiet) li.className = 'quiet';
  const [num, dot, who, val] = [document.createElement('span'), document.createElement('i'), document.createElement('b'), document.createElement('span')];
  num.textContent = String(n);
  dot.style.background = colour;
  if (!colour) dot.style.visibility = 'hidden';
  who.textContent = name;
  val.textContent = right;
  val.className = 'val';
  li.append(num, dot, who, val);
  return li;
}

function showDay(): void {
  const top = dayRanking().slice(0, 5);
  for (const id of ['l-day', 'r-day']) $(id).replaceChildren(...top.map((d, i) => row(i + 1, d.name, '', `${d.points} P.`)));
  $('l-day-box').hidden = $('r-day-box').hidden = top.length === 0;
}

function showPlaces(): void {
  const order = race.order();
  $('places').replaceChildren(...order.slice(0, 8).map((r, i) => row(i + 1, r.name, colourOf(r.id), r.place ? '🏁' : i ? `+${Math.round(order[0]!.state.s - r.state.s)} m` : '', r.id >= BOT)));
  order.slice(0, 8).forEach((r, i) => $('places').children[i]!.classList.toggle('me', r === solo() || r.id === RIVAL));
  order.forEach((r, i) => {
    if (r.id >= LOCAL || shownPlace.get(r.id) === i + 1) return;
    shownPlace.set(r.id, i + 1);
    you(r.id, `${i + 1}.`, r.place ? 'Im Ziel!' : 'halten = Hocke, tippen = Sprung');
  });
}

// ---- player at the computer ----------------------------------------------------------

const keys = new Set<string>();
const stick = new Stick();
const drawStick = stickUi($('hud'), stick, () => { if (mode === 'race' && players.has(LOCAL)) ready(LOCAL); });
function localInput(dt: number): void {
  const r = race.riders.find((x) => x.id === LOCAL);
  if (!r) return;
  stick.update(stickKeys(keys), dt);
  r.bot = false;
  r.input.steer = stick.steer;
  r.input.tuck = stick.tuck;
  r.input.brake = stick.brake;
}

window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest?.('input')) return;
  sfx.unlock();
  if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
  if (e.repeat) return;
  keys.add(e.key);
  if (e.key === ' ' && mode === 'race' && players.has(LOCAL)) ready(LOCAL);
  else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
    if (mode === 'lobby') duel ? ready(LOCAL) : startCount();
    else if (mode === 'result') toLobby();
  } else if (e.key === 'Escape') toLobby();
  else if (e.key === 'm' || e.key === 'M') sfx.muted = !sfx.muted;
});
window.addEventListener('keyup', (e) => keys.delete(e.key));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('pointerdown', () => sfx.unlock());

let skipping = false;

// ---- simulation ------------------------------------------------------------------

function step(dt: number): void {
  time += dt;
  if (mode === 'lobby') {
    if (clock > 0 && (clock -= dt) <= 0) return startCount();
    if (race.done()) race = field(true);
  } else if (mode === 'count') {
    clock -= dt;
    localInput(dt);
    const n = Math.ceil(clock - 0.4);
    if (n !== counted && n >= 1 && n <= 3) {
      $('count').textContent = String((counted = n));
      sfx.beep(false);
    }
    if (clock > 0.4) return;
    setMode('race');
    $('count').textContent = 'LOS!';
    setTimeout(() => ($('count').textContent = ''), 900);
    sfx.beep(true);
    crowd?.tell(0, { type: 'buzz', ms: 200 });
    shownPlace = new Map();
    winnerAt = 0;
    goAt = performance.now();
  } else if (mode === 'result') {
    if ((clock -= dt) <= 0) return toLobby();
  } else localInput(dt);

  const loud = mode === 'race';
  for (const e of race.step(dt)) {
    if (e.type === 'finish') {
      // a phone that was put away for a moment does not win time
      if (duel && e.rider.id === LOCAL && !skipping) {
        e.rider.state.t = Math.max(e.rider.state.t, (performance.now() - goAt) / 1000);
        race.rank();
      }
      if (loud && !winnerAt) {
        winnerAt = race.t;
        sfx.cheer(1);
        world.cheerAll();
      }
      continue;
    }
    if (!loud || e.rider.bot) continue;
    if (e.type !== 'land' && !skipping) crowd?.tell(e.rider.id, { type: 'buzz', ms: e.type === 'bump' ? 40 : 180 });
    if (e.type === 'crash' || e.type === 'net') sfx.crash();
    else if (e.type === 'land') sfx.land(8);
  }
  // in a shared race the host decides, unless it is gone
  const theirs = duel && !duel.host && race.riders.some((r) => r.id === RIVAL && r.remote && r.remote.age < 3);
  if (loud && !theirs && (race.done(true) || (winnerAt && race.t - winnerAt > LATE_S))) finishRace();
}

// ---- drawing ---------------------------------------------------------------------

let camS = 0;
let camBack = 9;
const camAt = new THREE.Vector3();
const look = new THREE.Vector3();
const aim = new THREE.Vector3();
const screen = new THREE.Vector3();

/** The only person in the race: the camera stays with them. With several people on one screen it shows the whole pack. */
function solo(): Rider | null {
  if (mode !== 'race' && mode !== 'count') return null;
  if (duel) return race.riders.find((r) => r.id === LOCAL) ?? null;
  const people = race.riders.filter((r) => r.id < BOT);
  return people.length === 1 ? people[0]! : null;
}

let camYaw = 0;
let camUp = 3.1; // camera above the racer
let camSide = 0; // sideways, so it stays between the nets
/**
 * Behind one racer. Direction, height and side move softly, everything else is tied to the racer: whatever happens,
 * the own racer stays at the same place in the picture (window.skicross.see(), checked in dev/pad-smoke.js).
 */
function followCamera(r: Rider, dt: number): void {
  const k = r.state;
  const at = track.sampleAt(k.s);
  const p = track.point(k.s, k.d);
  const y = world.skiHeight(k.s, k.d, k.y + at.bank * k.d);
  const cut = camS === 0 || !Number.isFinite(camYaw + camUp + camSide);
  const soft = (rate: number): number => (cut ? 1 : 1 - Math.exp(-dt * rate));
  const want = p.heading + k.psi * 0.6;
  if (cut) camYaw = want;
  camYaw += Math.atan2(Math.sin(want - camYaw), Math.cos(want - camYaw)) * soft(4);
  const dist = Math.max(4.2, Math.min(6.4 + 1.8 * Math.min(1, k.v / 30), k.s - 1)); // at the start: in front of the gate
  const [fx, fz] = [Math.sin(camYaw), -Math.cos(camYaw)];
  const behind = track.sampleAt(Math.max(0, k.s - dist));
  if (cut) camUp = 3.1;
  camUp += (Math.max(3.1, behind.y + behind.bank * k.d + 2.4 - y) - camUp) * soft(7);
  camAt.set(p.x - fx * dist, y + camUp, p.z - fz * dist);
  // between the nets, otherwise they hide a racer at the edge
  const side = (camAt.x - behind.x) * Math.cos(behind.heading) + (camAt.z - behind.z) * Math.sin(behind.heading);
  const room = Math.max(0, behind.width / 2 - 2);
  if (cut) camSide = 0;
  camSide += (Math.max(-room, Math.min(room, side)) - side - camSide) * soft(6);
  camAt.x += Math.cos(behind.heading) * camSide;
  camAt.z += Math.sin(behind.heading) * camSide;
  // a jump shows: the view goes up only half as far as the racer
  const ground = at.y + at.bank * k.d;
  const seen = (k.air ? ground + (y - ground) * 0.5 : y) + 0.9;
  look.set(p.x + fx * 4, 0, p.z + fz * 4);
  const away = Math.hypot(p.x - camAt.x, p.z - camAt.z);
  const down = Math.atan2(seen - camAt.y, away) + Math.atan((camera.aspect < 1 ? 0.08 : 0.24) * Math.tan((camera.fov * Math.PI) / 360));
  look.y = camAt.y + Math.tan(down) * Math.hypot(look.x - camAt.x, look.z - camAt.z);
  camS = Math.max(0.01, k.s);
}

function updateCamera(dt: number): void {
  const one = solo();
  if (!!one !== following) {
    following = !!one;
    camS = 0;
    camera.fov = one ? 62 : 50;
    camera.updateProjectionMatrix();
  }
  if (one) followCamera(one, dt);
  else packCamera(dt);
  camera.position.copy(camAt);
  camera.lookAt(look);
  camera.updateMatrixWorld();
}
let following = false;

/** High behind the pack: everybody from the leader to the last one is in the picture. */
function packCamera(dt: number): void {
  const racing = race.riders.filter((r) => !r.place);
  const all = (racing.length ? racing : race.riders).map((r) => r.state.s);
  const lead = Math.max(...all);
  const last = Math.max(Math.min(...all), lead - PACK);
  const spread = lead - last;
  const jump = camS === 0;
  const k = jump ? 1 : 1 - Math.exp(-dt * 3.5);
  camS += (last - camS) * (jump ? 1 : 1 - Math.exp(-dt * 6));
  camBack += (6.5 + spread * 0.12 - camBack) * k;
  const s = Math.max(0, camS - camBack);
  const p = track.sampleAt(s);
  // before the start line there is no course: go straight back
  const over = Math.min(0, camS - camBack);
  screen.set(p.x + Math.sin(p.heading) * over, 0, p.z - Math.cos(p.heading) * over);
  screen.y = Math.max(p.y, track.sampleAt(camS).y) + 3.4 + spread * 0.15;
  const m = track.sampleAt(camS + spread * 0.6 + 13);
  aim.set(m.x, m.y + 0.6, m.z);
  if (jump) {
    camAt.copy(screen);
    look.copy(aim);
  }
  camAt.lerp(screen, 1 - Math.exp(-dt * 9));
  look.lerp(aim, 1 - Math.exp(-dt * 9));
}

function draw(dt: number): void {
  const [w, h] = [stage.clientWidth, stage.clientHeight];
  const share = Math.min(1, 6 / race.riders.length);
  for (const r of race.riders) {
    const k = r.state;
    const f = figure(r);
    const at = track.sampleAt(k.s);
    const p = track.point(k.s, k.d);
    const y = world.skiHeight(k.s, k.d, k.y + at.bank * k.d);
    f.pitch += ((k.air ? Math.atan2(k.vy, Math.max(1, k.v)) : -Math.atan(at.grad)) - f.pitch) * (1 - Math.exp(-dt * 16));
    f.tuck += ((k.v > 4 ? r.input.tuck : 0) - f.tuck) * (1 - Math.exp(-dt * 8));
    f.model.root.position.set(p.x, y, p.z);
    f.model.root.rotation.set(f.pitch, -(p.heading + k.psi), Math.atan(at.bank));
    if (f.brake < 0.05 && r.input.steer) f.side = Math.sign(r.input.steer);
    f.brake += ((mode === 'race' && !r.place && !k.air ? r.input.brake ?? 0 : 0) - f.brake) * (1 - Math.exp(-dt * 8));
    const across = f.brake * f.side;
    f.model.pose(Math.max(f.tuck * (1 - f.brake), f.brake * 0.3), k.lean * (1 - 0.5 * f.brake), k.air, time + r.id);
    f.model.root.rotation.y -= across * 0.95;
    f.tracks.update(p.x, y, p.z, p.heading + k.psi, k.air, Math.abs(k.lean) * Math.min(1, k.v / 25));
    spray.emit({ x: p.x, y, z: p.z, heading: p.heading + k.psi, grad: at.grad, v: k.v, lean: k.lean || across, psi: k.psi + across, air: k.air }, dt, share);
    // names only where they help: people always, computer racers never
    screen.set(p.x, y + 2.25, p.z).project(camera);
    f.tag.hidden = r.id >= BOT || mode === 'result' || screen.z > 1 || Math.abs(screen.x) > 1.05 || Math.abs(screen.y) > 1.05;
    if (!f.tag.hidden) f.tag.style.transform = `translate(-50%, -100%) translate(${(((screen.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - screen.y) / 2) * h).toFixed(1)}px)`;
  }
  spray.update(dt);
  const lead = race.order()[0]!.state;
  const at = track.point(lead.s, 0);
  const fx = world.update(dt, aim.set(at.x, at.y, at.z), camera, lead.s);
  if (mode === 'lobby') sfx.update(0, 0, 0, true);
  else {
    const heard = solo()?.state ?? lead;
    sfx.update(heard.v * 0.7, Math.abs(heard.lean), fx.crowdNear, false);
  }
}

let last = performance.now();
let hudAt = 0;
function frame(now: number): void {
  const real = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  adaptQuality(real);
  const n = Math.max(1, Math.ceil(real * 60 - 1e-6));
  for (let i = 0; i < n; i++) step(real / n);
  updateCamera(real);
  draw(real);
  if (duel) {
    if ((mode === 'race' || mode === 'result') && now - sentAt > 48) {
      sentAt = now;
      duel.send(pack(race, heat));
    }
    if (now - pingAt > 1000) {
      pingAt = now;
      duel.ping();
    }
  }
  if (now - hudAt > 250) {
    hudAt = now;
    if (mode === 'race') showPlaces();
    $('l-clock').textContent = mode === 'lobby' && clock > 0 ? `Start in ${Math.ceil(clock)} s` : '';
    $('r-clock').textContent = mode === 'result' ? `Weiter in ${Math.ceil(clock)} s` : '';
    const shown = (solo() ?? race.order()[0])?.state;
    $('h-speed').textContent = `${Math.round((shown?.v ?? 0) * 3.6)}`;
    $('h-sec').textContent = SKICROSS.sections[track.sectionAt(shown?.s ?? 0)]!.name;
  }
  const local = mode === 'race' || mode === 'count' ? race.riders.find((r) => r.id === LOCAL) : undefined;
  document.body.classList.toggle('with-stick', !!local && !local.place);
  drawStick();
  renderer.render(world.scene, camera);
  requestAnimationFrame(frame);
}

// ---- wiring ------------------------------------------------------------------------

$('l-start').onclick = (e) => {
  (e.currentTarget as HTMLElement).blur();
  startCount();
};
$('l-local').onclick = (e) => {
  (e.currentTarget as HTMLElement).blur();
  join(LOCAL, cleanName(params.get('name')) || 'Du');
  if (!phones().length) ready(LOCAL);
};
$('r-again').onclick = () => {
  toLobby();
  if (duel) ready(LOCAL);
};
if (TOUCH) $('l-local').textContent = 'Hier mitfahren';
showFps(() => `${Math.round(scale * 100)} %`);

function showRoom(): void {
  const c = crowd!;
  $('l-code').textContent = c.code || '…';
  $('l-qr').innerHTML = c.code ? qrSvg(c.padUrl) : '';
  $('l-state').textContent = c.outdated ? 'Der Vermittler für die Handys ist noch auf dem alten Stand. Bis er aktualisiert ist, geht es nur mit der Tastatur.'
    : c.ended ? 'Dieser Raum ist in einem anderen Fenster offen.' : c.open ? '' : 'Verbinde …';
  $('l-join').classList.toggle('off', c.outdated || c.ended);
}

// ---- two devices, one race -------------------------------------------------------------

let duel: Duel | null = null;
let heat = 0; // number of the shared race: late reports of the last one do not count
let goAt = 0;
let sentAt = 0;
let pingAt = 0;
const nameBox = $('d-name') as HTMLInputElement;
const myName = (): string => cleanName(nameBox.value) || (duel?.host ? 'Handy 1' : 'Handy 2');

function greet(): void {
  duel?.control({ type: 'hello', name: myName(), ready: players.get(LOCAL)?.ready ?? false });
}

/** Opens a shared race, or joins the one with this code. */
function startDuel(config: RelayConfig, code = ''): void {
  crowd?.close();
  players.clear();
  document.body.classList.add('duel');
  duel = new Duel(config, code, {
    change: showDuel,
    other: (on) => {
      if (on) greet();
      else leave(RIVAL);
      showDuel();
    },
    hello: (name, isReady) => {
      join(RIVAL, name || 'Gegner');
      const p = players.get(RIVAL)!;
      if (isReady) ready(RIVAL);
      else p.ready = false;
      showPlayers();
    },
    go: (m) => shared(m),
    result: (n, order) => {
      if (n !== heat || mode !== 'race') return;
      const list = order.flatMap(([id, t]) => {
        const r = race.riders.find((x) => x.id === swap(id));
        if (r && t) Object.assign(r.state, { t });
        return r ? [r] : [];
      });
      list.forEach((r, i) => (r.place = order[i]![1] ? i + 1 : 0));
      showResult(list);
    },
    riders: (n, riders) => {
      if (n !== heat || (mode !== 'race' && mode !== 'result')) return;
      for (const r of race.riders) {
        const m = r.remote && riders.get(r.id);
        if (!m) continue;
        r.remote = m;
        if (r.id === RIVAL) r.bot = false;
      }
    },
  });
  join(LOCAL, 'Du');
  toLobby();
}

/** The host started: the same row, seen from this side. */
function shared(m: Go): void {
  if (!m.line.some(([id]) => id === RIVAL)) return;
  heat = m.n;
  const next = new Race(track);
  for (const [id, name] of m.line) next.add(swap(id), id === RIVAL ? 'Du' : name, id >= BOT);
  race = lineUp(next);
  for (const r of race.riders) if (r.id !== LOCAL) r.remote = waiting(r);
  countDown(3.6 - duel!.latency);
}

function showDuel(): void {
  const c = duel;
  if (!c) return;
  const [me, other] = [players.get(LOCAL), players.get(RIVAL)];
  $('d-invite').hidden = !c.host || !c.code || !!other?.on || !!c.problem;
  if (c.host && c.code) {
    $('d-qr').innerHTML = qrSvg(c.url);
    $('d-code').textContent = c.code;
  }
  $('d-state').textContent = c.problem || (!c.open ? 'Verbinde …' : !other?.on ? (c.host ? 'Warte auf das zweite Handy …' : 'Warte auf das andere Handy …')
    : me?.ready ? `Warte auf ${other.name} …` : other.ready ? `${other.name} ist bereit.` : `${other.name} ist da.`);
  const go = $('d-ready') as HTMLButtonElement;
  go.hidden = !!c.problem;
  go.disabled = !other?.on || !!me?.ready;
  go.textContent = me?.ready ? 'Bereit ✓' : 'Bereit';
}

$('d-ready').onclick = () => ready(LOCAL);
$('d-leave').onclick = () => location.assign(location.pathname);
nameBox.value = localStorage.getItem('skicross.name') ?? '';
nameBox.onchange = () => {
  localStorage.setItem('skicross.name', cleanName(nameBox.value));
  greet();
};
$('d-share').onclick = async () => {
  if (!duel) return;
  const note = $('d-share');
  try {
    if (typeof navigator.share === 'function') await navigator.share({ title: 'Skicross', text: 'Fahr gegen mich Skicross:', url: duel.url });
    else {
      await navigator.clipboard.writeText(duel.url);
      note.textContent = 'Link kopiert ✓';
    }
  } catch { /* closed without sending */ }
};

toLobby();
if (!demo) {
  void loadRelay(new URL('../', document.baseURI)).then((config) => {
    if (config) {
      const code = params.get('duell');
      if (code) return startDuel(config, code);
      $('l-duel').hidden = $('l-enter').hidden = false;
      $('l-duel').onclick = () => startDuel(config);
      $('l-enter').onsubmit = (e) => {
        e.preventDefault();
        const typed = ($('l-typed') as HTMLInputElement).value.trim();
        if (/^[a-z2-9]{4}$/i.test(typed)) startDuel(config, typed);
      };
    }
    if (TOUCH) {
      $('l-join').classList.add('off');
      return;
    }
    if (!config) {
      $('l-join').classList.add('off');
      $('l-state').textContent = 'Auf dieser Seite ist keine Handy-Steuerung eingerichtet. Mit der Tastatur geht es trotzdem.';
      return;
    }
    crowd = new Crowd(config, {
      pad: (id, on) => (on ? join(id, '') : leave(id)),
      hello: join,
      tap: ready,
      steer: (id, v) => steerPhone(id, v.steer, v.tuck),
      change: showRoom,
    }, 'skicross', MAX);
    showRoom();
  });
} else $('l-join').classList.add('off');
if (demo) document.body.classList.add('demo');
requestAnimationFrame(frame);

declare global {
  interface Window {
    skicross?: unknown;
  }
}
window.skicross = {
  game: () => ({ mode, t: race.t, time, riders: race.riders.map((r) => ({ id: r.id, name: r.name, bot: r.bot, s: r.state.s, d: r.state.d, v: r.state.v, place: r.place, time: r.state.t, remote: !!r.remote, steer: r.input.steer })) }),
  players: () => [...players.values()],
  duel: () => duel && { code: duel.code, url: duel.url, host: duel.host, paired: duel.paired, latency: duel.latency, problem: duel.problem, heat },
  /** Where the own racer is in the picture (-1..1 when visible) and how far from the camera. */
  see: () => {
    const f = figures.get(LOCAL);
    if (!f) return null;
    const p = f.model.root.position;
    const mid = p.clone().setY(p.y + 0.9).project(camera);
    return { mode, x: mid.x, y: mid.y, dist: camera.position.distanceTo(p), deep: world.depth(p), shown: f.model.root.visible && mid.z < 1 };
  },
  room: () => ({ code: crowd?.code ?? '', pad: crowd?.padUrl ?? '', outdated: crowd?.outdated ?? false }),
  /** Test hooks: a field of `n` computer racers, and a jump ahead in the race. */
  fill: (n: number) => {
    const r = new Race(track);
    for (let i = 0; i < n; i++) r.add(i < MAX ? i + 1 : BOT + i, BOT_NAMES[i % BOT_NAMES.length]!, true);
    r.line();
    race = r;
    for (const [id, f] of figures) f.model.root.visible = r.riders.some((x) => x.id === id);
    camS = 0;
  },
  skip: (seconds: number) => {
    skipping = true; // a minute of bumps at once would look like a flood to the relay
    for (let i = 0; i < seconds * 60; i++) step(1 / 60);
    skipping = false;
    camS = 0;
  },
  stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, fps: Math.round(1 / frameAvg), scale }),
};
