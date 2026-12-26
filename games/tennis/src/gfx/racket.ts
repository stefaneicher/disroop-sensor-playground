/**
 * Tennis racket in real size (68.5 cm long, head 26 × 34 cm): hoop and open throat as one flat graphite beam, 16 × 19
 * strings, wrapped octagonal grip. Handle along -Y, face in XY.
 */
import * as THREE from 'three';
import { gripTexture, stringsTexture } from './textures.ts';

export const RACKET_HEAD_Y = -0.5; // centre of the string bed below the hand

const RX = 0.124; // middle of the beam
const RY = 0.163;
/** Where the throat runs into the hoop, angle from the handle side. */
const JOIN = 0.72;
/** Beam: half width in the plane of the strings and half depth. */
const HALF_W = 0.0062;
const HALF_D = 0.0118;

let shared: Record<'dark' | 'light' | 'accent' | 'strings' | 'grip' | 'rubber', THREE.Material> | null = null;

function materials() {
  if (shared) return shared;
  const grip = gripTexture();
  grip.repeat.set(1, 2);
  const paint = (color: number) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.12 });
  shared = {
    dark: paint(0x141a26),
    light: paint(0xe8edf3),
    accent: paint(0x8fd61f),
    strings: new THREE.MeshStandardMaterial({ map: stringsTexture(), transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, roughness: 0.6, depthWrite: false }),
    grip: new THREE.MeshStandardMaterial({ map: grip, color: 0x4a5261, roughness: 0.9 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0c0f15, roughness: 0.8 }),
  };
  return shared;
}

/** Point of the hoop; angle 0 = handle side, π = tip. */
const hoop = (a: number): THREE.Vector3 => new THREE.Vector3(Math.sin(a) * RX, RACKET_HEAD_Y + Math.cos(a) * RY, 0);

/** Flat oval beam along a curve in the plane of the strings. */
function beam(pts: THREE.Vector3[], material: THREE.Material, thick = 1, closed = false): THREE.Mesh {
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), pts.length * 3, HALF_W * thick, 10, closed);
  geo.scale(1, 1, HALF_D / HALF_W);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  return m;
}

const arc = (from: number, to: number, n: number): THREE.Vector3[] => Array.from({ length: n + 1 }, (_, i) => hoop(from + ((to - from) * i) / n));

export function makeRacket(): THREE.Group {
  const m = materials();
  const g = new THREE.Group();
  g.add(beam(arc(0, Math.PI * 2, 48).slice(0, -1), m.dark, 1, true));
  // painted upper half between two lime bands, bumper guard at the tip
  g.add(beam(arc(1.62, Math.PI * 2 - 1.62, 30), m.light, 1.05));
  for (const s of [-1, 1]) g.add(beam(arc(s * 1.42, s * 1.66, 5), m.accent, 1.08));
  g.add(beam(arc(Math.PI - 0.62, Math.PI + 0.62, 12), m.rubber, 1.12));
  // open throat: the two halves of the shaft part and run tangentially into the hoop
  for (const s of [-1, 1]) {
    const flip = (p: THREE.Vector3) => p.setX(p.x * s);
    g.add(beam([[0.007, -0.14], [0.0085, -0.175], [0.02, -0.225], [0.046, -0.285]].map(([x, y]) => flip(new THREE.Vector3(x, y, 0))).concat([hoop(JOIN), hoop(JOIN + 0.22), hoop(JOIN + 0.4)].map(flip)), m.dark, 1.12));
  }
  const strings = new THREE.Mesh(new THREE.PlaneGeometry(RX * 2, RY * 2), m.strings);
  strings.position.y = RACKET_HEAD_Y;
  g.add(strings);
  // octagonal grip with rubber collar and flared butt; the butt ends in the heel of the hand
  const turned = (top: number, bottom: number, y0: number, y1: number, mat: THREE.Material) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, y0 - y1, 8).rotateY(Math.PI / 8), mat);
    c.position.y = (y0 + y1) / 2;
    c.castShadow = true;
    g.add(c);
  };
  turned(0.0165, 0.0152, 0.03, -0.142, m.grip);
  turned(0.0162, 0.0145, -0.138, -0.152, m.rubber);
  turned(0.0185, 0.0168, 0.044, 0.028, m.rubber);
  return g;
}
