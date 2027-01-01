/** Ski: Lauberhorn, Streif and Stelvio downhill, steered by tilting the Thingy:52 (roll = steer, nose down = tuck, shock = jump). */
import * as THREE from 'three';
import { skyLight } from '../../tennis/src/gfx/sky.ts';
import { MotionController } from '../../../input/controller.ts';
import type { MotionFrame } from '../../../input/motion.ts';
import { pitchDeg } from '../../../input/quat.ts';
import { TiltSteer, tuckFromPitch } from '../../../input/steer.ts';
import { TOUCH } from '../../../input/touch.ts';
import { showFps } from '../../tennis/src/fps.ts';
import { MotionLink } from '../../../input/link.ts';
import { phoneMenu } from '../../../input/phoneui.ts';
import { COURSES } from './courses.ts';
import { autopilot, newSkier, startSkier, stepSkier, type SkiInput, type SkierState, type World as PhysWorld } from './physics.ts';
import { AlarmGate, checkSkiLimits, SKI_PITCH_DOWN_LIMIT_DEG, SKI_PITCH_UP_LIMIT_DEG, SKI_ROLL_LIMIT_DEG, type SkiLimitState } from './limits.ts';
import { SkierModel } from './skier.ts';
import { Stick, stickKeys, stickUi } from './stick.ts';
import { SkiTracks } from './tracks.ts';
import { iceMirror, Mirror } from './mirror.ts';
import { Post } from './post.ts';
import { Quality } from './quality.ts';
import { Spray } from './spray.ts';
import { SkiSfx } from './sfx.ts';
import { Track, type CourseDef } from './track.ts';
import { loadAssets } from './assets.ts';
import { Stand } from './stand.ts';
import { SUN, World } from './world.ts';

type Mode = 'menu' | 'cal' | 'ready' | 'run' | 'done' | 'demo' | 'test';
type CamMode = 'chase' | 'cockpit' | 'tv';
const CAMS: CamMode[] = ['chase', 'cockpit', 'tv'];
const CAM_LABEL: Record<CamMode, string> = { chase: 'Verfolger', cockpit: 'Cockpit', tv: 'TV' };
const DT = 1 / 60;

const params = new URLSearchParams(location.search);
const demo = params.has('demo');
const $ = (id: string): HTMLElement => document.getElementById(id)!;
const stage = $('stage');

// preserveDrawingBuffer only for the smoke test, which reads the canvas back; it costs a full-screen copy per frame
const SMOOTH = window.devicePixelRatio < 1.5 && !params.has('low');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: params.has('preserve') });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
renderer.info.autoReset = false; // the counts cover all passes of a frame
stage.prepend(renderer.domElement);
const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 9000);

/** Render scale: starts at min(dpr, 1.5) and adapts to the measured frame time (fixed with ?q=0.5..2). */
const fixedScale = Number(params.get('q')) || 0;
const maxScale = fixedScale || Math.min(window.devicePixelRatio || 1, 1.5);

function resize(): void {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  renderer.setPixelRatio(quality.scale);
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
}

/** `?off=blur,bloom` leaves out single effects, `?low` all of them. */
const quality = new Quality(maxScale, !params.has('low') && Post.supported(renderer), !TOUCH);
let mirror: Mirror | null = null;
let post = quality.effects ? new Post(renderer, SMOOTH ? 4 : 0, SUN, params.get('off')?.split(',')) : null;

function adaptQuality(real: number): void {
  if (fixedScale || document.hidden || !quality.frame(real)) return;
  if (!quality.mirror) {
    mirror?.dispose();
    mirror = null;
  }
  if (!quality.effects) {
    post?.dispose();
    post = null;
  }
  resize();
}

new ResizeObserver(resize).observe(stage);
resize();

const sfx = new SkiSfx();
const ctrl = new MotionController();
const keys = new Set<string>();
let lastFrameAt = 0;
let jumpPulse = false;
let lastShock = 0;
let mode: Mode = demo ? 'demo' : 'menu';
let camMode: CamMode = (CAMS as string[]).includes(params.get('cam') ?? '') ? (params.get('cam') as CamMode) : 'chase';
let courseIdx = Math.max(0, COURSES.findIndex((c) => c.id === params.get('course')));

