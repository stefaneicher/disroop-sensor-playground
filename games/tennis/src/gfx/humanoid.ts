/**
 * Procedural humanoid with a joint hierarchy ("skeleton") and layered procedural animation:
 * ready stance / run cycle / sitting / crouching as base, body turn of the stroke on top, then the racket arm is solved
 * from the racket path (stroke.ts) so that the strings meet the ball. Arms, legs and torso are continuous skins.
 * The figure stands at the origin and faces -Z.
 */
import * as THREE from 'three';
import { gripHand, openHand } from './hand.ts';
import { makeRacket } from './racket.ts';
import { Bent, joint as elbowOf, Skin, type Ring } from './skin.ts';
import { FOLLOW, FOREARM, HEAD, strokeGrip, UPPER_ARM, type Grip, type StrokeKind } from './stroke.ts';
import { clampArmDirection, clampJoint, FOREARM_TWIST, LIVE_ELBOW_BEND, SHOULDER_TWIST } from './anatomy.ts';

const Y = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const X = new THREE.Vector3(1, 0, 0);
/** Splits q into swing * twist, twist about the local y axis (the limb's long axis). Returns the twist angle. */
function twistAngleY(q: THREE.Quaternion): number {
  return 2 * Math.atan2(q.y, q.w);
}
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export const JOINTS = [
  'spine', 'neck', 'shoulderL', 'shoulderR', 'elbowL', 'elbowR', 'wristL', 'wristR',
  'hipL', 'hipR', 'kneeL', 'kneeR', 'ankleL', 'ankleR',
] as const;
export type Joint = (typeof JOINTS)[number];
type E = [number, number, number];
export type Pose = Partial<Record<Joint, E>> & { y?: number };

export interface Kit {
  shirt: number;
  shorts: number;
  skin: number;
  hair: number;
  shoes: number;
  accent: number;
  socks?: number;
  cap?: boolean;
}

export type Base = 'ready' | 'sit' | 'crouch' | 'stand';

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (k: number) => k * k * (3 - 2 * k);

export function blend(out: Required<Pose>, b: Pose, k: number): void {
  if (k <= 0) return;
  for (const j of JOINTS) {
    const v = b[j];
    if (!v) continue;
    const o = out[j];
    o[0] = lerp(o[0], v[0], k);
    o[1] = lerp(o[1], v[1], k);
    o[2] = lerp(o[2], v[2], k);
  }
  if (b.y !== undefined) out.y = lerp(out.y, b.y, k);
}

function zero(): Required<Pose> {
  const p = { y: 0 } as Required<Pose>;
  for (const j of JOINTS) p[j] = [0, 0, 0];
  return p;
}

// ---- poses (right-handed player; +x = right, -z = forward) ------------------------------------------------

const READY: Pose = {
  y: -0.07,
  spine: [-0.28, 0, 0],
  neck: [0.2, 0, 0],
  hipL: [0.38, 0, -0.14],
  hipR: [0.38, 0, 0.14],
  kneeL: [-0.72, 0, 0],
  kneeR: [-0.72, 0, 0],
  ankleL: [0.3, 0, 0],
  ankleR: [0.3, 0, 0],
  shoulderR: [0.55, 0, 0.18],
  elbowR: [1.15, 0, 0],
  wristR: [0.15, 0, 0],
  shoulderL: [0.65, 0, -0.12],
  elbowL: [1.35, 0, 0],
  wristL: [0.2, 0, 0],
};

const STAND: Pose = {
  y: 0,
  spine: [0, 0, 0],
  shoulderR: [0.05, 0, 0.12],
  shoulderL: [0.05, 0, -0.12],
  elbowR: [0.25, 0, 0],
  elbowL: [0.25, 0, 0],
  hipL: [0, 0, -0.04],
  hipR: [0, 0, 0.04],
};

const SIT: Pose = {
  y: -0.42,
  spine: [0.05, 0, 0],
  hipL: [1.5, 0, -0.08],
  hipR: [1.5, 0, 0.08],
  kneeL: [-1.45, 0, 0],
  kneeR: [-1.45, 0, 0],
  shoulderR: [0.45, 0, 0.1],
  shoulderL: [0.45, 0, -0.1],
  elbowR: [0.9, 0, 0],
  elbowL: [0.9, 0, 0],
};

