/**
 * Footballer: continuous skins over a small skeleton, posed anew every frame. The feet follow the ground (a foot that
 * carries weight does not slide), arms and trunk swing against them; kicks, headers, slides, dives, throw-ins and
 * falls are laid over the run and meet the ball where the match says. Origin = on the grass under the pelvis, facing +z,
 * so the right side is -x.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { openHand } from '../../tennis/src/gfx/hand.ts';
import { Bent, joint, Skin, type Ring } from '../../tennis/src/gfx/skin.ts';
import { canvas, tex } from '../../tennis/src/gfx/textures.ts';
import { Act, SLIDE_S, type ActId } from './core/match.ts';

type V = THREE.Vector3;
const v3 = (x = 0, y = 0, z = 0): V => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = (k: number): number => {
  const c = clamp(k, 0, 1);
  return c * c * (3 - 2 * c);
};
/** 0 before a, 1 after b. */
const ramp = (t: number, a: number, b: number): number => smooth((t - a) / (b - a));

/** Everything needed to draw one person; plain numbers, so a replay can store and mix them. */
export interface Look {
  x: number;
  z: number;
  vx: number;
  vz: number;
  face: number;
  ph: number;
  act: ActId;
  t: number;
  ax: number;
  ay: number;
  az: number;
  /** Dive to +z or -z. */
  side: number;
}

export interface Outfit {
  shirt: string;
  trim: string;
  shorts: string;
  socks: string;
  number: string;
  num: number;
  name: string;
  skin: number;
  hair: number;
  cut: number;
  shoes: number;
  stripes?: boolean;
  /** Keeper: long sleeves and gloves. */
  keeper?: boolean;
  height?: number;
}

const THIGH = 0.43;
const SHIN = 0.42;
const UPPER = 0.29;
const FORE = 0.26;
const ANKLE = 0.085;

const ARM: Ring[] = [
  [0, 0.02, 0.02, 0.02], [0.04, 0.05, 0.052, 0.052], [0.14, 0.049, 0.053, 0.052], [0.28, 0.042, 0.049, 0.046], [0.42, 0.036, 0.039, 0.038], [0.5, 0.035, 0.036, 0.038],
  [0.58, 0.041, 0.041, 0.038], [0.7, 0.038, 0.037, 0.035], [0.86, 0.029, 0.027, 0.027], [1, 0.026, 0.023, 0.023],
];
const SLEEVE: Ring[] = [[0, 0.02, 0.02, 0.02], [0.03, 0.062, 0.066, 0.066], [0.12, 0.067, 0.071, 0.069], [0.3, 0.064, 0.069, 0.066], [0.31, 0.04, 0.04, 0.04]];
const LONG: Ring[] = [[0, 0.02, 0.02, 0.02], [0.03, 0.062, 0.066, 0.066], [0.14, 0.06, 0.065, 0.063], [0.45, 0.047, 0.051, 0.05], [0.6, 0.05, 0.05, 0.047], [0.95, 0.036, 0.036, 0.035], [1, 0.034, 0.033, 0.033]];
const LEG: Ring[] = [
  [0, 0.05, 0.05, 0.05], [0.1, 0.088, 0.093, 0.093], [0.25, 0.082, 0.093, 0.085], [0.4, 0.064, 0.072, 0.061], [0.48, 0.055, 0.062, 0.05], [0.53, 0.052, 0.058, 0.048],
  [0.575, 0.053, 0.048, 0.056], [0.58, 0.057, 0.051, 0.06], [0.68, 0.06, 0.048, 0.076], [0.79, 0.051, 0.044, 0.061], [0.9, 0.04, 0.038, 0.043], [1, 0.038, 0.039, 0.043],
];
const SHORTS: Ring[] = [[0, 0.07, 0.07, 0.08], [0.04, 0.104, 0.1, 0.12], [0.18, 0.108, 0.106, 0.112], [0.35, 0.106, 0.108, 0.102], [0.39, 0.105, 0.108, 0.1], [0.395, 0.074, 0.076, 0.07]];
const SHIRT: Ring[] = [
  [0, 0.15, 0.11, 0.12], [0.01, 0.208, 0.146, 0.158], [0.16, 0.192, 0.134, 0.14], [0.36, 0.168, 0.114, 0.106], [0.55, 0.18, 0.121, 0.112], [0.74, 0.2, 0.121, 0.114],
  [0.86, 0.19, 0.1, 0.104], [0.94, 0.122, 0.074, 0.084], [1, 0.062, 0.056, 0.062],
];

