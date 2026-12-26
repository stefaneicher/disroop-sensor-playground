/** Stadium in daylight around the court: backdrop walls with LED boards, tiered stands with a moving crowd, light masts, umpire chair. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Humanoid } from './humanoid.ts';
import { canvas, drawBanner, loadImage, rand, tex } from './textures.ts';

const ROW_H = 0.55;
const ROW_D = 0.9;
const BASE_H = 2.6;
// what people really wear in summer: mostly white, grey, navy, some muted colours
const CROWD_COLORS = [0xf2f2ee, 0xe6e4dc, 0xf7f7f7, 0xb9bec4, 0x6f7780, 0x2b3648, 0x1f2937, 0x7f93ad, 0xa8bdd0, 0xc9b79a, 0x9c3f3a, 0x3f6f5b, 0xd8c26a, 0xc98b8b, 0x3e5f94];
const SKIN = [0xf1c9a5, 0xe0b48a, 0xc68863, 0x8d5a3b, 0x5b3a26];

interface Stand {
  /** Point on the wall line where the first row starts. */
  origin: THREE.Vector3;
  /** Unit vectors in the xz plane: away from the court and along the wall. */
  out: THREE.Vector3;
  along: THREE.Vector3;
  length: number;
  rows: number;
}

const colored = (g: THREE.BufferGeometry, k: number): THREE.BufferGeometry => {
  const n = g.attributes.position!.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(k), 3));
  return g;
};
const limb = (r: number, from: [number, number, number], to: [number, number, number]): THREE.BufferGeometry => {
  const a = new THREE.Vector3(...from);
  const d = new THREE.Vector3(...to).sub(a);
  const g = new THREE.CylinderGeometry(r * 0.85, r, d.length() + r, 5, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return g.translate(a.x + d.x / 2, a.y + d.y / 2, a.z + d.z / 2);
};

/** Seated spectator facing +z: clothes (trousers darker) and skin (head, hands; hair darker). Tinted per person. */
function spectator(): { clothes: THREE.BufferGeometry; skin: THREE.BufferGeometry } {
  const chest = new THREE.CylinderGeometry(0.16, 0.13, 0.46, 8, 1, true).scale(1.15, 1, 0.68).translate(0, 0, -0.02);
  const shoulders = new THREE.SphereGeometry(0.18, 8, 2, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.05, 0.5, 0.64).translate(0, 0.22, -0.02);
  const parts = [colored(chest, 1), colored(shoulders, 1)];
  const skin = [colored(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 5, 1, true).translate(0, 0.33, 0), 0.9), colored(new THREE.SphereGeometry(0.1, 8, 5).scale(0.85, 1.15, 0.97).translate(0, 0.46, 0.01), 1)];
  skin.push(colored(new THREE.SphereGeometry(0.108, 8, 3, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.88, 1.12, 1).rotateX(-0.35).translate(0, 0.475, -0.008), 0.13));
  for (const s of [-1, 1]) {
    parts.push(colored(limb(0.05, [s * 0.2, 0.2, -0.01], [s * 0.23, -0.05, 0.05]), 0.95), colored(limb(0.043, [s * 0.23, -0.05, 0.05], [s * 0.12, -0.15, 0.24]), 0.9));
    parts.push(colored(limb(0.075, [s * 0.09, -0.26, 0.02], [s * 0.11, -0.25, 0.4]), 0.22), colored(limb(0.055, [s * 0.11, -0.25, 0.4], [s * 0.11, -0.62, 0.42]), 0.2));
    skin.push(colored(new THREE.SphereGeometry(0.042, 4, 2).translate(s * 0.1, -0.16, 0.27), 0.95));
  }
  return { clothes: mergeGeometries(parts)!, skin: mergeGeometries(skin)! };
}

function lampTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 64);
  g.fillStyle = '#d8dde6';
  g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#ffffff';
  for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
    g.beginPath();
    g.arc(8 + x * 16, 8 + y * 16, 6, 0, Math.PI * 2);
    g.fill();
  }
  return tex(c);
}

export class Stadium {
  readonly group = new THREE.Group();
  private readonly crowdTime = { value: 0 };
  private readonly umpire: Humanoid;
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly one = new THREE.Vector3(1, 1, 1);
  private last = 0;
  private umpireClock = 0;

  private readonly fw: number;
  private readonly fl: number;

