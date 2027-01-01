/** 3D world of a downhill course: terrain ribbon along the centre line, trees, nets, gates, buildings, crowds, lifts, panorama, snowfall. */
import * as THREE from 'three';
import { TOUCH } from '../../../input/touch.ts';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvas, radialTexture, rand, tex } from '../../tennis/src/gfx/textures.ts';
import type { SkiAssets } from './assets.ts';
import { snowTime, rockMaterial, snowMaterial, treeCard, treeMaterials } from './materials.ts';
import { buildScenery, CLEAR_AIR, followCamera, SKY_HORIZON, type Scenery } from './scenery.ts';
import { edgeHeight, forest, houses, landscape, railway, RIBBON, shaded, shoulder, type Terrain } from './terrain.ts';
import type { CourseDef, Hill, Prop, Track } from './track.ts';

export const FOG = SKY_HORIZON;
const NET_MARGIN = 1.5;
const OFFS = [1.5, 4, 9, 18, 32, 55, 90, 160, 300]; // distance outside the piste edge of the outer terrain columns
const OFFS_REAL = [1.5, 4, 8, 13, 20, 28, 38, RIBBON, RIBBON + 5];

const SNOW = new THREE.Color(0xf4f8ff);
/** Fog end in metres; nothing beyond is drawn. */
const FOG_END = 2400;
const FOG_END_REAL = 7000; // clear winter day over the real valley
/** Course length per instanced chunk (trees, posts, poles). */
const CHUNK = 160;
const CROWD_NEAR = 26; // m from the camera: detailed spectators inside, simple ones beyond
const CROWD_SHADOW = 90; // m: groups further away cast no shadow
/** Half the side of the square that has real shadows, metres. */
const SHADE = 85;
export const SUN = new THREE.Vector3(20, 40, 77); // noon in January at the Lauberhorn: south-south-east, 27° high
const OFFPISTE = new THREE.Color(0xf1f5fb);

// ---- tiny helpers ------------------------------------------------------------

function hash2(a: number, b: number): number {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number): number {
  return vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3) * 0.15;
}

/** Concatenates geometries into one with vertex colours. */
function mergeColoured(parts: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  for (const [g0, hex] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = new THREE.Color(hex);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

const mat = (hex: number, rough = 0.85, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0, ...extra });

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  b.castShadow = b.receiveShadow = true;
  return b;
}

