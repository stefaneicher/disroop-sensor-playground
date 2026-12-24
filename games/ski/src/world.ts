/** 3D world of a downhill course: terrain ribbon along the centre line, trees, nets, gates, buildings, crowds, lifts, panorama, snowfall. */
import * as THREE from 'three';
import { canvas, noiseField, radialTexture, rand, tex } from '../../tennis/src/gfx/textures.ts';
import { buildScenery, followCamera, SKY_HORIZON, type Scenery } from './scenery.ts';
import type { Prop, Track } from './track.ts';

export const FOG = SKY_HORIZON;
const NET_MARGIN = 1.5;
const OFFS = [1.5, 4, 9, 18, 32, 55, 90, 160, 300]; // distance outside the piste edge of the outer terrain columns

const SNOW = new THREE.Color(0xf4f8ff);
/** Fog end in metres; nothing beyond is drawn. */
const FOG_END = 2400;
/** Course length per instanced chunk (trees, posts, poles). */
const CHUNK = 160;
const LOD_NEAR = 170; // m: detailed trees inside, simple ones beyond
const CROWD_NEAR = 120; // m: detailed spectators inside
const OFFPISTE = new THREE.Color(0xe3ecf6);
const ROCK = new THREE.Color(0x7c7f86);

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
  /** Cheap stand-ins sharing the instance matrices and colours (shown beyond CROWD_NEAR). */
  bodyLo: THREE.InstancedMesh;
  headLo: THREE.InstancedMesh;
  base: { x: number; y: number; z: number; ph: number; f: number; yaw: number }[];
  cheer: number;
  flagged: boolean;
}

interface LiftGroup {
  chairs: THREE.InstancedMesh;
  a: THREE.Vector3;
  b: THREE.Vector3;
  n: number;
}

interface TrainGroup {
  mesh: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
  phase: number;
  speed: number;
}

export class World {
  readonly scene = new THREE.Scene();
  readonly sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  readonly track: Track;
  private readonly crowds: Crowd[] = [];
  private readonly lifts: LiftGroup[] = [];
  private readonly trains: TrainGroup[] = [];
  private readonly scenery: Scenery;
  private readonly snow: THREE.Points;
  private readonly snowVel: Float32Array;
  /** Trees, rocks and spectators that can hide the skier from a camera: vertical cylinders. */
  private readonly blockers: { x: number; z: number; r: number; top: number; s: number }[] = [];
  readonly gateObjs: { pole: THREE.Mesh[]; flag: THREE.Mesh[] }[] = [];
  private clock = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly culled: { obj: THREE.Object3D; c: THREE.Vector3; r: number }[] = [];
  /** Level of detail: detailed mesh near the camera, cheap stand-in further away (trees). */
  private readonly lods: { hi: THREE.Object3D; lo: THREE.Object3D; c: THREE.Vector3; r: number }[] = [];

  constructor(track: Track) {
    this.track = track;
    const sc = this.scene;
    sc.background = new THREE.Color(FOG);
    sc.fog = new THREE.Fog(FOG, 120, FOG_END);
    // blue sky light from above, warm bounce from the snow: shadows on snow read blue, sunlit snow warm white
    sc.add(new THREE.HemisphereLight(0x9cc0f2, 0xfff6ea, 1.25));
    this.sun.position.set(-55, 85, 35);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.05;
    Object.assign(this.sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 260 });
    sc.add(this.sun, this.sun.target);