let def: CourseDef = COURSES[courseIdx]!;
let track = new Track(def);
let phys: PhysWorld = { track, gates: track.gates() };
const assets = await loadAssets(renderer.capabilities.getMaxAnisotropy());
/** Ambient light and reflections from the same photographed sky, with bright snow below the horizon. */
const env = skyLight(renderer, SUN.clone().normalize(), assets.sky, 0xdfe8f2);
let world = new World(track, assets, env);
const model = new SkierModel();
world.scene.add(model.root);
let sk: SkierState = startSkier(track);
let ghost: number[] = [];
let toastUntil = 0;
let countdown = 0;
let lastCount = 4;
const stick = new Stick();
let tuckSmooth = 0;
let brakeSmooth = 0;
/** Which way the skis turn across while braking. */
let brakeSide = 1;
let camYaw = 0;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
let tvAnchor = -1;
const tvPos = new THREE.Vector3();
let simTime = 0;
let lastInput: SkiInput = { steer: 0, tuck: 0, jump: false };
let record = 0;
const alarmGate = new AlarmGate();
let limitState: SkiLimitState | null = null;

const spray = new Spray();
world.scene.add(spray.points);
const skiTracks = new SkiTracks();
world.scene.add(skiTracks.mesh);

// ---- course handling -------------------------------------------------------------

function buildGhost(): void {
  const k = startSkier(track);
  const table: number[] = [0];
  for (let i = 0; i < 60 * 600 && !k.finished; i++) {
    stepSkier(phys, k, autopilot(phys, k, 1), DT);
    while (table.length * 50 <= k.s) table.push(k.t);
  }
  const scale = def.goldTime / Math.max(1, k.t);
  ghost = table.map((t) => t * scale);
}

function ghostAt(s: number): number {
  const f = Math.max(0, s) / 50;
  const i = Math.min(ghost.length - 2, Math.floor(f));
  if (i < 0) return 0;
  return ghost[i]! + (ghost[i + 1]! - ghost[i]!) * (f - i);
}

function loadCourse(i: number): void {
  courseIdx = (i + COURSES.length) % COURSES.length;
  def = COURSES[courseIdx]!;
  world.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
  });
  track = new Track(def);
  phys = { track, gates: track.gates() };
  world = new World(track, assets, env);
  quality.warmup = 2.5; // building the new course stalls a few frames
  world.scene.add(model.root, spray.points, skiTracks.mesh);
  buildGhost();
  profile();
  resetRun();
  record = Number(localStorage.getItem(`ski-${def.id}`) ?? 0);
  $('m-course-v').textContent = def.title;
  $('m-facts').innerHTML = def.facts.map((f) => `<li>${f}</li>`).join('');
  $('m-source').hidden = !def.line;
  $('m-source-v').textContent = def.source ?? '';
  $('course-label').textContent = def.title;
}

function resetRun(): void {
  sk = startSkier(track);
  skiTracks.clear();
  world.resetCrowds();
  tvAnchor = -1;
  camYaw = 0;
  const at = Number(params.get('at') ?? 0);
  if (at > 0) {
    sk.s = at;
    sk.y = track.sampleAt(at).y;
    sk.v = 33;
    sk.vy = -33 * track.sampleAt(at).grad;
    sk.t = ghostAt(at);
    while (sk.nextGate < phys.gates.length && phys.gates[sk.nextGate]!.s < at) sk.nextGate++;
  }
  placeSkier();
}

// ---- input ---------------------------------------------------------------------

function live(): boolean {
  return link.open && performance.now() - lastFrameAt < 1000;
}

function onFrame(f: MotionFrame): void {
  lastFrameAt = performance.now();
  if (!ctrl.latest) {
    ctrl.feed(f);
    ctrl.calibrate();
    return;
  }
  const out = ctrl.feed(f);
  const g = Math.hypot(f.accel[0], f.accel[1], f.accel[2]);
  if (g > 2.1 && f.t - lastShock > 700) {
    lastShock = f.t;
    jumpPulse = true;
  }
  if (link.source === 'phone') return; // its button only means tuck, taps come separately
  if (out.button === 'long') calibrate();
  if (out.button === 'short') press();
}

