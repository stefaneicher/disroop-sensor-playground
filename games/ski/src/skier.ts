/**
 * The racer. Body parts are continuous skins (tubes of elliptical rings) that are rebuilt every frame around a small
 * skeleton, so knees, hips, shoulders and elbows bend without gaps. Legs and arms are solved from their end points
 * (two-bone IK): the boots stay on the skis, the hands go where a racer holds them.
 * pose() follows tuck, lean and flight. Origin = between the boots on the snow, facing -z.
 */
import * as THREE from 'three';
import { Bent, joint, Skin, type Ring } from '../../tennis/src/gfx/skin.ts';
import { canvas, tex } from '../../tennis/src/gfx/textures.ts';

const m = (hex: THREE.ColorRepresentation, rough = 0.6, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: hex, roughness: rough, ...extra });

const v3 = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** Half the distance between the skis (m), shared with the ski tracks. */
export const STANCE = 0.17;
// body proportions of a 1.80 m racer (m)
const ANKLE_Y = 0.2;
const SHIN = 0.43;
const THIGH = 0.44;
const UPPER_ARM = 0.29;
const FOREARM = 0.26;

// ---- printed race suit ---------------------------------------------------------------------------------------

/** Limbs: u = around (0.25 front, 0.75 back), v = along. Red with a dark outer panel and white piping. */
function limbTexture(suit: string): THREE.CanvasTexture {
  const [c, g] = canvas(128, 256);
  g.fillStyle = suit;
  g.fillRect(0, 0, 128, 256);
  g.fillStyle = '#141a2a';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(20, 0);
  g.quadraticCurveTo(6, 130, 24, 256);
  g.lineTo(0, 256);
  g.fill();
  g.beginPath();
  g.moveTo(128, 0);
  g.lineTo(108, 0);
  g.quadraticCurveTo(122, 130, 104, 256);
  g.lineTo(128, 256);
  g.fill();
  g.strokeStyle = '#f8fafc';
  g.lineWidth = 3;
  for (const [a, b, e] of [[22, 8, 26], [106, 120, 102]] as const) {
    g.beginPath();
    g.moveTo(a, 0);
    g.quadraticCurveTo(b, 130, e, 256);
    g.stroke();
  }
  return tex(c);
}

/** Torso: bottom of the canvas = pelvis, top = neck; race bib with the number on chest and back. */
function torsoTexture(n: number, suit: string): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  g.fillStyle = suit;
  g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#141a2a';
  for (const x of [0, 256, 512]) g.fillRect(x - 26, 0, 52, 400); // flanks
  g.fillStyle = '#f4f6f8';
  g.fillRect(0, 96, 512, 222); // bib
  g.fillStyle = '#c8102e';
  g.fillRect(0, 96, 512, 26);
  g.fillRect(0, 298, 512, 20);
  g.fillStyle = '#10151f';
  g.font = 'bold 130px system-ui, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const x of [128, 384]) g.fillText(String(n), x, 212);
  return tex(c);
}

// ---- skin around the bones ----------------------------------------------------------------------------------

