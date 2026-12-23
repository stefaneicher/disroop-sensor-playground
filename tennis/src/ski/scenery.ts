/**
 * Distant scenery for the ski game: a shader sky dome (gradient, sun with halo, soft clouds) and a ring of real 3D
 * mountains (ridged noise, named peaks, rock / snow / forest by slope and height, aerial perspective). Lighting of the
 * mountains is baked into vertex colours, so they cost one cheap draw call. Both follow the camera (infinitely far).
 */
import * as THREE from 'three';
import type { Track } from './track.ts';

export const SKY_HORIZON = 0xcfe0ee; // = scene fog colour, so terrain fades seamlessly into the sky
const SKY_ZENITH = 0x1f5aa8;
const DOME_R = 6500;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// integer-hash value noise (no sin() banding at large coordinates)
function ihash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = ihash(xi, yi, seed);
  const b = ihash(xi + 1, yi, seed);
  const c = ihash(xi, yi + 1, seed);
  const d = ihash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Ridged multifractal: sharp crests and gullies like eroded alpine relief (0..~1). */
function ridged(x: number, y: number, seed: number, octaves = 6): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let weight = 1;
  for (let o = 0; o < octaves; o++) {
    let n = 1 - Math.abs(noise(x * freq, y * freq, seed + o) * 2 - 1);
    n *= n * weight;
    weight = Math.min(1, n * 1.6);
    sum += n * amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

interface Peak { az: number; r: number; h: number; w: number; sharp: number }

export interface Scenery { sky: THREE.Mesh; mountains: THREE.Mesh; sunDir: THREE.Vector3 }

/** Downhill direction of the whole course as an azimuth (three.js: x = sin(az), z = -cos(az)). */
function courseAzimuth(track: Track): number {
  const a = track.samples[0]!;
  const b = track.samples[track.samples.length - 1]!;
  return Math.atan2(b.x - a.x, -(b.z - a.z));
}

export function buildScenery(track: Track, sunWorld: THREE.Vector3): Scenery {
  const sunDir = sunWorld.clone().normalize();
  return { sky: buildSky(sunDir), mountains: buildMountains(track, sunDir), sunDir };
}

// ---- sky -----------------------------------------------------------------------------------------------------

function buildSky(sunDir: THREE.Vector3): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      sunDir: { value: sunDir },
      zenith: { value: new THREE.Color(SKY_ZENITH) },
      horizon: { value: new THREE.Color(SKY_HORIZON) },
      time: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // always on the far plane
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 sunDir; uniform vec3 zenith; uniform vec3 horizon; uniform float time;
      varying vec3 vDir;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p *= 2.07; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 col = mix(horizon, zenith, pow(h, 0.5));
        float s = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.86, 0.62) * (pow(s, 6.0) * 0.18 + pow(s, 60.0) * 0.35);
        // clouds on a virtual plane: thin cumulus, lit towards the sun, fading into the haze at the horizon
        if (d.y > 0.0) {
          vec2 p = d.xz / (d.y + 0.08) * 1.4 + vec2(time * 0.004, 0.0);
          float c = fbm(p) * 0.75 + fbm(p * 3.1 + 7.0) * 0.25;
          c = smoothstep(0.52, 0.8, c) * smoothstep(0.02, 0.22, d.y);
          vec3 cloud = mix(vec3(0.78, 0.83, 0.9), vec3(1.0, 0.98, 0.95), 0.55 + 0.45 * s);
          col = mix(col, cloud, c * 0.85);
        }
        col += vec3(1.0, 0.95, 0.85) * smoothstep(0.9993, 0.99975, s) * 8.0; // sun disc
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(DOME_R, 48, 24), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  return mesh;
}

// ---- mountains -------------------------------------------------------------------------------------------------

