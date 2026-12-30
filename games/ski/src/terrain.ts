/** Real landscape of a course from open data: height model, forest, buildings, railway and lifts (made by games/ski/dev/terrain.mjs). */
import * as THREE from 'three';
import { canvas, rand, tex } from '../../tennis/src/gfx/textures.ts';
import type { Track } from './track.ts';

const SIZE = 512;
const CELL = 8;
const HALF = (SIZE * CELL) / 2;
/** The piste ribbon carries the real ground up to this distance from the piste edge, the coarse landscape starts below it. */
export const RIBBON = 48;

export interface Landmarks {
  /** x, z, width, depth, angle. */
  houses: [number, number, number, number, number][];
  rails: [number, number][][];
  lifts: { name: string; line: [number, number][]; cabins?: boolean }[];
}

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Snow in the shade of a hill gets only the blue light of the sky. */
export function shaded(c: THREE.Color, lit: number): THREE.Color {
  return c.setRGB(c.r * (0.44 + 0.56 * lit), c.g * (0.55 + 0.45 * lit), c.b * (0.76 + 0.24 * lit));
}

export class Terrain {
  readonly landmarks: Landmarks;
  private readonly h: Float32Array;
  private readonly forest: Uint8Array;
  private lit: Float32Array | null = null;

  /** `px`: RGBA of terrain-<course>.png (height in quarter metres above 600 m in red/green, forest in blue). */
  constructor(px: Uint8ClampedArray, base: number, landmarks: Landmarks) {
    this.landmarks = landmarks;
    this.h = new Float32Array(SIZE * SIZE);
    this.forest = new Uint8Array(SIZE * SIZE);
    for (let i = 0; i < this.h.length; i++) {
      this.h[i] = (px[i * 4]! * 256 + px[i * 4 + 1]!) / 4 + 600 - base;
      this.forest[i] = px[i * 4 + 2]!;
    }
  }

  /** Ground height in the game world. */
  height(x: number, z: number): number {
    const u = Math.min(SIZE - 1.001, Math.max(0, (x + HALF) / CELL - 0.5));
    const v = Math.min(SIZE - 1.001, Math.max(0, (z + HALF) / CELL - 0.5));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = u - i;
    const b = v - j;
    const k = j * SIZE + i;
    const h = this.h;
    return (h[k]! * (1 - a) + h[k + 1]! * a) * (1 - b) + (h[k + SIZE]! * (1 - a) + h[k + SIZE + 1]! * a) * b;
  }

  /** 1 forest, 0.5 open forest, 0 none. */
  wood(x: number, z: number): number {
    const i = Math.floor((x + HALF) / CELL);
    const j = Math.floor((z + HALF) / CELL);
    return i < 0 || j < 0 || i >= SIZE || j >= SIZE ? 0 : this.forest[j * SIZE + i]! / 255;
  }

  /** Sunlight on the ground (0 shade, 1 sun): every cell looks towards the sun across the height model. Call once. */
  lightFrom(sun: THREE.Vector3): void {
    const flat = Math.hypot(sun.x, sun.z);
    const dx = sun.x / flat;
    const dz = sun.z / flat;
    const rise = sun.y / flat;
    const lit = new Float32Array(SIZE * SIZE);
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++) {
        const h0 = this.h[j * SIZE + i]!;
        let l = 1;
        for (let k = 1.5; k < 190 && l > 0; k *= 1.12) {
          const u = Math.round(i + dx * k);
          const v = Math.round(j + dz * k);
          if (u < 0 || v < 0 || u >= SIZE || v >= SIZE) break;
          const over = this.h[v * SIZE + u]! + this.forest[v * SIZE + u]! * 0.05 - h0 - rise * k * CELL; // trees are about 13 m high
          l = Math.min(l, 1 - over / (2 + k * 0.25));
        }
        lit[j * SIZE + i] = Math.max(0, l);
      }
    }
    this.lit = lit;
  }

  sunlit(x: number, z: number): number {
    if (!this.lit) return 1;
    const u = Math.min(SIZE - 1.001, Math.max(0, (x + HALF) / CELL - 0.5));
    const v = Math.min(SIZE - 1.001, Math.max(0, (z + HALF) / CELL - 0.5));
    const k = Math.floor(v) * SIZE + Math.floor(u);
    const a = u % 1;
    const b = v % 1;
    const s = this.lit;
    return (s[k]! * (1 - a) + s[k + 1]! * a) * (1 - b) + (s[k + SIZE]! * (1 - a) + s[k + SIZE + 1]! * a) * b;
  }

  /** Share of bare rock: snow slides off everything steeper than about 42°. */
  rock(x: number, z: number): number {
    const gx = (this.height(x + 6, z) - this.height(x - 6, z)) / 12;
    const gz = (this.height(x, z + 6) - this.height(x, z - 6)) / 12;
    return smooth(0.8, 1.25, Math.hypot(gx, gz));
  }
}