// Every skin starts and ends with a ring of radius 0: that closes the tube, otherwise one looks into the hollow body.
const LEG: Ring[] = [
  [0, 0, 0, 0], [0.004, 0.05, 0.045, 0.06], [0.02, 0.088, 0.08, 0.108], [0.05, 0.1, 0.092, 0.126], [0.1, 0.105, 0.1, 0.13], [0.2, 0.1, 0.104, 0.108], [0.32, 0.086, 0.094, 0.084], [0.42, 0.07, 0.076, 0.066],
  [0.48, 0.063, 0.068, 0.056], [0.53, 0.061, 0.066, 0.054], [0.59, 0.062, 0.055, 0.068], [0.67, 0.064, 0.05, 0.078], [0.74, 0.058, 0.048, 0.064], [0.79, 0.052, 0.046, 0.055], [0.88, 0.047, 0.043, 0.05], [1, 0.046, 0.045, 0.048], [1, 0, 0, 0],
];
const ARM: Ring[] = [
  [0, 0, 0, 0], [0.006, 0.034, 0.034, 0.034], [0.03, 0.058, 0.058, 0.06], [0.12, 0.062, 0.062, 0.062], [0.25, 0.05, 0.056, 0.053], [0.4, 0.043, 0.048, 0.045], [0.5, 0.039, 0.041, 0.043],
  [0.58, 0.044, 0.044, 0.042], [0.7, 0.043, 0.042, 0.04], [0.85, 0.034, 0.034, 0.033], [1, 0.03, 0.03, 0.03], [1, 0, 0, 0],
];
/** front = belly, back = spine. */
const TORSO: Ring[] = [
  [0, 0, 0, 0], [0.008, 0.05, 0.036, 0.042], [0.03, 0.098, 0.064, 0.078], [0.065, 0.134, 0.082, 0.104], [0.12, 0.158, 0.094, 0.122], [0.2, 0.166, 0.098, 0.124], [0.32, 0.146, 0.09, 0.094], [0.42, 0.138, 0.088, 0.088], [0.55, 0.155, 0.1, 0.098],
  [0.68, 0.176, 0.112, 0.104], [0.8, 0.186, 0.106, 0.1], [0.88, 0.168, 0.085, 0.09], [0.94, 0.105, 0.066, 0.074], [1, 0.058, 0.056, 0.06], [1, 0, 0, 0],
];

/** Race ski: tapered (wide shovel, narrow waist), rocker tip bent up, slightly raised tail. Along -z = forward. */
function skiGeometry(len: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 0.022, len, 1, 1, 28);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i); // -len/2 (tip) .. +len/2 (tail)
    const u = z / (len / 2); // -1 .. 1
    const width = 0.072 + 0.022 * Math.pow(Math.abs(u), 1.6) - (u < -0.85 ? 0.06 * Math.pow((-u - 0.85) / 0.15, 2) : 0);
    let y = p.getY(i);
    if (u < -0.76) y += Math.pow((-u - 0.76) / 0.24, 2) * 0.1; // shovel
    if (u > 0.92) y += Math.pow((u - 0.92) / 0.08, 2) * 0.02; // tail
    p.setXYZ(i, p.getX(i) * width, y, z);
  }
  g.computeVertexNormals();
  return g;
}

/** Downhill pole: bent so that it runs around the hip in the tuck. Hangs along -y, bulges towards +x. */
function poleShape(material: THREE.Material, dark: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3([v3(0, 0.05, 0), v3(0, -0.1, 0), v3(0.055, -0.32, 0), v3(0.085, -0.6, 0), v3(0.05, -0.92, 0), v3(0, -1.2, 0)]);
  const shaft = new THREE.Mesh(new THREE.TubeGeometry(curve, 26, 0.0085, 6), material);
  const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.019, 0.12, 3, 8), dark);
  const basket = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.05, 10), dark);
  basket.position.set(0.012, -1.13, 0);
  shaft.castShadow = true;
  g.add(shaft, grip, basket);
  return g;
}

interface Side {
  sx: -1 | 1;
  ski: THREE.Group;
  boot: THREE.Group;
  cuff: THREE.Group;
  leg: Skin;
  legC: Bent;
  arm: Skin;
  armC: Bent;
  hand: THREE.Group;
  pole: THREE.Group;
}

// Key positions of the two stances (right side, x mirrored for the left). The tuck is the downhill "egg": thighs and
// back level, chest on the knees, hands together in front of the chin, poles under the arms along the hips.
const UP = {
  pelvis: v3(0, 0.88, 0.13), mid: v3(0, 1.1, 0.05), chest: v3(0, 1.3, -0.1), neck: v3(0, 1.42, -0.2), head: v3(0, 1.55, -0.27),
  shoulder: v3(0.185, 1.33, -0.12), hand: v3(0.36, 1.02, -0.5), tip: v3(0.52, 0.35, 0.52), elbow: v3(0.8, -0.5, 0.5), headPitch: 0.12,
};
const EGG = {
  pelvis: v3(0, 0.66, 0.22), mid: v3(0, 0.83, 0.02), chest: v3(0, 0.83, -0.23), neck: v3(0, 0.8, -0.39), head: v3(0, 0.86, -0.51),
  shoulder: v3(0.17, 0.78, -0.27), hand: v3(0.075, 0.7, -0.76), tip: v3(0.34, 0.68, 0.42), elbow: v3(0.35, -1, 0.1), headPitch: 0.05,
};