    this.scenery = buildScenery(track, this.sun.position);
    sc.add(this.scenery.sky, this.scenery.mountains);
    this.buildTerrain();
    this.buildTrees();
    this.buildNets();
    this.buildPoles();
    this.buildGates();
    track.def.sections.forEach((sec, k) => sec.props?.forEach((p, i) => this.buildProp(p, k, i)));
    this.buildStartFinish();
    [this.snow, this.snowVel] = this.buildSnowfall();
    sc.add(this.snow);
  }

  // ---- ground ----------------------------------------------------------------

  /** Lateral offsets of the terrain columns (left to right). */
  private columns(hw: number): number[] {
    const right = OFFS.map((o) => hw + o);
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
    return new THREE.Vector3(p.x + Math.cos(p.heading) * dd, p.y + this.lift(s, d, hw), p.z + Math.sin(p.heading) * dd);
  }

  private buildTerrain(): void {
    const tr = this.track;
    const n = tr.samples.length;
    const cols = 2 * OFFS.length + 5;
    const pos = new Float32Array(n * cols * 3);
    const col = new Float32Array(n * cols * 3);
    const uv = new Float32Array(n * cols * 2);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const p = tr.samples[i]!;
      const hw = p.width / 2;
      this.columns(hw).forEach((d, j) => {
        const dd = this.clampInside(d, p.curv);
        const k = i * cols + j;
        pos[k * 3] = p.x + Math.cos(p.heading) * dd;
        pos[k * 3 + 1] = p.y + this.lift(p.s, d, hw) - 0.02;
        pos[k * 3 + 2] = p.z + Math.sin(p.heading) * dd;
        const o = Math.max(0, Math.abs(d) - hw);
        if (o === 0) {
          c.copy(SNOW).multiplyScalar(0.96 + 0.04 * hash2(i, j));
          if (Math.abs(d) >= hw * 0.98) c.lerp(OFFPISTE, 0.5);
        } else {
          const rock = fbm(p.s * 0.045 + 9, d * 0.09) > 0.7 && o > 6 ? Math.min(1, (fbm(p.s * 0.045 + 9, d * 0.09) - 0.7) * 6) : 0;
          c.copy(OFFPISTE).multiplyScalar(0.92 + 0.12 * fbm(p.s * 0.1, d * 0.2)).lerp(ROCK, rock * 0.8);
        }
        col[k * 3] = c.r;
        col[k * 3 + 1] = c.g;
        col[k * 3 + 2] = c.b;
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
    g.setIndex(idx);
    g.computeVertexNormals();
    const [tc, tg] = canvas(256, 256);
    tg.fillStyle = '#fff';
    tg.fillRect(0, 0, 256, 256);
    const r = rand(5);
    for (let i = 0; i < 2600; i++) {
      const v = 215 + Math.floor(r() * 40);
      tg.fillStyle = `rgba(${v - 12},${v - 4},${v},${0.25 + r() * 0.35})`;
      tg.fillRect(r() * 256, r() * 256, 1 + r() * 2.2, 1 + r() * 2.2);
    }
    const map = tex(tc, true, true);
    const { normalMap, roughnessMap } = snowSurfaceMaps();
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true, map, normalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughnessMap, roughness: 1, metalness: 0,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.scene.add(this.startPlateau(m));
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
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(p0.x, p0.y - 0.03, p0.z);
    mesh.rotation.y = -p0.heading;
    mesh.receiveShadow = true;
    return mesh;
  }

  // ---- trees -----------------------------------------------------------------

  private buildTrees(): void {
    const tr = this.track;
    const geos = [conifer('fir'), conifer('spruce')];
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }); // open cones: undersides visible from below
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
        tint.setRGB(0.82 + r() * 0.18, 0.86 + r() * 0.14, 0.82 + r() * 0.16);
        this.blockers.push({ x: gp.x, z: gp.z, r: 1.7 * sc, top: gp.y + 7 * sc, s });
        spots.push({ s, m: new THREE.Matrix4().compose(gp.setY(gp.y - 0.3), q, new THREE.Vector3(sc, sc * (0.9 + r() * 0.5), sc)), c: tint.clone(), v: r() < 0.62 ? 0 : 1 });
      }
    });
    const lo = farConifer();
    geos.forEach((geo, v) => this.addChunked(geo, m, spots.filter((x) => x.v === v), true, lo));
  }

  /**
   * Splits instances into short stretches of the course so that three.js can frustum-cull them (main and shadow pass)
   * and update() can drop chunks hidden in the fog. One InstancedMesh for the whole course was drawn in full every frame.
   */
  private addChunked(geo: THREE.BufferGeometry, material: THREE.Material, items: { s: number; m: THREE.Matrix4; c?: THREE.Color }[], shadow: boolean, loGeo?: THREE.BufferGeometry): void {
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
      if (loGeo) {
        const lo = new THREE.InstancedMesh(loGeo, material, list.length);
        list.forEach((it, i) => {
          lo.setMatrixAt(i, it.m);
          if (it.c) lo.setColorAt(i, it.c);
        });
        mesh.castShadow = shadow;
        mesh.computeBoundingSphere();
        lo.computeBoundingSphere();
        const bs = mesh.boundingSphere!;
        this.lods.push({ hi: mesh, lo, c: bs.center.clone(), r: bs.radius });
        this.scene.add(mesh, lo);
        continue;
      }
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
    const [oc, og] = canvas(64, 64);
    og.strokeStyle = '#fff';
    og.lineWidth = 3;
    for (let i = 0; i <= 64; i += 16) {
      og.beginPath();
      og.moveTo(i, 0);
      og.lineTo(i, 64);
      og.moveTo(0, i);
      og.lineTo(64, i);
      og.stroke();
    }
    const meshTex = tex(oc, true, true);
    const orange = new THREE.MeshStandardMaterial({ color: 0xff7a1a, map: meshTex, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 0.8 });
    const blue = new THREE.MeshStandardMaterial({ color: 0x2f6fd0, map: meshTex, transparent: true, alphaTest: 0.2, side: THREE.DoubleSide, roughness: 0.8 });
    const post = mat(0x2d3a4a);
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
          const base = pos.length / 3;
          let rows = 0;
          for (let s = s0; s <= s1 + 0.01; s += 2) {
            const p = tr.sampleAt(Math.min(s, tr.length));
            const d = side * (p.width / 2 + NET_MARGIN);
            const x = p.x + Math.cos(p.heading) * d;
            const z = p.z + Math.sin(p.heading) * d;
            pos.push(x, p.y - 0.05, z, x, p.y + height, z);
            uvs.push(s / 1.4, 0, s / 1.4, height / 1.4);
            rows++;
            if (Math.round((s - s0) / 2) % 4 === 0) {
              const m4 = new THREE.Matrix4().compose(new THREE.Vector3(x, p.y - 0.05, z), new THREE.Quaternion(), new THREE.Vector3(1, height + 0.2, 1));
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
    const flagGeo = new THREE.PlaneGeometry(0.75, 0.55);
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
        flag.position.set(-side * 0.4, 1.9, 0);
        holder.add(pole, flag);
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
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true });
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
    head.castShadow = true;
    body.castShadow = true;
    const palette = [0xd62828, 0xf77f00, 0x1d4ed8, 0x15803d, 0xfacc15, 0xf1f5f9, 0x111827, 0x7c3aed, 0xe11d48];
    const base: Crowd['base'] = [];
    const span = Math.min(110, 20 + count * 0.5);
    for (let i = 0; i < count; i++) {
      const row = Math.floor(r() * 6);
      const s = s0 - span / 2 + r() * span;
      const p = tr.sampleAt(Math.max(0, Math.min(tr.length - 2, s)));
      const gp = this.groundAt(s, side * (p.width / 2 + NET_MARGIN + 2.2 + row * 0.9 + r() * 0.5));
      this.blockers.push({ x: gp.x, z: gp.z, r: 0.35, top: gp.y + 1.9, s });
      base.push({ x: gp.x, y: gp.y, z: gp.z, ph: r() * 6.28, f: 2.5 + r() * 3, yaw: -p.heading + (side < 0 ? -Math.PI / 2 : Math.PI / 2) + (r() - 0.5) * 0.6 });
      body.setColorAt(i, new THREE.Color(palette[Math.floor(r() * palette.length)]!));
    }
    const bodyLo = new THREE.InstancedMesh(SPECTATOR.jacketLo, body.material, count);
    const headLo = new THREE.InstancedMesh(SPECTATOR.restLo, head.material, count);
    bodyLo.instanceMatrix = body.instanceMatrix;
    bodyLo.instanceColor = body.instanceColor;
    headLo.instanceMatrix = head.instanceMatrix;
    const crowd: Crowd = { s: s0, body, head, bodyLo, headLo, base, cheer: 0, flagged: false };
    this.crowds.push(crowd);
    this.poseCrowd(crowd, 0);
    this.cullable(body, 1);
    this.cullable(head, 1);
    for (const lo of [bodyLo, headLo]) {
      lo.boundingSphere = body.boundingSphere!.clone();
      lo.frustumCulled = true;
      this.scene.add(lo);
    }
    // flags and an advertising board along the net
    const flagPole = new THREE.CylinderGeometry(0.04, 0.04, 5, 5).translate(0, 2.5, 0);
    const swiss = this.track.def.id === 'lauberhorn';
    const flagTex = textCanvas(swiss ? '✚' : 'A', 96, 64, swiss ? '#d52b1e' : '#d62828', '#fff', swiss ? 52 : 44);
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

  private poseCrowd(c: Crowd, t: number): void {
    const d = this.dummy;
    c.base.forEach((b, i) => {
      const hop = Math.abs(Math.sin(t * b.f + b.ph)) * (0.06 + c.cheer * 0.45);
      d.position.set(b.x, b.y + 0.95 + hop, b.z);
      d.rotation.set(0, b.yaw, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      c.body.setMatrixAt(i, d.matrix);
      d.position.y = b.y + 1.78 + hop;
      d.updateMatrix();
      c.head.setMatrixAt(i, d.matrix);
    });
    c.body.instanceMatrix.needsUpdate = true;
    c.head.instanceMatrix.needsUpdate = true;
  }

  /** Chair lift (the Wixi at the Lauberhorn start): pylons, cable and moving chairs beside the piste. */
  private buildLift(prop: Prop, secIdx: number): void {
    const tr = this.track;
    const sec = tr.def.sections[secIdx]!;
    const s0 = tr.starts[secIdx]! + (prop.at ?? 0.5) * sec.length;
    const side = prop.side === 0 ? -1 : (prop.side ?? -1);
    const pylonGeo = new THREE.CylinderGeometry(0.22, 0.34, 1, 8).translate(0, 0.5, 0);
    const steel = mat(0x8b95a1, 0.5);
    const top: THREE.Vector3[] = [];
    const len = 180;
    const count = 5;
    for (let i = 0; i < count; i++) {
      const s = Math.max(0, Math.min(tr.length - 2, s0 - len / 2 + (i * len) / (count - 1)));
      const gp = this.groundAt(s, side * (tr.sampleAt(s).width / 2 + 24));
      const h = 11;
      const pylon = new THREE.Mesh(pylonGeo, steel);
      pylon.scale.y = h;
      pylon.position.copy(gp);
      pylon.castShadow = true;
      const arm = box(5.2, 0.35, 0.5, steel, gp.x, gp.y + h, gp.z);
      const p = tr.sampleAt(s);
      arm.rotation.y = -p.heading + Math.PI / 2;
      arm.rotation.y = -p.heading;
      this.scene.add(pylon, arm);
      top.push(new THREE.Vector3(gp.x, gp.y + h - 0.3, gp.z));
    }
    const cable = new THREE.BufferGeometry().setFromPoints(top);
    const line = new THREE.Line(cable, new THREE.LineBasicMaterial({ color: 0x111111 }));
    this.scene.add(line);
    // chairs travel along the polyline from low to high end (uphill) in a loop
    const first = top[0]!;
    const last = top[top.length - 1]!;
    const chairs = new THREE.InstancedMesh(CHAIR, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }), 14);
    chairs.castShadow = true;
    chairs.frustumCulled = false;
    this.scene.add(chairs);
    this.lifts.push({ chairs, a: last, b: first, n: 14 });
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
    g.add(box(0.5, 3.5, len + 0.2, mat(0xff8a1a), -hw + 0.3, 1.75, 0), box(0.5, 3.5, len + 0.2, mat(0xff8a1a), hw - 0.3, 1.75, 0));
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
    startG.add(box(0.2, 0.9, 5.2, mat(0x222831), 0, 0.45, 0.0).translateZ(0));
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
      const bd = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.1, 60), mat(0x1a73e8));
      const g = this.groundAt(tr.finish - 20, side * (fp.width / 2 + 1.2));
      bd.position.set(g.x, g.y + 0.55, g.z);
      bd.rotation.y = -fp.heading;
      this.scene.add(bd);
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
    followCamera(this.scenery, camera, this.clock);
    this.sun.position.set(focus.x - 55, focus.y + 85, focus.z + 35);
    this.sun.target.position.copy(focus);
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
        const t = (i / l.n + this.clock * 0.02) % 1;
        const up = t < 0.5;
        const u = up ? t * 2 : (t - 0.5) * 2;
        d.position.lerpVectors(up ? l.b : l.a, up ? l.a : l.b, u);
        d.position.y -= 1.6;
        d.position.x += up ? 1.4 : -1.4;
        d.rotation.set(0, 0, 0);
        d.updateMatrix();
        l.chairs.setMatrixAt(i, d.matrix);
      }
      l.chairs.instanceMatrix.needsUpdate = true;
    }
    for (const t of this.trains) {
      const k = (t.phase + this.clock * t.speed) % 1;
      t.mesh.position.lerpVectors(t.from, t.to, k);
    }
    // drop chunks beyond the fog (frustum culling alone keeps everything straight ahead)
    const cp = camera.position;
    for (const o of this.culled) o.obj.visible = o.c.distanceTo(cp) - o.r < FOG_END;
    for (const o of this.lods) {
      const d = o.c.distanceTo(cp) - o.r;
      o.hi.visible = d < LOD_NEAR;
      o.lo.visible = d >= LOD_NEAR && d < FOG_END;
    }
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
      // spectators further than this are a few pixels: skip their ~1.4k triangles each
      const inRange = c.body.visible && dist < 650;
      const close = dist < CROWD_NEAR;
      c.body.visible = c.head.visible = inRange && close;
      c.bodyLo.visible = c.headLo.visible = inRange && !close;
      if (dist < 220 && inRange) {
        this.poseCrowd(c, this.clock);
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

/**
 * Snow-laden conifer, vertex coloured. Each branch tier is a cone whose rim alternates long drooping branch tips and
 * short gaps; a flatter white cone sits on its upper side as the snow load. 'fir' is broad, 'spruce' slim and darker.
 */
function conifer(kind: 'fir' | 'spruce'): THREE.BufferGeometry {
  const fir = kind === 'fir';
  const tiers = fir ? 6 : 7;
  const parts: [THREE.BufferGeometry, number][] = [[new THREE.CylinderGeometry(0.16, 0.3, 3.2, 5, 1, true).translate(0, 1.6, 0), 0x4a3626]];
  const greens = fir ? [0x1c4630, 0x21523a, 0x275d41, 0x2d6847] : [0x173a2a, 0x1b4331, 0x204c37, 0x25553d];
  const seg = 10;
  const tier = (r: number, h: number, y: number, droop: number): THREE.BufferGeometry => {
    const g = new THREE.ConeGeometry(r, h, seg, 1, true);
    const pa = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) {
      const vy = pa.getY(i);
      const t = (h / 2 - vy) / h; // 0 at the apex .. 1 at the rim
      if (t < 1e-3) continue;
      const ang = Math.atan2(pa.getZ(i), pa.getX(i));
      const k = Math.round(((ang + Math.PI) / (Math.PI * 2)) * seg);
      const tip = k % 2 === 0 ? 1 : 0.68;
      const rs = 1 + (tip - 1) * t * t;
      pa.setXYZ(i, pa.getX(i) * rs, vy - (tip === 1 ? droop * t * t * h : 0), pa.getZ(i) * rs);
    }
    g.translate(0, y + h / 2, 0);
    g.computeVertexNormals();
    return g;
  };
  for (let i = 0; i < tiers; i++) {
    const k = i / (tiers - 1);
    const r = (fir ? 2.5 : 1.7) * (1 - k * 0.82);
    const h = (fir ? 2.6 : 2.2) * (1 - k * 0.45);
    const y = 1.7 + k * (fir ? 8.4 : 9.6);
    parts.push([tier(r, h, y, 0.32), greens[Math.min(greens.length - 1, Math.floor(k * greens.length))]!]);
    // snow load on the upper side of the tier, thinner on the slim spruce
    parts.push([tier(r * (fir ? 0.86 : 0.78), h * 0.5, y + h * (fir ? 0.42 : 0.47), 0.2), 0xeef4fb]);
  }
  parts.push([new THREE.ConeGeometry(0.28, 1.1, 6).translate(0, 1.7 + (fir ? 8.4 : 9.6) + 1.6, 0), 0xeef4fb]);
  return mergeColoured(parts);
}

