/** Sky dome shared by tennis and ski. */
import * as THREE from 'three';

/** Photo of a real sky (games/ski/static/assets/sky.webp), turned so that its sun matches the light. `ground`: colour below the horizon. */
export function buildSky(sunDir: THREE.Vector3, map: THREE.Texture, ground: number): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      map: { value: map },
      // the sun of the photo stands at u = 0.595: turn the panorama so that it matches the light
      turn: { value: 0.595 - Math.atan2(sunDir.z, sunDir.x) / (Math.PI * 2) },
      horizon: { value: new THREE.Color(ground) },
      sunDir: { value: sunDir },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // always on the far plane
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform float turn; uniform vec3 horizon; uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float el = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265;       // 0 horizon .. 0.5 zenith
        float v = 0.0385 + clamp(el, 0.0, 0.5) * 1.923;            // the image ends 3.5 degrees below the horizon
        vec3 col = texture2D(map, vec2(atan(d.z, d.x) / 6.2831853 + turn, v)).rgb;
        col *= 1.0 + 1.6 * smoothstep(0.7, 1.0, max(col.r, max(col.g, col.b))); // give the clouds their brightness back
        col = mix(horizon, col, smoothstep(-0.004, 0.05, el));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  return mesh;
}

/** Image-based light from the same sky, so that shadows, skin and paint get real daylight colours. */
export function skyLight(renderer: THREE.WebGLRenderer, sunDir: THREE.Vector3, map: THREE.Texture, ground: number): THREE.Texture {
  const s = new THREE.Scene();
  s.add(buildSky(sunDir, map, ground));
  const gen = new THREE.PMREMGenerator(renderer);
  const t = gen.fromScene(s, 0.02, 1, 9000).texture;
  gen.dispose();
  return t;
}