/** Short press of the Thingy button or tap on the phone. */
function press(): void {
  if (mode === 'menu') startRun();
  else if (mode === 'cal') calibrate(true);
  else if (mode === 'done') startRun();
  else if (mode === 'run') jumpPulse = true;
}

const link = new MotionLink(onFrame);
showFps(() => `${Math.round(quality.scale * 100)} %`);
link.start();
let stand: Stand | null = null; // ?stand: many phones, one after the other
if (!params.has('stand')) void phoneMenu(new URL('../', document.baseURI), link, 'ski', {
  calibrate: () => {
    lastShock = 0; // the phone has its own clock
    calibrate(mode === 'cal');
  },
  tap: press,
}, 'Quer halten wie einen Lenker: kippen lenkt, nach vorne neigen ist die Hocke.');

function calibrate(leave = false): void {
  ctrl.calibrate();
  if (leave) setMode('menu');
  say('Kalibriert');
}

const tiltSteer = new TiltSteer();

function readInput(dt: number): SkiInput {
  stick.update(stickKeys(keys), dt);
  let steer = stick.steer;
  let tuck = stick.tuck;
  if (live() && ctrl.latest) {
    // raw roll, not ctrl.steer(): that one drops to 0 while the tennis swing detector fires (every bump or jump)
    const tilt = tiltSteer.update(ctrl.roll(), dt);
    if (Math.abs(tilt) > Math.abs(steer)) steer = tilt;
    const rel = ctrl.calibration.relative(ctrl.latest.q);
    tuck = Math.max(tuck, tuckFromPitch(pitchDeg(rel)));
    if (ctrl.latest.button) tuck = 1;
    limitState = checkSkiLimits(rel);
    if (alarmGate.fire(limitState.level, performance.now())) sfx.alarm();
  } else limitState = null;
  if (stand?.steer) {
    if (Math.abs(stand.steer.steer) > Math.abs(steer)) steer = stand.steer.steer;
    tuck = Math.max(tuck, stand.steer.tuck);
  }
  tuckSmooth += (tuck - tuckSmooth) * Math.min(1, dt * 8);
  if (brakeSmooth < 0.05 && steer) brakeSide = Math.sign(steer);
  brakeSmooth += ((sk.air ? 0 : stick.brake) - brakeSmooth) * Math.min(1, dt * 8);
  const jump = jumpPulse || keys.has(' ');
  jumpPulse = false;
  return { steer, tuck: tuckSmooth, jump, brake: brakeSmooth, help: 1 };
}

window.addEventListener('keydown', (e) => {
  sfx.unlock();
  if (e.repeat && e.key !== ' ') return;
  keys.add(e.key);
  if (e.key === 'c' || e.key === 'C') {
    camMode = CAMS[(CAMS.indexOf(camMode) + 1) % CAMS.length]!;
    tvAnchor = -1;
  } else if (e.key === 'k' || e.key === 'K') {
    if (ctrl.latest) calibrate();
  } else if (stand && (e.key === 'Escape' || (e.key === 'Enter' && mode === 'done'))) stand.next();
  else if (e.key === 'Escape') setMode(mode === 'menu' ? 'run' : 'menu');
  else if (e.key === 'Enter') {
    if (mode === 'menu' || mode === 'done') startRun();
    else if (mode === 'cal') calibrate(true);
  } else if (e.key === 'm' || e.key === 'M') sfx.muted = !sfx.muted;
  else if (e.key === 'ArrowUp' && mode === 'menu') loadCourse(courseIdx + 1);
  if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
});
window.addEventListener('keyup', (e) => keys.delete(e.key));
window.addEventListener('pointerdown', () => sfx.unlock());
window.addEventListener('blur', () => keys.clear());
const drawStick = stickUi($('hud'), stick, () => { if (mode === 'run') jumpPulse = true; });

// ---- menu / HUD --------------------------------------------------------------------

