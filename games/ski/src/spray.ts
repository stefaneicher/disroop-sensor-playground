/** Snow thrown up by the skis: one pool of points, for one racer or many. */
import * as THREE from 'three';
import { radialTexture } from '../../tennis/src/gfx/textures.ts';

export interface SprayFrom {
  x: number;
  y: number;
  z: number;
  /** Direction of travel; 0 looks along -z. */
  heading: number;
  grad: number;
  v: number;
  lean: number;
  psi: number;
  air: boolean;
}

export class Spray {
  readonly points: THREE.Points;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly age: Float32Array;
  /** 0 grains that fall back at once, 1 powder that hangs in the air. */
  private readonly fine: Float32Array;
  private head = 0;

  constructor(n = 1600) {
    this.pos = new Float32Array(n * 3).fill(-9999);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.age = new Float32Array(n);
    this.fine = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('age', new THREE.BufferAttribute(this.age, 1));
    g.setAttribute('fine', new THREE.BufferAttribute(this.fine, 1));
    const m = new THREE.PointsMaterial({ map: radialTexture([[0, 0.8], [0.35, 0.4], [1, 0]]), color: 0xf4f8ff, size: 1, transparent: true, opacity: 0.3, depthWrite: false });
    // powder: a fine jet at the edge that spreads into a thin cloud
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float age;\nattribute float fine;\nvarying float vAge;\nvarying float vFine;')
        .replace('gl_PointSize = size;', 'vAge = age; vFine = fine; gl_PointSize = size * mix(0.035 + 0.03 * age, 0.2 + 1.1 * sqrt(age), fine);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAge;\nvarying float vFine;')
        .replace('#include <map_particle_fragment>', '#include <map_particle_fragment>\ndiffuseColor.a *= mix(3.0 * (1.0 - vAge * vAge), 0.6 * smoothstep(0.0, 0.1, vAge) * (1.0 - vAge) * (1.0 - vAge), vFine);\n// powder is lit from above and blue below\nfloat up_ = 1.0 - gl_PointCoord.y;\ndiffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.70, 0.79, 0.93), vec3(1.08, 1.05, 1.0), up_), vFine);');
    };
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }

  /** `share`: part of the full amount, when many racers use the pool. */
  emit(k: SprayFrom, dt: number, share = 1): void {
    const carve = Math.abs(k.lean) * Math.min(1, k.v / 25) + Math.abs(k.psi);
    const rate = k.air ? 0 : Math.min(1100, carve * k.v * 15 + k.v * 0.9) * share;
    const n = Math.floor(rate * dt + Math.random());
    const [sin, cos] = [Math.sin(k.heading), Math.cos(k.heading)];
    const side = -Math.sign(k.lean || 1);
    for (let i = 0; i < n; i++) {
      const at = this.head;
      this.head = (at + 1) % this.life.length;
      const fine = i % 5 < 3 ? 1 : 0;
      this.fine[at] = fine;
      const foot = (i % 2 ? 1 : -1) * 0.18 + side * 0.08;
      const back = 0.5 + Math.random() * (0.6 + k.v * dt); // spread over the way of this frame, not in clumps
      const out = (0.4 + Math.random() * (0.8 + carve * 6)) * side;
      this.pos.set([k.x + cos * foot - sin * back, k.y + 0.04 + k.grad * back, k.z + sin * foot + cos * back], at * 3);
      this.vel.set([cos * out + sin * k.v * 0.3 + (Math.random() - 0.5), 0.4 + Math.random() * (0.5 + carve * 2.4), sin * out - cos * k.v * 0.3 + (Math.random() - 0.5)], at * 3);
      this.life[at] = fine ? 0.8 + Math.random() * 0.4 : 0.3 + Math.random() * 0.35;
    }
  }

  update(dt: number): void {
    const { pos, vel, life } = this;
    for (let k = 0; k < life.length; k++) {
      if (life[k]! <= 0) {
        pos[k * 3 + 1] = -9999;
        continue;
      }
      life[k] = life[k]! - dt;
      this.age[k] = Math.max(0, Math.min(1, 1 - life[k]! / 1.2));
      // air stops the powder, grains fly on
      const drag = Math.exp(-dt * (this.fine[k]! ? 3.2 : 0.4));
      for (let c = 0; c < 3; c++) vel[k * 3 + c] = vel[k * 3 + c]! * drag;
      vel[k * 3 + 1] = vel[k * 3 + 1]! - (this.fine[k]! ? 0.7 : 8.5) * dt;
      for (let c = 0; c < 3; c++) pos[k * 3 + c] = pos[k * 3 + c]! + vel[k * 3 + c]! * dt;
    }
    this.points.geometry.getAttribute('position')!.needsUpdate = true;
    this.points.geometry.getAttribute('age')!.needsUpdate = true;
    this.points.geometry.getAttribute('fine')!.needsUpdate = true;
  }
}