function buildMountains(track: Track, sunDir: THREE.Vector3): THREE.Mesh {
  const bernese = track.def.skyline === 'bernese';
  const az0 = courseAzimuth(track);
  const seed = bernese ? 4 : 11;
  // named peaks ahead of the skier (azimuth relative to the downhill direction, radius m, height over the base m)
  const peaks: Peak[] = bernese
    ? [
      { az: -0.62, r: 3900, h: 2050, w: 520, sharp: 1.25 }, // Eiger: steep, dark north face
      { az: -0.34, r: 4300, h: 2150, w: 650, sharp: 1.05 }, // Mönch: broad snow dome
      { az: -0.02, r: 4700, h: 2200, w: 800, sharp: 1.0 }, // Jungfrau
      { az: 0.2, r: 4100, h: 1500, w: 380, sharp: 1.35 }, // Silberhorn
      { az: -0.95, r: 3400, h: 1200, w: 600, sharp: 1.1 }, // Schreckhorn side
    ]
    : Array.from({ length: 9 }, (_, i) => ({ az: -0.35 + i * 0.11, r: 3500 + (i % 3) * 250, h: 1200 + ((i * 37) % 5) * 120, w: 260 + (i % 2) * 90, sharp: 1.5 }));
  const BASE = -800; // relative to the camera height
  const R0 = 1500;
  const R1 = 5600;
  const RINGS = 64;
  const SEGS = 540;
  const height = (x: number, z: number, r: number): number => {
    const t = (r - R0) / (R1 - R0);
    const env = 0.15 + 0.85 * smoothstep(0, 0.75, t);
    // broad massifs (smooth, low frequency) carrying sharp crests (ridged, a bit finer)
    const massif = noise(x / 2600, z / 2600, seed + 3) * 0.65 + noise(x / 1300, z / 1300, seed + 4) * 0.35;
    let h = (massif * 1250 + ridged(x / 2300, z / 2300, seed, 5) * 1300 * smoothstep(0.2, 0.65, massif)) * env;
    for (const p of peaks) {
      const a = az0 + p.az;
      const px = Math.sin(a) * p.r;
      const pz = -Math.cos(a) * p.r;
      const dd = Math.hypot(x - px, z - pz) / p.w;
      h = Math.max(h, p.h * Math.exp(-Math.pow(dd, p.sharp)) * (0.88 + 0.12 * ridged(x / 700, z / 700, seed + 9, 4)));
    }
    return h * smoothstep(0, 0.12, t) + 60 * t;
  };

  const n = (RINGS + 1) * SEGS;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i <= RINGS; i++) {
    const r = R0 + (R1 - R0) * Math.pow(i / RINGS, 1.2);
    for (let j = 0; j < SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2;
      const x = Math.sin(a) * r;
      const z = -Math.cos(a) * r;
      const k = (i * SEGS + j) * 3;
      pos[k] = x;
      pos[k + 1] = BASE + height(x, z, r);
      pos[k + 2] = z;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < RINGS; i++) {
    for (let j = 0; j < SEGS; j++) {
      const a = i * SEGS + j;
      const b = i * SEGS + ((j + 1) % SEGS);
      const c = a + SEGS;
      const d = b + SEGS;
      idx.push(a, b, c, b, d, c); // counter-clockwise seen from above: normals point up
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();

  // baked colours: material by slope/height, lambert sun + blue sky light, then aerial perspective
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const col = new Float32Array(n * 3);
  const snow = new THREE.Color(0xf6f9ff);
  const rock = new THREE.Color(bernese ? 0x5a544c : 0xb3aea4);
  const rockDark = new THREE.Color(bernese ? 0x2a2724 : 0x807b72);
  const forest = new THREE.Color(0x24352f);
  const skyAmb = new THREE.Color(0x8fb0e0);
  const sunCol = new THREE.Color(0xfff0d8);
  const haze = new THREE.Color(SKY_HORIZON);
  const c = new THREE.Color();
  const light = new THREE.Color();
  const nv = new THREE.Vector3();
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3]!;
    const y = pos[v * 3 + 1]! - BASE;
    const z = pos[v * 3 + 2]!;
    const r = Math.hypot(x, z);
    nv.fromBufferAttribute(nor, v);
    const flat = nv.y;
    const jitter = noise(x / 90, z / 90, 77) - 0.5;
    // snow sticks where it is flat enough; higher up even on steeper rock
    const snowLine = 0.9 - 0.28 * smoothstep(400, 2100, y) + jitter * 0.22;
    const snowK = smoothstep(snowLine - 0.04, snowLine + 0.05, flat) * (bernese ? 1 : 0.85);
    const forestK = (1 - smoothstep(250, 520, y + jitter * 160)) * smoothstep(0.55, 0.75, flat);
    c.copy(rockDark).lerp(rock, smoothstep(0.3, 0.7, noise(x / 160, z / 160, 31)));
    c.lerp(forest, forestK * 0.9).lerp(snow, snowK * (1 - forestK * 0.85));
    const lam = Math.max(0, nv.dot(sunDir));
    light.copy(skyAmb).multiplyScalar(0.55 + 0.25 * flat);
    light.r += sunCol.r * lam * 1.05;
    light.g += sunCol.g * lam * 1.05;
    light.b += sunCol.b * lam * 1.05;
    c.multiply(light);
    // aerial perspective: distance and low altitude (valley haze) fade into the horizon colour
    const f = Math.min(0.75, 0.06 + 0.34 * smoothstep(R0, R1, r) + 0.16 * (1 - smoothstep(0, 500, y)));
    c.lerp(haze, f);
    col[v * 3] = c.r;
    col[v * 3 + 1] = c.g;
    col[v * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('normal');
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  mesh.userData.base = BASE;
  return mesh;
}

/** Keeps sky and mountains centred on the camera; animates the clouds. */
export function followCamera(s: Scenery, camera: THREE.Camera, time: number): void {
  const p = camera.position;
  s.sky.position.copy(p);
  s.mountains.position.copy(p);
  ((s.sky.material as THREE.ShaderMaterial).uniforms.time!).value = time;
}