function setMode(m: Mode): void {
  mode = m;
  document.body.dataset.mode = m;
  $('menu').hidden = m !== 'menu' || !!stand;
  $('cal').hidden = m !== 'cal';
  $('done').hidden = m !== 'done';
  $('test').hidden = m !== 'test';
  if (m !== 'run' && m !== 'test') limitState = null;
  if (m === 'menu') {
    resetRun();
    toastUntil = 0;
  }
}

function startRun(): void {
  sfx.unlock();
  setMode('ready');
  resetRun();
  countdown = 3.2;
  lastCount = 4;
  tuckSmooth = brakeSmooth = 0;
  stick.reset();
  say('Bereit');
}

let msgUntil = 0;
function say(text: string, ms = 1800): void {
  $('msg').textContent = text;
  msgUntil = performance.now() + ms;
}

const fmt = (t: number): string => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};

function profile(): void {
  const c = $('profile') as HTMLCanvasElement;
  const g = c.getContext('2d')!;
  const w = c.width;
  const h = c.height;
  g.clearRect(0, 0, w, h);
  const ys = track.samples.map((p) => p.y);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  g.fillStyle = 'rgba(163,230,53,.25)';
  g.strokeStyle = '#a3e635';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, h);
  track.samples.forEach((p, i) => {
    if (i % 3) return;
    g.lineTo((p.s / track.length) * w, h - 4 - ((p.y - lo) / (hi - lo)) * (h - 10));
  });
  g.lineTo(w, h);
  g.closePath();
  g.fill();
  g.stroke();
  const img = g.getImageData(0, 0, w, h);
  ($('profile') as HTMLCanvasElement).dataset.ready = '1';
  profileBase = img;
}
let profileBase: ImageData | null = null;

function drawProfileDot(): void {
  const c = $('profile') as HTMLCanvasElement;
  const g = c.getContext('2d')!;
  if (!profileBase) return;
  g.putImageData(profileBase, 0, 0);
  const ys = track.samples.map((p) => p.y);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const y = track.sampleAt(sk.s).y;
  g.fillStyle = '#facc15';
  g.beginPath();
  g.arc((sk.s / track.length) * c.width, c.height - 4 - ((y - lo) / (hi - lo)) * (c.height - 10), 4, 0, 7);
  g.fill();
}

const el = {
  time: $('h-time'),
  speed: $('h-speed'),
  delta: $('h-delta'),
  gates: $('h-gates'),
  pen: $('h-pen'),
  sec: $('h-sec'),
  info: $('h-info'),
  badge: $('badge'),
  cam: $('cam-label'),
  count: $('count'),
  tuck: $('h-tuck'),
};
let lastProfile = 0;

function updateLimitUi(): void {
  const ls = limitState;
  const alarm = !!ls && ls.level === 'alarm';
  $('limit').hidden = !alarm;
  document.body.classList.toggle('limit-warn', !!ls && ls.level === 'warn');
  document.body.classList.toggle('limit-alarm', alarm);
  if (alarm) $('limit-axis').textContent = ls.axis === 'roll' ? ' – zu weit gekippt' : ' – Nase zu weit';
  if (mode !== 'test') return;
  const r = ctrl.latest ? checkSkiLimits(ctrl.calibration.relative(ctrl.latest.q)) : null;
  const roll = r?.roll ?? 0;
  const pitch = r?.pitch ?? 0;
  gauge('g-roll', roll / SKI_ROLL_LIMIT_DEG, Math.abs(roll) > SKI_ROLL_LIMIT_DEG);
  gauge('g-pitch', pitch >= 0 ? pitch / SKI_PITCH_UP_LIMIT_DEG : pitch / SKI_PITCH_DOWN_LIMIT_DEG, pitch > SKI_PITCH_UP_LIMIT_DEG || -pitch > SKI_PITCH_DOWN_LIMIT_DEG);
  $('g-roll-v').textContent = `${Math.round(roll)}°`;
  $('g-pitch-v').textContent = `${Math.round(pitch)}°`;
  if (!live()) $('g-roll-v').textContent += ' (kein Gerät)';
}