/** Nearest point of the course: distance outside the piste edge, course distance and whether it lies beyond an end. */
export function nearest(track: Track, x: number, z: number): { out: number; s: number; beyond: number } {
  const sm = track.samples;
  let best = Infinity;
  let at = 0;
  for (let i = 0; i < sm.length; i += 5) {
    const p = sm[i]!;
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) {
      best = d;
      at = i;
    }
  }
  const p = sm[at]!;
  const along = (x - p.x) * Math.sin(p.heading) - (z - p.z) * Math.cos(p.heading);
  const beyond = at === 0 ? Math.max(0, -along) : at >= sm.length - 5 ? Math.max(0, along) : 0;
  return { out: Math.sqrt(best) - p.width / 2, s: p.s, beyond };
}

/** Height of the piste edge on the side of (x, z). */
export function edgeHeight(track: Track, s: number, x: number, z: number): number {
  const p = track.sampleAt(s);
  const right = (x - p.x) * Math.cos(p.heading) + (z - p.z) * Math.sin(p.heading);
  return p.y + p.bank * Math.max(-p.width / 2, Math.min(p.width / 2, right));
}

/** Height beside the piste: a cut or fill slope from the levelled run to the real ground. */
export function shoulder(piste: number, ground: number, out: number): number {
  const reach = Math.min(24, 5 + Math.abs(ground - piste) * 1.3);
  return piste + (ground - piste) * smooth(0, reach, out);
}

/** Landscape around the course in tiles of 256 m, coarser away from it. */
export function landscape(t: Terrain, track: Track, material: THREE.Material): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const TILE = 32 * CELL;
  const tint = new THREE.Color();
  for (let tj = 0; tj < 16; tj++) {
    for (let ti = 0; ti < 16; ti++) {
      const x0 = ti * TILE - HALF;
      const z0 = tj * TILE - HALF;
      const far = nearest(track, x0 + TILE / 2, z0 + TILE / 2).out;
      const step = far < 330 ? CELL : far < 1000 ? CELL * 2 : CELL * 4;
      const n = TILE / step + 3; // one extra row on each side hangs down as a skirt and hides the seams between tiles
      const pos = new Float32Array(n * n * 3);
      const nor = new Float32Array(n * n * 3);
      const col = new Float32Array(n * n * 3);
      const uv = new Float32Array(n * n * 2);
      const piste = new Float32Array(n * n * 3);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const k = j * n + i;
          const skirt = i === 0 || j === 0 || i === n - 1 || j === n - 1;
          const x = x0 + Math.min(TILE, Math.max(0, (i - 1) * step));
          const z = z0 + Math.min(TILE, Math.max(0, (j - 1) * step));
          let y = t.height(x, z);
          if (far < 330) {
            const c = nearest(track, x, z);
            if (c.out < 70) {
              const p = edgeHeight(track, c.s, x, z);
              const under = c.out < 12 ? Math.min(p, shoulder(p, y, c.out)) : shoulder(p, y, c.out);
              const deep = c.out < 12 ? 4 : 2.6; // 8 m triangles must not cut through the snow where the run drops behind a jump
              y += (under - deep - y) * (1 - smooth(RIBBON - 14, RIBBON + 4, c.out)) * (1 - smooth(0, 9, c.beyond));
            }
          }
          const gx = (t.height(x + step, z) - t.height(x - step, z)) / (2 * step);
          const gz = (t.height(x, z + step) - t.height(x, z - step)) / (2 * step);
          const l = Math.hypot(gx, gz, 1);
          pos.set([x, y - (skirt ? 14 : 0), z], k * 3);
          nor.set([-gx / l, 1 / l, -gz / l], k * 3);
          const shade = 0.93 - 0.5 * t.wood(x, z); // ground under trees lies in the shade
          shaded(tint.setRGB(shade, shade * 1.005, shade * 1.02), t.sunlit(x, z)).toArray(col, k * 3);
          uv.set([x / 9, z / 9], k * 2);
          piste.set([999, 0, t.rock(x, z)], k * 3);
        }
      }
      const idx: number[] = [];
      for (let j = 0; j < n - 1; j++) {
        for (let i = 0; i < n - 1; i++) {
          const a = j * n + i;
          idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('piste', new THREE.BufferAttribute(piste, 3));
      g.setIndex(idx);
      const mesh = new THREE.Mesh(g, material);
      mesh.receiveShadow = far < 330;
      out.push(mesh);
    }
  }
  return out;
}

