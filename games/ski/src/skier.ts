/**
 * The racer: downhill race suit with a printed design, shaped legs (thigh, knee, calf), bent arms with gloves, poles
 * with baskets, long race skis with rocker tips and bindings, boots, aero helmet with mirrored goggles, race bib.
 * pose() follows tuck, lean and flight. Origin = between the boots on the snow, facing -z.
 */
import * as THREE from 'three';
import { canvas, tex } from '../../../tennis/src/gfx/textures.ts';

const m = (hex: number, rough = 0.6, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: hex, roughness: rough, ...extra });

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Race suit print: red base, white swoosh, dark side panels (wraps around the lathe limbs and torso). */
function suitTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#d61f26';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#7f1d1d';
  g.fillRect(0, 0, 256, 256 * 0.06);
  g.fillStyle = '#111827';
  for (const x of [56, 184]) g.fillRect(x, 0, 16, 256); // side panels (u = 0.25 / 0.75: left and right side)
  g.strokeStyle = '#ffffff';
  g.lineWidth = 14;
  g.beginPath();
  g.moveTo(0, 190);
  g.bezierCurveTo(70, 120, 150, 210, 256, 120);
  g.stroke();
  g.strokeStyle = '#facc15';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(0, 210);
  g.bezierCurveTo(70, 140, 150, 230, 256, 140);
  g.stroke();
  return tex(c);
}

function bibTexture(n: number): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#f8fafc';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#c8102e';
  g.fillRect(0, 0, 128, 22);
  g.fillRect(0, 106, 128, 22);
  g.fillStyle = '#111827';
  g.font = 'bold 70px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 64, 66);
  return tex(c);
}

/** Limb segment as a lathe hanging down from its joint (length L, radii from top to bottom). */
function limb(L: number, radii: number[], mat: THREE.Material, seg = 12): THREE.Mesh {
  const pts = radii.map((r, i) => new THREE.Vector2(r, -L * (i / (radii.length - 1))));
  pts.unshift(new THREE.Vector2(0.001, radii[0]! * 0.4));
  pts.push(new THREE.Vector2(0.001, -L - radii[radii.length - 1]! * 0.4));
  const g = new THREE.LatheGeometry(pts, seg);
  const mesh = new THREE.Mesh(g, mat);
  mesh.castShadow = true;
  return mesh;
}

/** Race ski: tapered (wide shovel, narrow waist), rocker tip bent up, slightly raised tail. Along -z = forward. */
function skiGeometry(len: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 0.022, len, 1, 1, 28);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i); // -len/2 (tip) .. +len/2 (tail)
    const u = z / (len / 2); // -1 .. 1
    const width = 0.072 + 0.018 * Math.pow(Math.abs(u), 1.6) + (u < -0.85 ? -0.03 * ((-u - 0.85) / 0.15) : 0);
    let y = p.getY(i);
    if (u < -0.72) y += Math.pow((-u - 0.72) / 0.28, 2) * 0.11; // shovel
    if (u > 0.9) y += Math.pow((u - 0.9) / 0.1, 2) * 0.025; // tail
    p.setXYZ(i, p.getX(i) * width, y, z);
  }
  g.computeVertexNormals();
  return g;
}

export class SkierModel {
  readonly root = new THREE.Group();
  private readonly hips = new THREE.Group();
  private readonly torso = new THREE.Group();
  private readonly thighs: THREE.Group[] = [];
  private readonly shins: THREE.Group[] = [];
  private readonly arms: THREE.Group[] = [];
  private readonly elbows: THREE.Group[] = [];
  private readonly poles: THREE.Group[] = [];
  private readonly skis: THREE.Group[] = [];
  private readonly head = new THREE.Group();