/** share -1..1 of the limit; the bar grows from the centre. */
function gauge(id: string, share: number, over: boolean): void {
  const e = $(id);
  const w = Math.min(1, Math.abs(share)) * 50;
  e.style.width = `${w}%`;
  e.style.left = share >= 0 ? '50%' : `${50 - w}%`;
  e.className = over ? 'over' : Math.abs(share) >= 0.85 ? 'near' : '';
}

function updateHud(): void {
  const total = sk.t + sk.penalty;
  el.time.textContent = fmt(total);
  el.speed.textContent = `${Math.round(sk.v * 3.6)}`;
  const d = total - ghostAt(sk.s);
  el.delta.textContent = sk.s < 20 ? '–' : `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(2)} s`;
  el.delta.className = d > 0 ? 'bad' : 'good';
  el.gates.textContent = `${sk.gatesHit}/${sk.gatesHit + sk.gatesMissed}`;
  el.pen.textContent = sk.penalty > 0 ? `+${sk.penalty.toFixed(1)} s` : '–';
  el.sec.textContent = def.sections[track.sectionAt(sk.s)]!.name;
  el.tuck.style.width = `${Math.round(tuckSmooth * 100)}%`;
  const badge = !live() ? (TOUCH ? 'TOUCH' : 'TASTATUR') : link.source === 'phone' ? 'HANDY' : link.source === 'sim' ? 'SIM' : 'LIVE';
  el.badge.textContent = badge;
  el.badge.className = `badge ${!live() ? 'off' : badge === 'SIM' ? 'sim' : 'live'}`;
  el.cam.textContent = CAM_LABEL[camMode];
  const circle = !live() && !stand && (mode === 'run' || mode === 'ready');
  document.body.classList.toggle('with-stick', circle);
  if (circle) drawStick();
  updateLimitUi();
  const now = performance.now();
  $('h-info-box').style.opacity = now < toastUntil ? '1' : '0';
  if (now > msgUntil) $('msg').textContent = '';
  if (now - lastProfile > 120) {
    lastProfile = now;
    drawProfileDot();
  }
}

function showSection(i: number): void {
  const sec = def.sections[i]!;
  el.info.textContent = sec.info ?? '';
  $('h-info-title').textContent = sec.name;
  toastUntil = performance.now() + 6500;
}

function finishRun(): void {
  const total = sk.t + sk.penalty;
  const rel = total / def.goldTime;
  const medal = rel <= 1.1 ? '🥇 Gold' : rel <= 1.2 ? '🥈 Silber' : rel <= 1.35 ? '🥉 Bronze' : 'Im Ziel';
  const best = record === 0 || total < record;
  if (best) {
    record = total;
    localStorage.setItem(`ski-${def.id}`, String(total));
  }
  $('d-time').textContent = fmt(total);
  $('d-detail').textContent = `Fahrzeit ${fmt(sk.t)} · Strafe ${sk.penalty.toFixed(1)} s · Spitze ${Math.round(sk.maxV * 3.6)} km/h · Stürze/Netze ${sk.crashes}`;
  $('d-medal').textContent = `${medal} · Rekord ${fmt(def.goldTime)}${best ? ' · persönliche Bestzeit!' : ''}`;
  link.beep('point');
  sfx.cheer(1.2);
  world.cheerAll();
  setMode('done');
  stand?.finished(total);
}

// ---- simulation step ------------------------------------------------------------------

function handleEvents(events: ReturnType<typeof stepSkier>): void {
  for (const e of events) {
    if (e.type === 'gate') {
      sfx.gate(e.ok);
      if (!e.ok) say('Tor verpasst +0.5 s', 1200);
    } else if (e.type === 'land') sfx.land(e.impact);
    else if (e.type === 'crash') {
      sfx.crash();
      stand?.buzz(180);
      link.beep('miss');
      say('Sturz!', 1500);
    } else if (e.type === 'net') {
      sfx.land(14);
      link.beep('miss');
      say('Fangnetz!', 1200);
    } else if (e.type === 'section') showSection(e.index);
    else if (e.type === 'finish') {
      if (mode === 'run') finishRun();
      else sfx.cheer(0.8);
    }
  }
}