  constructor(fw: number, fl: number) {
    this.fw = fw;
    this.fl = fl;
    const g = this.group;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x6f7568, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    g.add(ground);

    this.buildWalls();
    const hx = fw / 2;
    const hz = fl / 2;
    const stands: Stand[] = [
      { origin: new THREE.Vector3(-26, 0, -(hz + 0.6)), out: new THREE.Vector3(0, 0, -1), along: new THREE.Vector3(1, 0, 0), length: 52, rows: 11 },
      { origin: new THREE.Vector3(-26, 0, hz + 0.6), out: new THREE.Vector3(0, 0, 1), along: new THREE.Vector3(1, 0, 0), length: 52, rows: 11 },
      { origin: new THREE.Vector3(-(hx + 0.6), 0, -hz + 0.2), out: new THREE.Vector3(-1, 0, 0), along: new THREE.Vector3(0, 0, 1), length: fl - 0.4, rows: 7 },
      { origin: new THREE.Vector3(hx + 0.6, 0, -hz + 0.2), out: new THREE.Vector3(1, 0, 0), along: new THREE.Vector3(0, 0, 1), length: fl - 0.4, rows: 7 },
    ];
    this.buildStands(stands);
    this.buildMasts();

    this.umpire = new Humanoid({ shirt: 0xf3f4f6, shorts: 0x1f2937, skin: 0xe0b48a, hair: 0x6b7280, shoes: 0x111827, accent: 0x1f2937 }, false);
    this.umpire.base = 'sit';
    this.umpire.root.position.set(-(hx - 1.6), 1.72, 0);
    this.umpire.root.rotation.y = -Math.PI / 2;
    g.add(this.umpire.root);
    this.buildChair(-(hx - 1.6), 0);
  }