/** Far-away stand-in for the conifers: three open cones and a snow cap, ~40 triangles. */
function farConifer(): THREE.BufferGeometry {
  return mergeColoured([
    [new THREE.ConeGeometry(2.3, 4.2, 6, 1, true).translate(0, 1.4 + 2.1, 0), 0x1e4a33],
    [new THREE.ConeGeometry(1.7, 3.6, 6, 1, true).translate(0, 4.4 + 1.8, 0), 0x245a3b],
    [new THREE.ConeGeometry(1.1, 3.2, 6, 1, true).translate(0, 7.2 + 1.6, 0), 0x2b6844],
    [new THREE.ConeGeometry(0.6, 2.0, 6, 1, true).translate(0, 10 + 1.0, 0), 0xeef4fb],
  ]);
}

/** Weathered boulder: noise-displaced icosphere, grey rock with snow where the surface faces up. */
function boulder(radius: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, 2);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const n = vnoise(v.x * 2.2 + seed, v.y * 2.2 + v.z * 1.7) * 0.55 + vnoise(v.x * 5 + seed, v.z * 5 + v.y * 3) * 0.25;
    const flat = v.y < -0.3 ? 0.55 : 1; // flattened base sits on the snow
    v.multiplyScalar(radius * (0.72 + n) * (v.y < -0.3 ? flat + (1 - flat) * (1 + v.y) : 1));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  const np = ng.getAttribute('position') as THREE.BufferAttribute;
  const nn = ng.getAttribute('normal') as THREE.BufferAttribute;
  const col = new Float32Array(np.count * 3);
  const rock = new THREE.Color(0x6e6a66);
  const dark = new THREE.Color(0x4a4744);
  const snow = new THREE.Color(0xf1f6fc);
  const c = new THREE.Color();
  for (let i = 0; i < np.count; i++) {
    const up = nn.getY(i);
    c.copy(dark).lerp(rock, vnoise(np.getX(i) * 0.8 + seed, np.getZ(i) * 0.8));
    if (up > 0.55) c.lerp(snow, Math.min(1, (up - 0.55) * 4));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return ng;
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
  const jacketLo = mergeColoured([
    [new THREE.BoxGeometry(0.42, 0.9, 0.32).translate(0, 0.28, 0), 0xffffff],
    [new THREE.BoxGeometry(0.11, 0.5, 0.11).rotateZ(0.55).translate(-0.3, 0.72, 0), 0xffffff],
    [new THREE.BoxGeometry(0.11, 0.5, 0.11).rotateZ(-0.55).translate(0.3, 0.72, 0), 0xffffff],
  ]);
  const restLo = mergeColoured([
    [new THREE.SphereGeometry(0.16, 6, 4), 0xe8b79a],
    [new THREE.BoxGeometry(0.32, 0.8, 0.2).translate(0, -1.38, 0), 0x1e293b],
  ]);
  return { jacket, rest, jacketLo, restLo };
})();