  constructor(bib = 7) {
    const suitMap = suitTexture();
    const suit = m(0xffffff, 0.38, { map: suitMap, metalness: 0.05 });
    const dark = m(0x111827, 0.45);
    const legSuit = m(0xc81e25, 0.38, { metalness: 0.05 });
    const boots = m(0xf1f5f9, 0.3, { metalness: 0.1 });
    const bootAccent = m(0xd61f26, 0.35);
    const skin = m(0xe8b79a, 0.7);
    const helmet = m(0xfacc15, 0.22, { metalness: 0.25 });
    const goggles = m(0x0b1020, 0.05, { metalness: 0.9, envMapIntensity: 1, emissive: 0x1e3a8a, emissiveIntensity: 0.35 });
    const glove = m(0x0f172a, 0.6);
    const poleM = m(0xd1d5db, 0.25, { metalness: 0.8 });
    const skiBase = m(0x0f172a, 0.3);
    const skiTop = m(0xfacc15, 0.3, { metalness: 0.15 });
    const skiTop2 = m(0xd61f26, 0.3);
    const steel = m(0x9ca3af, 0.25, { metalness: 0.9 });

    // ---- skis, bindings, boots
    const skiGeo = skiGeometry(2.1);
    for (const x of [-0.12, 0.12]) {
      const sk = new THREE.Group();
      sk.position.set(x, 0, -0.05);
      const base = new THREE.Mesh(skiGeo, skiBase);
      base.position.y = 0.012;
      const top = new THREE.Mesh(skiGeo, skiTop);
      top.position.y = 0.03;
      top.scale.set(0.92, 0.35, 0.985);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 1.2), skiTop2);
      stripe.position.set(0, 0.04, -0.1);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.035, 0.7), steel);
      plate.position.set(0, 0.055, 0.05);
      const toe = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.06, 0.1), dark);
      toe.position.set(0, 0.09, -0.2);
      const heel = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.07, 0.12), dark);
      heel.position.set(0, 0.095, 0.25);
      for (const o of [base, top, plate]) o.castShadow = true;
      sk.add(base, top, stripe, plate, toe, heel);
      this.root.add(sk);
      this.skis.push(sk);
      // boot: shell + cuff + buckles
      const shell = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.2, 4, 10).rotateX(Math.PI / 2), boots);
      shell.scale.set(1.05, 0.9, 1);
      shell.position.set(x, 0.14, 0.02);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.17, 12), boots);
      cuff.position.set(x, 0.25, 0.03);
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.06), bootAccent);
      buckle.position.set(x, 0.27, -0.02);
      shell.castShadow = true;
      cuff.castShadow = true;
      this.root.add(shell, cuff, buckle);
      // shin pivots at the ankle (points up), thigh at the knee
      const shin = new THREE.Group();
      shin.position.set(x, 0.25, 0);
      const calf = limb(0.42, [0.058, 0.07, 0.085, 0.078, 0.07], legSuit);
      calf.rotation.x = Math.PI; // grows upwards from the ankle
      shin.add(calf);
      this.root.add(shin);
      this.shins.push(shin);
      const thigh = new THREE.Group();
      const th = limb(0.42, [0.078, 0.095, 0.108, 0.112], legSuit);
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), dark);
      knee.scale.set(1, 0.8, 1);
      thigh.add(knee);
      th.rotation.x = Math.PI;
      thigh.add(th);
      this.root.add(thigh);
      this.thighs.push(thigh);
    }

    // ---- torso: pelvis + chest lathe, bib on the back
    const prof: [number, number][] = [[0.001, -0.06], [0.15, -0.05], [0.165, 0.06], [0.155, 0.2], [0.17, 0.34], [0.18, 0.44], [0.15, 0.53], [0.07, 0.58], [0.001, 0.58]];
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 18), suit);
    body.scale.z = 0.72;
    body.castShadow = true;
    const bibM = new THREE.MeshStandardMaterial({ map: bibTexture(bib), roughness: 0.7, side: THREE.DoubleSide });
    const bibMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.176, 0.176, 0.26, 14, 1, true, -Math.PI * 0.3, Math.PI * 0.6), bibM);
    bibMesh.scale.z = 0.735;
    bibMesh.position.y = 0.33;
    const bibFront = bibMesh.clone();
    bibFront.rotation.y = Math.PI;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 10), dark);
    neck.position.y = 0.6;
    this.torso.add(body, bibMesh, bibFront, neck);

    // ---- head: aero helmet (long tail), mirrored goggles with strap, chin
    this.head.position.y = 0.72;
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.135, 20, 14), helmet);
    shell.scale.set(0.95, 0.95, 1.18);
    shell.position.z = 0.025;
    shell.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.SphereGeometry(0.1365, 20, 14, Math.PI * 0.47, Math.PI * 0.06), m(0x111827, 0.3));
    stripe.scale.copy(shell.scale);
    stripe.position.z = 0.025;
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), skin);
    face.position.set(0, -0.045, -0.06);
    const gog = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.065, 20, 1, true, Math.PI * 0.68, Math.PI * 0.64), goggles);
    gog.scale.z = 1.12;
    gog.position.set(0, 0.0, 0.005);
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.137, 0.137, 0.035, 20, 1, true), dark);
    strap.scale.z = 1.17;
    strap.position.set(0, 0.0, 0.025);
    this.head.add(shell, stripe, face, gog, strap);
    this.torso.add(this.head);

    // ---- arms: shoulder -> upper arm -> elbow -> forearm -> glove holding the pole
    for (const x of [-0.2, 0.2]) {
      const arm = new THREE.Group();
      arm.position.set(x, 0.5, 0);
      arm.add(limb(0.28, [0.058, 0.055, 0.048], suit, 10));
      const elbow = new THREE.Group();
      elbow.position.y = -0.28;
      elbow.add(limb(0.25, [0.046, 0.044, 0.036], suit, 10));
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), glove);
      hand.scale.set(0.85, 1.15, 1);
      hand.position.y = -0.29;
      hand.castShadow = true;
      elbow.add(hand);
      const pole = new THREE.Group();
      pole.position.y = -0.29;
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.14, 8), dark);
      grip.position.y = -0.02;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.007, 1.2, 6), poleM);
      shaft.position.y = -0.66;
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 12), dark);
      basket.position.y = -1.12;
      shaft.castShadow = true;
      pole.add(grip, shaft, basket);
      elbow.add(pole);
      arm.add(elbow);
      this.torso.add(arm);
      this.arms.push(arm);
      this.elbows.push(elbow);
      this.poles.push(pole);
    }
    this.hips.add(this.torso);
    this.root.add(this.hips);
  }

  /** Applies the pose. tuck 0..1, lean -1..1 (right positive), air flight. */
  pose(tuck: number, lean: number, air: boolean, t: number): void {
    const f = air ? Math.max(0.6, tuck) : tuck;
    const L = 0.42;
    const a = 0.4 + 0.75 * f; // shin tilt forward
    const b = 0.35 + 0.9 * f; // thigh tilt back
    const kneeY = 0.25 + L * Math.cos(a);
    const kneeZ = -L * Math.sin(a);
    this.hips.position.set(0, kneeY + L * Math.cos(b), kneeZ + L * Math.sin(b));
    // shin/thigh meshes grow upwards (+y) from their pivot: tilt the shin forward, the thigh back towards the hips
    this.shins.forEach((sh) => sh.rotation.set(-a, 0, 0));
    this.thighs.forEach((th, i) => {
      th.position.set(i === 0 ? -0.12 : 0.12, kneeY, kneeZ);
      th.rotation.set(b, 0, 0);
    });
    const L2 = 0.25 + 0.95 * f;
    this.torso.rotation.set(-L2, 0, -lean * 0.2);
    this.head.rotation.x = 0.15 + 0.75 * f;
    // arms: upper arm forward, elbows bent so the hands sit in front of the chin in the tuck
    const phi = 0.3 + 0.75 * f;
    const bend = lerp(0.55, 1.55, f);
    this.arms.forEach((arm, i) => {
      const side = i === 0 ? -1 : 1;
      arm.rotation.set(phi + L2, 0, side * lerp(0.12, -0.08, f));
      this.elbows[i]!.rotation.set(bend, 0, side * lerp(0, 0.25, f));
      // poles: angled back and down when standing, tucked back under the arms in the egg position
      const worldWant = lerp(-0.45, -2.05, f) + (air ? -0.2 : 0);
      this.poles[i]!.rotation.set(worldWant - (phi + bend), 0, side * lerp(0.05, -0.12, f));
    });
    this.root.rotation.z = -lean * 0.5;
    for (const sk of this.skis) sk.rotation.x = air ? -0.08 : 0;
    this.torso.rotation.y = Math.sin(t * 9) * 0.01 * (1 - f);
  }
}