/** u = around (0.25 front, 0.75 back), v = pelvis to neck. */
function shirtTexture(o: Outfit): THREE.CanvasTexture {
  const [c, g] = canvas(512, 256);
  g.fillStyle = o.shirt;
  g.fillRect(0, 0, 512, 256);
  if (o.stripes) {
    g.fillStyle = o.trim;
    g.globalAlpha = 0.9;
    for (let i = 0; i < 8; i++) g.fillRect(i * 64 + 21, 0, 22, 256);
    g.globalAlpha = 1;
  }
  // folds and darker sides: cloth, not plastic
  const shade = g.createLinearGradient(0, 0, 512, 0);
  for (const [at, a] of [[0, 0.22], [0.12, 0], [0.38, 0], [0.5, 0.22], [0.62, 0], [0.88, 0], [1, 0.22]] as const) shade.addColorStop(at, `rgba(0,0,0,${a})`);
  g.fillStyle = shade;
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = 'rgba(0,0,0,.09)';
  g.lineWidth = 5;
  for (let i = 0; i < 14; i++) {
    const x = (i * 97) % 512;
    g.beginPath();
    g.moveTo(x, 256);
    g.quadraticCurveTo(x + 24, 200, x + ((i * 31) % 40) - 20, 150);
    g.stroke();
  }
  g.fillStyle = o.trim;
  g.fillRect(0, 0, 512, 12); // collar
  const text = (s: string, x: number, y: number, px: number, width: number): void => {
    g.save();
    g.translate(x, y);
    g.font = `800 ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
    g.textAlign = 'center';
    g.lineWidth = 5;
    g.strokeStyle = o.stripes ? o.shirt : 'rgba(0,0,0,.25)';
    g.strokeText(s, 0, 0, width);
    g.fillStyle = o.number;
    g.fillText(s, 0, 0, width);
    g.restore();
  };
  if (o.stripes) {
    g.fillStyle = o.shirt;
    g.fillRect(320, 48, 128, 128);
  }
  if (o.num) {
    text(o.name.toUpperCase(), 384, 72, 25, 120);
    text(String(o.num), 384, 164, 100, 110);
    text(String(o.num), 152, 100, 36, 40);
  }
  return tex(c);
}
/** v runs down the leg: skin, then the sock with two rings. */
function legTexture(o: Outfit): THREE.CanvasTexture {
  const [c, g] = canvas(8, 256);
  g.fillStyle = `#${new THREE.Color(o.skin).getHexString()}`;
  g.fillRect(0, 0, 8, 256);
  const y = (v: number): number => 256 * (1 - v);
  g.fillStyle = o.socks;
  g.fillRect(0, 0, 8, y(0.577));
  g.fillStyle = o.trim;
  g.fillRect(0, y(0.61), 8, 4);
  g.fillRect(0, y(0.635), 8, 4);
  return tex(c);
}

/** Several shapes with their own colour as one mesh: one draw call. */
function merged(parts: [THREE.BufferGeometry, THREE.ColorRepresentation][]): THREE.BufferGeometry {
  return mergeGeometries(parts.map(([g, colour]) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.deleteAttribute('uv');
    const c = new THREE.Color(colour);
    const a = new Float32Array(n.attributes.position!.count * 3);
    for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
    n.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return n;
  }))!;
}
const ball = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, w = 16, h = 12): THREE.BufferGeometry =>
  new THREE.SphereGeometry(r, w, h).scale(sx, sy, sz).translate(x, y, z);