const CROUCH: Pose = {
  y: -0.42,
  spine: [-0.55, 0, 0],
  neck: [0.45, 0, 0],
  hipL: [1.6, 0, -0.25],
  hipR: [1.6, 0, 0.25],
  kneeL: [-2.1, 0, 0],
  kneeR: [-2.1, 0, 0],
  ankleL: [0.5, 0, 0],
  ankleR: [0.5, 0, 0],
  shoulderR: [0.5, 0, 0.1],
  shoulderL: [0.5, 0, -0.1],
  elbowR: [0.7, 0, 0],
  elbowL: [0.7, 0, 0],
};

/** Knee bend for low balls (legs only). */
const KNEES: Pose = { y: -0.36, hipL: [1.35, 0, -0.25], hipR: [1.35, 0, 0.25], kneeL: [-1.9, 0, 0], kneeR: [-1.9, 0, 0], ankleL: [0.45, 0, 0], ankleR: [0.45, 0, 0] };

/** Body per stroke: [backswing, contact, follow-through]. The racket arm is replaced by the racket path. */
const STROKES: Record<StrokeKind, [Pose, Pose, Pose]> = {
  forehand: [
    { spine: [-0.2, -1.15, 0.05], shoulderR: [0.15, 0, 1.2], elbowR: [0.55, 0, 0], wristR: [-0.35, 0, 0], shoulderL: [1.25, 0, 0.1], elbowL: [0.35, 0, 0], y: -0.12, hipL: [0.6, 0, -0.1], hipR: [0.35, 0, 0.3], kneeL: [-0.95, 0, 0], kneeR: [-0.95, 0, 0] },
    { y: -0.05, spine: [-0.15, 0.1, 0], shoulderR: [0.6, 0, 1.25], elbowR: [0.3, 0, 0], wristR: [0, 0, 0], shoulderL: [0.7, 0, -0.5], elbowL: [0.5, 0, 0] },
    { spine: [-0.1, 0.95, -0.05], shoulderR: [2.2, 0, 0.35], elbowR: [1.6, 0, 0], wristR: [0.2, 0, 0], shoulderL: [0.3, 0, -0.6], elbowL: [0.9, 0, 0] },
  ],
  backhand: [
    { y: -0.12, hipR: [0.65, 0, 0.1], hipL: [0.35, 0, -0.3], kneeL: [-0.95, 0, 0], kneeR: [-0.95, 0, 0], spine: [-0.2, 1.05, 0], shoulderR: [1.0, 0, -0.6], elbowR: [0.5, 0, 0], wristR: [0.1, 0, 0], shoulderL: [1.0, 0, 0.3], elbowL: [1.0, 0, 0] },
    { y: -0.05, spine: [-0.15, 0.42, 0], shoulderR: [1.3, 0, 0.2], elbowR: [0.1, 0, 0], wristR: [0, 0, 0], shoulderL: [0.6, 0, -0.3], elbowL: [0.6, 0, 0] },
    { spine: [-0.1, -0.45, 0], shoulderR: [2.4, 0, 1.3], elbowR: [0.3, 0, 0], wristR: [0, 0, 0], shoulderL: [-0.3, 0, -0.8], elbowL: [0.3, 0, 0] },
  ],
  serve: [
    {
      y: -0.12, spine: [0.25, -0.6, 0], neck: [-0.35, 0.3, 0],
      shoulderL: [2.9, 0, -0.1], elbowL: [0.05, 0, 0], shoulderR: [0.3, 0, 1.6], elbowR: [1.95, 0, 0], wristR: [-0.5, 0, 0],
      hipL: [0.15, 0, -0.15], hipR: [-0.1, 0, 0.15], kneeL: [-0.95, 0, 0], kneeR: [-0.95, 0, 0], ankleL: [0.45, 0, 0], ankleR: [0.45, 0, 0],
    },
    {
      y: 0.12, spine: [-0.12, 0.2, 0.12], neck: [-0.45, 0, 0],
      shoulderR: [2.95, 0, 0.25], elbowR: [0.05, 0, 0], wristR: [0, 0, 0], shoulderL: [0.8, 0, -0.3], elbowL: [1.2, 0, 0],
      hipL: [0, 0, -0.05], hipR: [0, 0, 0.05], kneeL: [-0.05, 0, 0], kneeR: [-0.05, 0, 0], ankleL: [-0.45, 0, 0], ankleR: [-0.45, 0, 0],
    },
    {
      y: -0.06, spine: [-0.5, 0.7, 0], neck: [0.2, 0, 0],
      shoulderR: [0.8, 0, -0.5], elbowR: [0.6, 0, 0], wristR: [0.2, 0, 0], shoulderL: [0.4, 0, -0.4], elbowL: [1.0, 0, 0],
      hipL: [-0.3, 0, -0.1], hipR: [0.6, 0, 0.1], kneeL: [-0.3, 0, 0], kneeR: [-0.7, 0, 0], ankleL: [0.2, 0, 0], ankleR: [0.2, 0, 0],
    },
  ],
};