/** Tileable snow maps: normal map from a wind-crust height field, roughness map with sparse glints. */
function snowSurfaceMaps(): { normalMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const N = 256;
  const h = noiseField(N, 8, 5, 21);
  const fine = noiseField(N, 64, 2, 22);
  const [nc, ng] = canvas(N, N);
  const [rc, rg] = canvas(N, N);
  const nimg = ng.createImageData(N, N);
  const rimg = rg.createImageData(N, N);
  const r = rand(23);
  const at = (x: number, y: number) => {
    const i = ((y + N) % N) * N + ((x + N) % N);
    return h[i]! * 0.8 + fine[i]! * 0.2;
  };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 6;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 6;
      const l = Math.hypot(dx, dy, 1);
      const k = (y * N + x) * 4;
      nimg.data[k] = (0.5 - dx / l * 0.5) * 255;
      nimg.data[k + 1] = (0.5 - dy / l * 0.5) * 255;
      nimg.data[k + 2] = (0.5 + 0.5 / l) * 255;
      nimg.data[k + 3] = 255;
      const glint = r() < 0.012 ? 0.18 : 0.88 + r() * 0.1;
      const v = glint * 255;
      rimg.data[k] = v;
      rimg.data[k + 1] = v;
      rimg.data[k + 2] = v;
      rimg.data[k + 3] = 255;
    }
  }
  ng.putImageData(nimg, 0, 0);
  rg.putImageData(rimg, 0, 0);
  return { normalMap: tex(nc, false, true), roughnessMap: tex(rc, false, true) };
}

function wrap(v: number, half: number): number {
  const s = half * 2;
  return ((((v + half) % s) + s) % s) - half;
}