/** Skull and jaw in one smooth piece: narrower and further forward towards the chin. */
function skull(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.1, 30, 24);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const low = clamp(-y / 0.1, 0, 1);
    const wide = Math.sqrt(low) * 0.16 * low; // keeps the jaw angular
    p.setXYZ(i, x * (0.86 - 0.2 * low + wide), 0.15 + y * (y < 0 ? 1.14 : 1.1), z * (1 - 0.18 * low + wide) + 0.024 * low);
  }
  g.computeVertexNormals();
  return g;
}
/** Head with face, looking to +z; origin = top of the neck. */
function headGeometry(o: Outfit): THREE.BufferGeometry {
  const skin = new THREE.Color(o.skin);
  const lip = skin.clone().multiplyScalar(0.7);
  const shadow = skin.clone().multiplyScalar(0.86);
  const p: [THREE.BufferGeometry, THREE.ColorRepresentation][] = [
    [new THREE.CylinderGeometry(0.05, 0.058, 0.13, 14, 1, true).translate(0, 0.0, -0.012), shadow],
    [skull(), skin],
    [new THREE.ConeGeometry(0.0145, 0.042, 8).rotateX(Math.PI / 2 - 0.5).translate(0, 0.137, 0.103), skin],
    [ball(0.012, 1.3, 0.7, 0.9, 0, 0.125, 0.105, 8, 6), skin],
    [ball(0.018, 1.25, 0.3, 0.5, 0, 0.093, 0.089, 10, 6), lip],
  ];
  for (const s of [-1, 1]) {
    p.push([ball(0.02, 0.45, 1.05, 0.75, s * 0.086, 0.138, -0.008, 8, 8), shadow]);
    p.push([ball(0.017, 1.15, 0.7, 0.5, s * 0.032, 0.157, 0.083, 10, 8), shadow]);
    p.push([ball(0.0125, 1.1, 0.72, 0.6, s * 0.032, 0.156, 0.0885, 10, 8), 0xf4f1ec]);
    p.push([ball(0.0062, 1, 1, 0.6, s * 0.032, 0.156, 0.0955, 8, 6), 0x2a1c14]);
    p.push([new THREE.BoxGeometry(0.03, 0.007, 0.012).rotateZ(-s * 0.12).translate(s * 0.034, 0.177, 0.088), o.hair]);
  }
  const cap = (grow: number, to: number, tilt: number): THREE.BufferGeometry =>
    new THREE.SphereGeometry(0.102 + grow, 24, 14, 0, Math.PI * 2, 0, Math.PI * to).scale(0.88, 1.08, 1.02).rotateX(tilt).translate(0, 0.157, -0.006);
  if (o.cut === 4) p.push([cap(0.0005, 0.4, -0.9), skin.clone().multiplyScalar(0.93)]);
  else p.push([cap(o.cut === 1 ? 0.002 : 0.006, 0.5, -0.72), o.hair]);
  if (o.cut === 2) p.push([ball(0.03, 1, 1, 1, 0, 0.19, -0.115, 10, 8), o.hair], [new THREE.CapsuleGeometry(0.017, 0.07, 4, 8).rotateX(0.5).translate(0, 0.14, -0.135), o.hair]);
  if (o.cut === 3) for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const k = 0.15 + (i / 26) * 0.95;
    p.push([ball(0.026, 1, 1, 1, Math.cos(a) * Math.sin(k) * 0.093, 0.172 + Math.cos(k) * 0.098, Math.sin(a) * Math.sin(k) * 0.1 - 0.02, 7, 5), o.hair]);
  }
  return merged(p);
}
/** Football boot, toes to +z, origin = ankle. */
function bootGeometry(colour: number): THREE.BufferGeometry {
  const p: [THREE.BufferGeometry, THREE.ColorRepresentation][] = [
    [new THREE.CapsuleGeometry(0.041, 0.155, 6, 12).rotateX(Math.PI / 2).scale(1, 0.95, 1).translate(0, -0.032, 0.055), colour],
    [ball(0.043, 1, 1.05, 1.1, 0, -0.018, -0.02, 12, 8), colour],
    [new THREE.CapsuleGeometry(0.036, 0.15, 4, 12).rotateX(Math.PI / 2).scale(1, 0.2, 1).translate(0, -0.066, 0.052), 0xf1f5f9],
    [new THREE.BoxGeometry(0.036, 0.008, 0.075).rotateX(0.35).translate(0, 0.004, 0.055), 0xf8fafc],
  ];
  for (const [x, z] of [[-0.025, 0.13], [0.025, 0.13], [-0.025, 0.07], [0.025, 0.07], [-0.022, -0.04], [0.022, -0.04]] as const) p.push([new THREE.CylinderGeometry(0.006, 0.005, 0.013, 5).translate(x, -0.079, z), 0x94a3b8]);
  return merged(p);
}