// ---- geometry ---------------------------------------------------------------------------------------------

const capsule = (r: number, len: number) => {
  const g = new THREE.CapsuleGeometry(r, len, 6, 14);
  g.translate(0, -len / 2, 0); // hangs down from the joint
  return g;
};

// half widths [side, front, back] along the limb: shoulder/hip = 0, elbow/knee = 0.5, wrist/ankle = 1
const ARM: Ring[] = [
  [0, 0.02, 0.02, 0.02], [0.04, 0.052, 0.052, 0.052], [0.14, 0.05, 0.053, 0.052], [0.28, 0.044, 0.05, 0.047], [0.42, 0.037, 0.04, 0.039], [0.5, 0.036, 0.036, 0.039],
  [0.58, 0.042, 0.042, 0.039], [0.7, 0.039, 0.038, 0.036], [0.86, 0.029, 0.027, 0.027], [1, 0.026, 0.023, 0.023],
];
const SLEEVE: Ring[] = [[0, 0.02, 0.02, 0.02], [0.03, 0.064, 0.066, 0.066], [0.12, 0.068, 0.07, 0.068], [0.29, 0.063, 0.066, 0.064], [0.3, 0.04, 0.04, 0.04]];
const LEG: Ring[] = [
  [0, 0.05, 0.05, 0.05], [0.1, 0.086, 0.09, 0.09], [0.25, 0.079, 0.088, 0.082], [0.4, 0.062, 0.068, 0.06], [0.48, 0.054, 0.06, 0.049], [0.53, 0.051, 0.056, 0.047],
  [0.6, 0.052, 0.045, 0.06], [0.68, 0.054, 0.041, 0.069], [0.79, 0.045, 0.036, 0.054], [0.9, 0.034, 0.032, 0.036], [1, 0.034, 0.034, 0.036],
];
const SHORTS: Ring[] = [[0, 0.06, 0.06, 0.07], [0.04, 0.1, 0.098, 0.115], [0.16, 0.108, 0.106, 0.11], [0.33, 0.106, 0.106, 0.104], [0.335, 0.08, 0.08, 0.08]];
const SOCK: Ring[] = [[0.84, 0.036, 0.034, 0.038], [0.845, 0.043, 0.04, 0.047], [0.93, 0.038, 0.037, 0.04], [1, 0.039, 0.039, 0.042]];
const SHIRT: Ring[] = [
  [0, 0.12, 0.09, 0.1], [0.01, 0.182, 0.128, 0.136], [0.16, 0.168, 0.116, 0.122], [0.36, 0.152, 0.1, 0.096], [0.55, 0.168, 0.113, 0.104], [0.74, 0.192, 0.116, 0.108],
  [0.86, 0.186, 0.098, 0.1], [0.94, 0.122, 0.074, 0.084], [1, 0.062, 0.056, 0.062],
];

function lathe(profile: [number, number][], segs = 20): THREE.LatheGeometry {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs);
}

/** Stroke as the figure needs it: times relative to the contact, ball in world coordinates. */
export interface BodyStroke {
  kind: StrokeKind;
  slice: boolean;
  since: number;
  forward: number | null;
  ball: THREE.Vector3;
}