function step(dt: number): void {
  stand?.step(dt);
  let input: SkiInput;
  if (mode === 'demo' || mode === 'menu') input = autopilot(phys, sk, 1);
  else input = readInput(dt);
  lastInput = input;
  if (mode === 'ready') {
    countdown -= dt;
    const n = Math.ceil(countdown);
    if (n !== lastCount && n >= 1 && n <= 3) {
      lastCount = n;
      el.count.textContent = String(n);
      sfx.beep(false);
    }
    if (countdown <= 0) {
      el.count.textContent = 'LOS!';
      sfx.beep(true);
      setTimeout(() => (el.count.textContent = ''), 800);
      setMode('run');
      showSection(0);
    }
    return;
  }
  if (mode === 'test') {
    sk.lean = input.steer;
    sk.v = 0;
    return;
  }
  if (mode === 'cal') return;
  if (sk.finished) {
    rollout(dt);
    if ((mode === 'demo' || mode === 'menu') && sk.v < 1) {
      sk = startSkier(track);
      world.resetCrowds();
    }
    return;
  }
  handleEvents(stepSkier(phys, sk, input, dt));
}

/** After the finish line: brake to a stop in the outrun. */
function rollout(dt: number): void {
  sk.v = Math.max(0, sk.v - 9 * dt);
  sk.s = Math.min(track.length - 3, sk.s + sk.v * dt);
  sk.y = track.sampleAt(sk.s).y;
  sk.d *= 1 - Math.min(1, dt * 2);
  sk.psi *= 1 - Math.min(1, dt * 3);
  sk.air = false;
}

// ---- rendering ----------------------------------------------------------------------

const tmp = new THREE.Vector3();
const fwd = new THREE.Vector3();
/** Test hook: fixed camera offset from the racer (right, up, forward). */
let lookFrom: THREE.Vector3 | null = null;
let gaze: { a: number; up: number; height: number } | null = null;
let pitchSmooth = 0;
let frameDt = 1 / 60;

function skierPos(): THREE.Vector3 {
  const p = track.point(sk.s, sk.d);
  return tmp.set(p.x, world.skiHeight(sk.s, sk.d, sk.y + track.sampleAt(sk.s).bank * sk.d), p.z);
}

/** Skis across the slope while braking, -1..1 (right positive). */
const brakeAcross = (): number => (mode === 'run' ? brakeSmooth * brakeSide : 0);

function placeSkier(): void {
  const p = track.sampleAt(sk.s);
  const pos = skierPos();
  const h = p.heading + sk.psi;
  model.root.position.copy(pos);
  model.root.rotation.order = 'YXZ';
  const slope = sk.air ? Math.atan2(sk.vy, Math.max(1, sk.v)) : -Math.atan(p.grad);
  pitchSmooth += (slope - pitchSmooth) * (1 - Math.exp(-frameDt * 16));
  model.root.rotation.y = -h;
  model.root.rotation.x = pitchSmooth;
  model.root.rotation.z = Math.atan(p.bank);
  const across = brakeAcross();
  const b = Math.abs(across);
  model.pose(Math.max(tuckSmooth * (1 - b), b * 0.3, mode === 'menu' || mode === 'demo' ? lastInput.tuck : 0), sk.lean * (1 - 0.5 * b), sk.air, simTime);
  model.root.rotation.y -= across * 0.95;
}

function emitSpray(dt: number): void {
  const p = skierPos();
  const at = track.sampleAt(sk.s);
  spray.emit({ x: p.x, y: p.y, z: p.z, heading: at.heading + sk.psi, grad: at.grad, v: sk.v, lean: sk.lean || brakeAcross(), psi: sk.psi + brakeAcross(), air: sk.air }, dt);
  spray.update(dt);
}