export interface TreeSpot {
  x: number;
  z: number;
  /** Distance outside the piste edge. */
  out: number;
  s: number;
  size: number;
}

/** Trees where the map shows forest, dense beside the piste and thinner with distance. */
export function forest(t: Terrain, track: Track): TreeSpot[] {
  const r = rand(77);
  const out: TreeSpot[] = [];
  const GRID = 6;
  for (let z = -HALF; z < HALF; z += GRID) {
    for (let x = -HALF; x < HALF; x += GRID) {
      const px = x + r() * GRID;
      const pz = z + r() * GRID;
      const pick = r();
      const w = t.wood(px, pz);
      if (w === 0 || (w < 0.9 && r() > 0.3)) continue;
      if (pick > 0.34 && Math.abs(px + 200) > 900) continue; // cheap test first: nothing dense that far away
      const c = nearest(track, px, pz);
      if (c.out < 4 || pick > (c.out < 60 ? 0.95 : c.out < 260 ? 0.34 : c.out < 1300 ? 0.1 : 0.04)) continue;
      out.push({ x: px, z: pz, out: c.out, s: c.s, size: (11 + r() * 11) * (c.out > 260 ? 1.25 : 1) });
    }
  }
  return out;
}

/** Wooden houses with snowy gable roofs at their real places and sizes. */
export function houses(t: Terrain, track: Track, plaster = false): THREE.InstancedMesh[] {
  const [c, g] = canvas(256, 128);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = 'rgba(0,0,0,.13)';
  for (let y = 0; y < 128; y += 7) g.fillRect(0, y, 256, 2);
  for (let i = 0; i < 4; i++) {
    for (const y of [22, 74]) {
      g.fillStyle = '#efe6d2';
      g.fillRect(16 + i * 62, y, 34, 32);
      g.fillStyle = '#2b3644';
      g.fillRect(20 + i * 62, y + 4, 12, 24);
      g.fillRect(34 + i * 62, y + 4, 12, 24);
    }
  }
  const wall = new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.9 });
  const snow = new THREE.MeshStandardMaterial({ color: 0xeef4fb, roughness: 0.9, side: THREE.DoubleSide, flatShading: true });
  const body = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  // gable roof with eaves, ridge along x, closed gables
  const roof = new THREE.BufferGeometry();
  const e = 0.58;
  roof.setAttribute('position', new THREE.Float32BufferAttribute([-e, 0, -e, e, 0, -e, e, 1, 0, -e, 1, 0, -e, 0, e, e, 0, e], 3));
  roof.setIndex([0, 2, 1, 0, 3, 2, 4, 5, 2, 4, 2, 3, 0, 4, 3, 1, 2, 5]);
  roof.computeVertexNormals();
  // timber in the Alps north of the border, plaster in Bormio with timber mostly on the small barns
  const timber = [0x5b3a22, 0x6b4426, 0x7a5230, 0x4a3020, 0xd9d2c4, 0xc9bda6];
  const washed = [0xc9b68e, 0xb89a68, 0xcfc4ac, 0xa87f52, 0xb98a70, 0x9c9484, 0xc4a870, 0x6b4426];
  const tiles = new Map<string, { wall: THREE.Matrix4; roof: THREE.Matrix4; c: THREE.Color }[]>();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const r = rand(5);
  const pick = (from: number[]): number => from[Math.floor(r() * from.length)]!;
  for (const [x, z, w, d, a] of t.landmarks.houses) {
    if (nearest(track, x, z).out < Math.max(w, d) / 2 + 5) continue;
    let y = Infinity;
    let top = -Infinity;
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const h = t.height(x + ((u * w) / 2) * Math.cos(a) - ((v * d) / 2) * Math.sin(a), z + ((u * w) / 2) * Math.sin(a) + ((v * d) / 2) * Math.cos(a));
      y = Math.min(y, h);
      top = Math.max(top, h);
    }
    const h = top - y + (w * d < 60 ? 3 : 5 + r() * 3);
    q.setFromAxisAngle(up, -a);
    const key = `${Math.floor(x / 512)},${Math.floor(z / 512)}`;
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key)!.push({
      wall: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(w, h, d)),
      roof: new THREE.Matrix4().compose(new THREE.Vector3(x, y + h - 0.3, z), q, new THREE.Vector3(w, Math.min(4.5, d * 0.33), d)),
      c: new THREE.Color(pick(plaster && w * d > 60 ? washed : timber)).multiplyScalar(0.88 + r() * 0.2),
    });
  }
  const out: THREE.InstancedMesh[] = [];
  for (const list of tiles.values()) {
    const walls = new THREE.InstancedMesh(body, wall, list.length);
    const roofs = new THREE.InstancedMesh(roof, snow, list.length);
    list.forEach((it, i) => {
      walls.setMatrixAt(i, it.wall);
      walls.setColorAt(i, it.c);
      roofs.setMatrixAt(i, it.roof);
    });
    out.push(walls, roofs);
  }
  return out;
}