export class Humanoid {
  readonly root = new THREE.Group();
  readonly hips = new THREE.Group();
  readonly j = {} as Record<Joint, THREE.Group>;
  readonly racket: THREE.Group | null;
  readonly hand: THREE.Group;
  base: Base = 'ready';
  /** Running speed 0..1 and direction (-1 left, +1 right in the figure's frame). */
  private run = 0;
  private runDir = 0;
  private phase = 0;
  private stroke: BodyStroke | null = null;
  private strokeW = 0; // 0 = ready position, 1 = racket fully on the stroke path
  private from: Grip | null = null;
  private grip: Grip | null = null;
  /** Ball held in the left hand before the toss (world position). */
  holding: THREE.Vector3 | null = null;
  private readonly skins: { skin: Skin; curve: Bent; front: 'arm' | 'leg'; side: 'L' | 'R' }[] = [];
  private readonly shirt: Skin;
  private readonly spineCurve = new THREE.CatmullRomCurve3([0, 1, 2, 3, 4].map(() => new THREE.Vector3()));
  private readonly pose = zero();
  private lookYaw = 0;
  private lookPitch = 0;
  private lastPos = new THREE.Vector3();
  private time = Math.random() * 10;
  /** Live racket arm: rotation of the arm+racket (three.js axes, in the figure frame), overrides the right arm. */
  live: THREE.Quaternion | null = null;

  constructor(kit: Kit, withRacket = true) {
    const mat = (color: number, rough = 0.75, extra: THREE.MeshStandardMaterialParameters = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
    const skin = new THREE.MeshPhysicalMaterial({ color: kit.skin, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffd0b0) });
    const shirt = new THREE.MeshPhysicalMaterial({ color: kit.shirt, roughness: 0.8, sheen: 1, sheenRoughness: 0.6, sheenColor: new THREE.Color(kit.shirt).lerp(new THREE.Color(0xffffff), 0.4) });
    const shorts = mat(kit.shorts, 0.8);
    const hair = mat(kit.hair, 0.6);
    const shoes = mat(kit.shoes, 0.5);
    const sole = mat(0xf3f4f6, 0.7);
    const sock = mat(kit.socks ?? 0xf9fafb, 0.9);
    const accent = mat(kit.accent, 0.5);

    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      geo.computeBoundingSphere();
      mesh.castShadow = geo.boundingSphere!.radius > 0.045; // eyes, ears and nose need no shadow of their own
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const joint = (name: Joint, parent: THREE.Object3D, x: number, y: number, z = 0) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      parent.add(g);
      this.j[name] = g;
      return g;
    };

    this.root.add(this.hips);
    this.hips.position.y = 0.95;
    // pelvis / shorts
    const pelvis = add(this.hips, lathe([[0.001, -0.12], [0.13, -0.11], [0.16, -0.05], [0.15, 0], [0.1, 0.04], [0.001, 0.05]]), shorts);
    pelvis.scale.z = 0.72;

    const spine = joint('spine', this.hips, 0, 0.08);
    this.shirt = new Skin(SHIRT, 24, shirt);
    this.root.add(this.shirt.mesh);

