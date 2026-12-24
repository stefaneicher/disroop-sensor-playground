/**
 * Continuous body skin for procedural figures: tubes of elliptical rings laid along the bones every frame, so joints
 * bend without gaps. Used by the ski racer and the tennis players.
 */
import * as THREE from 'three';

const v3 = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);

/** One ring: position along the limb 0..1, half width to the side, to the front, to the back (m). */
export type Ring = readonly [at: number, side: number, front: number, back: number];

export class Skin {
  readonly mesh: THREE.Mesh;
  private readonly rings: Ring[];
  private readonly seg: number;
  private readonly c = v3();
  private readonly t = v3();
  private readonly f = v3();
  private readonly s = v3();
  private readonly centre: THREE.Vector3[];
  private readonly cos: number[] = [];
  private readonly sin: number[] = [];

  constructor(rings: Ring[], seg: number, material: THREE.Material) {
    this.rings = rings;
    this.seg = seg;
    this.centre = rings.map(() => v3());
    for (let j = 0; j <= seg; j++) {
      this.cos.push(Math.cos((j / seg) * Math.PI * 2));
      this.sin.push(Math.sin((j / seg) * Math.PI * 2));
    }
    const w = seg + 1;
    const uv = new Float32Array(rings.length * w * 2);
    const idx: number[] = [];
    rings.forEach((r, i) => {
      for (let j = 0; j <= seg; j++) {
        uv[(i * w + j) * 2] = j / seg;
        uv[(i * w + j) * 2 + 1] = r[0];
        if (i < rings.length - 1 && j < seg) {
          const a = i * w + j;
          idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rings.length * w * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(rings.length * w * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Lays the skin along `curve`; `front` is the rough direction of the front side (knee cap, belly), `front2` that of the far end if the limb is twisted. */
  update(curve: THREE.Curve<THREE.Vector3>, front: THREE.Vector3, front2 = front): void {
    const { c, t, f, s, seg, rings, centre, cos, sin } = this;
    const g = this.mesh.geometry;
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const nor = g.getAttribute('normal') as THREE.BufferAttribute;
    const P = pos.array as Float32Array;
    const N = nor.array as Float32Array;
    const n = rings.length;
    for (let i = 0; i < n; i++) curve.getPoint(rings[i]![0], centre[i]!);
    let o = 0;
    for (let i = 0; i < n; i++) {
      const [at, side, fr, back] = rings[i]!;
      const lo = Math.max(0, i - 1);
      const hi = Math.min(n - 1, i + 1);
      c.copy(centre[i]!);
      curve.getTangent(at, t);
      f.copy(front).lerp(front2, at);
      f.addScaledVector(t, -f.dot(t)).normalize();
      s.crossVectors(f, t);
      // how fast the limb gets thicker here: tilts the normal along the limb
      const grow = (rings[hi]![1] + rings[hi]![2] + rings[hi]![3] - rings[lo]![1] - rings[lo]![2] - rings[lo]![3]) / 3;
      const slope = Math.max(-4, Math.min(4, grow / Math.max(1e-4, centre[hi]!.distanceTo(centre[lo]!))));
      for (let j = 0; j <= seg; j++, o += 3) {
        const x = cos[j]! * side;
        const depth = sin[j]! > 0 ? fr : back;
        const y = sin[j]! * depth;
        P[o] = c.x + s.x * x + f.x * y;
        P[o + 1] = c.y + s.y * x + f.y * y;
        P[o + 2] = c.z + s.z * x + f.z * y;
        let nx = cos[j]! * depth; // normal of the ellipse
        let ny = sin[j]! * side;
        const l = Math.hypot(nx, ny) || 1;
        nx /= l;
        ny /= l;
        const m = 1 / Math.sqrt(1 + slope * slope);
        N[o] = (s.x * nx + f.x * ny - t.x * slope) * m;
        N[o + 1] = (s.y * nx + f.y * ny - t.y * slope) * m;
        N[o + 2] = (s.z * nx + f.z * ny - t.z * slope) * m;
      }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }
}

/** Two bones with a rounded joint; parameter 0..1 = start to end, 0.5 = joint. */
export class Bent extends THREE.Curve<THREE.Vector3> {
  readonly a = v3();
  readonly b = v3();
  readonly c = v3();
  private readonly p = v3();
  private readonly q = v3();
  private readonly r = v3();
  constructor() { // public: protected in the three.js types
    super();
  }
  override getPoint(u: number, out = v3()): THREE.Vector3 {
    const R = 0.1;
    if (u <= 0.5 - R) return out.lerpVectors(this.a, this.b, u * 2);
    if (u >= 0.5 + R) return out.lerpVectors(this.b, this.c, u * 2 - 1);
    const k = (u - 0.5 + R) / (2 * R);
    this.p.lerpVectors(this.a, this.b, 1 - 2 * R);
    this.q.lerpVectors(this.b, this.c, 2 * R);
    const i = 1 - k;
    return out.set(0, 0, 0).addScaledVector(this.p, i * i).addScaledVector(this.b, 2 * i * k).addScaledVector(this.q, k * k);
  }
  override getTangent(u: number, out = v3()): THREE.Vector3 {
    const d = 0.004;
    this.getPoint(Math.min(1, u + d), out);
    return out.sub(this.getPoint(Math.max(0, u - d), this.r)).normalize();
  }
}

/** Joint position of a two-bone chain a -> joint -> c with lengths l1, l2, bending towards `pole`. */
export function joint(a: THREE.Vector3, c: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3): void {
  const d = c.clone().sub(a);
  let len = d.length();
  const max = (l1 + l2) * 0.995;
  if (len > max) { // out of reach: the end point gives way, bones never stretch
    c.copy(a).addScaledVector(d, max / len);
    len = max;
  }
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  out.copy(a).addScaledVector(d, x).addScaledVector(p, h);
}
