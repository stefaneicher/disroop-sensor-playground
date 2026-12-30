/**
 * Ski tracks: two carved grooves behind the racer, laid as flat quads on the snow and fading with age. The shader
 * shapes each strip: a shaded trench with a bright rim of pushed-up snow on both sides. A ring buffer
 * of SEG segments per ski; a new segment every STEP metres. Jumps and teleports break the track.
 */
import * as THREE from 'three';
import { STANCE } from './skier.ts';

const SEG = 360;
const STEP = 0.7;
const HALF_GAP = STANCE;
const WIDTH = 0.13;
const LIFE_M = SEG * STEP;

export class SkiTracks {
  readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly dist: Float32Array; // odometer at which each segment was laid
  private head = 0;
  private odo = 0;
  private last: { x: number; y: number; z: number; h: number } | null = null;

  constructor() {
    const verts = SEG * 2 * 6;
    this.pos = new Float32Array(verts * 3);
    this.col = new Float32Array(verts * 4);
    this.dist = new Float32Array(SEG * 2).fill(-1e9);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const across = new Float32Array(verts);
    for (let i = 0; i < verts; i++) across[i] = [-1, 1, -1, 1, 1, -1][i % 6]!;
    g.setAttribute('across', new THREE.BufferAttribute(across, 1));
    const m = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float across;\nvarying float vAcross;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAcross = across;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAcross;').replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float side_ = abs(vAcross);
        float trench = 1.0 - smoothstep(0.30, 0.48, side_);
        float rim = smoothstep(0.42, 0.60, side_) * (1.0 - smoothstep(0.66, 1.0, side_));
        diffuseColor.rgb = mix(vec3(0.95, 0.97, 1.0), diffuseColor.rgb * (0.62 + 0.3 * smoothstep(-0.4, 0.4, vAcross)), trench);
        diffuseColor.a *= max(trench * 1.5, rim * 0.95);`);
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  clear(): void {
    this.pos.fill(0);
    this.col.fill(0);
    this.dist.fill(-1e9);
    this.last = null;
    this.flush();
  }

  /** Racer on the snow at (x, y, z), heading h (track convention: forward = (sin h, 0, -cos h)); air breaks the track. */
  update(x: number, y: number, z: number, h: number, air: boolean, carve: number): void {
    if (air) {
      this.last = null;
      return;
    }
    const l = this.last;
    if (!l) {
      this.last = { x, y, z, h };
      return;
    }
    const d = Math.hypot(x - l.x, z - l.z);
    if (d > 8) { // teleport / restart
      this.last = { x, y, z, h };
      return;
    }
    if (d < STEP) return;
    this.odo += d;
    // carving digs deeper: a little darker and wider
    const shade = 0.62 - 0.1 * Math.min(1, carve);
    const w = WIDTH * (1 + 0.5 * Math.min(1, carve));
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? -1 : 1;
      const k = this.head * 2 + s;
      const o = k * 6 * 3;
      const ax = l.x + Math.cos(l.h) * side * HALF_GAP;
      const az = l.z + Math.sin(l.h) * side * HALF_GAP;
      const bx = x + Math.cos(h) * side * HALF_GAP;
      const bz = z + Math.sin(h) * side * HALF_GAP;
      const nx0 = Math.cos(l.h) * w;
      const nz0 = Math.sin(l.h) * w;
      const nx1 = Math.cos(h) * w;
      const nz1 = Math.sin(h) * w;
      const y0 = l.y + 0.02;
      const y1 = y + 0.02;
      const q = [
        ax - nx0, y0, az - nz0, ax + nx0, y0, az + nz0, bx - nx1, y1, bz - nz1,
        ax + nx0, y0, az + nz0, bx + nx1, y1, bz + nz1, bx - nx1, y1, bz - nz1,
      ];
      this.pos.set(q, o);
      this.dist[k] = this.odo;
      for (let v = 0; v < 6; v++) {
        const c = (k * 6 + v) * 4;
        this.col[c] = shade;
        this.col[c + 1] = shade + 0.08;
        this.col[c + 2] = shade + 0.2;
      }
    }
    this.head = (this.head + 1) % SEG;
    this.last = { x, y, z, h };
    // fade by distance travelled since the segment was laid
    for (let k = 0; k < SEG * 2; k++) {
      const age = (this.odo - this.dist[k]!) / LIFE_M;
      const a = age >= 1 ? 0 : 0.5 * (1 - age) * (1 - age);
      for (let v = 0; v < 6; v++) this.col[(k * 6 + v) * 4 + 3] = a;
    }
    this.flush();
  }

  private flush(): void {
    const g = this.mesh.geometry;
    (g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }
}