    const neck = joint('neck', spine, 0, 0.5);
    add(neck, new THREE.CylinderGeometry(0.048, 0.055, 0.1, 12), skin, 0, 0.04);
    const head = add(neck, new THREE.SphereGeometry(0.1, 24, 18), skin, 0, 0.17, -0.005);
    head.scale.set(0.88, 1.12, 1);
    // jaw / chin
    add(neck, new THREE.SphereGeometry(0.068, 16, 12), skin, 0, 0.115, -0.03).scale.set(1, 0.9, 1);
    const nose = add(neck, new THREE.ConeGeometry(0.015, 0.04, 8), skin, 0, 0.165, -0.103);
    nose.rotation.x = -Math.PI / 2 + 0.3;
    for (const s of [-1, 1]) add(neck, new THREE.SphereGeometry(0.02, 8, 8), skin, s * 0.088, 0.165, 0.005).scale.set(0.5, 1, 0.8);
    // eyes, brows, mouth
    const eyeW = mat(0xf4f1ec, 0.3);
    const dark = mat(0x2a1c14, 0.4);
    const lip = mat(new THREE.Color(kit.skin).multiplyScalar(0.72).getHex(), 0.6);
    for (const s of [-1, 1]) {
      add(neck, new THREE.SphereGeometry(0.0135, 10, 8), eyeW, s * 0.034, 0.182, -0.087).scale.set(1.15, 0.7, 0.6);
      add(neck, new THREE.SphereGeometry(0.0065, 8, 6), dark, s * 0.034, 0.182, -0.0945).scale.z = 0.5;
      add(neck, new THREE.BoxGeometry(0.03, 0.006, 0.01), hair, s * 0.035, 0.203, -0.09).rotation.z = -s * 0.12;
    }
    add(neck, new THREE.SphereGeometry(0.02, 10, 6), lip, 0, 0.112, -0.09).scale.set(1.1, 0.28, 0.4);
    const hairCap = add(neck, new THREE.SphereGeometry(0.104, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, 0, 0.185, 0.008);
    hairCap.scale.set(0.9, 1.08, 1.04);
    hairCap.rotation.x = -0.25;
    if (kit.cap) {
      const capM = add(neck, new THREE.SphereGeometry(0.108, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), accent, 0, 0.2, 0);
      capM.scale.set(0.92, 0.9, 1.02);
      const bill = add(neck, new THREE.CylinderGeometry(0.09, 0.09, 0.008, 20, 1, false, -Math.PI / 2, Math.PI), accent, 0, 0.2, -0.06);
      bill.scale.set(0.9, 1, 0.9);
      bill.rotation.x = 0.12;
    } else {
      const band = add(neck, new THREE.TorusGeometry(0.094, 0.012, 8, 28), accent, 0, 0.215, 0);
      band.rotation.x = Math.PI / 2 - 0.15;
      band.scale.set(0.92, 1.06, 1);
    }

    for (const s of [-1, 1] as const) {
      const L = s < 0;
      const sh = joint(L ? 'shoulderL' : 'shoulderR', spine, s * 0.2, 0.43);
      const armC = new Bent();
      for (const [rings, m] of [[ARM, skin], [SLEEVE, shirt]] as const) this.skins.push({ skin: new Skin([...rings], 14, m), curve: armC, front: 'arm', side: L ? 'L' : 'R' });
      const el = joint(L ? 'elbowL' : 'elbowR', sh, 0, -0.28);
      const wr = joint(L ? 'wristL' : 'wristR', el, 0, -0.26);
      add(wr, capsule(0.04, 0.02), accent, 0, 0.035); // wristband
      add(wr, !L && withRacket ? gripHand() : openHand(L ? -1 : 1), skin);
      if (!L) this.hand = wr;

      const hip = joint(L ? 'hipL' : 'hipR', this.hips, s * 0.09, -0.06);
      const legC = new Bent();
      for (const [rings, m] of [[LEG, skin], [SHORTS, shorts], [SOCK, sock]] as const) this.skins.push({ skin: new Skin([...rings], 16, m), curve: legC, front: 'leg', side: L ? 'L' : 'R' });
      const kn = joint(L ? 'kneeL' : 'kneeR', hip, 0, -0.42);
      const an = joint(L ? 'ankleL' : 'ankleR', kn, 0, -0.41);
      const shoe = add(an, new THREE.CapsuleGeometry(0.045, 0.16, 6, 12), shoes, 0, -0.025, -0.045);
      shoe.rotation.x = Math.PI / 2;
      shoe.scale.set(1.05, 1, 0.85);
      const so = add(an, new THREE.BoxGeometry(0.095, 0.022, 0.27), sole, 0, -0.055, -0.045);
      so.castShadow = false;
    }
    for (const s of this.skins) this.root.add(s.skin.mesh);
    this.hand ??= new THREE.Group();
    if (withRacket) {
      this.racket = makeRacket();
      this.racket.position.set(0, -0.06, 0);
      this.hand.add(this.racket);
    } else this.racket = null;
  }

  /** Stroke in progress (every frame), or null. */
  play(s: BodyStroke | null): void {
    if (s && s.forward !== null && (!this.stroke || this.stroke.forward === null || s.forward < this.stroke.forward)) this.from = this.grip; // forward swing starts where the racket is now
    this.stroke = s;
  }

  /** Middle of the strings in world coordinates. */
  racketHead(out = new THREE.Vector3()): THREE.Vector3 {
    return this.hand.localToWorld(out.set(0, -HEAD, 0));
  }

  /** Where the figure looks (world position), e.g. the ball. */
  lookAt(target: THREE.Vector3): void {
    const local = this.root.worldToLocal(target.clone());
    const yaw = Math.atan2(-local.x, -local.z);
    const pitch = Math.atan2(local.y - 1.65, Math.hypot(local.x, local.z));
    this.lookYaw = THREE.MathUtils.clamp(yaw, -1.1, 1.1);
    this.lookPitch = THREE.MathUtils.clamp(pitch, -0.6, 0.6);
  }

