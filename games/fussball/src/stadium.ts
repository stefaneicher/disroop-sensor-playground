/** Small stadium at night: mown grass, goals with moving nets, LED boards, four stands with a crowd that jumps at goals, floodlights, mountains. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvas, noiseField, normalMap, radialTexture, rand, tex } from '../../tennis/src/gfx/textures.ts';
import { BOX_L, BOX_W, BR, GD, GH, GW, HL, HW, SPOT } from './core/pitch.ts';

const EDGE_X = HL + 5;
const EDGE_Z = HW + 4.5;
const ROW_H = 0.48;
const ROW_D = 0.82;
const GRASS_W = 2 * EDGE_X + 6;
const GRASS_D = 2 * EDGE_Z + 6;

/** Mown stripes, wear in front of the goals, chalk lines. */
function grassTexture(): THREE.CanvasTexture {
  const W = 2048;
  const k = W / GRASS_W;
  const [c, g] = canvas(W, Math.round(GRASS_D * k));
  const X = (x: number): number => (x + GRASS_W / 2) * k;
  const Z = (z: number): number => (z + GRASS_D / 2) * k;
  g.fillStyle = '#2c6a22';
  g.fillRect(0, 0, c.width, c.height);
  const band = (2 * HL) / 14;
  for (let i = -2; i < 16; i++) {
    g.fillStyle = i % 2 ? '#37792a' : '#2a6521';
    g.fillRect(X(-HL + i * band), 0, band * k + 1, c.height);
  }
  g.globalAlpha = 0.13; // mown across as well
  for (let i = 0; i < 9; i += 2) {
    g.fillStyle = '#5d9a43';
    g.fillRect(0, Z(-HW + (i * 2 * HW) / 9), c.width, ((2 * HW) / 9) * k);
  }
  const r = rand(77);
  g.globalAlpha = 0.05;
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = i % 3 ? '#1d4a17' : '#7fae54';
    g.beginPath();
    g.ellipse(r() * W, r() * c.height, 3 + r() * 22, 2 + r() * 12, r() * 3, 0, 7);
    g.fill();
  }
  g.fillStyle = '#8a7a4a';
  for (const s of [-1, 1]) for (let i = 0; i < 160; i++) {
    g.globalAlpha = 0.05;
    g.beginPath();
    g.ellipse(X(s * (HL - 0.4 - r() * r() * 4)), Z((r() - 0.5) * (4 + r() * 3)), 5 + r() * 14, 4 + r() * 9, 0, 0, 7);
    g.fill();
  }
  g.globalAlpha = 0.93;
  g.strokeStyle = g.fillStyle = '#eef3ea';
  g.lineWidth = 0.11 * k;
  const rect = (x: number, z: number, w: number, d: number): void => g.strokeRect(X(x), Z(z), w * k, d * k);
  const arc = (x: number, z: number, rad: number, a: number, b: number): void => {
    g.beginPath();
    g.arc(X(x), Z(z), rad * k, a, b);
    g.stroke();
  };
  rect(-HL, -HW, 2 * HL, 2 * HW);
  g.beginPath();
  g.moveTo(X(0), Z(-HW));
  g.lineTo(X(0), Z(HW));
  g.stroke();
  arc(0, 0, 6, 0, 7);
  const dot = (x: number): void => {
    g.beginPath();
    g.arc(X(x), Z(0), 0.14 * k, 0, 7);
    g.fill();
  };
  dot(0);
  for (const s of [-1, 1]) {
    rect(s > 0 ? HL - BOX_L : -HL, -BOX_W, BOX_L, 2 * BOX_W);
    rect(s > 0 ? HL - 3.2 : -HL, -5, 3.2, 10);
    dot(s * (HL - SPOT));
    const open = Math.acos((BOX_L - SPOT) / 5);
    arc(s * (HL - SPOT), 0, 5, s > 0 ? Math.PI - open : -open, s > 0 ? Math.PI + open : open);
    for (const z of [-1, 1]) arc(s * HL, z * HW, 0.8, Math.atan2(-z, -s) - Math.PI / 4, Math.atan2(-z, -s) + Math.PI / 4);
  }
  return tex(c);
}

function boardTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(2048, 64);
  const items: [string, string, string][] = [['disroop', '#0b1220', '#a3e635'], ['PLAYGROUND', '#134e4a', '#ecfeff'], ['BERGSEE ARENA', '#7f1d1d', '#ffffff'], ['MOTION ONE', '#111827', '#f8fafc'], ['HOPP BERGSEE!', '#b91c1c', '#fef9c3'], ['disroop', '#0b1220', '#a3e635'], ['SENSOREN · SPORT · SPASS', '#1e3a8a', '#ffffff'], ['PLAYGROUND', '#134e4a', '#ecfeff']];
  items.forEach(([text, back, front], i) => {
    g.fillStyle = back;
    g.fillRect(i * 256, 0, 256, 64);
    g.fillStyle = front;
    g.font = '800 38px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, i * 256 + 128, 34, 236);
  });
  return tex(c, true, true);
}

function netTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  g.strokeStyle = 'rgba(245,248,250,.95)';
  g.lineWidth = 5;
  g.strokeRect(0, 0, 64, 64);
  return tex(c, true, true);
}

interface Net { geo: THREE.BufferGeometry; rest: Float32Array; sg: number; t: number; x: number; y: number; z: number; amp: number }

const tinted = (g: THREE.BufferGeometry, k: number): THREE.BufferGeometry => {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  n.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n.attributes.position!.count * 3).fill(k), 3));
  return n;
};
/** Standing fan facing +z, seen from 30 m and more: about 60 triangles. White parts take the person's colour. */
function fan(): { clothes: THREE.BufferGeometry; skin: THREE.BufferGeometry } {
  const arm = (s: number): THREE.BufferGeometry => tinted(new THREE.CylinderGeometry(0.04, 0.05, 0.5, 4, 1, true).rotateZ(-s * 0.35).translate(s * 0.27, 1.02, 0.06), 0.92);
  return {
    clothes: mergeGeometries([
      tinted(new THREE.CylinderGeometry(0.2, 0.17, 0.58, 7, 1, true).scale(1, 1, 0.62).translate(0, 1.05, 0), 1),
      tinted(new THREE.ConeGeometry(0.2, 0.1, 7, 1, true).scale(1, 1, 0.62).translate(0, 1.39, 0), 0.95),
      tinted(new THREE.CylinderGeometry(0.17, 0.12, 0.78, 6, 1, true).scale(1, 1, 0.65).translate(0, 0.38, 0), 0.16), arm(1), arm(-1)])!,
    skin: mergeGeometries([tinted(new THREE.IcosahedronGeometry(0.115, 0).scale(0.9, 1.15, 1).translate(0, 1.58, 0.01), 1), tinted(new THREE.ConeGeometry(0.125, 0.12, 6, 1, true).translate(0, 1.67, -0.02), 0.14)])!,
  };
}

export class Stadium {
  readonly scene = new THREE.Scene();
  private readonly time = { value: 0 };
  private readonly joy = { value: 0 };
  private readonly nets: Net[] = [];
  private readonly boards: THREE.Texture;
  private readonly flags: THREE.Mesh[] = [];
  private readonly key: THREE.DirectionalLight;

  constructor(home: string, away: string) {
    const s = this.scene;
    s.background = new THREE.Color(0x070b18);
    s.fog = new THREE.Fog(0x141b33, 90, 420);
    this.boards = boardTexture();
    this.lights();
    this.key = this.floodlight(-24, 30, 2.9, true);
    this.floodlight(28, 26, 1.15, false);
    this.floodlight(-26, -28, 0.8, false);
    this.floodlight(26, -30, 0.9, false);
    this.grass();
    this.surroundings();
    for (const sg of [-1, 1]) this.goal(sg);
    this.led();
    this.stands(home, away);
    this.masts();
    for (const x of [-HL, HL]) for (const z of [-HW, HW]) this.cornerFlag(x, z);
  }

