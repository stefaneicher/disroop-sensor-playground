/** Photo-based materials of the ski world: piste and deep snow, rock with snow on top, camera-facing conifers. */
import * as THREE from 'three';
import { iceMirror } from './mirror.ts';
import type { SkiAssets } from './assets.ts';

const NOISE = /* glsl */ `
  float sh(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float sn(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(sh(i), sh(i + vec2(1, 0)), f.x), mix(sh(i + vec2(0, 1)), sh(i + vec2(1, 1)), f.x), f.y);
  }`;

/** Seconds, moves the blowing snow; World.update sets it. */
export const snowTime = { value: 0 };

/**
 * Snow surface. Geometry attribute `piste` = (signed distance from the centre line, half piste width, rock share), uv in
 * units of 9 m. On the run: hard, scraped, with icy patches and the blue dye lines; beside it: wind-blown powder.
 */
export function snowMaterial(a: SkiAssets, edges: number[] = []): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: a.snowN, roughness: 0.82, metalness: 0, envMapIntensity: 0.9 });
  m.onBeforeCompile = (s) => {
    s.uniforms.rockMap = { value: a.rock };
    s.uniforms.blow = snowTime;
    s.uniforms.mirrorPic = iceMirror.picture;
    s.uniforms.mirrorLook = iceMirror.look;
    s.uniforms.mirrorPlane = iceMirror.plane;
    s.uniforms.mirrorOn = iceMirror.on;
    s.uniforms.edges = { value: Array.from({ length: 8 }, (_, i) => edges[i] ?? -999) };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 piste;\nattribute float icy;\nvarying float vIcy;\nvarying vec3 vPiste;\nvarying vec2 vSn;\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPiste = piste; vIcy = icy; vSn = uv * 9.0; vW = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPiste;\nvarying vec2 vSn;\nvarying vec3 vW;\nuniform sampler2D rockMap;\nuniform float blow;\nuniform sampler2D mirrorPic;\nuniform mat4 mirrorLook;\nuniform vec4 mirrorPlane;\nuniform float mirrorOn;\nvarying float vIcy;\nuniform float edges[8];\n${NOISE}`)
      .replace('#include <map_fragment>', /* glsl */ `
        float ad = abs(vPiste.x);
        float onRun = 1.0 - smoothstep(vPiste.y - 0.8, vPiste.y + 0.9, ad);
        float broad = sn(vW.xz * 0.035) * 0.6 + sn(vW.xz * 0.11 + 7.0) * 0.4;
        float scrape = sn(vec2(vSn.x * 3.1, vSn.y * 0.09)) * 0.6 + sn(vec2(vSn.x * 9.0, vSn.y * 0.16)) * 0.4;
        float ice = onRun * smoothstep(0.50 - 0.12 * vIcy, 0.78 - 0.24 * vIcy, broad * 0.55 + scrape * 0.45);
        diffuseColor.rgb *= mix(0.80 + 0.06 * broad, 0.68 + 0.18 * scrape, onRun);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.70, 0.80, 0.90), vec3(0.42, 0.55, 0.68), vIcy), ice * (0.55 + 0.25 * vIcy));
        // blue dye along both edges, sprayed by hand: uneven
        float off_ = abs(ad - (vPiste.y - 1.4) + (sn(vec2(vSn.y * 0.35, 3.0)) - 0.5) * 0.3);
        float dye = 1.0 - smoothstep(0.16, 0.34, off_);
        for (int i = 0; i < 8; i++) dye = max(dye, (1.0 - smoothstep(0.14, 0.32, abs(vSn.y - edges[i] + (sn(vec2(vSn.x * 0.4, 9.0)) - 0.5) * 0.5))) * step(ad, vPiste.y - 1.4));
        float mist = (1.0 - smoothstep(0.2, 1.3, off_)) * 0.22; // spray drifting off the line
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.03, 0.36, 0.86), max(mist, dye * (0.62 + 0.36 * sn(vSn * vec2(7.0, 2.5)))) * step(0.1, vPiste.y));
        // spindrift: thin snakes of powder driven across the run by the wind
        vec2 gust = vec2(dot(vW.xz, vec2(0.83, 0.56)), dot(vW.xz, vec2(-0.56, 0.83)));
        gust.y += sn(vec2(gust.x * 0.05, 4.0)) * 5.0;
        float drift_ = sn(vec2(gust.x * 0.11 - blow * 1.3, gust.y * 1.5)) * sn(vec2(gust.x * 0.03 - blow * 0.35, gust.y * 0.13 + 5.0));
        float snake = smoothstep(0.36, 0.62, drift_) * (1.0 - smoothstep(40.0, 140.0, length(vViewPosition)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.98), snake * 0.45);
        float bare = smoothstep(0.25, 0.6, vPiste.z + (texture2D(rockMap, vW.xz / 7.0).g - 0.22) * 1.6) * step(0.02, vPiste.z);
        diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(rockMap, vec2(vW.x + vW.z, vW.y * 1.4) / 6.0).rgb * 0.85, bare);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(roughness, 0.42 - 0.2 * vIcy, ice), 0.95, bare);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        const vec2 lean = vec2(0.152, 0.155); // the photo was lit from one side: its mean tilt would turn the whole slope to or from the sun
        vec2 fine = texture2D(normalMap, vSn / 2.6).xy * 2.0 - 1.0 - lean;                    // photo of real snow
        vec2 drift = texture2D(normalMap, vSn.yx / 17.0 + 0.37).xy * 2.0 - 1.0 - lean;         // the same as wind drifts
        vec2 grain = texture2D(normalMap, vSn / vec2(1.7, 23.0) + vec2(0.0, sn(vSn * 0.5) * 0.02)).xy * 2.0 - 1.0 - lean;         // scraped along the run
        vec2 bump = mix(clamp(fine, -0.35, 0.35) * 0.75 + clamp(drift, -0.3, 0.3) * 0.9, clamp(fine, -0.25, 0.25) * 0.5 + clamp(grain, -0.35, 0.35) * 0.7, onRun) * (1.0 - ice * 0.7);
        normal = normalize(tbn * vec3(bump, 1.0));`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        if (mirrorOn > 0.0 && ice * vIcy > 0.02) {
          vec4 q4 = mirrorLook * vec4(vW, 1.0);
          vec2 q = q4.xy / q4.w + bump * vec2(0.05, 0.03);
          // scraped ice smears the picture along the line of sight
          float smear = 0.012 + 0.02 * scrape;
          vec3 pic = texture2D(mirrorPic, q).rgb * 0.4 + (texture2D(mirrorPic, q + vec2(0.002, smear)).rgb + texture2D(mirrorPic, q - vec2(0.002, smear)).rgb) * 0.3;
          float grazing = pow(1.0 - max(0.0, dot(normal, normalize(vViewPosition))), 3.0);
          float flat_ = 1.0 - smoothstep(0.35, 1.6, abs(dot(vW, mirrorPlane.xyz) - mirrorPlane.w));
          vec2 rim = smoothstep(vec2(0.0), vec2(0.06), q) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - q);
          outgoingLight = mix(outgoingLight, min(pic * vec3(0.80, 0.90, 1.0), vec3(1.6)), ice * vIcy * mirrorOn * flat_ * rim.x * rim.y * (0.12 + 0.42 * grazing));
        }
        #include <opaque_fragment>`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        // directLight still holds the sun after its shadow
        float sunny = clamp(directLight.color.g / 2.5, 0.0, 1.0) * max(0.0, dot(normal, directLight.direction));
        // light that enters the snow comes out blue in the shade, and soft and warm where the sun only grazes it
        reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - bare) * (vec3(0.016, 0.028, 0.045) * (1.0 - smoothstep(0.0, 0.3, sunny)) + vec3(0.075, 0.045, 0.03) * smoothstep(0.02, 0.14, sunny) * (1.0 - smoothstep(0.14, 0.42, sunny)));
        // crystals: every cell is a tiny mirror with its own tilt; the cells grow with distance so that they never flicker away
        float reach = length(vViewPosition);
        if (reach < 90.0 && sunny > 0.02) {
          float cell = 0.018 * exp2(floor(log2(max(1.0, reach / 3.0))));
          vec2 id = floor(vW.xz / cell);
          vec3 r3 = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)))) * 43758.5453);
          vec3 half_ = normalize(directLight.direction + normalize(vViewPosition));
          float flash = pow(max(0.0, dot(normalize(normal + (r3 - 0.5) * 1.7), half_)), 900.0);
          float round_ = 1.0 - smoothstep(0.2, 0.5, length(fract(vW.xz / cell) - 0.5));
          reflectedLight.directSpecular += vec3(1.0, 0.97, 0.9) * flash * round_ * 9.0 * (1.0 - bare) * (1.0 - smoothstep(50.0, 90.0, reach));
        }`);
  };
  return m;
}

/** Rock photo from three sides (no uv needed) with snow lying on everything that faces up. */
export function rockMaterial(a: SkiAssets, size = 5): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.rockMap = { value: a.rock };
    s.uniforms.rockN = { value: a.rockN };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;\nvarying vec3 vWn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz; vWn = mat3(modelMatrix) * normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vW;\nvarying vec3 vWn;\nuniform sampler2D rockMap;\nuniform sampler2D rockN;\n${NOISE}`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 wn = normalize(vWn);
        vec3 k = pow(abs(wn), vec3(4.0)); k /= k.x + k.y + k.z;
        vec3 q = vW / ${size.toFixed(1)};
        vec3 stone = texture2D(rockMap, q.zy).rgb * k.x + texture2D(rockMap, q.xz).rgb * k.y + texture2D(rockMap, q.xy).rgb * k.z;
        vec2 bx = texture2D(rockN, q.zy).xy * 2.0 - 1.0, by = texture2D(rockN, q.xz).xy * 2.0 - 1.0, bz = texture2D(rockN, q.xy).xy * 2.0 - 1.0;
        vec3 bent = normalize(wn + (vec3(0.0, bx.y, bx.x) * k.x + vec3(by.x, 0.0, by.y) * k.y + vec3(bz.x, bz.y, 0.0) * k.z) * 1.3);
        float lying = smoothstep(0.50, 0.68, bent.y * 0.6 + wn.y * 0.4 + (sn(vW.xz * 1.3 + vW.y) - 0.5) * 0.35);
        bent = normalize(mix(bent, wn, lying * 0.8));
        diffuseColor.rgb = mix(stone * 1.15, vec3(0.93, 0.95, 0.98), lying);`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);');
  };
  return m;
}

/** Turns an instanced upright card to the camera (in the shadow pass: to the sun). */
function faceCamera(s: { vertexShader: string }): void {
  s.vertexShader = s.vertexShader.replace('#include <project_vertex>', /* glsl */ `
    vec3 foot = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
    vec3 rightW = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
    float flip = fract(foot.x * 1.37) > 0.5 ? 1.0 : -1.0;
    vec3 atW = foot + rightW * position.x * flip * length(instanceMatrix[0].xyz) + vec3(0.0, position.y * length(instanceMatrix[1].xyz), 0.0);
    vec4 mvPosition = viewMatrix * vec4(atW, 1.0);
    gl_Position = projectionMatrix * mvPosition;`);
}

/** Snowy firs rendered from a scanned tree, three in one texture. Light is part of the picture, tinted per instance. */
export function treeMaterials(a: SkiAssets, bare = 0): { material: THREE.Material; depth: THREE.Material } {
  const material = new THREE.MeshBasicMaterial({ map: a.trees, alphaTest: 0.3, side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    faceCamera(s);
    // `bare`: share of the snow that sun and wind have taken off the branches
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float white = smoothstep(0.10, 0.55, min(diffuseColor.r, diffuseColor.b));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.085, 0.045) + diffuseColor.rgb * vec3(0.16, 0.20, 0.13), ${bare.toFixed(2)} * (1.0 - 0.45 * white));`);
  };
  const depth = new THREE.MeshDepthMaterial({ map: a.trees, alphaTest: 0.4, side: THREE.DoubleSide });
  depth.onBeforeCompile = faceCamera;
  return { material, depth };
}

/** Upright card of 1 m height for tree `i` (0..2) of the texture. */
export function treeCard(i: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.5, 1).translate(0, 0.5, 0);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let k = 0; k < uv.count; k++) uv.setX(k, (i + 0.004 + uv.getX(k) * 0.992) / 3);
  return g;
}