const camFrom = new THREE.Vector3();
function updateCamera(dt: number): void {
  const p = track.sampleAt(sk.s);
  const pos = skierPos().clone();
  const h = p.heading + sk.psi * 0.6;
  let dyaw = h - camYaw;
  dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
  camYaw += dyaw * Math.min(1, dt * 4);
  fwd.set(Math.sin(camYaw), 0, -Math.cos(camYaw));
  const speedK = Math.min(1, sk.v / 40);
  let fov = 58 + 10 * speedK;
  if (camMode === 'chase') {
    if (camFrom.distanceTo(pos) < 5) camPos.add(pos).sub(camFrom); // rides along: no lag that grows with the speed
    const dist = 5.2 + 1.8 * speedK;
    const target = pos.clone().addScaledVector(fwd, -dist);
    const behind = track.sampleAt(Math.max(0, sk.s - dist));
    const ground = behind.y + behind.bank * sk.d;
    target.y = Math.max(pos.y + 2.5 - 0.4 * tuckSmooth, ground + 2.2);
    camPos.lerp(target, Math.min(1, dt * 7));
    camLook.copy(pos).addScaledVector(fwd, 10);
    camLook.y = pos.y + 1.2 - track.sampleAt(sk.s).grad * (def.line ? 4 : 6); // real landscape: leave room for the skyline
  } else if (camMode === 'cockpit') {
    const eye = pos.clone().addScaledVector(fwd, 0.15);
    eye.y += 1.55 - 0.75 * tuckSmooth;
    camPos.copy(eye);
    camLook.copy(eye).addScaledVector(fwd, 20);
    camLook.y = eye.y - track.sampleAt(sk.s + 25).grad * 16 + (sk.air ? sk.vy * 0.5 : 0);
    camLook.x += Math.sin(simTime * 23) * 0.015 * speedK;
    fov += 8;
  } else {
    if (tvAnchor < 0 || sk.s > tvAnchor + 40 || sk.s < tvAnchor - 120) {
      tvAnchor = sk.s + 55;
      tvPos.copy(world.tvSpot(tvAnchor, Math.floor(tvAnchor / 140) % 2 === 0 ? 1 : -1));
    }
    camPos.copy(tvPos);
    camLook.copy(pos);
    fov = 36;
  }
  camFrom.copy(pos);
  if (lookFrom) {
    camPos.copy(pos).addScaledVector(fwd, lookFrom.z);
    camPos.x += Math.cos(camYaw) * lookFrom.x;
    camPos.z += Math.sin(camYaw) * lookFrom.x;
    camPos.y += lookFrom.y;
    camLook.copy(pos).y += 0.7;
    fov = 40;
  }
  if (gaze) {
    camPos.copy(pos).y += gaze.height;
    camLook.copy(camPos).add(tmp.set(Math.sin(gaze.a), gaze.up, -Math.cos(gaze.a)).multiplyScalar(50));
    fov = 60;
  }
  if (!Number.isFinite(camPos.x)) camPos.copy(pos);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  if (Math.abs(camera.fov - fov) > 0.01) {
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 3);
    camera.updateProjectionMatrix();
  }
  model.root.visible = camMode !== 'cockpit';
}

let last = performance.now();
function frame(now: number): void {
  const real = Math.max(0, Math.min(0.1, (now - last) / 1000)); // the first frame can carry a time before `last`
  last = now;
  frameDt = real;
  adaptQuality(real);
  // substeps of at most 1/60 s that add up to the frame time exactly: no judder at 75/90/120/144 Hz or dropped frames
  const n = Math.max(1, Math.ceil(real / DT - 1e-6));
  for (let i = 0; i < n; i++) {
    simTime += real / n;
    step(real / n);
  }
  placeSkier();
  emitSpray(real);
  {
    const tp = skierPos();
    skiTracks.update(tp.x, tp.y, tp.z, track.sampleAt(sk.s).heading + sk.psi, sk.air, Math.abs(sk.lean) * Math.min(1, sk.v / 25));
  }
  if (camPos.lengthSq() === 0) camPos.copy(skierPos());
  updateCamera(real);
  const fx = world.update(real, skierPos(), camera, sk.s);
  if (fx.cheer > 0) sfx.cheer(0.9);
  sfx.update(sk.v, Math.abs(sk.lean) + Math.abs(sk.psi) + Math.abs(brakeAcross()), fx.crowdNear, sk.air);
  updateHud();
  renderer.info.reset();
  const ice = quality.mirror && !params.get('off')?.includes('mirror') ? world.mirror(sk.s, sk.d) : null;
  if (ice && world.sun.shadow.map) (mirror ??= new Mirror()).render(renderer, world.scene, camera, ice.at, ice.n, ice.strength, [...world.notMirrored(camera.position), spray.points, skiTracks.mesh]);
  else iceMirror.on.value = 0;
  if (post) post.render(world.scene, camera, tmp.copy(model.root.position).setY(model.root.position.y + 0.8), camMode === 'cockpit' ? 0 : 0.95, real);
  else renderer.render(world.scene, camera);
  requestAnimationFrame(frame);
}