  private lights(): void {
    this.scene.add(new THREE.HemisphereLight(0xb9c9ea, 0x24401f, 0.6));
  }
  private floodlight(x: number, z: number, power: number, shadow: boolean): THREE.DirectionalLight {
    const l = new THREE.DirectionalLight(0xf4f7ff, power);
    l.position.set(x, 36, z);
    if (shadow) {
      l.castShadow = true;
      l.shadow.mapSize.set(2048, 2048);
      l.shadow.bias = -0.0004;
      l.shadow.normalBias = 0.02;
      l.shadow.radius = 3;
      Object.assign(l.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 5, far: 90 });
    }
    this.scene.add(l, l.target);
    return l;
  }

  private grass(): void {
    const size = 256;
    const h = noiseField(size, 24, 4, 5);
    const blades = normalMap(h, size, 2.2);
    blades.wrapS = blades.wrapT = THREE.RepeatWrapping;
    const m = new THREE.MeshStandardMaterial({ map: grassTexture(), color: 0xc4ccc0, roughness: 0.92 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.blades = { value: blades };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLawn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLawn = vec2(position.x, -position.y);');
      // single blades close up, soft tufts further away
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLawn;\nuniform sampler2D blades;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec3 b1 = texture2D(blades, vLawn * vec2(1.9, 0.9)).rgb - 0.5;
          vec3 b2 = texture2D(blades, vLawn * 0.23 + 0.37).rgb - 0.5;
          diffuseColor.rgb *= 1.0 + 1.5 * (b1.x + b1.y) + 0.55 * (b2.x - b2.y);`);
    };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(GRASS_W, GRASS_D), m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  /** Night sky with stars, a chain of mountains with a few lit huts. */
  private surroundings(): void {
    const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d;
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
        void main(){ vec3 n = normalize(d); float e = max(0.0, n.y);
          vec3 c = mix(vec3(0.075, 0.095, 0.19), vec3(0.006, 0.012, 0.045), smoothstep(0.0, 0.5, e)) + vec3(0.16, 0.07, 0.05) * exp(-e * 14.0) * smoothstep(-0.4, 1.0, -n.z);
          vec3 q = floor(n * 420.0); float s = step(0.9987, h(q)) * smoothstep(0.08, 0.3, e);
          gl_FragColor = vec4(c + s * h(q + 3.0) * 0.8, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    sky.renderOrder = -20;
    this.scene.add(sky);
    const r = rand(9);
    for (const [dist, height, colour] of [[330, 85, 0x1a2440], [270, 46, 0x101a2c]] as const) {
      const n = 220;
      const pos: number[] = [];
      const idx: number[] = [];
      const f = Array.from({ length: 7 }, (_, i) => [3 + i * i * 2.3 + r() * 2, r() * 7, 1 / (1 + i * 0.9)] as const);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const y = height * (0.55 + 0.3 * f.reduce((sum, [w, p, k]) => sum + k * (1 - 2 * Math.abs(Math.sin((Math.round(w) * a) / 2 + p))), 0));
        pos.push(Math.cos(a) * dist, -5, Math.sin(a) * dist, Math.cos(a) * dist, Math.max(6, y), Math.sin(a) * dist);
        if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      this.scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide, fog: false })));
    }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), new THREE.MeshStandardMaterial({ color: 0x15201a, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    this.scene.add(ground);
  }

  private goal(sg: number): void {
    const white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const post = (len: number): THREE.CylinderGeometry => new THREE.CylinderGeometry(0.06, 0.06, len, 14);
    const parts: THREE.BufferGeometry[] = [];
    for (const z of [-1, 1]) parts.push(post(GH + 0.06).translate(0, (GH + 0.06) / 2, z * (GW + 0.06)));
    parts.push(post(2 * GW + 0.24).rotateX(Math.PI / 2).translate(0, GH + 0.06, 0));
    const frame = new THREE.Mesh(mergeGeometries(parts)!, white);
    frame.position.x = sg * HL;
    frame.castShadow = true;
    this.scene.add(frame);
    const map = netTexture();
    const m = new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, color: 0xd8dee6, depthWrite: false });
    const top = GD - 0.7;
    const sheet = (nu: number, nv: number, at: (u: number, v: number) => [number, number, number], ru: number, rv: number): THREE.BufferGeometry => {
      const g = new THREE.PlaneGeometry(1, 1, nu, nv);
      const p = g.attributes.position!;
      const uv = g.attributes.uv!;
      for (let i = 0; i < p.count; i++) {
        const [u, v] = [p.getX(i) + 0.5, p.getY(i) + 0.5];
        p.setXYZ(i, ...at(u, v));
        uv.setXY(i, u * ru, v * rv);
      }
      return g;
    };
    const deep = (y: number): number => GD - (y / GH) * 0.7;
    const net = mergeGeometries([
      sheet(40, 18, (u, v) => [sg * deep(v * GH), v * GH, (u - 0.5) * 2 * GW], 42, 18),
      sheet(40, 6, (u, v) => [sg * top * v, GH, (u - 0.5) * 2 * GW], 42, 8),
      sheet(12, 18, (u, v) => [sg * u * deep(v * GH), v * GH, -GW], 13, 18),
      sheet(12, 18, (u, v) => [sg * u * deep(v * GH), v * GH, GW], 13, 18),
    ])!;
    const mesh = new THREE.Mesh(net, m);
    mesh.position.x = sg * HL;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    this.nets.push({ geo: net, rest: (net.attributes.position!.array as Float32Array).slice(), sg, t: 9, x: 0, y: 0, z: 0, amp: 0 });
  }
  /** The ball hits the net. */
  bulge(x: number, y: number, z: number, speed: number): void {
    const n = this.nets.find((q) => q.sg === Math.sign(x));
    if (n) Object.assign(n, { t: 0, x: x - n.sg * HL, y, z, amp: Math.min(0.65, speed * 0.03) });
  }

  private led(): void {
    const make = (len: number, x: number, z: number, ry: number): void => {
      const map = this.boards;
      const g = new THREE.PlaneGeometry(len, 0.85);
      const uv = g.attributes.uv!;
      for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * len) / 32);
      const b = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map, color: 0xb8b8b8 }));
      const back = new THREE.Mesh(new THREE.BoxGeometry(len, 0.95, 0.12), new THREE.MeshStandardMaterial({ color: 0x0b0f18, roughness: 0.6 }));
      b.position.set(x + Math.sin(ry) * 0.07, 0.46, z + Math.cos(ry) * 0.07);
      back.position.set(x, 0.46, z);
      b.rotation.y = back.rotation.y = ry;
      this.scene.add(b, back);
    };
    make(2 * HL + 4, 0, -(HW + 2.9), 0);
    make(2 * HW + 3, -(HL + 3.4), 0, Math.PI / 2);
    make(2 * HW + 3, HL + 3.4, 0, -Math.PI / 2);
  }

  private stands(home: string, away: string): void {
    const r = rand(4321);
    const concrete = new THREE.MeshStandardMaterial({ color: 0x59616e, roughness: 0.95 });
    const { clothes, skin } = fan();
    const mats = [0, 1].map(() => {
      const m = new THREE.MeshLambertMaterial({ vertexColors: true });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = this.time;
        sh.uniforms.uJoy = this.joy;
        // jumping in the vertex shader; the more joy, the more people and the higher
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uJoy;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            float who = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);
            float hop = abs(sin(uTime * (3.2 + who * 1.6) + who * 20.0));
            transformed.y += hop * (0.025 + step(who, uJoy * 1.1) * 0.34 * uJoy);
            transformed.y += step(0.2, abs(position.x)) * step(0.8, position.y) * uJoy * step(who, uJoy * 1.1) * 0.45;`);
      };
      return m;
    });
    const shirts = [0x2b3648, 0x1f2937, 0xb9bec4, 0x3f4652, 0x5d6b80, 0x7a2e2e, 0x35506f, 0x8a8172, 0xd4d4d4];
    const faces = [0xf1c9a5, 0xe0b48a, 0xc68863, 0x8d5a3b, 0xf1c9a5];
    const steps: THREE.BufferGeometry[] = [];
    const col = new THREE.Color();
    const q = new THREE.Quaternion();
    const m4 = new THREE.Matrix4();
    const Y = new THREE.Vector3(0, 1, 0);
    const list = [
      { x: 0, z: -EDGE_Z, out: [0, -1], len: 2 * EDGE_X, rows: 22, base: 1.3, club: home },
      { x: 0, z: EDGE_Z, out: [0, 1], len: 2 * EDGE_X, rows: 11, base: 0.7, club: home },
      { x: -EDGE_X, z: 0, out: [-1, 0], len: 2 * EDGE_Z, rows: 15, base: 1.3, club: away },
      { x: EDGE_X, z: 0, out: [1, 0], len: 2 * EDGE_Z, rows: 15, base: 1.3, club: home },
    ] as const;
    for (const s of list) {
      const [ox, oz] = s.out;
      const seats = Math.floor(s.len / 0.58);
      const body = new THREE.InstancedMesh(clothes, mats[0], seats * s.rows);
      const head = new THREE.InstancedMesh(skin, mats[1], seats * s.rows);
      const yaw = Math.atan2(-ox, -oz);
      let n = 0;
      for (let row = 0; row < s.rows; row++) {
        const d = (row + 0.5) * ROW_D + (row >= 14 ? 1.6 : 0);
        const y = s.base + row * ROW_H + (row >= 14 ? 2.1 : 0); // upper tier
        const [cx, cz] = [s.x + ox * d, s.z + oz * d];
        steps.push(new THREE.BoxGeometry(ox ? ROW_D : s.len, y, oz ? ROW_D : s.len).translate(cx, y / 2, cz));
        for (let i = 0; i < seats; i++) {
          if (i % 22 === 11 || r() > 0.94 - row * 0.006) continue;
          const t = (i + 0.5) * (s.len / seats) - s.len / 2 + (r() - 0.5) * 0.1;
          const k = 0.92 + r() * 0.16;
          m4.compose(new THREE.Vector3(cx + (oz ? t : 0), y, cz + (ox ? t : 0)), q.setFromAxisAngle(Y, yaw + (r() - 0.5) * 0.7), new THREE.Vector3(k, k, k));
          body.setMatrixAt(n, m4);
          head.setMatrixAt(n, m4);
          const fanatic = r() < (s.club === away ? 0.6 : 0.42);
          body.setColorAt(n, fanatic ? col.set(s.club).multiplyScalar(0.75 + r() * 0.25) : col.setHex(shirts[Math.floor(r() * shirts.length)]!).multiplyScalar(0.7 + r() * 0.4));
          head.setColorAt(n, col.setHex(faces[Math.floor(r() * faces.length)]!).multiplyScalar(0.9));
          n++;
        }
      }
      for (const im of [body, head]) {
        im.count = n;
        im.computeBoundingSphere();
        this.scene.add(im);
      }
    }
    const rows = new THREE.Mesh(mergeGeometries(steps)!, concrete);
    this.scene.add(rows);
    // roof over the main stand with a row of lamps
    const depth = 22 * ROW_D + 3;
    const steel = new THREE.MeshStandardMaterial({ color: 0x2a3242, roughness: 0.6, metalness: 0.4 });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2 * EDGE_X, 0.35, depth), steel);
    roof.position.set(0, 18.6, -EDGE_Z - depth / 2 + 1.5);
    roof.rotation.x = 0.07;
    this.scene.add(roof);
    const beams: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= 8; i++) beams.push(new THREE.CylinderGeometry(0.16, 0.2, 19, 8).translate(-EDGE_X + (i * 2 * EDGE_X) / 8, 9.5, -EDGE_Z - depth + 1.8));
    this.scene.add(new THREE.Mesh(mergeGeometries(beams)!, steel));
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2 * EDGE_X - 2, 0.12, 0.3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    strip.position.set(0, 18.9, -EDGE_Z + 1.4);
    this.scene.add(strip);
  }

  private masts(): void {
    const steel = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.5, roughness: 0.5 });
    const lamp = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const glow = new THREE.SpriteMaterial({ map: radialTexture([[0, 0.9], [0.08, 0.5], [0.3, 0.12], [1, 0]]), color: 0xdfe9ff, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const at = new THREE.Vector3(x * (EDGE_X + 7), 27, z * (EDGE_Z + 9));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, 27, 10), steel);
      pole.position.set(at.x, 13.5, at.z);
      const head = new THREE.Group();
      head.position.copy(at);
      head.lookAt(0, 0, 0);
      head.add(new THREE.Mesh(new THREE.BoxGeometry(5.4, 3.6, 0.25), steel));
      const lamps: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) lamps.push(new THREE.CircleGeometry(0.33, 12).translate((i - 2.5) * 0.85, (j - 1.5) * 0.85, 0.14));
      head.add(new THREE.Mesh(mergeGeometries(lamps)!, lamp));
      const g = new THREE.Sprite(glow);
      g.scale.setScalar(26);
      g.position.copy(at).multiplyScalar(0.985);
      this.scene.add(pole, head, g);
    }
  }

  private cornerFlag(x: number, z: number): void {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 6).translate(0, 0.75, 0), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    pole.position.set(x, 0, z);
    pole.castShadow = true;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3, 6, 1).translate(0.21, 1.33, 0), new THREE.MeshStandardMaterial({ color: 0xdc2626, side: THREE.DoubleSide }));
    flag.position.copy(pole.position);
    this.flags.push(flag);
    this.scene.add(pole, flag);
  }

  /** `joy` 0..1: how much the crowd celebrates; the shadow follows what the camera looks at. */
  update(dt: number, joy: number, at: { x: number; z: number }): void {
    this.time.value += dt;
    this.joy.value += (joy - this.joy.value) * Math.min(1, dt * (joy > this.joy.value ? 5 : 0.8));
    this.boards.offset.x = (this.boards.offset.x + dt * 0.012) % 1;
    const step = 2 * 26 / 2048; // whole shadow pixels, else the edges crawl
    this.key.target.position.set(Math.round(at.x / step) * step, 0, Math.round(at.z / step) * step);
    this.key.position.set(this.key.target.position.x - 24, 36, this.key.target.position.z + 30);
    this.flags.forEach((f, i) => { f.rotation.y = 0.5 + Math.sin(this.time.value * 1.7 + i) * 0.5; });
    for (const n of this.nets) {
      if (n.t > 2.5) continue;
      n.t += dt;
      const p = n.geo.attributes.position!;
      const a = p.array as Float32Array;
      const k = n.amp * Math.exp(-n.t * 2.4) * Math.cos(n.t * 13);
      for (let i = 0; i < a.length; i += 3) {
        const [x, y, z] = [n.rest[i]!, n.rest[i + 1]!, n.rest[i + 2]!];
        const f = Math.exp(-((x - n.x) ** 2 + (y - n.y) ** 2 + (z - n.z) ** 2) * 1.6) * Math.min(1, Math.abs(x) * 1.5) * Math.min(1, y * 2);
        a[i] = x + n.sg * f * k;
      }
      p.needsUpdate = true;
    }
  }
}