export class SkierModel {
  readonly root = new THREE.Group();
  private readonly sides: Side[] = [];
  private readonly torso: Skin;
  private readonly spine = new THREE.CatmullRomCurve3([v3(), v3(), v3(), v3(), v3()]);
  private readonly head = new THREE.Group();

  /** `colour` of the suit, `helmet`: colours, so many racers can be told apart. */
  constructor(bib = 7, colour = '#c4161c', helmet: string = '#f0b90b') {
    const suit = m(0xffffff, 0.42, { map: limbTexture(colour) });
    const top = m(0xffffff, 0.5, { map: torsoTexture(bib, colour) });
    const dark = m(0x111827, 0.5);
    const shellM = m(0xe9edf2, 0.28);
    const accent = m(0xc4161c, 0.35);
    const steel = m(0x9ca3af, 0.3, { metalness: 0.9 });
    const glove = m(0x1b2333, 0.65);
    const poleM = m(0xc9ced6, 0.3, { metalness: 0.7 });
    const skiGeo = skiGeometry(2.15);

    for (const sx of [-1, 1] as const) {
      // ---- ski with plate and binding
      const ski = new THREE.Group();
      const base = new THREE.Mesh(skiGeo, m(0x0f172a, 0.35));
      base.position.y = 0.012;
      const deck = new THREE.Mesh(skiGeo, m(helmet, 0.3));
      deck.position.y = 0.018;
      deck.scale.set(0.9, 1, 1);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 1.3), accent);
      stripe.position.set(0, 0.032, 0.05);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.03, 0.62), steel);
      plate.position.set(0, 0.048, 0.02);
      const toe = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.09), dark);
      toe.position.set(0, 0.085, -0.2);
      const heel = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.07, 0.1), dark);
      heel.position.set(0, 0.095, 0.2);
      base.castShadow = true;
      ski.add(base, deck, stripe, plate, toe, heel);
      // ---- boot: lower shell on the ski, cuff follows the shin
      const boot = new THREE.Group();
      const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.2, 5, 12).rotateX(Math.PI / 2), shellM);
      foot.scale.set(1, 1.05, 1.05);
      foot.position.set(0, 0.125, -0.035);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 0.31), dark);
      sole.position.set(0, 0.078, -0.03);
      const cuff = new THREE.Group();
      cuff.position.y = ANKLE_Y - 0.03;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.064, 0.23, 14).translate(0, 0.1, 0), shellM);
      cuff.add(tube);
      for (const y of [0.05, 0.12, 0.18]) {
        const b = new THREE.Mesh(new THREE.TorusGeometry(0.0665 + y * 0.043, 0.006, 5, 16).rotateX(Math.PI / 2), y > 0.15 ? dark : accent);
        b.position.y = y;
        cuff.add(b);
      }
      tube.castShadow = foot.castShadow = true;
      boot.add(foot, sole, cuff);
      // ---- hand closed around the grip
      const hand = new THREE.Group();
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), glove);
      fist.scale.set(0.86, 1.05, 1.05);
      const knuckles = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.055, 3, 8), dark);
      knuckles.position.set(0, 0, -0.036);
      fist.castShadow = true;
      hand.add(fist, knuckles);
      const pole = poleShape(poleM, dark);
      const side: Side = { sx, ski, boot, cuff, leg: new Skin(LEG, 16, suit), legC: new Bent(), arm: new Skin(ARM, 12, suit), armC: new Bent(), hand, pole };
      this.root.add(ski, boot, side.leg.mesh, side.arm.mesh, hand, pole);
      this.sides.push(side);
    }
    this.torso = new Skin(TORSO, 22, top);

    // ---- head: helmet over the ears, goggles with strap, chin
    const helmetM = m(helmet, 0.2);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.128, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.66), helmetM);
    shell.scale.set(0.93, 1, 1.13);
    shell.position.z = 0.02;
    const ears = new THREE.Mesh(new THREE.SphereGeometry(0.118, 24, 16), dark);
    ears.scale.set(0.93, 0.9, 0.98);
    ears.position.set(0, -0.045, 0.03);
    const ridge = new THREE.Mesh(new THREE.TorusGeometry(0.124, 0.011, 6, 28, Math.PI * 0.8).rotateZ(Math.PI * 0.1).rotateY(Math.PI / 2), m(0x141a2a, 0.3));
    ridge.scale.set(1, 1, 1.11);
    ridge.position.z = 0.02;
    ridge.rotation.x = -0.12;
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.082, 16, 12), m(0xdba98a, 0.65));
    face.scale.set(0.92, 1.12, 1);
    face.position.set(0, -0.05, -0.052);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.12, 0.075, 28, 1, true, Math.PI * 0.7, Math.PI * 0.6), m(0x1a2c55, 0.06, { metalness: 0.85, side: THREE.DoubleSide }));
    lens.position.set(0, -0.012, 0);
    lens.scale.z = 1.06;
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.1295, 0.1295, 0.032, 28, 1, true), m(0xf4f6f8, 0.6));
    strap.scale.set(0.935, 1, 1.13);
    strap.position.set(0, 0.0, 0.02);
    for (const o of [shell, ears, face]) o.castShadow = true;
    this.head.add(shell, ears, ridge, face, lens, strap);
    this.root.add(this.torso.mesh, this.head);
    this.pose(0, 0, false, 0);
  }

  /**
   * Fewer draw calls for a field of racers: the parts of each stiff piece (ski, boot, helmet ...) become one mesh with
   * the colours in the corners. One look for all materials, not noticeable from the height of a race camera.
   */
  compact(): this {
    const shared = m(0xffffff, 0.38, { vertexColors: true, side: THREE.DoubleSide });
    const groups: THREE.Object3D[] = [];
    this.root.traverse((o) => { if (o !== this.root && !(o as THREE.Mesh).isMesh) groups.push(o); });
    for (const g of groups) {
      const meshes = g.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh);
      if (!meshes.length) continue;
      const pos: number[] = [];
      const nor: number[] = [];
      const col: number[] = [];
      for (const o of meshes) {
        o.updateMatrix();
        const part = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
        const c = (o.material as THREE.MeshStandardMaterial).color;
        pos.push(...part.getAttribute('position').array);
        nor.push(...part.getAttribute('normal').array);
        for (let i = 0; i < part.getAttribute('position').count; i++) col.push(c.r, c.g, c.b);
        part.dispose();
        g.remove(o);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const one = new THREE.Mesh(geo, shared);
      one.castShadow = true;
      g.add(one);
    }
    return this;
  }

  /** Applies the pose. tuck 0..1, lean -1..1 (right positive), air flight. */
  pose(tuck: number, lean: number, air: boolean, t: number): void {
    const f0 = THREE.MathUtils.clamp(air ? Math.max(0.6, tuck) : tuck, 0, 1);
    const f = f0 * f0 * (3 - 2 * f0);
    const mix = (k: 'pelvis' | 'mid' | 'chest' | 'neck' | 'head' | 'shoulder' | 'hand' | 'tip' | 'elbow') => UP[k].clone().lerp(EGG[k], f);
    // The body tips into the turn, the upper body stays more upright (angulation) and the inside leg bends more.
    const roll = -lean * 0.52;
    this.root.rotation.z = roll;
    const shake = Math.sin(t * 31) * 0.004 + Math.sin(t * 19) * 0.004; // piste chatter
    const counter = lean * 0.3; // back towards vertical, about the pelvis
    const pelvis = mix('pelvis');
    pelvis.y += shake - Math.abs(lean) * 0.07 * (1 - f);
    const upper = (p: THREE.Vector3): THREE.Vector3 => {
      const x = p.x;
      const y = p.y - pelvis.y;
      const c = Math.cos(counter);
      const s = Math.sin(counter);
      return p.set(x * c - y * s, pelvis.y + x * s + y * c + shake * 0.5, p.z);
    };
    const chest = upper(mix('chest'));
    const neck = upper(mix('neck'));
    const pts = this.spine.points;
    const mid = upper(mix('mid'));
    pts[0]!.copy(pelvis).addScaledVector(mid.clone().sub(pelvis).normalize(), -0.1);
    pts[1]!.copy(pelvis);
    pts[2]!.copy(mid);
    pts[3]!.copy(chest);
    pts[4]!.copy(neck);
    this.spine.updateArcLengths();
    const along = neck.clone().sub(pelvis).normalize();
    this.torso.update(this.spine, v3(0, along.z, -along.y).normalize()); // belly side: down in the tuck, forward when upright
    this.head.position.copy(upper(mix('head')));
    this.head.rotation.set(-THREE.MathUtils.lerp(UP.headPitch, EGG.headPitch, f), -lean * 0.25, counter * 0.6);

    for (const s of this.sides) {
      const { sx } = s;
      // both skis stay on the snow although the body is rolled; the inside ski runs slightly ahead
      const inside = Math.max(0, sx * lean);
      const lift = -sx * STANCE * Math.tan(roll);
      const ahead = air ? 0 : -0.12 * inside * (1 - 0.6 * f);
      s.ski.position.set(sx * STANCE, lift, ahead - 0.05);
      s.ski.rotation.x = air ? 0.07 : 0;
      s.boot.position.set(sx * STANCE, lift, ahead);
      s.boot.rotation.x = s.ski.rotation.x;
      const ankle = v3(sx * STANCE, ANKLE_Y + lift, ahead);
      const hip = pelvis.clone().add(v3(sx * 0.092, -0.015, 0));
      const leg = s.legC;
      leg.a.copy(hip);
      leg.c.copy(ankle);
      joint(leg.a, leg.c, THIGH, SHIN, v3(sx * 0.12, 0.15, -1), leg.b);
      s.leg.update(leg, v3(sx * 0.1, 0.35, -1));
      const shin = leg.b.clone().sub(leg.c).normalize();
      s.cuff.quaternion.setFromUnitVectors(v3(0, 1, 0), shin);

      const mirror = (p: THREE.Vector3): THREE.Vector3 => p.setX(p.x * sx);
      const arm = s.armC;
      arm.a.copy(upper(mirror(mix('shoulder'))));
      const hand = upper(mirror(mix('hand')));
      if (air) hand.add(v3(sx * 0.1 * (1 - tuck), 0.05, 0));
      hand.y += lean * -sx * 0.06 * (1 - f); // outside hand lower, inside hand clear of the gate
      arm.c.copy(hand);
      joint(arm.a, arm.c, UPPER_ARM, FOREARM, mirror(mix('elbow')), arm.b);
      s.arm.update(arm, v3(0, 1, -0.4));
      const fore = arm.c.clone().sub(arm.b).normalize();
      s.hand.position.copy(arm.c).addScaledVector(fore, 0.035);
      // pole from the fist to its tip; the bend always points outwards
      const down = upper(mirror(mix('tip'))).sub(s.hand.position).normalize();
      const yAxis = down.clone().negate();
      const xAxis = v3(sx, 0, 0).addScaledVector(yAxis, -yAxis.x * sx).normalize();
      s.pole.position.copy(s.hand.position);
      s.pole.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, xAxis.clone().cross(yAxis)));
      s.hand.quaternion.copy(s.pole.quaternion);
    }
  }
}