  private buildWalls(): void {
    const { fw, fl } = this;
    const hx = fw / 2;
    const hz = fl / 2;
    const g = this.group;
    const [bc] = [canvas(1024, 128)];
    drawBanner(bc[0], null, 0);
    const board = tex(bc[0], true, true);
    void loadImage('disroop.png').then((img) => {
      if (!img) return;
      drawBanner(bc[0], img, 0);
      board.needsUpdate = true;
    });
    const wall = new THREE.MeshStandardMaterial({ color: 0x1c4a3a, roughness: 0.85 });
    const boardMat = new THREE.MeshStandardMaterial({ map: board, emissiveMap: board, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 0.4 });
    const make = (len: number, x: number, z: number, ry: number) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(len, BASE_H, 0.3), wall);
      w.position.set(x, BASE_H / 2, z);
      w.rotation.y = ry;
      w.receiveShadow = true;
      g.add(w);
      const b = boardMat.clone();
      b.map = board.clone();
      b.map.needsUpdate = true;
      b.map.repeat.set(len / 8, 1);
      b.emissiveMap = b.map;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.9), b);
      const inward = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
      face.position.set(x + inward.x * 0.16, 0.55, z + inward.z * 0.16);
      face.rotation.y = ry;
      g.add(face);
    };
    make(fw + 0.6, 0, -hz - 0.15, 0);
    make(fw + 0.6, 0, hz + 0.15, Math.PI);
    make(fl + 0.6, -hx - 0.15, 0, Math.PI / 2);
    make(fl + 0.6, hx + 0.15, 0, -Math.PI / 2);
  }

  private buildStands(stands: Stand[]): void {
    const g = this.group;
    const r = rand(1234);
    const concrete = new THREE.MeshStandardMaterial({ color: 0xa3a5a4, roughness: 0.95 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x2f5488, roughness: 0.6 });
    const { clothes: bodyGeo, skin: headGeo } = spectator();
    const cloth = new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true });
    const skinM = new THREE.MeshStandardMaterial({ roughness: 0.7, vertexColors: true });
    for (const m of [cloth, skinM]) {
      // people sway in the vertex shader: no work for the cpu
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = this.crowdTime;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += step(-0.2, position.y) * 0.04 * max(0.0, sin(uTime * 1.6 + float(gl_InstanceID) * 2.4));');
      };
    }
    const col = new THREE.Color();
    const steps: THREE.BufferGeometry[] = [];
    const benches: THREE.BufferGeometry[] = [];
    for (const s of stands) {
      // one mesh per stand, so that the stands behind the camera are not drawn
      const total = Math.floor(s.length / 0.72) * s.rows;
      const body = new THREE.InstancedMesh(bodyGeo, cloth, total);
      const head = new THREE.InstancedMesh(headGeo, skinM, total);
      let n = 0;
      const yaw = Math.atan2(-s.out.x, -s.out.z); // faces the court
      for (let row = 0; row < s.rows; row++) {
        const dist = row * ROW_D + ROW_D / 2;
        const y = BASE_H + row * ROW_H;
        const cx = s.origin.x + s.out.x * dist + s.along.x * s.length / 2;
        const cz = s.origin.z + s.out.z * dist + s.along.z * s.length / 2;
        steps.push(new THREE.BoxGeometry(s.length * Math.abs(s.along.x) + ROW_D * Math.abs(s.along.z), y, s.length * Math.abs(s.along.z) + ROW_D * Math.abs(s.along.x)).translate(cx, y / 2, cz));
        benches.push(new THREE.BoxGeometry(s.length * Math.abs(s.along.x) + 0.3 * Math.abs(s.along.z), 0.08, s.length * Math.abs(s.along.z) + 0.3 * Math.abs(s.along.x)).translate(cx - s.out.x * 0.1, y + 0.04, cz - s.out.z * 0.1));
        const count = Math.floor(s.length / 0.72);
        for (let i = 0; i < count; i++) {
          const aisle = i % 14 === 7;
          const filled = r() < 0.9 - row * 0.015 && !aisle;
          const t = (i + 0.5) * (s.length / count);
          const x = s.origin.x + s.out.x * (dist - 0.05) + s.along.x * t;
          const z = s.origin.z + s.out.z * (dist - 0.05) + s.along.z * t;
          if (!filled) continue;
          const scale = 0.9 + r() * 0.25;
          this.m.compose(this.p.set(x, y + 0.42 * scale, z), this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + (r() - 0.5) * 0.5), this.one.clone().setScalar(scale));
          body.setMatrixAt(n, this.m);
          head.setMatrixAt(n, this.m);
          body.setColorAt(n, col.setHex(CROWD_COLORS[Math.floor(r() * CROWD_COLORS.length)]!).multiplyScalar(0.7 + r() * 0.3));
          head.setColorAt(n, col.setHex(SKIN[Math.floor(r() * SKIN.length)]!));
          n++;
        }
      }
      for (const im of [body, head]) {
        im.count = n;
        im.computeBoundingSphere();
        g.add(im);
      }
    }
    const rows = new THREE.Mesh(mergeGeometries(steps)!, concrete);
    rows.castShadow = rows.receiveShadow = true;
    g.add(rows, new THREE.Mesh(mergeGeometries(benches)!, seatMat));
  }

  private buildMasts(): void {
    const g = this.group;
    const pole = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.6, roughness: 0.45 });
    const lamp = new THREE.MeshStandardMaterial({ map: lampTexture(), emissiveMap: lampTexture(), emissive: 0xffffff, emissiveIntensity: 0.15, color: 0xffffff });
    for (const [x, z] of [[-17, -40], [17, -40], [-17, 40], [17, 40]] as const) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.45, 26, 10), pole);
      m.position.set(x, 13, z);
      g.add(m);
      const head = new THREE.Group();
      head.position.set(x, 26.5, z);
      head.lookAt(0, 0, 0);
      for (let i = 0; i < 3; i++) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.7, 0.4), lamp);
        l.position.y = (i - 1) * 1.8;
        head.add(l);
      }
      g.add(head);
    }
  }

  private buildChair(x: number, z: number): void {
    const g = this.group;
    const m = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.5, roughness: 0.5 });
    for (const [dx, dz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.7, 8), m);
      leg.position.set(x + dx, 0.85, z + dz);
      leg.castShadow = true;
      g.add(leg);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.8), new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.7 }));
    seat.position.set(x, 1.7, z);
    seat.castShadow = true;
    g.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.8), seat.material);
    back.position.set(x - 0.42, 2.0, z);
    g.add(back);
  }

  /** Crowd sway and the umpire; `time` in seconds. */
  update(time: number): void {
    const dt = Math.min(0.1, time - this.last);
    this.last = time;
    this.crowdTime.value = time;
    this.umpireClock += dt;
    if (this.umpireClock < 0.1) return; // sits still, ten poses a second are enough
    this.umpire.update(this.umpireClock);
    this.umpireClock = 0;
  }
}