interface Side {
  s: -1 | 1;
  leg: Bent;
  arm: Bent;
  boot: THREE.Mesh;
  hand: THREE.Mesh;
  skins: { skin: Skin; arm: boolean }[];
}
/** Where ankles, hands and pelvis want to be, in the frame of the figure. */
interface Aim {
  pelvis: V;
  /** Direction of the spine and of the chest. */
  up: V;
  front: V;
  feet: [V, V];
  /** Boot pitch: + toes up. */
  toes: [number, number];
  hands: [V, V];
  elbows: [V, V];
  look: V | null;
}
const shared = new Map<string, THREE.Material>();
const once = (key: string, make: () => THREE.Material): THREE.Material => {
  if (!shared.has(key)) shared.set(key, make());
  return shared.get(key)!;
};
const DOWN = v3(0, -1, 0);

export class Figure {
  readonly root = new THREE.Group();
  private readonly sides: [Side, Side];
  private readonly torso: Skin;
  private readonly spine = new THREE.CatmullRomCurve3([v3(), v3(), v3(), v3(), v3()]);
  private readonly head: THREE.Mesh;
  private readonly scale: number;
  private lean = v3();
  private lastV = v3();

  constructor(o: Outfit) {
    const cloth = (map: THREE.Texture | null, colour: string): THREE.Material => new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : colour, roughness: 0.78 });
    const paint = once('paint', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    const key = `${o.skin}${o.socks}${o.trim}`;
    const legM = once(`leg${key}`, () => cloth(legTexture(o), ''));
    const skinM = once(`skin${o.skin}`, () => new THREE.MeshStandardMaterial({ color: o.skin, roughness: 0.58 }));
    const sleeveM = once(`sleeve${o.shirt}`, () => cloth(null, o.shirt));
    const shortsM = once(`shorts${o.shorts}`, () => cloth(null, o.shorts));
    const gloveM = once('glove', () => new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.7 }));
    this.scale = o.height ?? 1;
    this.root.scale.setScalar(this.scale);
    this.torso = new Skin(SHIRT, 22, cloth(shirtTexture(o), ''));
    this.head = new THREE.Mesh(headGeometry(o), paint);
    this.head.castShadow = this.head.receiveShadow = true;
    this.root.add(this.torso.mesh, this.head);
    const side = (s: -1 | 1): Side => {
      const boot = new THREE.Mesh(bootGeometry(o.shoes), paint);
      const hand = new THREE.Mesh(openHand(s === 1 ? 1 : -1), o.keeper ? gloveM : skinM);
      if (o.keeper) hand.scale.set(1.35, 1.25, 1.6);
      boot.castShadow = true;
      const skins = [{ skin: new Skin(LEG, 14, legM), arm: false }, { skin: new Skin(SHORTS, 16, shortsM), arm: false }];
      if (o.keeper) skins.push({ skin: new Skin(LONG, 12, sleeveM), arm: true });
      else skins.push({ skin: new Skin(ARM, 12, skinM), arm: true }, { skin: new Skin(SLEEVE, 14, sleeveM), arm: true });
      this.root.add(boot, hand, ...skins.map((k) => k.skin.mesh));
      return { s, leg: new Bent(), arm: new Bent(), boot, hand, skins };
    };
    this.sides = [side(-1), side(1)]; // right, left
  }

  /** Poses the figure; `time` only for breathing. */
  update(l: Look, dt: number, time: number): void {
    this.root.position.set(l.x, 0, l.z);
    this.root.rotation.y = l.face;
    // speeding up and braking tilt the whole body
    const v = v3(l.vx, 0, l.vz);
    if (dt > 0) {
      const a = v.clone().sub(this.lastV).divideScalar(dt).clampLength(0, 9).multiplyScalar(0.02);
      this.lean.lerp(a, 1 - Math.exp(-dt * 7));
    }
    this.lastV.copy(v);
    const a = this.run(l, time);
    const { act, t } = l;
    if (act === Act.kick) this.kick(a, l);
    else if (act === Act.head) this.header(a, l);
    else if (act === Act.slide) this.slide(a, t);
    else if (act === Act.dive) this.dive(a, l);
    else if (act === Act.throwIn) this.throwIn(a, t);
    else if (act === Act.hold) this.hold(a, t);
    else if (act === Act.fall) this.fall(a, t);
    else if (act === Act.cheer) this.cheer(a, l, time);
    this.apply(a);
  }

  /** World point in the frame of the figure. */
  private local(l: Look, x: number, y: number, z: number): V {
    const [dx, dz, s, c] = [x - l.x, z - l.z, Math.sin(l.face), Math.cos(l.face)];
    return v3(dx * c - dz * s, y, dx * s + dz * c).divideScalar(this.scale);
  }

  /** Standing, walking, running, also sideways and backwards. */
  private run(l: Look, time: number): Aim {
    const v = Math.hypot(l.vx, l.vz);
    const k = clamp(v / 7.5, 0, 1); // 1 = sprint
    const go = clamp(v / 0.7, 0, 1); // 0 = stands
    const dir = v > 0.05 ? this.local(l, l.x + l.vx / v, 0, l.z + l.vz / v).normalize() : v3(0, 0, 1);
    const cycle = 1 + 0.42 * v;
    const duty = clamp(0.64 - 0.058 * v, 0.27, 0.62); // share of the cycle a foot stands
    const reach = Math.min(1.02, duty * cycle) / this.scale;
    const breathe = Math.sin(time * 1.9 + l.x) * 0.004 * (1 - k);
    const feet: V[] = [];
    const toes: number[] = [];
    for (const i of [0, 1]) {
      const s = i ? 1 : -1;
      const u = (((l.ph + i * 0.5) % 1) + 1) % 1;
      let along: number;
      let y = ANKLE;
      let toe = 0;
      if (u < duty) {
        const q = u / duty; // on the ground: moves back exactly as fast as the body moves on
        along = reach * (0.5 - q) + 0.04 * k;
        const off = ramp(q, 0.62, 1);
        y += off * (0.04 + 0.1 * k);
        toe = lerp(0.22 * (1 - k * 0.6) * (1 - ramp(q, 0, 0.22)), -0.95, off);
      } else {
        const q = (u - duty) / (1 - duty); // through the air: heel up behind, knee forward, then out
        along = lerp(-reach / 2, reach / 2 + 0.04 * k, smooth(q)) + Math.sin(q * Math.PI) * 0.1 * k;
        y += Math.sin(Math.PI * q ** 0.75) * (0.1 + 0.42 * k * k + 0.08 * k) + (1 - ramp(q, 0, 0.4)) * (0.04 + 0.1 * k);
        toe = lerp(-0.95, 0.2, smooth(q * 1.3));
      }
      const wide = lerp(0.115, 0.05, k) + (1 - go) * 0.03;
      const p = v3(s * wide, ANKLE, i ? 0.03 : -0.03).lerp(v3(s * wide, 0, 0).addScaledVector(dir, along).setY(y), go);
      feet.push(p);
      toes.push(toe * go * Math.max(0, dir.z));
    }
    const bob = Math.cos(l.ph * Math.PI * 4 - duty * Math.PI * 2);
    const pelvis = v3(0, 0.905 - 0.02 * go - 0.055 * k - bob * 0.028 * go + breathe, 0.02 * k);
    const tilt = this.local(l, l.x + this.lean.x, 0, l.z + this.lean.z).multiplyScalar(this.scale);
    const up = v3(tilt.x, 1, 0.05 + 0.2 * k + tilt.z).normalize();
    const swing = Math.sin(l.ph * Math.PI * 2 + 0.5);
    const front = v3(swing * 0.26 * k * dir.z, 0, 1).normalize();
    const hands: V[] = [];
    for (const i of [0, 1]) {
      const s = i ? 1 : -1;
      const q = swing * s * go; // against the leg of the same side
      const bend = 0.35 + 1.25 * k;
      const upper = -0.1 + 0.14 * k + q * (0.28 + 0.62 * k);
      const fore = upper + bend + q * 0.25 * k;
      hands.push(v3(s * (0.245 - 0.07 * k * Math.max(0, q)), 1.36 - UPPER * Math.cos(upper) - FORE * Math.cos(fore), UPPER * Math.sin(upper) + FORE * Math.sin(fore) + 0.06 * k));
    }
    return { pelvis, up, front, feet: feet as [V, V], toes: toes as [number, number], hands: hands as [V, V], elbows: [v3(-0.5, -0.4, -1), v3(0.5, -0.4, -1)], look: null };
  }

  private kick(a: Aim, l: Look): void {
    const w = l.t < 0 ? ramp(l.t, -0.2, -0.08) : 1 - ramp(l.t, 0.2, 0.45);
    const b = this.local(l, l.ax, l.ay, l.az);
    b.x = clamp(b.x, -0.45, 0.45);
    b.z = clamp(b.z, 0.2, 0.75);
    const at = v3(b.x, Math.max(ANKLE + 0.02, b.y), b.z - 0.1);
    const back = v3(-0.14, 0.52, -0.5);
    const out = v3(b.x * 0.4 + 0.05, 0.78, 0.82);
    const foot = l.t < 0 ? back.clone().lerp(at, ramp(l.t, -0.11, 0)) : at.clone().lerp(out, ramp(l.t, 0, 0.16)).lerp(v3(-0.1, 0.3, 0.4), ramp(l.t, 0.2, 0.42));
    a.feet[0].lerp(foot, w);
    a.toes[0] = lerp(a.toes[0], l.t < 0.12 ? -0.75 : -0.2, w);
    a.feet[1].lerp(v3(0.13, ANKLE, b.z * 0.35 - 0.05), w); // the other foot stands beside the ball
    a.toes[1] *= 1 - w;
    a.pelvis.lerp(v3(0.05, 0.84, 0.02), w);
    a.up.lerp(v3(0.12, 1, l.t < 0 ? -0.12 : 0.1).normalize(), w * 0.9).normalize();
    a.front.lerp(v3(lerp(-0.5, 0.45, ramp(l.t, -0.1, 0.15)), 0, 1).normalize(), w).normalize();
    a.hands[1].lerp(v3(0.55, 1.28, lerp(-0.15, 0.3, ramp(l.t, -0.1, 0.15))), w * 0.85);
    a.hands[0].lerp(v3(-0.42, 1.02, lerp(0.1, -0.35, ramp(l.t, -0.1, 0.15))), w * 0.85);
    a.look = v3(b.x, b.y, b.z + 0.5);
  }
  private header(a: Aim, l: Look): void {
    const w = l.t < 0 ? ramp(l.t, -0.16, -0.05) : 1 - ramp(l.t, 0.22, 0.45);
    const jump = Math.max(0, 1 - ((l.t - 0.02) / 0.26) ** 2) * clamp(l.ay - 1.55, 0, 0.6);
    a.pelvis.y += jump;
    for (const i of [0, 1] as const) {
      a.feet[i].y += jump;
      if (jump > 0.05) a.feet[i].lerp(v3(i ? 0.1 : -0.1, 0.3 + jump, -0.22), w * 0.8);
    }
    const nod = l.t < 0 ? -0.28 : 0.34;
    a.up.lerp(v3(0, 1, nod).normalize(), w * ramp(Math.abs(l.t), -0.05, 0.1)).normalize();
    a.hands[0].lerp(v3(-0.5, 1.25 + jump, 0.12), w);
    a.hands[1].lerp(v3(0.5, 1.25 + jump, 0.12), w);
    a.look = v3(0, 1.75 + jump, 1);
  }
  private slide(a: Aim, t: number): void {
    const w = ramp(t, 0, 0.13) * (1 - ramp(t, SLIDE_S + 0.12, 1.12));
    a.pelvis.lerp(v3(0, 0.17, -0.12), w);
    a.up.lerp(v3(0.28, 0.72, -0.66).normalize(), w).normalize();
    a.feet[0].lerp(v3(-0.1, 0.13, 0.78), w);
    a.toes[0] = lerp(a.toes[0], 0.25, w);
    a.feet[1].lerp(v3(0.22, 0.1, 0.22), w);
    a.toes[1] = lerp(a.toes[1], -0.9, w);
    a.hands[1].lerp(v3(0.55, 0.06, -0.5), w);
    a.hands[0].lerp(v3(-0.5, 0.75, 0.05), w);
  }
  private dive(a: Aim, l: Look): void {
    const { t } = l;
    // side of the dive in the frame of the figure: keepers look along x
    const s = Math.sign(this.local(l, l.x, 0, l.z + l.side).x) || 1;
    const go = ramp(t, 0, 0.26);
    const up = ramp(t, 0.95, 1.5); // back on the feet
    const high = clamp((l.ay - 0.5) / 1.5, 0, 1);
    const low = 0.2; // lies on the side
    const air = Math.sin(clamp(t / 0.62, 0, 1) * Math.PI) * high * 0.45;
    const w = go * (1 - up);
    a.pelvis.lerp(v3(s * 0.12, lerp(lerp(0.9, 0.62, go), low, ramp(t, 0.22, 0.62)) + air, 0), w);
    const flat = lerp(0.45, 0.06, ramp(t, 0.1, 0.5));
    a.up.lerp(v3(s, flat + high * 0.35 * (1 - ramp(t, 0.35, 0.62)), 0.05).normalize(), w).normalize();
    const y = Math.max(0.14, lerp(l.ay, 0.16, ramp(t, 0.36, 0.72)));
    const hand = v3(s * 1.35, y, 0.12);
    a.hands[0].lerp(hand.clone().add(v3(0, 0.05, -0.06)), w);
    a.hands[1].lerp(hand.clone().add(v3(0, -0.05, 0.08)), w);
    a.elbows = [v3(0, 0.3, 1), v3(0, -0.6, 1)];
    // pushes off with the near leg, the far one trails
    const near = s > 0 ? 1 : 0;
    const base = a.pelvis.clone();
    a.feet[near].lerp(v3(base.x - s * lerp(0.05, 0.62, ramp(t, 0.12, 0.4)), Math.max(ANKLE, base.y - lerp(0.75, 0.12, ramp(t, 0.12, 0.45))), -0.16), w);
    a.feet[1 - near]!.lerp(v3(base.x - s * 0.72, Math.max(ANKLE, base.y + lerp(-0.5, 0.12, go)), 0.1), w);
    a.toes = [a.toes[0] * (1 - w) - 0.8 * w, a.toes[1] * (1 - w) - 0.8 * w];
  }
  private throwIn(a: Aim, t: number): void {
    const w = t < 0 ? 1 : 1 - ramp(t, 0.18, 0.45);
    const f = ramp(t, 0, 0.14);
    const hand = v3(0, lerp(1.95, 1.75, f), lerp(-0.12, 0.48, f));
    a.hands[0].lerp(hand.clone().setX(-0.12), w);
    a.hands[1].lerp(hand.clone().setX(0.12), w);
    a.elbows = [v3(-1, 0.1, 0.4), v3(1, 0.1, 0.4)];
    a.up.lerp(v3(0, 1, lerp(-0.18, 0.25, f)).normalize(), w).normalize();
  }
  private hold(a: Aim, t: number): void {
    const w = ramp(t, 0, 0.12);
    a.hands[0].lerp(v3(-0.12, 1.12, 0.33), w);
    a.hands[1].lerp(v3(0.12, 1.12, 0.33), w);
    a.elbows = [v3(-1, -0.7, 0), v3(1, -0.7, 0)];
  }
  private fall(a: Aim, t: number): void {
    const w = ramp(t, 0, 0.35) * (1 - ramp(t, 1.15, 1.85));
    const lie = ramp(t, 0.1, 0.5);
    a.pelvis.lerp(v3(0, lerp(0.6, 0.15, lie), 0.15), w);
    a.up.lerp(v3(0.35, lerp(0.5, 0.12, lie), 1).normalize(), w).normalize();
    a.feet[0].lerp(v3(-0.16, 0.12, -0.55), w);
    a.feet[1].lerp(v3(0.2, 0.2, -0.38), w);
    a.toes = [lerp(a.toes[0], -1.3, w), lerp(a.toes[1], -1.1, w)];
    a.hands[0].lerp(v3(-0.38, 0.06, 0.72), w);
    a.hands[1].lerp(v3(0.4, 0.06, 0.62), w);
  }
  private cheer(a: Aim, l: Look, time: number): void {
    const w = ramp(l.t, 0, 0.3);
    const v = Math.hypot(l.vx, l.vz);
    const hop = v < 1.5 ? Math.abs(Math.sin(time * 7 + l.ph * 9)) * 0.16 * w : 0;
    a.pelvis.y += hop;
    a.feet[0].y += hop;
    a.feet[1].y += hop;
    const plane = v > 2.5; // runs with spread arms
    a.hands[0].lerp(plane ? v3(-0.68, 1.45, 0.05) : v3(-0.3, 1.88 + hop, 0.12), w);
    a.hands[1].lerp(plane ? v3(0.68, 1.45, 0.05) : v3(0.3, 1.88 + hop, 0.12), w);
    a.elbows = [v3(-1, -0.2, 0.2), v3(1, -0.2, 0.2)];
  }

  private apply(a: Aim): void {
    const { pelvis, up } = a;
    // chest frame: up along the spine, front as wanted
    const z = a.front.clone().addScaledVector(up, -a.front.dot(up)).normalize();
    const x = up.clone().cross(z); // left
    const pts = this.spine.points;
    const hipUp = up.clone().lerp(v3(0, 1, 0), 0.45).normalize();
    pts[0]!.copy(pelvis).addScaledVector(hipUp, -0.11);
    pts[1]!.copy(pelvis).addScaledVector(hipUp, 0.06);
    pts[2]!.copy(pelvis).addScaledVector(up, 0.24);
    pts[3]!.copy(pelvis).addScaledVector(up, 0.42);
    pts[4]!.copy(pelvis).addScaledVector(up, 0.57);
    this.spine.updateArcLengths();
    this.torso.update(this.spine, v3(0, 0, 1).addScaledVector(hipUp, -hipUp.z).normalize(), z);
    // head: stays upright longer than the trunk, looks ahead or at the ball
    const neck = pts[4]!;
    this.head.position.copy(neck).addScaledVector(up, 0.028);
    const hy = up.clone().lerp(v3(0, 1, 0), 0.55).normalize();
    const hz = a.look ? a.look.clone().sub(neck).normalize() : v3(0, 0, 1);
    hz.lerp(z, 0.35).addScaledVector(hy, -hz.dot(hy)).normalize();
    this.head.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(hy.clone().cross(hz), hy, hz));

    this.sides.forEach((s, i) => {
      const leg = s.leg;
      leg.a.copy(pelvis).add(v3(s.s * 0.092, -0.03, 0));
      leg.c.copy(a.feet[i]!);
      const hipFront = v3(s.s * 0.12, 0, 1).addScaledVector(up, 0.25 * (1 - up.y));
      joint(leg.a, leg.c, THIGH, SHIN, hipFront, leg.b);
      const shin = leg.b.clone().sub(leg.c).normalize();
      const kneeFront = leg.b.clone().sub(leg.a.clone().lerp(leg.c, 0.5)).addScaledVector(hipFront.normalize(), 0.15).normalize();
      s.boot.position.copy(leg.c);
      // boot: toes along the front of the shin, pitch as wanted
      const toe = v3(s.s * 0.1, 0, 1).addScaledVector(shin, -shin.z * 0.0).normalize();
      if (shin.y < 0.35) toe.copy(kneeFront).addScaledVector(shin, -kneeFront.dot(shin)).normalize();
      const side = v3(0, 1, 0).cross(toe).normalize();
      if (side.lengthSq() < 0.5) side.set(1, 0, 0);
      toe.applyAxisAngle(side, -a.toes[i]!);
      s.boot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, toe.clone().cross(side), toe));

      const arm = s.arm;
      arm.a.copy(pelvis).addScaledVector(up, 0.475).addScaledVector(x, s.s * 0.172);
      arm.c.copy(a.hands[i]!);
      if (arm.c.distanceTo(arm.a) < 0.12) arm.c.addScaledVector(DOWN, 0.15);
      joint(arm.a, arm.c, UPPER, FORE, a.elbows[i]!, arm.b);
      const fore = arm.c.clone().sub(arm.b).normalize();
      s.hand.position.copy(arm.c);
      const hy2 = fore.clone().negate();
      const hx = v3(1, 0, 0).addScaledVector(hy2, -hy2.x).normalize();
      s.hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(hx, hy2, hx.clone().cross(hy2)));
      const armFront = v3(0, 0.3, 1);
      for (const k of s.skins) k.skin.update(k.arm ? arm : leg, k.arm ? armFront : kneeFront);
    });
  }

  dispose(): void {
    this.torso.mesh.geometry.dispose();
    const m = this.torso.mesh.material as THREE.MeshStandardMaterial;
    m.map?.dispose();
    m.dispose();
    this.head.geometry.dispose();
    for (const s of this.sides) {
      s.boot.geometry.dispose();
      s.hand.geometry.dispose();
      for (const k of s.skins) k.skin.mesh.geometry.dispose();
    }
  }
}