// ---- wiring ------------------------------------------------------------------------

$('m-start').onclick = () => startRun();
$('m-course').onclick = () => loadCourse(courseIdx + 1);
$('m-cam').onclick = () => {
  camMode = CAMS[(CAMS.indexOf(camMode) + 1) % CAMS.length]!;
  $('m-cam-v').textContent = CAM_LABEL[camMode];
  tvAnchor = -1;
};
$('m-cal').onclick = () => setMode('cal');
$('m-test').onclick = () => {
  resetRun();
  setMode('test');
};
$('t-cal').onclick = () => calibrate();
$('t-back').onclick = () => setMode('menu');
$('cal-ok').onclick = () => calibrate(true);
$('cal-back').onclick = () => setMode('menu');
$('d-again').onclick = () => startRun();
$('d-menu').onclick = () => setMode('menu');
$('m-cam-v').textContent = CAM_LABEL[camMode];
if (demo) document.body.classList.add('demo');
if (params.has('nohint')) $('hint').remove();
else if (TOUCH) $('hint').textContent = 'Punkt im Kreis ziehen: seitlich = lenken · unten = Hocke · oben = Bremse';

loadCourse(courseIdx);
if (params.has('stand') && !TOUCH) {
  stand = new Stand(new URL('../', document.baseURI), def.id, def.title, { start: startRun, jump: () => { if (mode === 'run') jumpPulse = true; }, menu: () => setMode('menu') }, fmt);
}
$('m-stand').hidden = TOUCH;
$('m-stand').onclick = () => { location.search = `?stand=1&course=${def.id}`; };
setMode(mode);
if (demo) showSection(track.sectionAt(sk.s));
requestAnimationFrame(frame);

declare global {
  interface Window {
    ski?: unknown;
  }
}
window.ski = {
  input: () => ({ ...lastInput, source: link.source, latencyMs: link.phone?.latencyMs ?? 0 }),
  game: () => ({ t: simTime, s: sk.s, v: sk.v, mode, gates: sk.gatesHit, missed: sk.gatesMissed, crashes: sk.crashes, finished: sk.finished }),
  teleport: (s: number, v = 33) => {
    sk.s = s;
    sk.v = v;
    sk.d = 0;
    sk.psi = 0;
    sk.y = track.sampleAt(s).y;
    sk.vy = -v * track.sampleAt(s).grad;
    sk.air = false;
    while (sk.nextGate < phys.gates.length && phys.gates[sk.nextGate]!.s < s) sk.nextGate++;
  },
  length: () => track.length,
  course: (i: number) => loadCourse(i),
  cam: (m: CamMode) => (camMode = m),
  cheer: () => world.cheerAll(),
  /** Test hook: free view from the racer, compass bearing in degrees. */
  gaze: (bearing: number, up = 0, height = 12) => (gaze = { a: (bearing * Math.PI) / 180, up, height }),
  look: (x: number, y: number, z: number) => (lookFrom = new THREE.Vector3(x, y, z)),
  stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, scale: quality.scale, effects: !!post }),
  link,
  stand: () => stand && { waiting: stand.queue.waiting, racer: stand.queue.racer, steer: stand.steer },
  /** Test hook: advances the game without drawing. */
  skip: (seconds: number) => { for (let i = 0; i < seconds * 60; i++) { simTime += DT; step(DT); } },
};
void newSkier;
