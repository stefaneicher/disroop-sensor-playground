/** Hands with fingers. Wrist at the origin, fingers towards -Y, palm towards -Z. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Tube through points with rounded ends. */
function finger(pts: [number, number, number][], r: number): THREE.BufferGeometry[] {
  const v = pts.map((p) => new THREE.Vector3(...p));
  const tip = v[v.length - 1]!;
  return [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), 12, r, 7), new THREE.SphereGeometry(r, 8, 6).translate(tip.x, tip.y, tip.z)];
}

const merge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(parts)!;

/** Closed around a racket grip of radius 1.65 cm that runs along the Y axis. */
export function gripHand(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    new THREE.SphereGeometry(1, 14, 12).scale(0.036, 0.05, 0.017).translate(0, -0.048, 0.026), // back of the hand
    new THREE.SphereGeometry(1, 12, 10).scale(0.027, 0.034, 0.024).translate(0, -0.012, 0.01), // heel, runs into the wrist
  ];
  for (let i = 0; i < 4; i++) {
    const y = -0.028 - i * 0.0195;
    const R = 0.0255;
    // from the knuckles around the far side of the grip, tips back towards the palm; slightly slanted like a real grip
    const pts = [35, 80, 130, 180, 225].map((deg, k): [number, number, number] => {
      const a = (deg * Math.PI) / 180;
      return [Math.sin(a) * R, y - k * 0.0025, Math.cos(a) * R];
    });
    parts.push(...finger(pts, i === 0 ? 0.0078 : 0.0088));
  }
  // thumb around the other side
  parts.push(...finger([[-0.022, -0.03, 0.022], [-0.029, -0.052, 0.008], [-0.026, -0.076, -0.01], [-0.013, -0.09, -0.023]], 0.0098));
  return merge(parts);
}

/** Relaxed, slightly curled open hand. `side`: -1 left, 1 right (thumb towards the body). */
export function openHand(side: -1 | 1): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.SphereGeometry(1, 14, 12).scale(0.038, 0.052, 0.016).translate(0, -0.045, 0)];
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.0175 * side;
    const len = [0.9, 1, 0.94, 0.76][i]!;
    parts.push(...finger([[x * 0.9, -0.07, 0], [x * 1.1, -0.07 - 0.032 * len, -0.006], [x * 1.12, -0.07 - 0.056 * len, -0.021], [x * 1.1, -0.07 - 0.066 * len, -0.038]], 0.0086));
  }
  parts.push(...finger([[-0.022 * side, -0.025, -0.004], [-0.043 * side, -0.05, -0.014], [-0.046 * side, -0.074, -0.028]], 0.0098));
  return merge(parts);
}
