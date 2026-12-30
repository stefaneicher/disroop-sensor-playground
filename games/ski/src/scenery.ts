/**
 * Distant scenery: a photographed sky and the real mountains around the courses (Eiger, Mönch and Jungfrau for the
 * Lauberhorn, Wilder Kaiser for the Streif, Reit and Ortler group for the Stelvio) from public elevation data. Snow, rock and forest are decided per pixel from
 * slope, height and a rock photo; sun shadows are baked. Both follow the camera (infinitely far).
 */
import * as THREE from 'three';
import { buildSky } from '../../tennis/src/gfx/sky.ts';
import { RELIEF_SIZE as N, type Relief, type SkiAssets } from './assets.ts';
import { LAUBERHORN_BASE } from './lauberhorn-line.ts';
import { STELVIO_BASE } from './stelvio-line.ts';
import { STREIF_BASE } from './streif-line.ts';
import type { Track } from './track.ts';

export const SKY_HORIZON = 0xc3d3e4; // = scene fog colour, so terrain fades into the haze of the photo sky
/** The clear, dry air of a race day over Wengen: far hills turn blue instead of white. */
export const CLEAR_AIR = 0x9fbde2;
const DOME_R = 6500;
const R0 = 1000; // inner and outer radius of the mountain ring in scene metres
const R1 = 5600;
/** Real courses: centre of the relief in the world of the course (metres east / south), its height 0, and the arc of the famous wall (degrees) that gets a share of the columns. Tree and snow line in metres. */
const PLACE = {
  bernese: { at: [854, -867], base: LAUBERHORN_BASE, wall: [90, 220], share: 0.65, trees: 1950, snow: 3200, rock: 0x8d8781 }, // Eiger to Breithorn
  kaiser: { at: [-730, 1170], base: STREIF_BASE, wall: [310, 380], share: 0.45, trees: 1650, snow: 2400, rock: 0xb9b3a8 }, // Wilder Kaiser in the north
  ortles: { at: [0, 0], base: STELVIO_BASE, wall: [315, 425], share: 0.5, trees: 2150, snow: 3000, rock: 0xaaa49b }, // Cresta di Reit above Bormio, Ortler group
} as const;
/** Inner edge of the mountains around the real ground, metres. */
const REAL_HOLE = 1900;