  update(dt: number): void {
    this.time += dt;
    // locomotion from the root movement (figure frame)
    const p = this.root.position;
    const vel = p.clone().sub(this.lastPos).divideScalar(Math.max(dt, 1e-3));
    this.lastPos.copy(p);
    if (vel.length() > 20) vel.set(0, 0, 0); // teleport
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.root.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.root.quaternion);
    const speed = Math.hypot(vel.x, vel.z);
    const targetRun = this.base === 'ready' ? THREE.MathUtils.clamp(speed / 5, 0, 1) : 0;
    this.run = lerp(this.run, targetRun, Math.min(1, dt * 8));
    const lat = vel.dot(right);
    this.runDir = lerp(this.runDir, speed > 0.3 ? lat / speed : 0, Math.min(1, dt * 6));
    this.phase += dt * (4 + 7 * this.run) * (speed > 0.2 ? 1 : 0);
    void fwd;

    const P = this.pose;
    for (const j of JOINTS) P[j].fill(0);
    P.y = 0;
    blend(P, this.base === 'sit' ? SIT : this.base === 'crouch' ? CROUCH : this.base === 'stand' ? STAND : READY, 1);
    if (this.base === 'ready') {
      // idle: small bounce on the toes
      const b = Math.sin(this.time * 5.5) * 0.012 * (1 - this.run);
      P.y += b;
      const r = this.run;
      if (r > 0.02) {
        const s = Math.sin(this.phase);
        const c = Math.cos(this.phase);
        // side-step run: hips turn towards the running direction (handled via the whole body below)
        P.hipL[0] += 0.75 * s * r;
        P.hipR[0] -= 0.75 * s * r;
        P.kneeL[0] -= 0.9 * Math.max(0, -c) * r;
        P.kneeR[0] -= 0.9 * Math.max(0, c) * r;
        P.shoulderL[0] -= 0.5 * s * r;
        P.elbowL[0] += 0.2 * r;
        P.spine[0] -= 0.12 * r;
        P.y += (Math.abs(Math.sin(this.phase)) * 0.05 - 0.02) * r;
      }
      P.spine[1] -= this.runDir * 0.35 * r;
    }
    // body turn of the stroke
    const st = this.stroke;
    const active = st && st.since < FOLLOW + 0.08;
    if (!st || !active) this.strokeW = Math.max(0, this.strokeW - dt / 0.35);
    else if (st.forward === null) this.strokeW = st.since > -1 ? Math.min(1, this.strokeW + dt / 0.4) : Math.max(0, this.strokeW - dt / 0.35);
    else this.strokeW = st.since < 0 ? Math.max(this.strokeW, st.forward) : 1;
    // a tap must show at once: the forward swing starts fast, only taking back and relaxing are soft
    const w = st && active && st.forward !== null ? 1 - (1 - this.strokeW) ** 2.5 : smooth(this.strokeW);
    if (st && w > 0) {
      const [back, contact, follow] = STROKES[st.kind];
      const tmp = zero();
      for (const jn of JOINTS) tmp[jn] = [...P[jn]] as E;
      tmp.y = P.y;
      blend(tmp, back, 1);
      if (st.forward !== null) blend(tmp, contact, smooth(st.forward));
      if (st.since > 0) blend(tmp, follow, smooth(Math.min(1, st.since / FOLLOW)));
      const low = THREE.MathUtils.clamp((0.95 - this.root.worldToLocal(st.ball.clone()).y) / 0.7, 0, 1); // low ball: down in the knees
      if (low > 0 && st.kind !== 'serve') blend(tmp, KNEES, low * (st.since > 0 ? 1 - smooth(Math.min(1, st.since / FOLLOW)) : 1));
      if (this.run > 0.35 && low < 0.3 && st.kind !== 'serve') for (const jn of ['hipL', 'hipR', 'kneeL', 'kneeR'] as const) tmp[jn] = P[jn]; // still running: legs keep running
      blend(P, tmp, w);
    }
    // head tracks the target
    P.neck[1] += this.lookYaw - P.spine[1] * 0.7;
    P.neck[0] += -this.lookPitch * 0.6;
    // human range of motion: no hyperextended elbows/knees, no impossible shoulder or wrist angles
    for (const jn of JOINTS) clampJoint(jn, P[jn]);