/** The Wengernalp railway: all mapped pieces as track bed, and the longest connected line for the train. */
export function railway(t: Terrain, track: Track, deck: { x: number; z: number; y: number } | null): { bed: THREE.Mesh; line: THREE.Vector3[] } {
  const lay = (x: number, z: number): THREE.Vector3 => {
    const y = t.height(x, z) + 0.35;
    if (!deck) return new THREE.Vector3(x, y, z);
    const near = 1 - smooth(14, 70, Math.hypot(x - deck.x, z - deck.z)); // ramps up to the bridge over the piste
    return new THREE.Vector3(x, y + (Math.max(y, deck.y) - y) * near, z);
  };
  const dense = (p: [number, number][]): THREE.Vector3[] => {
    const out: THREE.Vector3[] = [];
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1]!;
      const [bx, bz] = p[i]!;
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 6));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push(lay(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n));
    }
    return out;
  };
  const [c, g] = canvas(64, 32);
  g.fillStyle = '#c9d0d8';
  g.fillRect(0, 0, 64, 32);
  g.fillStyle = '#5a4a3c';
  g.fillRect(10, 4, 44, 8);
  g.fillRect(10, 20, 44, 8);
  g.fillStyle = '#3a3f46';
  for (const x of [17, 31, 43]) g.fillRect(x, 0, 3, 32); // two rails and the rack
  const map = tex(c, true, true);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const pieces = t.landmarks.rails.map(dense);
  for (const p of pieces) {
    const at = pos.length / 3;
    p.forEach((q, i) => {
      const a = p[Math.max(0, i - 1)]!;
      const b = p[Math.min(p.length - 1, i + 1)]!;
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = (-(b.z - a.z) / l) * 1.7;
      const nz = ((b.x - a.x) / l) * 1.7;
      pos.push(q.x - nx, q.y, q.z - nz, q.x + nx, q.y, q.z + nz);
      uv.push(0, i * 5, 1, i * 5);
      if (i) idx.push(at + i * 2 - 2, at + i * 2, at + i * 2 - 1, at + i * 2 - 1, at + i * 2, at + i * 2 + 1);
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const bed = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.9, side: THREE.DoubleSide }));
  // join pieces that share an end; the train rides on the longest line
  const left = pieces.map((p) => [...p]);
  let best: THREE.Vector3[] = [];
  while (left.length) {
    let line = left.pop()!;
    for (let i = 0; i < left.length; i++) {
      const p = left[i]!;
      const head = line[0]!;
      const tail = line[line.length - 1]!;
      const close = (a: THREE.Vector3, b: THREE.Vector3): boolean => Math.hypot(a.x - b.x, a.z - b.z) < 3;
      if (close(tail, p[0]!)) line = [...line, ...p.slice(1)];
      else if (close(tail, p[p.length - 1]!)) line = [...line, ...p.reverse().slice(1)];
      else if (close(head, p[p.length - 1]!)) line = [...p, ...line.slice(1)];
      else if (close(head, p[0]!)) line = [...p.reverse(), ...line.slice(1)];
      else continue;
      left.splice(i, 1);
      i = -1;
    }
    if (line.length > best.length) best = line;
  }
  void track;
  return { bed, line: best };
}