export interface Scenery {
  sky: THREE.Mesh;
  mountains: THREE.Mesh;
  /** Real courses: point of the world in the middle of the map (height included), and the scale of the mountains. */
  origin?: { at: THREE.Vector3; scale: number };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Compass direction (0 = -z, clockwise) of the straight line from start to finish. */
function courseAzimuth(track: Track): number {
  const a = track.samples[0]!;
  const b = track.samples[track.samples.length - 1]!;
  return Math.atan2(b.x - a.x, -(b.z - a.z));
}

export function buildScenery(track: Track, sunWorld: THREE.Vector3, assets: SkiAssets): Scenery {
  const sunDir = sunWorld.clone().normalize();
  const s: Scenery = { sky: buildSky(sunDir, assets.sky, track.def.line ? CLEAR_AIR : SKY_HORIZON, track.def.line ? 0.9 : 0), mountains: buildMountains(track, sunDir, assets) };
  if (track.def.line) {
    s.origin = { at: new THREE.Vector3(0, assets.relief[track.def.skyline].centre - PLACE[track.def.skyline].base, 0), scale: R1 / assets.relief[track.def.skyline].half };
    // sky and mountains are drawn first, the real ground always in front of them
    s.sky.renderOrder = -11;
    s.mountains.onAfterRender = (r) => r.clearDepth();
  }
  return s;
}

// ---- mountains -------------------------------------------------------------------------------------------------

/** Slope normals (rgb) and sun shadow (a) of the relief as one texture. */
function reliefTexture(h: Float32Array, cell: number, sun: THREE.Vector3): THREE.DataTexture {
  const px = new Uint8Array(N * N * 4);
  const H = (x: number, y: number) => h[Math.min(N - 1, Math.max(0, y)) * N + Math.min(N - 1, Math.max(0, x))]!;
  const flat = Math.hypot(sun.x, sun.z);
  const sx = sun.x / flat;
  const sz = sun.z / flat;
  const rise = (sun.y / flat) * cell;
  const lit = new Float32Array((N / 2) * (N / 2)); // shadows at half resolution
  for (let y = 0; y < N / 2; y++) {
    for (let x = 0; x < N / 2; x++) {
      const h0 = H(x * 2, y * 2);
      let l = 1;
      for (let k = 2; k < 90 && l > 0; k += k < 20 ? 2 : 5) {
        const over = H(Math.round(x * 2 + sx * k), Math.round(y * 2 + sz * k)) - h0 - rise * k;
        l = Math.min(l, 1 - over / (cell * 1.5));
      }
      lit[y * (N / 2) + x] = Math.max(0, l);
    }
  }
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const nx = (H(x - 1, y) - H(x + 1, y)) / (2 * cell);
      const nz = (H(x, y - 1) - H(x, y + 1)) / (2 * cell);
      const l = Math.hypot(nx, nz, 1);
      const k = (y * N + x) * 4;
      px[k] = (nx / l * 0.5 + 0.5) * 255;
      px[k + 1] = (1 / l) * 255;
      px[k + 2] = (nz / l * 0.5 + 0.5) * 255;
      px[k + 3] = lit[(y >> 1) * (N / 2) + (x >> 1)]! * 255;
    }
  }
  const t = new THREE.DataTexture(px, N, N);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function buildMountains(track: Track, sunDir: THREE.Vector3, assets: SkiAssets): THREE.Mesh {
  const bernese = track.def.skyline === 'bernese';
  const r: Relief = assets.relief[track.def.skyline];
  const scale = R1 / r.half; // the whole landscape is shrunk evenly around the camera: angles stay true
  const real_ = !!track.def.line; // north is north: no turning, no exaggeration
  const tall = real_ ? 1 : bernese ? 1.12 : 1.9; // the Kaiser is 15 km away and would be a thin line
  const place = PLACE[track.def.skyline];
  const above = bernese || real_ ? 0 : 120;
  // turn the map so that the famous face stands ahead of the racer: Mönch (133° from the Lauberhorn), Kaiser (340°)
  const real = THREE.MathUtils.degToRad(bernese ? 133 : 340);
  const turn = real_ ? 0 : real - (courseAzimuth(track) + (bernese ? -0.3 : 0.08));
  const cell = (2 * r.half) / N;
  const h = new Float32Array(r.height.length);
  for (let i = 0; i < h.length; i++) h[i] = (r.height[i]! - r.centre) * tall;
  const sample = (x: number, z: number): number => { // metres east / south of the hill
    const u = Math.min(N - 2, Math.max(0, (x / r.half + 1) * 0.5 * N - 0.5));
    const v = Math.min(N - 2, Math.max(0, (z / r.half + 1) * 0.5 * N - 0.5));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const a = u - i;
    const b = v - j;
    const k = j * N + i;
    return (h[k]! * (1 - a) + h[k + 1]! * a) * (1 - b) + (h[k + N]! * (1 - a) + h[k + N + 1]! * a) * b;
  };

  const RINGS = 110;
  const SEGS = 720;
  const pos = new Float32Array((RINGS + 1) * (SEGS + 1) * 3);
  for (let i = 0; i <= RINGS; i++) {
    const r0 = real_ ? REAL_HOLE * scale : R0;
    const rad = r0 + (R1 - r0) * Math.pow(i / RINGS, 1.15);
    const near = real_ ? 1 : smoothstep(R0, R0 * 1.5, rad); // sinks towards the camera: the course has its own terrain there
    for (let j = 0; j <= SEGS; j++) {
      const c = j / SEGS;
      const { wall: [w0, w1], share } = place;
      const a = real_ ? THREE.MathUtils.degToRad(c < share ? w0 + (c / share) * (w1 - w0) : w1 + ((c - share) / (1 - share)) * (360 + w0 - w1)) : c * Math.PI * 2;
      const x = Math.sin(a) * rad;
      const z = -Math.cos(a) * rad;
      const k = (i * (SEGS + 1) + j) * 3;
      const y = (real_ ? sample(x / scale - place.at[0], z / scale - place.at[1]) : sample(x / scale, z / scale) + above) * scale;
      pos[k] = x;
      pos[k + 1] = Math.min(y, 0) * near + Math.max(y, 0) * near - 320 * (1 - near) - (real_ ? (i ? 0 : 30) : 25);
      pos[k + 2] = z;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < RINGS; i++) {
    for (let j = 0; j < SEGS; j++) {
      const a = i * (SEGS + 1) + j;
      const c = a + SEGS + 1;
      idx.push(a, a + 1, c, a + 1, c + 1, c); // counter-clockwise seen from above
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);

  const sunLocal = sunDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -turn);
  const m = new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      relief: { value: reliefTexture(h, cell, sunLocal) },
      rock: { value: assets.rock },
      sunDir: { value: sunLocal },
      haze: { value: new THREE.Color(real_ ? CLEAR_AIR : SKY_HORIZON) },
      airy: { value: real_ ? 0.5 : 1 },
      half_: { value: R1 },
      shift: { value: real_ ? new THREE.Vector2(place.at[0], place.at[1]).multiplyScalar(scale) : new THREE.Vector2() },
      sink: { value: real_ ? 0 : 25 },
      // slope (as cosine) that still holds snow, at the tree line and high up: the north faces above Wengen are bare rock
      holds: { value: real_ ? new THREE.Vector2(0.8, 0.7) : new THREE.Vector2(0.7, 0.54) },
      toHeight: { value: new THREE.Vector2(1 / (scale * tall), r.centre - above / tall) },
      treeLine: { value: place.trees },
      snowLine: { value: place.snow },
      rockTint: { value: new THREE.Color(place.rock) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D relief; uniform sampler2D rock; uniform vec3 sunDir; uniform vec3 haze; uniform vec3 rockTint;
      uniform float half_; uniform vec2 shift; uniform vec2 holds; uniform float sink; uniform float airy; uniform vec2 toHeight; uniform float treeLine; uniform float snowLine;
      varying vec3 vP;
      float lum(vec2 p) { return texture2D(rock, p).g; }
      void main() {
        vec4 t = texture2D(relief, (vP.xz - shift) / (2.0 * half_) + 0.5);
        vec3 n = normalize(vec3(t.r * 2.0 - 1.0, t.g, t.b * 2.0 - 1.0));
        float height = (vP.y + sink) * toHeight.x + toHeight.y;
        // rock photo projected on the face (steep) and from above (flat), at two sizes
        vec2 w = abs(n.xz) / (abs(n.x) + abs(n.z) + 1e-4);
        vec2 side = vec2(mix(vP.x, vP.z, step(w.y, w.x)), vP.y);
        float d1 = mix(lum(vP.xz / 210.0), lum(side / vec2(260.0, 170.0)), smoothstep(0.75, 0.5, n.y));
        float d2 = lum(side / 61.0 + 0.3);
        float d = (d1 - 0.22) * 2.2 + (d2 - 0.22) * 1.3;             // about -0.5 .. 0.5
        n = normalize(n + vec3(d * 0.22, 0.0, -d * 0.18));
        // snow holds on ledges and flat ground, higher up also on steep faces
        float hold = mix(holds.x, holds.y, smoothstep(treeLine, snowLine, height));
        float snow = smoothstep(hold - 0.06, hold + 0.06, n.y + d * 0.34);
        vec3 stone = rockTint * (0.38 + 0.9 * max(0.0, d + 0.5) * 0.75);
        // forest below the tree line, broken up by clearings
        float wood = smoothstep(treeLine + 90.0, treeLine - 160.0, height + d * 260.0) * smoothstep(0.93, 0.80, n.y + d * 0.12);
        vec3 col = mix(stone, vec3(0.90, 0.93, 0.98), snow);
        col = mix(col, mix(vec3(0.045, 0.075, 0.065), vec3(0.42, 0.48, 0.54), smoothstep(-0.1, 0.55, d)), wood * 0.9);
        float sun = max(0.0, dot(n, sunDir)) * smoothstep(0.05, 0.9, t.a);
        col *= vec3(1.0, 0.94, 0.84) * sun * 1.18 + vec3(0.34, 0.46, 0.68) * (0.62 + 0.38 * n.y);
        // air between us and the mountain: more with distance and towards the valley
        float far_ = smoothstep(900.0, half_, length(vP.xz));
        float air = clamp(0.10 + 0.42 * far_ + 0.30 * smoothstep(1500.0, 700.0, height), 0.0, 0.8) * airy;
        air = max(air, smoothstep(half_ * 0.9, half_, length(vP.xz)));
        col = mix(col, haze, air);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.rotation.y = turn;
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

/** Keeps sky and mountains centred on the camera. */
export function followCamera(s: Scenery, camera: THREE.Camera): void {
  s.sky.position.copy(camera.position);
  s.mountains.position.copy(camera.position);
  // real courses: the mountains shift by the same share they are shrunk, so they rise as you ski down
  if (s.origin) s.mountains.position.addScaledVector(s.origin.at, s.origin.scale).addScaledVector(camera.position, -s.origin.scale);
}