    this.hips.position.y = 0.95 + P.y;
    this.root.rotation.y = this.root.rotation.y; // root yaw set by the owner
    for (const jn of JOINTS) {
      const v = P[jn];
      this.j[jn].rotation.set(v[0], v[1], v[2]);
    }
    if (this.live) this.applyLive();
    this.root.updateMatrixWorld(true);
    this.solveArms(w);
    this.layskins();
  }

  /** Position of a joint (plus a local offset) in the figure's frame. */
  private at(j: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Vector3 {
    return this.root.worldToLocal(j.localToWorld(new THREE.Vector3(x, y, z)));
  }

  /** Racket arm along the stroke path; second hand on the grip for the backhand; left hand holds the ball before the toss. */
  private solveArms(w: number): void {
    const st = this.stroke;
    const rootInv = this.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    const handQ = rootInv.clone().multiply(this.hand.getWorldQuaternion(new THREE.Quaternion()));
    const rest: Grip = { w: this.at(this.hand), a: DOWN.clone().applyQuaternion(handQ), n: new THREE.Vector3(0, 0, 1).applyQuaternion(handQ) };
    let g = rest;
    if (this.racket && st && w > 0) {
      // with a live sensor the player's own movement leads; the path only pulls the strings onto the ball at contact
      const k = this.live ? (st.forward === null ? 0 : smooth(Math.max(0, 1 - Math.abs(st.since) / 0.11))) : w;
      if (k > 0) {
        const ball = this.root.worldToLocal(st.ball.clone());
        const p = strokeGrip(st.kind, st.slice, { back: 1, forward: st.forward, since: st.since }, ball, this.at(this.j.shoulderR), rest, this.from);
        g = { w: rest.w.clone().lerp(p.w, k), a: rest.a.clone().lerp(p.a, k).normalize(), n: rest.n.clone().lerp(p.n, k).normalize() };
        this.reach('R', g.w, st.kind === 'serve' ? new THREE.Vector3(1, -0.2, 0.3) : new THREE.Vector3(st.kind === 'forehand' ? 0.35 : 0.1, -1, 0.45));
        const y = g.a.clone().negate();
        const z = g.n.clone().addScaledVector(y, -g.n.dot(y)).normalize();
        this.turn(this.hand, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z)));
        if (st.kind === 'backhand' && !st.slice && !this.live) this.reach('L', this.at(this.j.wristL).lerp(this.at(this.hand, 0.0, -0.13, 0.0).add(new THREE.Vector3(-0.01, 0.02, 0.03)), k), new THREE.Vector3(-0.35, -1, 0.3));
      }
    }
    this.grip = g;
    if (this.holding) this.reach('L', this.root.worldToLocal(this.holding.clone()).add(new THREE.Vector3(0, -0.045, 0.07)), new THREE.Vector3(-0.4, -1, 0.3));
  }

  /** Turns shoulder and elbow so that the wrist is at `to` (figure frame), elbow pointing towards `pole`. */
  private reach(side: 'L' | 'R', to: THREE.Vector3, pole: THREE.Vector3): void {
    const sh = this.j[side === 'L' ? 'shoulderL' : 'shoulderR'];
    const el = this.j[side === 'L' ? 'elbowL' : 'elbowR'];
    const s = this.at(sh);
    const wrist = to.clone();
    const e = new THREE.Vector3();
    elbowOf(s, wrist, UPPER_ARM, FOREARM, pole, e);
    const up = s.clone().sub(e).normalize(); // local +y of the upper arm
    const fore = wrist.clone().sub(e).normalize();
    const bend = Math.acos(THREE.MathUtils.clamp(-fore.dot(up), -1, 1));
    const z = fore.clone().addScaledVector(up, -fore.dot(up)).negate(); // the forearm bends towards local -z
    if (z.lengthSq() < 1e-8) z.set(0, 0, 1).addScaledVector(up, -up.z);
    z.normalize();
    this.turn(sh, new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(z), up, z)));
    el.rotation.set(bend, 0, 0);
    sh.updateMatrixWorld(true);
  }

  /** Sets a joint's orientation given in the figure frame. */
  private turn(j: THREE.Object3D, q: THREE.Quaternion): void {
    const parent = this.root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(j.parent!.getWorldQuaternion(new THREE.Quaternion()));
    j.quaternion.copy(parent.invert().multiply(q));
    j.updateMatrixWorld(true);
  }

  /** Lays the skins over the finished pose. */
  private layskins(): void {
    const dir = (j: THREE.Object3D, x: number, y: number, z: number) => this.at(j, x, y, z).sub(this.at(j)).normalize();
    for (const { skin, curve, front, side } of this.skins) {
      const [a, b, c] = front === 'arm'
        ? ([`shoulder${side}`, `elbow${side}`, `wrist${side}`] as const) : ([`hip${side}`, `knee${side}`, `ankle${side}`] as const);
      curve.a.copy(this.at(this.j[a]));
      curve.b.copy(this.at(this.j[b]));
      curve.c.copy(this.at(this.j[c]));
      skin.update(curve, dir(this.j[a], 0, 0, -1), dir(this.j[b], 0, 0, -1));
    }
    const pts = this.spineCurve.points;
    pts[0]!.copy(this.at(this.hips, 0, -0.07, 0));
    pts[1]!.copy(this.at(this.hips, 0, 0.09, 0));
    pts[2]!.copy(this.at(this.j.spine, 0, 0.17, 0));
    pts[3]!.copy(this.at(this.j.spine, 0, 0.35, 0));
    pts[4]!.copy(this.at(this.j.spine, 0, 0.52, 0));
    this.shirt.update(this.spineCurve, dir(this.hips, 0, 0, -1), dir(this.j.spine, 0, 0, -1));
  }

  /**
   * Live racket arm: the hand (and racket) follows the sensor orientation, distributed over the chain like a real arm:
   * a relaxed elbow bend, the upper arm only where a shoulder can reach, humeral rotation limited, remaining twist in
   * the forearm (pronation/supination) and the rest in the wrist, each clamped to human range. When the sensor asks
   * for more than the anatomy allows, the racket stops at the limit instead of the arm breaking.
   */
  private applyLive(): void {
    const sh = this.j.shoulderR;
    const el = this.j.elbowR;
    const wr = this.j.wristR;
    // target hand orientation in the shoulder's parent (torso) frame; neutral = arm forward, string face horizontal
    const want = new THREE.Quaternion().multiplyQuaternions(this.live!, new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2));
    const parent = new THREE.Quaternion();
    sh.parent!.getWorldQuaternion(parent);
    const rootQ = new THREE.Quaternion();
    this.root.getWorldQuaternion(rootQ);
    const target = parent.invert().multiply(rootQ.multiply(want));

    // 1) elbow: relaxed bend; the shoulder solves for the rest so the hand still points where the sensor points
    const elQ = new THREE.Quaternion().setFromAxisAngle(X, LIVE_ELBOW_BEND);
    let shQ = target.clone().multiply(elQ.clone().invert());

    // 2) shoulder swing: keep the upper arm inside the reachable cone
    const dir = DOWN.clone().applyQuaternion(shQ);
    clampArmDirection(dir, 1);
    const swing = new THREE.Quaternion().setFromUnitVectors(DOWN, dir);
    // 3) humeral rotation (twist about the upper arm), limited; the excess goes to the forearm
    const twistTotal = wrapPi(twistAngleY(swing.clone().invert().multiply(shQ)));
    const shTwist = THREE.MathUtils.clamp(twistTotal, -SHOULDER_TWIST, SHOULDER_TWIST);
    shQ = swing.multiply(new THREE.Quaternion().setFromAxisAngle(Y, shTwist));
    const foreTwist = THREE.MathUtils.clamp(twistTotal - shTwist, -FOREARM_TWIST, FOREARM_TWIST);
    elQ.multiply(new THREE.Quaternion().setFromAxisAngle(Y, foreTwist));

    // 4) wrist takes what is left, within its range
    const rest = shQ.clone().multiply(elQ).invert().multiply(target);
    const e = new THREE.Euler().setFromQuaternion(rest, 'XYZ');
    const we = clampJoint('wristR', [e.x, e.y, e.z]);

    sh.quaternion.copy(shQ);
    el.quaternion.copy(elQ);
    wr.rotation.set(we[0], we[1], we[2]);
  }
}