/** Classic 32-panel ball. */
export function footballMesh(): THREE.Mesh {
  const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position!;
  const uniq = (list: THREE.Vector3[]): THREE.Vector3[] => list.filter((v, i) => list.findIndex((w) => w.distanceTo(v) < 0.01) === i);
  const corners: THREE.Vector3[] = [];
  const faces: THREE.Vector3[] = [];
  for (let i = 0; i < ico.count; i += 3) {
    const t = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(ico, i + k));
    corners.push(...t);
    faces.push(t[0]!.clone().add(t[1]!).add(t[2]!).normalize());
  }
  const panels = [...uniq(corners).map((v) => [v, true] as const), ...faces.map((v) => [v, false] as const)];
  const [W, H] = [512, 256];
  const [c, g] = canvas(W, H);
  const img = g.createImageData(W, H);
  const d = new THREE.Vector3();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [p, a] = [(x / W) * Math.PI * 2, ((y + 0.5) / H) * Math.PI];
    d.set(-Math.cos(p) * Math.sin(a), Math.cos(a), Math.sin(p) * Math.sin(a));
    let [b1, b2, black] = [-9, -9, false];
    for (const [v, dark] of panels) {
      const s = Math.acos(Math.min(1, d.dot(v))) * (dark ? -1.12 : -1); // pentagons are a little smaller
      if (s > b1) [b2, b1, black] = [b1, s, dark];
      else if (s > b2) b2 = s;
    }
    const seam = Math.min(1, (b1 - b2) / 0.035);
    const v = (black ? 26 : 243) * (0.55 + 0.45 * seam);
    img.data.set([v, v, v, 255], (y * W + x) * 4);
  }
  g.putImageData(img, 0, 0);
  const m = new THREE.Mesh(new THREE.SphereGeometry(BR, 28, 18), new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.4 }));
  m.castShadow = true;
  return m;
}