function textCanvas(text: string, w: number, h: number, bg: string, fg: string, size: number): THREE.CanvasTexture {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = fg;
  g.font = `800 ${size}px system-ui, Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + size * 0.04);
  return tex(c);
}

interface Crowd {
  s: number;
  body: THREE.InstancedMesh;
  head: THREE.InstancedMesh;
  colours: THREE.Color[];
  /** Simple figures for everybody beyond CROWD_NEAR. */
  bodyLo: THREE.InstancedMesh;
  headLo: THREE.InstancedMesh;
  base: { x: number; y: number; z: number; ph: number; f: number; yaw: number }[];
  cheer: number;
  flagged: boolean;
}

interface LiftGroup {
  chairs: THREE.InstancedMesh;
  /** Cable from the lower to the upper station, points at equal distances. */
  cable: THREE.Vector3[];
  n: number;
  /** Full loops per second. */
  speed: number;
}

interface TrainGroup {
  mesh: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
  phase: number;
  speed: number;
  /** Real railway: rides along this line instead. */
  line?: THREE.Vector3[];
}

/** Whose hill the course runs on. */
export const groundOf = (def: CourseDef): Hill => def.ground ?? (def.id === 'skicross' ? 'lauberhorn' : def.id);

/** Print on the banners along the nets. */
const BANNERS: Record<CourseDef['id'], string[]> = {
  lauberhorn: ['LAUBERHORN', 'WENGEN', 'disroop', 'WENGEN'],
  streif: ['HAHNENKAMM', 'KITZBÜHEL', 'disroop', 'STREIF'],
  stelvio: ['STELVIO', 'BORMIO', 'disroop', 'BORMIO'],
  skicross: ['SKICROSS', 'WENGEN', 'disroop', 'WENGEN'],
};

export class World {
  private piste!: THREE.Mesh;
  readonly scene = new THREE.Scene();
  readonly sun = new THREE.DirectionalLight(0xffeccf, 3.3);
  private readonly assets: SkiAssets;
  readonly track: Track;
  /** Real ground, if the course has one. */
  private readonly real: Terrain | null;
  private readonly fogEnd: number;
  private readonly crowds: Crowd[] = [];
  private readonly lifts: LiftGroup[] = [];
  private readonly trains: TrainGroup[] = [];
  private readonly scenery: Scenery;
  private readonly snow: THREE.Points;
  private readonly snowVel: Float32Array;
  /** Trees, rocks and spectators that can hide the skier from a camera: vertical cylinders. */
  private readonly blockers: { x: number; z: number; r: number; top: number; s: number }[] = [];
  readonly gateObjs: { pole: THREE.Mesh[]; flag: THREE.Mesh[] }[] = [];
  /** Start wand at shin height: the racer pushes it open. */
  private wand: THREE.Object3D | null = null;
  /** Everything made of snow. */
  private readonly ground: THREE.Object3D[] = [];
  private clock = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly culled: { obj: THREE.Object3D; c: THREE.Vector3; r: number }[] = [];

  /** `env`: prefiltered sky for reflections and ambient light. */
  constructor(track: Track, assets: SkiAssets, env: THREE.Texture) {
    this.track = track;
    this.assets = assets;
    this.real = track.def.line ? assets.terrain[groundOf(track.def)] : null;
    this.fogEnd = this.real ? FOG_END_REAL : FOG_END;
    const sc = this.scene;
    const air = this.real ? CLEAR_AIR : FOG;
    sc.background = new THREE.Color(air);
    sc.fog = new THREE.Fog(air, this.real ? 900 : 120, this.real ? 9000 : this.fogEnd);
    this.real?.lightFrom(SUN);
    // the photographed sky lights the shadows blue, the sun is warm
    sc.environment = env;
    sc.environmentIntensity = 0.62;
    this.sun.position.copy(SUN);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(TOUCH ? 2048 : 4096);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.05;
    Object.assign(this.sun.shadow.camera, { left: -SHADE, right: SHADE, top: SHADE, bottom: -SHADE, near: 1, far: 480 });
    sc.add(this.sun, this.sun.target);

    this.scenery = buildScenery(track, SUN, assets);
    sc.add(this.scenery.sky, this.scenery.mountains);
    this.buildTerrain();
    this.buildTrees();
    this.buildNets();
    this.buildPoles();
    this.buildGates();
    track.def.sections.forEach((sec, k) => sec.props?.forEach((p, i) => this.buildProp(p, k, i)));
    this.buildStartFinish();
    if (this.real) this.buildLandmarks(this.real);
    [this.snow, this.snowVel] = this.buildSnowfall();
    sc.add(this.snow);
  }

  // ---- ground ----------------------------------------------------------------

  /** Lateral offsets of the terrain columns (left to right). */
  private columns(hw: number): number[] {
    const right = (this.real ? OFFS_REAL : OFFS).map((o) => hw + o);
    return [...right.map((d) => -d).reverse(), -hw, -hw / 2, 0, hw / 2, hw, ...right];
  }

  /** Terrain height above the centre-line height at lateral offset d (0 on the piste). */
  private lift(s: number, d: number, hw: number): number {
    const o = Math.min(70, Math.max(0, Math.abs(d) - hw));
    if (o <= 0) return 0;
    const side = d < 0 ? -1 : 1;
    const sec = this.track.sectionAt(s);
    const tilt = 0.16 + 0.22 * hash2(sec, 7 + side);
    const wall = o * tilt + Math.min(o, 6) * 0.15;
    return Math.min(wall, 16) + (fbm(s * 0.03, d * 0.08) - 0.4) * Math.min(o, 40) * 0.55;
  }

  /** Clamp a lateral offset on the inside of a bend so the ribbon does not fold. */
  private clampInside(d: number, curv: number): number {
    if (Math.abs(curv) < 1e-4) return d;
    const lim = Math.max(0.7 / Math.abs(curv), 12);
    return Math.sign(d) === Math.sign(curv) && Math.abs(d) > lim ? Math.sign(d) * lim : d;
  }

  /** Surface point at (s, d) used for placing objects. */
  groundAt(s: number, d: number): THREE.Vector3 {
    const p = this.track.sampleAt(s);
    const hw = p.width / 2;
    const dd = this.clampInside(d, p.curv);
    const x = p.x + Math.cos(p.heading) * dd;
    const z = p.z + Math.sin(p.heading) * dd;
    return new THREE.Vector3(x, this.real ? this.realHeight(p.y + p.bank * Math.max(-hw, Math.min(hw, dd)), x, z, Math.abs(dd) - hw) + this.wall(s, dd, Math.abs(dd) - hw) : p.y + this.lift(s, d, hw), z);
  }

  /** Height of the skis: beside the piste the snow rises, a skier who is carried over the edge must not sink into it. */
  skiHeight(s: number, d: number, y: number): number {
    const p = this.track.sampleAt(s);
    return Math.abs(d) < p.width / 2 ? y : Math.max(y, this.groundAt(s, d).y);
  }

  /** Test hook: how deep a point lies below the snow as it is drawn. */
  depth(at: THREE.Vector3): number {
    const hit = new THREE.Raycaster(new THREE.Vector3(at.x, at.y + 4, at.z), new THREE.Vector3(0, -1, 0), 0, 8).intersectObject(this.piste)[0];
    return hit ? hit.point.y - at.y : 0;
  }

  /** Snow wall where the run is cut into the slope: height above the ground at distance `out` outside the edge. */
  private wall(s: number, d: number, out: number): number {
    if (out <= 0) return 0;
    const at = (x: number) => this.track.def.sections[this.track.sectionAt(Math.max(0, Math.min(this.track.length, x)))]!.cut === Math.sign(d);
    let k = 0;
    for (let x = -12; x <= 12; x += 3) if (at(s + x)) k += 1 / 9;
    if (k === 0) return 0;
    const t = Math.min(1, Math.max(0, (out - 1.2) / 2.8));
    return k * (2.6 + 0.7 * Math.sin(s * 0.11)) * t * t * (3 - 2 * t) * Math.max(0, 1 - Math.max(0, out - 5) / 26);
  }

  /** Real ground beside the levelled piste, with a little wind-blown relief the 8 m height model cannot show. */
  private realHeight(piste: number, x: number, z: number, out: number): number {
    if (out <= 0) return piste;
    return shoulder(piste, this.real!.height(x, z), out) + (fbm(x * 0.11, z * 0.11) - 0.5) * Math.min(out, 14) * 0.05;
  }

  /** Share of blank ice at distance `s`, with soft ends. */
  private icy(s: number): number {
    let sum = 0;
    for (let x = -12; x <= 12; x += 6) sum += this.track.def.sections[this.track.sectionAt(Math.max(0, Math.min(this.track.length, s + x)))]!.icy ?? 0;
    return sum / 5;
  }

  /** Plane of the snow over the next metres, or null where no ice is in view. */
  mirror(s: number, d: number): { at: THREE.Vector3; n: THREE.Vector3; strength: number } | null {
    const strength = Math.max(this.icy(s), this.icy(s + 25), this.icy(s + 50));
    if (strength < 0.05) return null;
    const a = this.track.point(Math.max(0, s - 2), d);
    const b = this.track.point(Math.min(this.track.length, s + 16), d);
    const p = this.track.sampleAt(s);
    const along = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
    const right = new THREE.Vector3(Math.cos(p.heading), p.bank, Math.sin(p.heading));
    const at = this.track.point(s, d);
    return { at: new THREE.Vector3(at.x, at.y, at.z), n: right.cross(along).normalize(), strength: 1 };
  }

  /** What the ice need not show: the snow itself, falling flakes, and everything small and far away. */
  notMirrored(from: THREE.Vector3): THREE.Object3D[] {
    return [...this.ground, this.snow, ...this.culled.filter((o) => o.c.distanceTo(from) - o.r > 130).map((o) => o.obj), ...this.crowds.filter((c) => c.body.boundingSphere && c.body.boundingSphere.center.distanceTo(from) - c.body.boundingSphere.radius > 130).flatMap((c) => [c.body, c.head, c.bodyLo, c.headLo])];
  }

  private buildTerrain(): void {
    const tr = this.track;
    const first = tr.samples[0]!;
    // the real run goes on uphill behind the start until it meets the ground: the camera stands there
    const behind = this.real ? [18, 14, 10, 6, 3].map((b) => ({ ...first, s: -b, x: first.x - Math.sin(first.heading) * b, z: first.z + Math.cos(first.heading) * b })) : [];
    const rows = [...behind, ...tr.samples];
    const n = rows.length;
    const cols = 2 * (this.real ? OFFS_REAL : OFFS).length + 5;
    const pos = new Float32Array(n * cols * 3);
    const col = new Float32Array(n * cols * 3);
    const uv = new Float32Array(n * cols * 2);
    const piste = new Float32Array(n * cols * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const p = rows[i]!;
      const back = Math.min(1, Math.max(0, -p.s) / 14);
      const hw = p.width / 2;
      this.columns(hw).forEach((d, j) => {
        const dd = this.clampInside(d, p.curv);
        const k = i * cols + j;
        pos[k * 3] = p.x + Math.cos(p.heading) * dd;
        pos[k * 3 + 2] = p.z + Math.sin(p.heading) * dd;
        const o = Math.max(0, Math.abs(d) - hw);
        const wx = pos[k * 3]!;
        const wz = pos[k * 3 + 2]!;
        // the outermost column dives under the landscape
        pos[k * 3 + 1] = (this.real ? this.realHeight(p.y + p.bank * Math.max(-hw, Math.min(hw, dd)) + (back && (this.real.height(wx, wz) - p.y) * back * back * (3 - 2 * back)), wx, wz, Math.abs(dd) - hw) + this.wall(p.s, dd, Math.abs(dd) - hw) - (o > RIBBON || p.s < -14 ? 5 : 0) : p.y + this.lift(p.s, d, hw)) - 0.02;
        if (o === 0) {
          c.copy(SNOW);
        } else {
          const rock = this.real ? this.real.rock(wx, wz) * Math.min(1, o / 6) : fbm(p.s * 0.045 + 9, d * 0.09) > 0.7 && o > 6 ? Math.min(1, (fbm(p.s * 0.045 + 9, d * 0.09) - 0.7) * 6) : 0;
          c.copy(OFFPISTE);
          if (this.real) c.multiplyScalar(1 - 0.5 * this.real.wood(wx, wz) * Math.min(1, o / 12));
          piste[k * 3 + 2] = rock;
        }
        if (this.real) shaded(c, this.real.sunlit(wx, wz));
        col[k * 3] = c.r;
        col[k * 3 + 1] = c.g;
        col[k * 3 + 2] = c.b;
        piste[k * 3] = d;
        piste[k * 3 + 1] = hw;
        uv[k * 2] = d / 9;
        uv[k * 2 + 1] = p.s / 9;
      });
    }
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const a = i * cols + j;
        const b = a + 1;
        const cc = a + cols;
        const dd = cc + 1;
        idx.push(a, b, cc, b, dd, cc);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('piste', new THREE.BufferAttribute(piste, 3));
    g.setAttribute('icy', new THREE.BufferAttribute(Float32Array.from({ length: n * cols }, (_, k) => this.icy(rows[Math.floor(k / cols)]!.s)), 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = snowMaterial(this.assets, this.edges());
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    this.piste = mesh;
    this.scene.add(mesh);
    this.ground.push(mesh);
    for (const o of this.real ? landscape(this.real, tr, m) : [this.startPlateau(m)]) {
      this.ground.push(o);
      if (this.real) this.cullable(o);
      else this.scene.add(o);
    }
  }

  /** Take-off edges, marked with a blue line across the run. */
  private edges(): number[] {
    return this.track.def.sections.flatMap((sc, k) => (sc.jump ? [this.track.starts[k]! + sc.jump.at * sc.length - 4] : []));
  }

  /** Snow plateau behind the start house, so the view back uphill does not look past the end of the terrain ribbon. */
  private startPlateau(m: THREE.Material): THREE.Mesh {
    const p0 = this.track.samples[0]!;
    const W = 900;
    const D = 600;
    const g = new THREE.PlaneGeometry(W, D, 1, 1);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, D / 2); // +z = behind the start in the local frame (forward is -z); flush with the ribbon at s = 0
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * W) / 9, (uv.getY(i) * D) / 9);
    const c = new Float32Array(g.getAttribute('position').count * 3).fill(0.93);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.setAttribute('piste', new THREE.BufferAttribute(new Float32Array(c.length).map((_, i) => (i % 3 ? 0 : 99)), 3));
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(p0.x, p0.y - 0.03, p0.z);
    mesh.rotation.y = -p0.heading;
    mesh.receiveShadow = true;
    return mesh;
  }

  // ---- trees -----------------------------------------------------------------

  private buildTrees(): void {
    const tr = this.track;
    const { material, depth } = treeMaterials(this.assets, this.real ? 0.75 : 0);
    if (this.real) return this.buildForest(this.real, material, depth);
    const spots: { s: number; m: THREE.Matrix4; c: THREE.Color; v: number }[] = [];
    const tint = new THREE.Color();
    const r = rand(77);
    const q = new THREE.Quaternion();
    tr.def.sections.forEach((sec, k) => {
      const density = sec.trees ?? 0;
      if (density <= 0) return;
      const a = tr.starts[k]!;
      const count = Math.floor(sec.length * density * 0.9);
      for (let i = 0; i < count && spots.length < 14000; i++) {
        const s = a + r() * sec.length;
        const p = tr.sampleAt(s);
        const hw = p.width / 2;
        const side = r() < 0.5 ? -1 : 1;
        const o = 3.5 + Math.pow(r(), 1.5) * 60;
        const d = side * (hw + o);
        if (this.clampInside(d, p.curv) !== d) continue;
        const gp = this.groundAt(s, d);
        const sc = 0.7 + r() * 0.9;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 6.28);
        const shade = 0.82 + r() * 0.34;
        tint.setRGB(shade, shade * (0.97 + r() * 0.05), shade * 0.98);
        this.blockers.push({ x: gp.x, z: gp.z, r: 1.7 * sc, top: gp.y + 7 * sc, s });
        spots.push({ s, m: new THREE.Matrix4().compose(gp.setY(gp.y - 0.3), q, new THREE.Vector3(1, 1, 1).multiplyScalar(sc * (9.5 + r() * 5))), c: tint.clone(), v: Math.floor(r() * 3) });
      }
    });
    for (let v = 0; v < 3; v++) this.addChunked(treeCard(v), material, spots.filter((x) => x.v === v), true, depth);
  }

  /** Real forest: trees with shadows beside the piste, the hillsides behind in square tiles. */
  private buildForest(t: Terrain, material: THREE.Material, depth: THREE.Material): void {
    const near: { s: number; m: THREE.Matrix4; c: THREE.Color }[][] = [[], [], []];
    const far: typeof near = [[], [], []];
    const q = new THREE.Quaternion();
    const r = rand(78);
    for (const f of forest(t, this.track)) {
      const shade = 0.8 + r() * 0.36;
      const c = shaded(new THREE.Color(shade, shade * (0.97 + r() * 0.05), shade * 0.98), 0.35 + 0.65 * t.sunlit(f.x, f.z));
      const y = f.out < RIBBON ? this.realHeight(edgeHeight(this.track, f.s, f.x, f.z), f.x, f.z, f.out) : t.height(f.x, f.z);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(f.x, y - 0.4, f.z), q, new THREE.Vector3(f.size, f.size, f.size));
      if (f.out < 30) this.blockers.push({ x: f.x, z: f.z, r: f.size * 0.17, top: y + f.size * 0.7, s: f.s });
      if (f.out < 60) near[Math.floor(r() * 3)]!.push({ s: f.s, m, c });
      else far[Math.floor(r() * 3)]!.push({ s: (Math.floor(f.x / 400) * 50 + Math.floor(f.z / 400)) * CHUNK, m, c });
    }
    for (let v = 0; v < 3; v++) {
      this.addChunked(treeCard(v), material, near[v]!, true, depth);
      this.addChunked(treeCard(v), material, far[v]!, false);
    }
  }

  /** Buildings, the Wengernalp railway with its train and the chair lifts at their real places. */
  private buildLandmarks(t: Terrain): void {
    for (const h of houses(t, this.track, groundOf(this.track.def) === 'stelvio')) this.cullable(h);
    this.buildHillCrowd(t);
    const k = this.track.def.sections.findIndex((s) => s.props?.some((p) => p.kind === 'tunnel'));
    const under = k < 0 ? null : this.track.sampleAt(this.track.starts[k]! + 0.4 * this.track.def.sections[k]!.length);
    if (t.landmarks.rails.length) {
      const { bed, line } = railway(t, this.track, under && { x: under.x, z: under.z, y: under.y + 7.35 });
      this.cullable(bed);
      for (const phase of [0.3, 0.72]) {
        const mesh = this.trainCars();
        this.scene.add(mesh);
        this.trains.push({ mesh, from: line[0]!, to: line[line.length - 1]!, phase, speed: 6 / (line.length * 6), line });
      }
    }
    for (const l of t.landmarks.lifts) {
      const [a, b] = l.line as [[number, number], [number, number]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.max(2, Math.round(len / 105));
      const feet = Array.from({ length: n + 1 }, (_, i) => {
        const x = a[0] + ((b[0] - a[0]) * i) / n;
        const z = a[1] + ((b[1] - a[1]) * i) / n;
        return new THREE.Vector3(x, t.height(x, z), z);
      });
      if (feet[0]!.y > feet[n]!.y) feet.reverse();
      this.addLift(feet, Math.atan2(b[0] - a[0], b[1] - a[1]), Math.round(len / (l.cabins ? 60 : 22)), 4 / (2 * len), l.cabins ? CABIN : CHAIR);
    }
  }

  /**
   * Splits instances into short stretches of the course so that three.js can frustum-cull them (main and shadow pass)
   * and update() can drop chunks hidden in the fog. One InstancedMesh for the whole course was drawn in full every frame.
   */
  private addChunked(geo: THREE.BufferGeometry, material: THREE.Material, items: { s: number; m: THREE.Matrix4; c?: THREE.Color }[], shadow: boolean, depth?: THREE.Material): void {
    const buckets = new Map<number, { m: THREE.Matrix4; c?: THREE.Color }[]>();
    for (const it of items) {
      const k = Math.floor(it.s / CHUNK);
      let b = buckets.get(k);
      if (!b) buckets.set(k, (b = []));
      b.push(it);
    }
    for (const list of buckets.values()) {
      const mesh = new THREE.InstancedMesh(geo, material, list.length);
      list.forEach((it, i) => {
        mesh.setMatrixAt(i, it.m);
        if (it.c) mesh.setColorAt(i, it.c);
      });
      if (depth) mesh.customDepthMaterial = depth;
      mesh.castShadow = shadow;
      this.cullable(mesh);
    }
  }

  /** Adds a static object with a world-space bounding sphere to frustum and fog-distance culling. */
  private cullable(obj: THREE.Mesh | THREE.InstancedMesh, pad = 0): void {
    if (obj instanceof THREE.InstancedMesh) obj.computeBoundingSphere();
    else obj.geometry.computeBoundingSphere();
    const bs = (obj instanceof THREE.InstancedMesh ? obj.boundingSphere : obj.geometry.boundingSphere)!;
    bs.radius += pad;
    obj.frustumCulled = true;
    this.culled.push({ obj, c: bs.center.clone(), r: bs.radius });
    this.scene.add(obj);
  }

  // ---- safety nets, edge poles ------------------------------------------------

  private buildNets(): void {
    const tr = this.track;
    // knotted safety net: thin cords, 12 cm mesh; far away the mipmaps turn it into a translucent veil
    const [oc, og] = canvas(128, 128);
    og.strokeStyle = '#fff';
    og.lineWidth = 5;
    for (let i = 0; i <= 128; i += 32) {
      og.beginPath();
      og.moveTo(i, 0);
      og.lineTo(i, 128);
      og.moveTo(0, i);
      og.lineTo(128, i);
      og.stroke();
    }
    const meshTex = tex(oc, true, true);
    const net = (hex: number) => new THREE.MeshStandardMaterial({ color: hex, map: meshTex, transparent: true, alphaTest: 0.03, depthWrite: false, side: THREE.DoubleSide, roughness: 0.8 });
    const orange = net(0xf0531c);
    const blue = net(0xe3122a); // A-nets of the World Cup are red
    blue.emissive.set(0x3a0208);
    const post = mat(0xa81626);
    const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 1, 6).translate(0, 0.5, 0);
    for (const [kind, material, height] of [['fence', orange, 1.5], ['high', blue, 4.0]] as const) {
      const pos: number[] = [];
      const uvs: number[] = [];
      const idx: number[] = [];
      const posts: { s: number; m: THREE.Matrix4 }[] = [];
      tr.def.sections.forEach((sec, k) => {
        if (sec.nets !== kind) return;
        const s0 = tr.starts[k]!;
        const s1 = s0 + sec.length;
        for (const side of [-1, 1]) {
          if (side === sec.cut) continue;
          const base = pos.length / 3;
          let rows = 0;
          for (let s = s0; s <= s1 + 0.01; s += 2) {
            const p = tr.sampleAt(Math.min(s, tr.length));
            const d = side * (p.width / 2 + NET_MARGIN);
            const x = p.x + Math.cos(p.heading) * d;
            const z = p.z + Math.sin(p.heading) * d;
            const y = p.y + p.bank * d;
            pos.push(x, y - 0.05, z, x, y + height, z);
            uvs.push(s / 0.5, 0, s / 0.5, height / 0.5);
            rows++;
            if (Math.round((s - s0) / 2) % 4 === 0) {
              const m4 = new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.05, z), new THREE.Quaternion(), new THREE.Vector3(1, height + 0.2, 1));
              posts.push({ s, m: m4 });
            }
          }
          for (let i = 0; i < rows - 1; i++) {
            const a = base + i * 2;
            idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          }
        }
      });
      if (pos.length === 0) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      this.scene.add(new THREE.Mesh(g, material));
      this.addChunked(postGeo, post, posts, true);
    }
    this.buildBands();
  }

  /** Foot of the high nets as on television: printed banners in turn with a dense blue apron. */
  private buildBands(): void {
    const tr = this.track;
    const [c, g] = canvas(1024, 64);
    const words = BANNERS[tr.def.id];
    words.forEach((w, i) => {
      g.fillStyle = ['#c8102e', '#f4f6f8', '#111827', '#facc15'][i]!;
      g.fillRect(i * 256, 0, 256, 64);
      g.fillStyle = ['#fff', '#c8102e', '#a3e635', '#111827'][i]!;
      g.font = '800 36px system-ui, Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(w, i * 256 + 128, 34);
    });
    const banner = new THREE.MeshStandardMaterial({ map: tex(c, true, false), roughness: 0.7, side: THREE.DoubleSide });
    const apron = new THREE.MeshStandardMaterial({ color: 0x1b2f8f, roughness: 0.9, side: THREE.DoubleSide });
    const part = { banner: { pos: [] as number[], uv: [] as number[], idx: [] as number[] }, apron: { pos: [] as number[], uv: [] as number[], idx: [] as number[] } };
    tr.def.sections.forEach((sec, k) => {
      if (sec.nets !== 'high') return;
      for (const side of [-1, 1]) {
        if (side === sec.cut) continue;
        for (let a = tr.starts[k]!; a < tr.starts[k]! + sec.length - 1; a += 32) {
          const pick = hash2(Math.round(a), side + 5);
          if (pick > 0.8) continue; // bare net
          const b = pick < 0.42 ? part.banner : part.apron;
          const tall = pick < 0.42 ? 1.15 : 0.9;
          const end = Math.min(a + 32, tr.starts[k]! + sec.length);
          for (let s = a; s <= end + 0.01; s += 2) {
            const p = tr.sampleAt(Math.min(s, tr.length));
            const d = side * (p.width / 2 + NET_MARGIN - 0.12);
            const x = p.x + Math.cos(p.heading) * d;
            const z = p.z + Math.sin(p.heading) * d;
            const y = p.y + p.bank * d;
            const at = b.pos.length / 3;
            b.pos.push(x, y - 0.1, z, x, y + tall, z);
            const u = (-side * (s - a)) / 32; // readable from the run on both sides
            b.uv.push(u, 0, u, 1);
            if (s > a) b.idx.push(at - 2, at - 1, at, at - 1, at + 1, at);
          }
        }
      }
    });
    for (const [b, m] of [[part.banner, banner], [part.apron, apron]] as const) {
      if (!b.idx.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
      geo.setIndex(b.idx);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, m);
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  /** Bamboo edge markers where there are no nets, plus course-direction arrows. */
  private buildPoles(): void {
    const tr = this.track;
    const poles: { s: number; m: THREE.Matrix4 }[] = [];
    tr.def.sections.forEach((sec, k) => {
      if (sec.nets === 'fence' || sec.nets === 'high') return;
      for (let s = tr.starts[k]!; s < tr.starts[k]! + sec.length; s += 12) {
        const p = tr.sampleAt(s);
        for (const side of [-1, 1]) {
          const g = this.groundAt(s, side * (p.width / 2 + 0.6));
          poles.push({ s, m: new THREE.Matrix4().compose(g, new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)) });
        }
      }
    });
    if (!poles.length) return;
    const geo = new THREE.CylinderGeometry(0.04, 0.04, 2.2, 5).translate(0, 1.1, 0);
    this.addChunked(geo, mat(0x1b5fd0), poles, false);
  }

  // ---- gates -----------------------------------------------------------------

  private buildGates(): void {
    const poleGeo = new THREE.CylinderGeometry(0.035, 0.035, 2.3, 6).translate(0, 1.15, 0);
    const flagGeo = new THREE.PlaneGeometry(0.72, 0.62);
    const colours = { red: mat(0xe11d2e, 0.6, { side: THREE.DoubleSide }), blue: mat(0x1d4ed8, 0.6, { side: THREE.DoubleSide }) };
    const stick = { red: mat(0xff3b47, 0.5), blue: mat(0x3b82f6, 0.5) };
    for (const g of this.track.gates()) {
      const p = this.track.sampleAt(g.s);
      const pr: THREE.Mesh[] = [];
      const fl: THREE.Mesh[] = [];
      for (const side of [-1, 1]) {
        const d = g.offset + side * (g.width / 2);
        const gp = this.groundAt(g.s, d);
        const holder = new THREE.Group();
        holder.position.copy(gp);
        holder.rotation.y = -p.heading;
        const pole = new THREE.Mesh(poleGeo, stick[g.colour]);
        pole.castShadow = true;
        const flag = new THREE.Mesh(flagGeo, colours[g.colour]);
        flag.position.set(side * 0.37, 1.45, 0);
        flag.castShadow = true;
        const second = new THREE.Mesh(poleGeo, stick[g.colour]); // downhill gate: a panel between two poles
        second.position.x = side * 0.74;
        second.castShadow = true;
        holder.add(pole, second, flag);
        this.scene.add(holder);
        pr.push(pole);
        fl.push(flag);
      }
      this.gateObjs.push({ pole: pr, flag: fl });
    }
  }

  // ---- props -----------------------------------------------------------------

  private place(secIdx: number, prop: Prop, off = 0): { g: THREE.Group; s: number; p: ReturnType<Track['sampleAt']> } {
    const tr = this.track;
    const sec = tr.def.sections[secIdx]!;
    const s = Math.min(tr.length - 2, tr.starts[secIdx]! + (prop.at ?? 0.5) * sec.length);
    const p = tr.sampleAt(s);
    const side = prop.side ?? 1;
    const d = side * (p.width / 2 + off);
    const gp = side === 0 ? new THREE.Vector3(p.x, p.y, p.z) : this.groundAt(s, d);
    const g = new THREE.Group();
    g.position.copy(gp);
    g.rotation.y = -p.heading;
    this.scene.add(g);
    return { g, s, p };
  }

  private buildProp(prop: Prop, secIdx: number, n: number): void {
    switch (prop.kind) {
      case 'stand':
        return this.buildStand(prop, secIdx, n);
      case 'house':
        return this.buildChalet(prop, secIdx, n);
      case 'wixi':
        return this.buildLift(prop, secIdx);
      case 'bridge':
        return this.buildBridge(prop, secIdx);
      case 'tunnel':
        return this.buildTunnel(prop, secIdx);
      case 'train':
        return this.buildTrain(prop, secIdx);
      case 'cliff':
        return this.buildCliff(prop, secIdx, n);
      default:
    }
  }

  private buildChalet(prop: Prop, secIdx: number, n: number): void {
    const { g, s } = this.place(secIdx, prop, 24 + n * 6);
    const r = rand(Math.floor(s * 13) + n);
    const w = 8 + r() * 5;
    const dp = 7 + r() * 3;
    const wood = mat(0x6b4426, 0.9);
    const body = box(w, 4.2, dp, wood, 0, 2.1, 0);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, dp) * 0.5, 2.6, 4), mat(0x4a3322, 0.9));
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / Math.hypot(w, dp) * 1.45, 1, dp / Math.hypot(w, dp) * 1.45);
    roof.position.y = 5.4;
    roof.castShadow = true;
    const snow = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, dp) * 0.5, 0.5, 4), mat(0xf5f9ff, 0.95));
    snow.rotation.y = Math.PI / 4;
    snow.scale.copy(roof.scale).multiplyScalar(1.02);
    snow.position.y = 6.5;
    const win = mat(0xffd98a, 0.4, { emissive: 0x553300, emissiveIntensity: 0.4 });
    for (const x of [-w * 0.25, w * 0.25]) g.add(box(1.1, 1.2, 0.1, win, x, 2.6, dp / 2 + 0.02));
    g.add(body, roof, snow);
    g.rotation.y += (r() - 0.5) * 0.8 + Math.PI;
  }

  private buildCliff(prop: Prop, secIdx: number, n: number): void {
    const { g, s } = this.place(secIdx, prop, 6 + n);
    const r = rand(Math.floor(s) + 3);
    const m = rockMaterial(this.assets);
    for (let i = 0; i < 9; i++) {
      const rock = new THREE.Mesh(boulder(2 + r() * 3.5, Math.floor(s) * 13 + i), m);
      rock.receiveShadow = true;
      rock.position.set((r() - 0.5) * 22 * (prop.side ?? 1) + 4, r() * 4, (r() - 0.5) * 30);
      rock.scale.set(1, 0.8 + r() * 1.2, 1);
      rock.rotation.set((r() - 0.5) * 0.4, r() * 6.28, (r() - 0.5) * 0.4); // keep the snow on top
      rock.castShadow = true;
      g.add(rock);
      this.keepClear(rock, g, s, prop.side === -1 ? -1 : 1);
    }
  }

  /** Moves a rock outwards until it leaves the piste and the chase camera free (they used to hang into the run). */
  private keepClear(rock: THREE.Mesh, g: THREE.Group, s: number, side: -1 | 1): void {
    const box = new THREE.Box3();
    const c = new THREE.Vector3();
    for (let k = 0; k < 60; k++) {
      g.updateMatrixWorld(true);
      box.setFromObject(rock).getCenter(c);
      const r = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2;
      let free = Infinity;
      for (let ds = -45; ds <= 45; ds += 3) {
        const p = this.track.sampleAt(Math.max(0, Math.min(this.track.length, s + ds)));
        free = Math.min(free, Math.hypot(p.x - c.x, p.z - c.z) - p.width / 2 - r);
      }
      if (free >= 1.5) {
        this.blockers.push({ x: c.x, z: c.z, r, top: box.max.y, s });
        return;
      }
      rock.position.x += side * Math.max(0.5, 1.5 - free);
    }
  }

  /** TV camera beside the piste at s with the clearest view of the run; the preferred side wins a tie. */
  tvSpot(s: number, side: number): THREE.Vector3 {
    const hw = this.track.sampleAt(s).width / 2;
    const near = this.blockers.filter((b) => Math.abs(b.s - s) < 90);
    let best = new THREE.Vector3();
    let bestHidden = Infinity;
    for (const d of [side * (hw + 9), -side * (hw + 9), side * (hw + 5), -side * (hw + 5), side * (hw + 2.5), -side * (hw + 2.5)]) {
      const cam = this.groundAt(s, d);
      cam.y += 2.2;
      let hidden = 0;
      for (let ds = -55; ds <= 40; ds += 5) {
        const p = this.track.sampleAt(Math.max(0, Math.min(this.track.length, s + ds)));
        const dx = p.x - cam.x;
        const dz = p.z - cam.z;
        const len2 = dx * dx + dz * dz || 1;
        for (const b of near) {
          const t = Math.max(0, Math.min(1, ((b.x - cam.x) * dx + (b.z - cam.z) * dz) / len2));
          if (Math.hypot(cam.x + dx * t - b.x, cam.z + dz * t - b.z) < b.r + 0.4 && cam.y + (p.y + 1 - cam.y) * t < b.top) {
            hidden++;
            break;
          }
        }
      }
      if (hidden < bestHidden) {
        bestHidden = hidden;
        best = cam;
      }
      if (hidden === 0) break;
    }
    return best;
  }

  /** Spectators behind the nets: instanced bodies and heads, animated; cheer when the skier passes. */
  private buildStand(prop: Prop, secIdx: number, n: number): void {
    const tr = this.track;
    const sec = tr.def.sections[secIdx]!;
    const s0 = tr.starts[secIdx]! + (prop.at ?? 0.5) * sec.length;
    const count = Math.min(520, Math.max(40, Math.round((prop.size ?? 40) * 3)));
    const r = rand(Math.floor(s0 * 7) + n * 31);
    const side = prop.side === 0 ? 1 : (prop.side ?? 1);
    const body = new THREE.InstancedMesh(SPECTATOR.jacket, new THREE.MeshStandardMaterial({ roughness: 0.85 }), count);
    const head = new THREE.InstancedMesh(SPECTATOR.rest, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), count);
    const colours: THREE.Color[] = [];
    const palette = [0xd62828, 0xf77f00, 0x1d4ed8, 0x15803d, 0xfacc15, 0xf1f5f9, 0x111827, 0x7c3aed, 0xe11d48];
    const base: Crowd['base'] = [];
    const span = Math.min(110, 20 + count * 0.5);
    const tier = side === -1 && n === 98; // grandstand at the finish
    for (let i = 0; i < count; i++) {
      const row = Math.floor(r() * (tier ? 12 : 6));
      const s = s0 - span / 2 + r() * span;
      const p = tr.sampleAt(Math.max(0, Math.min(tr.length - 2, s)));
      const gp = this.groundAt(s, side * (p.width / 2 + NET_MARGIN + 2.2 + row * 0.9 + r() * 0.5));
      if (tier) gp.y = p.y + 0.6 + row * 0.5;
      this.blockers.push({ x: gp.x, z: gp.z, r: 0.35, top: gp.y + 1.9, s });
      base.push({ x: gp.x, y: gp.y, z: gp.z, ph: r() * 6.28, f: 2.5 + r() * 3, yaw: -p.heading + (side < 0 ? -Math.PI / 2 : Math.PI / 2) + (r() - 0.5) * 0.6 });
      colours.push(new THREE.Color(palette[Math.floor(r() * palette.length)]!).multiplyScalar((0.55 + r() * 0.3) * (this.real ? 0.3 + 0.7 * this.real.sunlit(gp.x, gp.z) : 1)));
    }
    if (tier) this.buildTribune(s0, span, side);
    const bodyLo = new THREE.InstancedMesh(SPECTATOR.jacketLo, body.material, count);
    const headLo = new THREE.InstancedMesh(SPECTATOR.restLo, head.material, count);
    const crowd: Crowd = { s: s0, body, head, bodyLo, headLo, base, colours, cheer: 0, flagged: false };
    this.crowds.push(crowd);
    // who is drawn detailed changes every frame, so the bounds are fixed once for the whole group
    const ball = new THREE.Sphere().setFromPoints(base.map((b) => new THREE.Vector3(b.x, b.y + 1, b.z)));
    ball.radius += 3;
    for (const o of [body, head, bodyLo, headLo]) {
      o.boundingSphere = ball.clone();
      o.setColorAt(0, colours[0]!);
      this.scene.add(o);
    }
    this.poseCrowd(crowd, 0, ball.center);
    // flags and an advertising board along the net
    const flagPole = new THREE.CylinderGeometry(0.04, 0.04, 5, 5).translate(0, 2.5, 0);
    const flagTex = { lauberhorn: () => textCanvas('✚', 96, 64, '#d52b1e', '#fff', 52), streif: austria, stelvio: italy }[groundOf(this.track.def)]();
    for (let i = 0; i < 4; i++) {
      const s = s0 - span / 2 + (i + 0.5) * (span / 4);
      const p = tr.sampleAt(Math.max(0, Math.min(tr.length - 2, s)));
      const gp = this.groundAt(s, side * (p.width / 2 + NET_MARGIN + 2.4));
      const pole = new THREE.Mesh(flagPole, mat(0xdddddd));
      pole.position.copy(gp);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.2), new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide }));
      flag.position.set(gp.x, gp.y + 4.3, gp.z);
      flag.rotation.y = -p.heading;
      this.scene.add(pole, flag);
    }
  }

  /** Steps of the finish grandstand, 12 rows, with a printed front. */
  private buildTribune(s0: number, span: number, side: number): void {
    const steel = mat(0x5b6672, 0.7);
    const front = mat(0xc8102e, 0.7);
    const L = 8;
    for (let s = s0 - span / 2; s < s0 + span / 2; s += L) {
      const p = this.track.sampleAt(Math.max(0, Math.min(this.track.length - 2, s + L / 2)));
      const g = new THREE.Group();
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = -p.heading;
      const x0 = p.width / 2 + NET_MARGIN + 1.9;
      for (let row = 0; row < 12; row++) {
        const h = 0.6 + row * 0.5 + 3;
        g.add(box(0.9, h, L, steel, side * (x0 + row * 0.9 + 0.45), h / 2 - 3, 0));
      }
      g.add(box(0.1, 1.3, L, front, side * (x0 - 0.1), 0.4, 0));
      this.scene.add(g);
    }
  }

  /** Thousands of spectators on the Girmschbiel, the hill opposite the Canadian Corner, with tents. */
  private buildHillCrowd(t: Terrain): void {
    const tr = this.track;
    const k = tr.def.sections.findIndex((s) => s.name === 'Canadian Corner');
    if (k < 0) return;
    const c = tr.sampleAt(tr.starts[k]! + 0.4 * tr.def.sections[k]!.length);
    const near = tr.samples.filter((p) => Math.hypot(p.x - c.x, p.z - c.z) < 420);
    const clear = (x: number, z: number) => near.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.z - z) - p.width / 2), Infinity);
    // the knoll that stands highest above its surroundings, straight ahead of the racers entering the bend
    const from = tr.sampleAt(tr.starts[k]! - 20);
    let top = { x: c.x, z: c.z };
    let best = -Infinity;
    for (let x = from.x - 360; x <= from.x + 360; x += 12) {
      for (let z = from.z - 360; z <= from.z + 360; z += 12) {
        const far = Math.hypot(x - from.x, z - from.z);
        const ahead = ((x - from.x) * Math.sin(from.heading) - (z - from.z) * Math.cos(from.heading)) / far;
        if (far > 360 || ahead < 0.7 || clear(x, z) < 30) continue;
        const ring = [0, 1, 2, 3, 4, 5, 6, 7].reduce((m, a) => m + t.height(x + 70 * Math.cos(a * 0.785), z + 70 * Math.sin(a * 0.785)) / 8, 0);
        const score = t.height(x, z) - ring;
        if (score > best) [best, top] = [score, { x, z }];
      }
    }
    // on the slope that faces the run
    const toRun = Math.hypot(c.x - top.x, c.z - top.z);
    top = { x: top.x + ((c.x - top.x) / toRun) * 45, z: top.z + ((c.z - top.z) / toRun) * 45 };
    const r = rand(1965);
    const place: { m: THREE.Matrix4; c: THREE.Color }[] = [];
    const palette = [0xb01e24, 0xc96a10, 0x1c3fa8, 0x1a5c34, 0xc9a51a, 0xc9d0d8, 0x12161f, 0x2b3444, 0x5a2f9a, 0xa8173a];
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 9000 && place.length < 2200; i++) {
      const a = r() * 6.283;
      const R = 75 * Math.sqrt(r());
      const x = top.x + Math.cos(a) * R;
      const z = top.z + Math.sin(a) * R;
      // people stand where they see the run, in groups
      if (clear(x, z) < 16 || t.wood(x, z) > 0.3 || vnoise(x * 0.09, z * 0.09) < 0.36) continue;
      const tall = 0.92 + r() * 0.14;
      q.setFromAxisAngle(up, Math.atan2(x - c.x, z - c.z) + (r() - 0.5));
      place.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, t.height(x, z) - 0.05, z), q, new THREE.Vector3(tall, tall, tall)), c: new THREE.Color(palette[Math.floor(r() * palette.length)]!).multiplyScalar((0.7 + r() * 0.3) * (0.35 + 0.65 * t.sunlit(x, z))) });
    }
    const person = mergeColoured([
      [new THREE.CylinderGeometry(0.16, 0.25, 0.85, 5, 1, true).translate(0, 1.18, 0), 0xffffff],
      [new THREE.CylinderGeometry(0.17, 0.12, 0.8, 4, 1, true).translate(0, 0.4, 0), 0x2a2f3a],
      [new THREE.OctahedronGeometry(0.16).translate(0, 1.72, 0), 0xe0b090],
    ]);
    this.addChunked(person, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), place.map((p) => ({ s: 0, ...p })), false);
    // white tents on the back of the hill
    const cloth = mat(0xeef2f6, 0.8);
    const away = Math.atan2(top.x - c.x, top.z - c.z);
    for (let i = -1; i <= 1; i++) {
      const x = top.x + Math.sin(away) * 34 + Math.cos(away) * i * 15;
      const z = top.z + Math.cos(away) * 34 - Math.sin(away) * i * 15;
      if (clear(x, z) < 20) continue;
      const g = new THREE.Group();
      g.position.set(x, t.height(x, z), z);
      g.rotation.y = away;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(9.2, 3.2, 4).rotateY(Math.PI / 4), cloth);
      roof.position.y = 4.8;
      roof.castShadow = true;
      g.add(box(13, 4.2, 13, cloth, 0, 1.1, 0), roof);
      this.scene.add(g);
    }
  }

  /** Animates a group and sorts everybody into detailed (close to the camera) or simple figures. */
  private poseCrowd(c: Crowd, t: number, cam: THREE.Vector3): void {
    const d = this.dummy;
    let hi = 0;
    let lo = 0;
    c.base.forEach((b, i) => {
      const hop = Math.abs(Math.sin(t * b.f + b.ph)) * (0.03 + c.cheer * 0.3);
      const near = Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z) < CROWD_NEAR;
      const k = near ? hi++ : lo++;
      const tall = 0.92 + 0.12 * Math.abs(Math.sin(b.ph * 7));
      d.position.set(b.x, b.y + 0.95 * tall + hop, b.z);
      d.rotation.set(0, b.yaw + Math.sin(t * 0.7 + b.ph) * 0.15, Math.sin(t * b.f * 0.5 + b.ph) * 0.04);
      d.scale.setScalar(tall);
      d.updateMatrix();
      const body = near ? c.body : c.bodyLo;
      body.setMatrixAt(k, d.matrix);
      body.setColorAt(k, c.colours[i]!);
      d.position.y = b.y + 1.78 * tall + hop;
      d.updateMatrix();
      (near ? c.head : c.headLo).setMatrixAt(k, d.matrix);
    });
    c.body.count = c.head.count = hi;
    c.bodyLo.count = c.headLo.count = lo;
    for (const o of [c.body, c.head, c.bodyLo, c.headLo]) {
      o.instanceMatrix.needsUpdate = true;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
    }
  }

  /** Chair lift (the Wixi at the Lauberhorn start): pylons, cable and moving chairs beside the piste. */
  private buildLift(prop: Prop, secIdx: number): void {
    const tr = this.track;
    const sec = tr.def.sections[secIdx]!;
    const s0 = tr.starts[secIdx]! + (prop.at ?? 0.5) * sec.length;
    const side = prop.side === 0 ? -1 : (prop.side ?? -1);
    const len = 180;
    const feet = Array.from({ length: 5 }, (_, i) => {
      const s = Math.max(0, Math.min(tr.length - 2, s0 + len / 2 - (i * len) / 4));
      return this.groundAt(s, side * (tr.sampleAt(s).width / 2 + 24));
    });
    this.addLift(feet, -tr.sampleAt(s0).heading, 14, 0.02);
  }

  /** Pylons at `feet` (lower station first), cable and `n` moving chairs. `yaw`: direction of the line. */
  private addLift(feet: THREE.Vector3[], yaw: number, n: number, speed: number, seat = CHAIR): void {
    const steel = mat(0x8b95a1, 0.5);
    const H = 11;
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion().setFromAxisAngle(up, yaw);
    const one = new THREE.Vector3(1, 1, 1);
    const pylons = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.34, H, 8).translate(0, H / 2, 0), steel, feet.length);
    const arms = new THREE.InstancedMesh(new THREE.BoxGeometry(5.2, 0.35, 0.5).translate(0, H, 0), steel, feet.length);
    feet.forEach((f, i) => {
      const m = new THREE.Matrix4().compose(f, q, one);
      pylons.setMatrixAt(i, m);
      arms.setMatrixAt(i, m);
    });
    pylons.castShadow = true;
    this.cullable(pylons);
    this.cullable(arms);
    const cable = feet.map((f) => f.clone().setY(f.y + H - 0.3));
    for (const side of [-2.3, 2.3]) {
      const off = new THREE.Vector3(side, 0, 0).applyQuaternion(q);
      this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(cable.map((c) => c.clone().add(off))), new THREE.LineBasicMaterial({ color: 0x23282f })));
    }
    // chairs travel up on one side and down on the other
    const chairs = new THREE.InstancedMesh(seat, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }), n);
    chairs.castShadow = true;
    chairs.frustumCulled = false;
    this.scene.add(chairs);
    this.lifts.push({ chairs, cable, n, speed });
  }

  private buildBridge(prop: Prop, secIdx: number): void {
    const { g, p } = this.place(secIdx, { ...prop, side: 0 });
    const hw = p.width / 2 + 3;
    const conc = mat(0x9aa0a8, 0.85);
    const deck = box(hw * 2 + 6, 0.8, 6, conc, 0, 7, 0);
    const l = box(2, 8, 6, conc, -hw - 2, 3.5, 0);
    const r = box(2, 8, 6, conc, hw + 2, 3.5, 0);
    const rail = mat(0x3b4350);
    g.add(deck, l, r, box(hw * 2 + 6, 1, 0.15, rail, 0, 7.9, 2.9), box(hw * 2 + 6, 1, 0.15, rail, 0, 7.9, -2.9));
    // padded edges at the piste side
    g.add(box(0.5, 4, 6.2, mat(0xff8a1a), -hw + 0.5, 2, 0), box(0.5, 4, 6.2, mat(0xff8a1a), hw - 0.5, 2, 0));
  }

  private buildTunnel(prop: Prop, secIdx: number): void {
    const { g, p } = this.place(secIdx, { ...prop, side: 0 });
    const hw = p.width / 2 + 0.5;
    const conc = mat(0xb0b4ba, 0.9);
    const len = 14;
    g.add(box(1.4, 6, len, conc, -hw - 0.7, 3, 0), box(1.4, 6, len, conc, hw + 0.7, 3, 0), box(hw * 2 + 4, 1.2, len, conc, 0, 6.6, 0));
    g.add(box(0.5, 3.5, len + 0.2, mat(0xd8142a), -hw + 0.3, 1.75, 0), box(0.5, 3.5, len + 0.2, mat(0xd8142a), hw - 0.3, 1.75, 0));
    if (this.real) return; // the real embankment is already there, the track comes with the railway
    // embankment on both sides so that the line fits into the hill
    for (const sd of [-1, 1]) g.add(box(30, 9, len + 8, mat(0xdfe8f2, 0.95), sd * (hw + 16.4), 3.5, 0));
    // rails on top
    g.add(box(0.12, 0.14, len + 30, mat(0x555a62), 0, 7.35, -0.7), box(0.12, 0.14, len + 30, mat(0x555a62), 0, 7.35, 0.7));
  }

  private trainCars(): THREE.Group {
    const gr = new THREE.Group();
    const red = mat(0xc8102e, 0.5);
    const cream = mat(0xf0e6d0, 0.6);
    for (let i = 0; i < 2; i++) {
      const car = new THREE.Group();
      car.add(box(2.7, 1.6, 12, red, 0, 1.3, 0), box(2.72, 0.8, 11.6, cream, 0, 2.5, 0), box(2.8, 0.15, 12.2, mat(0x333840), 0, 3.0, 0));
      car.position.z = i * 12.6;
      gr.add(car);
    }
    return gr;
  }

  /** Wengernalpbahn (red cog train) that crosses above the tunnel or runs along the piste. */
  private buildTrain(prop: Prop, secIdx: number): void {
    const { g, p } = this.place(secIdx, prop, prop.side === 0 ? 0 : 34);
    const m = this.trainCars();
    const across = prop.side === 0;
    const half = 60;
    const from = new THREE.Vector3(across ? 0 : 0, across ? 7.55 : 0, -half);
    const to = new THREE.Vector3(0, across ? 7.55 : 0, half);
    const holder = new THREE.Group();
    holder.add(m);
    if (across) holder.rotation.y = Math.PI / 2;
    g.add(holder);
    if (!across) g.add(box(0.15, 0.2, 140, mat(0x555a62), -0.7, 0.1, 0), box(0.15, 0.2, 140, mat(0x555a62), 0.7, 0.1, 0));
    this.trains.push({ mesh: holder, from, to, phase: (secIdx * 0.37) % 1, speed: 0.012 });
    void p;
  }

  private buildStartFinish(): void {
    const tr = this.track;
    const def = tr.def;
    // start house
    const startSec = 0;
    const sp = tr.sampleAt(4);
    const startG = new THREE.Group();
    startG.position.set(sp.x, sp.y, sp.z);
    startG.rotation.y = -sp.heading;
    const wood = mat(0x7a4a2a, 0.9);
    const hw = sp.width / 2;
    startG.add(box(0.5, 3.6, 0.5, wood, -3.2, 1.8, 0), box(0.5, 3.6, 0.5, wood, 3.2, 1.8, 0), box(6.9, 0.5, 0.6, wood, 0, 3.7, 0));
    const startBanner = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.1), new THREE.MeshBasicMaterial({ map: textCanvas('START', 512, 88, '#c8102e', '#fff', 62), side: THREE.DoubleSide }));
    startBanner.position.set(0, 3.7, 0.35);
    startG.add(startBanner);
    // two rails to push off from and the wand that starts the clock; Skicross starts in a row without them
    if (def.id !== 'skicross') {
      const steel = mat(0x222831);
      for (const x of [-0.85, 0.85]) startG.add(box(0.12, 0.8, 0.12, steel, x, 0.4, 1.6), box(0.08, 0.08, 3.2, steel, x, 0.8, 3.2), box(0.12, 0.8, 0.12, steel, x, 0.4, 4.6));
      this.wand = new THREE.Group();
      this.wand.position.set(-0.85, 0.5, 1.6);
      this.wand.add(box(1.15, 0.035, 0.035, mat(0xd62828), 0.57, 0, 0));
      startG.add(this.wand);
    }
    const hut = new THREE.Group();
    hut.add(box(8, 4, 6, wood, 0, 2, 0), box(8.6, 0.4, 6.6, mat(0xf2f6fb, 0.95), 0, 4.2, 0));
    hut.position.set(-(hw + 6), 0, 2);
    startG.add(hut);
    this.scene.add(startG);
    void startSec;

    // finish arch, stands and timing board
    const fp = tr.sampleAt(tr.finish);
    const fg = new THREE.Group();
    fg.position.set(fp.x, fp.y, fp.z);
    fg.rotation.y = -fp.heading;
    const fhw = fp.width / 2 + 1;
    const steel = mat(0xe9edf2, 0.5);
    fg.add(box(0.8, 7.5, 0.8, steel, -fhw, 3.75, 0), box(0.8, 7.5, 0.8, steel, fhw, 3.75, 0), box(fhw * 2 + 1.6, 1.6, 0.7, mat(0x111827), 0, 7.6, 0));
    const ziel = new THREE.Mesh(new THREE.PlaneGeometry(fhw * 2 + 1.4, 1.5), new THREE.MeshBasicMaterial({ map: textCanvas(`ZIEL · ${def.title.toUpperCase()}`, 1024, 90, '#111827', '#a3e635', 58), side: THREE.DoubleSide }));
    ziel.position.set(0, 7.6, 0.36);
    fg.add(ziel);
    const check = new THREE.Mesh(new THREE.PlaneGeometry(fhw * 2, 0.9), new THREE.MeshBasicMaterial({ map: this.checkerTexture(), transparent: true }));
    check.rotation.x = -Math.PI / 2;
    check.position.y = 0.06;
    fg.add(check);
    this.scene.add(fg);

    // finish stadium: crowds on both sides
    for (const side of [-1, 1] as const) {
      const prop: Prop = { kind: 'stand', at: 0, side, size: def.id === 'streif' ? 180 : 140 };
      const sec = tr.def.sections.length - 1;
      const sBase = tr.finish - 30;
      const s0 = tr.starts[sec]!;
      this.buildStand({ ...prop, at: Math.max(0, (sBase - s0) / tr.def.sections[sec]!.length) }, sec, 99 + side);
    }
    const ps = tr.finish - 30;
    this.crowds[this.crowds.length - 1]!.s = ps;
    this.crowds[this.crowds.length - 2]!.s = ps;
    // advertising boards along the finish area
    for (const side of [-1, 1]) {
      const pos: number[] = [];
      const idx: number[] = [];
      for (let s = tr.finish - 50; s <= tr.finish + 10; s += 2) {
        const g = this.groundAt(s, side * (tr.sampleAt(s).width / 2 + 1.2));
        const at = pos.length / 3;
        pos.push(g.x, g.y - 0.4, g.z, g.x, g.y + 1.1, g.z);
        if (at) idx.push(at - 2, at - 1, at, at - 1, at + 1, at);
      }
      const strip = new THREE.BufferGeometry();
      strip.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      strip.setIndex(idx);
      strip.computeVertexNormals();
      this.scene.add(new THREE.Mesh(strip, mat(0x1b4fb8, 0.8, { side: THREE.DoubleSide })));
    }
  }

  private checkerTexture(): THREE.CanvasTexture {
    const [c, g] = canvas(256, 64);
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      g.fillRect(x * 16, y * 16, 16, 16);
    }
    return tex(c);
  }

  // ---- sky -------------------------------------------------------------------

  private buildSnowfall(): [THREE.Points, Float32Array] {
    const n = 2200;
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const r = rand(3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (r() - 0.5) * 120;
      pos[i * 3 + 1] = r() * 50;
      pos[i * 3 + 2] = (r() - 0.5) * 120;
      vel[i * 3] = (r() - 0.5) * 1.2;
      vel[i * 3 + 1] = -(1.2 + r() * 1.8);
      vel[i * 3 + 2] = (r() - 0.5) * 1.2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({ map: radialTexture([[0, 1], [1, 0]]), size: 0.28, transparent: true, opacity: 0.8, depthWrite: false, color: 0xffffff });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    return [pts, vel];
  }

  // ---- per frame ---------------------------------------------------------------

  /** Moves sky, sun shadow, snowfall, lifts, trains and crowds. `focus` is the skier (world), `sSkier` its distance along the course. */
  update(dt: number, focus: THREE.Vector3, camera: THREE.Camera, sSkier: number): { cheer: number; crowdNear: number } {
    this.clock += dt;
    followCamera(this.scenery, camera);
    // the shadows reach further ahead than back; steps of whole shadow pixels keep the edges from crawling
    const ahead = this.dummy.position.copy(focus).sub(camera.position).setY(0);
    const middle = ahead.setLength(ahead.lengthSq() > 1 ? SHADE * 0.6 : 0).add(focus);
    const further = this.track.sampleAt(Math.min(this.track.length, sSkier + SHADE * 0.6));
    middle.y = (focus.y + further.y) / 2;
    const step = (2 * SHADE) / this.sun.shadow.mapSize.x * 8;
    middle.divideScalar(step).round().multiplyScalar(step);
    this.sun.target.position.copy(middle);
    this.sun.position.copy(middle).addScaledVector(SUN, 2.4);
    snowTime.value = this.clock % 3600;
    if (this.wand) this.wand.rotation.y = -1.45 * Math.min(1, Math.max(0, (sSkier - 1.6) / 1.4));
    // snow
    const p = this.snow.geometry.getAttribute('position') as THREE.BufferAttribute;
    const a = p.array as Float32Array;
    const cx = camera.position.x;
    const cy = camera.position.y;
    const cz = camera.position.z;
    for (let i = 0; i < a.length; i += 3) {
      a[i] = a[i]! + this.snowVel[i]! * dt;
      a[i + 1] = a[i + 1]! + this.snowVel[i + 1]! * dt;
      a[i + 2] = a[i + 2]! + this.snowVel[i + 2]! * dt;
      if (a[i + 1]! < cy - 20) a[i + 1] = cy + 30;
      a[i] = cx + wrap(a[i]! - cx, 60);
      a[i + 2] = cz + wrap(a[i + 2]! - cz, 60);
    }
    p.needsUpdate = true;
    // lifts
    const d = this.dummy;
    for (const l of this.lifts) {
      for (let i = 0; i < l.n; i++) {
        const t = (i / l.n + this.clock * l.speed) % 1;
        const up = t < 0.5;
        const u = (up ? t * 2 : 2 - t * 2) * (l.cable.length - 1);
        const k = Math.min(l.cable.length - 2, Math.floor(u));
        const a = l.cable[k]!;
        const b = l.cable[k + 1]!;
        d.position.lerpVectors(a, b, u - k);
        const w = Math.hypot(b.x - a.x, b.z - a.z);
        d.position.x += ((b.z - a.z) / w) * (up ? 2.3 : -2.3);
        d.position.z -= ((b.x - a.x) / w) * (up ? 2.3 : -2.3);
        d.position.y -= 1.6;
        d.rotation.set(0, Math.atan2(b.x - a.x, b.z - a.z) + (up ? Math.PI : 0), 0);
        d.updateMatrix();
        l.chairs.setMatrixAt(i, d.matrix);
      }
      l.chairs.instanceMatrix.needsUpdate = true;
    }
    for (const t of this.trains) {
      const k = (t.phase + this.clock * t.speed) % 1;
      if (t.line) {
        const u = k * (t.line.length - 6);
        const a = t.line[Math.floor(u)]!;
        t.mesh.position.lerpVectors(a, t.line[Math.floor(u) + 1]!, u % 1);
        t.mesh.lookAt(t.line[Math.floor(u) + 4]!);
        continue;
      }
      t.mesh.position.lerpVectors(t.from, t.to, k);
    }
    // drop chunks beyond the fog (frustum culling alone keeps everything straight ahead)
    const cp = camera.position;
    for (const o of this.culled) o.obj.visible = o.c.distanceTo(cp) - o.r < this.fogEnd;
    // crowds
    let cheer = 0;
    let near = 0;
    for (const c of this.crowds) {
      const dist = Math.abs(c.s - sSkier);
      if (dist < 40 && !c.flagged && sSkier > c.s - 40) {
        c.flagged = true;
        c.cheer = 1;
        cheer = Math.max(cheer, 1);
      }
      if (c.cheer > 0) c.cheer = Math.max(0, c.cheer - dt * 0.22);
      const inRange = dist < 650;
      const shadow = dist < CROWD_SHADOW;
      for (const o of [c.body, c.head, c.bodyLo, c.headLo]) {
        o.visible = inRange && o.count > 0;
        o.castShadow = shadow;
      }
      if (dist < 220) {
        this.poseCrowd(c, this.clock, cp);
        near = Math.max(near, 1 - dist / 220);
      }
    }
    return { cheer, crowdNear: near };
  }

  resetCrowds(): void {
    for (const c of this.crowds) {
      c.flagged = false;
      c.cheer = 0;
    }
  }

  /** Test/smoke hook: make every spectator cheer. */
  cheerAll(): void {
    for (const c of this.crowds) c.cheer = 1;
  }
}

/** Weathered block: a sphere cut by random planes (fracture faces) and roughened. The snow on top comes from the material. */
function boulder(radius: number, seed: number): THREE.BufferGeometry {
  const src = new THREE.IcosahedronGeometry(1, 9);
  src.deleteAttribute('uv');
  src.deleteAttribute('normal');
  const g = mergeVertices(src);
  const r = rand(seed);
  const cuts = Array.from({ length: 13 }, () => ({ n: new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.8, r() - 0.5).normalize(), d: 0.58 + r() * 0.3 }));
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    let len = 1;
    for (const c of cuts) {
      const k = v.dot(c.n);
      if (k > 0.05) len = Math.min(len, c.d / k);
    }
    len *= 0.93 + vnoise(v.x * 4 + seed, v.y * 4 + v.z * 3) * 0.13 + vnoise(v.x * 11 + seed, v.z * 11 + v.y * 9) * 0.05;
    v.multiplyScalar(radius * 1.15 * len);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/** Chair-lift chair (4 seats): hanger rod, frame, red seat and backrest, footrest and safety bar. Origin = cable grip. */
const CHAIR = (() => {
  const red = 0xd62828;
  const steel = 0x9aa3ad;
  const parts: [THREE.BufferGeometry, number][] = [
    [new THREE.CylinderGeometry(0.04, 0.04, 1.5, 6).translate(0, -0.75, 0), steel], // hanger
    [new THREE.BoxGeometry(1.9, 0.08, 0.08).translate(0, -1.5, 0.25), steel], // top frame
    [new THREE.BoxGeometry(1.8, 0.12, 0.6).translate(0, -2.15, -0.05), red], // seat
    [new THREE.BoxGeometry(1.8, 0.65, 0.1).translate(0, -1.8, 0.3), red], // backrest
    [new THREE.BoxGeometry(0.06, 0.75, 0.06).translate(-0.9, -1.85, 0.27), steel],
    [new THREE.BoxGeometry(0.06, 0.75, 0.06).translate(0.9, -1.85, 0.27), steel],
    [new THREE.BoxGeometry(1.9, 0.05, 0.05).translate(0, -1.75, -0.6), steel], // safety bar
    [new THREE.BoxGeometry(1.6, 0.05, 0.3).translate(0, -2.55, -0.55), steel], // footrest
  ];
  return mergeColoured(parts).translate(0, 1.6, 0);
})();

function italy(): THREE.CanvasTexture {
  const [c, g] = canvas(96, 64);
  ['#008c45', '#f4f5f0', '#cd212a'].forEach((hex, i) => {
    g.fillStyle = hex;
    g.fillRect(i * 32, 0, 32, 64);
  });
  return tex(c);
}

function austria(): THREE.CanvasTexture {
  const [c, g] = canvas(96, 64);
  g.fillStyle = '#d62828';
  g.fillRect(0, 0, 96, 64);
  g.fillStyle = '#fff';
  g.fillRect(0, 21, 96, 22);
  return tex(c);
}

/** Red gondola cabin with a dark window band. */
const CABIN = mergeColoured([
  [new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6).translate(0, -0.65, 0), 0x9aa3ad],
  [new THREE.BoxGeometry(2, 0.7, 2.2).translate(0, -3.1, 0), 0xc8141e],
  [new THREE.BoxGeometry(1.96, 0.95, 2.16).translate(0, -2.3, 0), 0x1a2430],
  [new THREE.BoxGeometry(2, 0.35, 2.2).translate(0, -1.6, 0), 0xc8141e],
]).translate(0, 1.6, 0);

/** Spectator geometry for two instanced meshes: 'jacket' (white, tinted per instance) and 'rest' (vertex coloured). */
const SPECTATOR = (() => {
  // jacket mesh origin = 0.95 m above the ground, rest mesh origin = 1.78 m (head centre), see poseCrowd()
  const torso = new THREE.CapsuleGeometry(0.23, 0.42, 2, 8).translate(0, 0.28, 0);
  torso.scale(1, 1, 0.75);
  const arm = (sx: number) => {
    const g = new THREE.CapsuleGeometry(0.065, 0.48, 2, 6).translate(0, 0.3, 0);
    g.rotateZ(sx * -0.55);
    g.translate(sx * 0.24, 0.5, 0);
    return g;
  };
  const beanie = new THREE.SphereGeometry(0.165, 9, 4, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 0.86, 0);
  const pompom = new THREE.SphereGeometry(0.06, 5, 3).translate(0, 1.02, 0);
  const jacket = mergeColoured([[torso, 0xffffff], [arm(-1), 0xffffff], [arm(1), 0xffffff], [beanie, 0xffffff], [pompom, 0xffffff]]);
  const legs = (sx: number) => new THREE.CapsuleGeometry(0.095, 0.62, 2, 6).translate(sx * 0.11, -1.3, 0);
  const boot = (sx: number) => new THREE.BoxGeometry(0.15, 0.13, 0.27).translate(sx * 0.11, -1.72, -0.04);
  const face = new THREE.SphereGeometry(0.15, 10, 7);
  face.scale(0.92, 1.08, 0.95);
  const scarf = new THREE.TorusGeometry(0.12, 0.05, 4, 8).rotateX(Math.PI / 2).translate(0, -0.17, 0);
  const rest = mergeColoured([[face, 0xe8b79a], [legs(-1), 0x1e293b], [legs(1), 0x1e293b], [boot(-1), 0x3b2a1e], [boot(1), 0x3b2a1e], [scarf, 0xd62828]]);
  // far stand-ins: same silhouette from a few boxes / low spheres
  const armLo = (sx: number) => new THREE.CylinderGeometry(0.055, 0.075, 0.62, 5, 1, true).translate(0, 0.31, 0).rotateZ(sx * -0.55).translate(sx * 0.2, 0.46, 0);
  const jacketLo = mergeColoured([
    [new THREE.CylinderGeometry(0.17, 0.25, 0.92, 7, 1, true).scale(1, 1, 0.72).translate(0, 0.27, 0), 0xffffff],
    [armLo(-1), 0xffffff], [armLo(1), 0xffffff],
    [new THREE.ConeGeometry(0.17, 0.2, 6, 1, true).translate(0, 0.96, 0), 0xffffff],
  ]);
  const legLo = (sx: number) => new THREE.CylinderGeometry(0.1, 0.075, 0.85, 5, 1, true).translate(sx * 0.1, -1.36, 0);
  const restLo = mergeColoured([[new THREE.SphereGeometry(0.15, 6, 4), 0xdba98a], [legLo(-1), 0x1e293b], [legLo(1), 0x1e293b]]);
  return { jacket, rest, jacketLo, restLo };
})();

function wrap(v: number, half: number): number {
  const s = half * 2;
  return ((((v + half) % s) + s) % s) - half;
}
