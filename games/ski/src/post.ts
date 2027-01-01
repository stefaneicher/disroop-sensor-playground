/**
 * Film look for one full-screen view: the scene is drawn in HDR, then valley haze, motion blur, bloom, sharpening,
 * colour grading, vignette and grain are added in one pass. Everything here is optional: without it the picture is
 * drawn straight to the screen.
 */
import * as THREE from 'three';

export const EFFECTS = ['haze', 'blur', 'bloom', 'sharp', 'grade', 'lens'] as const;
export type Effect = (typeof EFFECTS)[number];

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Shutter time in seconds: how long a film camera would expose each picture. */
const SHUTTER = 1 / 150;

export class Post {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly main: THREE.WebGLRenderTarget;
  private readonly glow: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: THREE.Mesh;
  private readonly bright: THREE.ShaderMaterial;
  private readonly soften: THREE.ShaderMaterial;
  private readonly final: THREE.ShaderMaterial;
  private readonly was = { vp: new THREE.Matrix4(), at: new THREE.Vector3(1e9, 0, 0) };
  private readonly size = new THREE.Vector2();
  private time = 0;

  static supported(r: THREE.WebGLRenderer): boolean {
    return r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float');
  }

  /** `samples`: edge smoothing of the 3D picture (0 = off). `off`: effects to leave out. */
  constructor(renderer: THREE.WebGLRenderer, samples: number, sun: THREE.Vector3, off: readonly string[] = []) {
    this.renderer = renderer;
    const type = THREE.HalfFloatType;
    this.main = new THREE.WebGLRenderTarget(4, 4, { type, samples, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.glow = [new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false }), new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: false })];
    const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, toneMapped = false) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped });
    this.bright = pass({ map: { value: this.main.texture }, px: { value: new THREE.Vector2() } }, /* glsl */ `
      uniform sampler2D map; uniform vec2 px; varying vec2 vUv;
      vec3 over(vec2 p) { vec3 c = min(texture2D(map, p).rgb, vec3(12.0)); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(1.05, 2.4, l); }
      void main() { gl_FragColor = vec4((over(vUv + px * vec2(-1.0, -1.0)) + over(vUv + px * vec2(1.0, -1.0)) + over(vUv + px * vec2(-1.0, 1.0)) + over(vUv + px)) * 0.25, 1.0); }`);
    this.soften = pass({ map: { value: null }, step_: { value: new THREE.Vector2() } }, /* glsl */ `
      uniform sampler2D map; uniform vec2 step_; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(map, vUv).rgb * 0.227;
        c += (texture2D(map, vUv + step_ * 1.385).rgb + texture2D(map, vUv - step_ * 1.385).rgb) * 0.316;
        c += (texture2D(map, vUv + step_ * 3.231).rgb + texture2D(map, vUv - step_ * 3.231).rgb) * 0.0703;
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.final = pass({
      map: { value: this.main.texture }, depth: { value: this.main.depthTexture }, glow: { value: this.glow[0].texture },
      px: { value: new THREE.Vector2() }, toWorld: { value: new THREE.Matrix4() }, before: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() },
      racer: { value: new THREE.Vector4() }, sun: { value: sun.clone().normalize() }, shutter: { value: 0 }, time: { value: 0 },
      near: { value: 0.3 }, far: { value: 9000 }, ground: { value: 0 },
    }, /* glsl */ `
      uniform sampler2D map; uniform sampler2D depth; uniform sampler2D glow; uniform vec2 px; uniform mat4 toWorld; uniform mat4 before;
      uniform vec3 eye; uniform vec4 racer; uniform vec3 sun; uniform float shutter; uniform float time; uniform float near; uniform float far; uniform float ground;
      varying vec2 vUv;
      float metres(vec2 p) { float d = texture2D(depth, p).x; return near * far / (far - d * (far - near)); }
      float rnd(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void main() {
        float d = texture2D(depth, vUv).x;
        vec4 w = toWorld * vec4(vec3(vUv, d) * 2.0 - 1.0, 1.0);
        vec3 at = w.xyz / w.w;
        vec3 col = texture2D(map, vUv).rgb;
        #ifdef SHARP
          vec3 round_ = (texture2D(map, vUv + vec2(px.x, 0.0)).rgb + texture2D(map, vUv - vec2(px.x, 0.0)).rgb + texture2D(map, vUv + vec2(0.0, px.y)).rgb + texture2D(map, vUv - vec2(0.0, px.y)).rgb) * 0.25;
          col = max(col + clamp((col - round_) * 0.45, -0.12, 0.12), 0.0);
        #endif
        #ifdef BLUR
          // where was this point of the hill one shutter ago? the racer travels with the camera and stays sharp
          vec4 q = before * vec4(at, 1.0);
          vec2 v = (vUv - (q.xy / q.w * 0.5 + 0.5)) * shutter;
          v *= min(1.0, 0.03 / max(length(v), 1e-5)) * step(0.0, q.w) * step(d, 0.99999);
          v *= smoothstep(racer.w, racer.w * 1.35, distance(at, racer.xyz));
          if (dot(v, v) > dot(px, px) * 0.3) {
            float here = metres(vUv), sum = 1.0, dither = rnd(gl_FragCoord.xy) - 0.5;
            for (int i = 0; i < TAPS; i++) {
              vec2 p = vUv + v * ((float(i) + 0.5 + dither) / float(TAPS) - 0.5);
              float k = smoothstep(here * 0.55, here * 0.8, metres(p)); // nothing in front smears over what lies behind
              col += texture2D(map, p).rgb * k;
              sum += k;
            }
            col /= sum;
          }
        #endif
        #ifdef HAZE
          if (d < 0.99999) {
            // cold air lies in the valley: denser with depth, thinner uphill, warmer towards the sun
            vec3 ray = at - eye;
            float len = length(ray);
            float mid = max(0.0, (at.y + eye.y) * 0.5 - ground);
            float fog = 1.0 - exp(-max(0.0, len - 60.0) / 5200.0 * exp(-mid / 420.0) * 0.7);
            float glare = pow(max(0.0, dot(ray / len, sun)), 5.0);
            col = mix(col, mix(vec3(0.40, 0.55, 0.80), vec3(1.05, 0.95, 0.82), glare), min(fog, 0.4));
          }
        #endif
        #ifdef BLOOM
          col += texture2D(glow, vUv).rgb * 0.35;
        #endif
        #ifdef LENS
          vec2 m = vUv - 0.5;
          col *= 1.0 - dot(m, m) * 0.42;
        #endif
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #ifdef GRADE
          // like the race broadcast: blue in the shadows, a touch of warmth in the light, more depth
          float l = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          gl_FragColor.rgb = mix(vec3(l), gl_FragColor.rgb, 1.05);
          gl_FragColor.rgb *= mix(vec3(0.98, 0.995, 1.03), vec3(1.025, 1.0, 0.965), smoothstep(0.05, 0.65, l));
          gl_FragColor.rgb = max(mix(gl_FragColor.rgb, gl_FragColor.rgb * gl_FragColor.rgb * (3.0 - 2.0 * min(gl_FragColor.rgb, 1.0)), 0.28), 0.0);
        #endif
        #include <colorspace_fragment>
        #ifdef LENS
          gl_FragColor.rgb += (rnd(gl_FragCoord.xy + fract(time) * 91.7) - 0.5) * 0.014;
        #endif
      }`, true);
    this.final.defines = { TAPS: 8 };
    for (const e of EFFECTS) if (!off.includes(e)) this.final.defines[e.toUpperCase()] = '';
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(tri, this.final);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.scene, this.cam);
  }

  /** `racer`: middle of the skier and the radius around it that stays sharp (0 in the cockpit). */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, racer: THREE.Vector3, sharp: number, dt: number): void {
    const r = this.renderer;
    r.getDrawingBufferSize(this.size);
    const { x: w, y: h } = this.size;
    if (this.main.width !== w || this.main.height !== h) {
      this.main.setSize(w, h);
      for (const g of this.glow) g.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    }
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    const u = this.final.uniforms;
    if ('BLOOM' in this.final.defines) {
      this.bright.uniforms.px!.value.set(1 / w, 1 / h);
      this.pass(this.bright, this.glow[0]);
      for (const wide of [1, 2.6]) {
        for (const [from, to, x, y] of [[0, 1, wide, 0], [1, 0, 0, wide]] as const) {
          this.soften.uniforms.map!.value = this.glow[from].texture;
          this.soften.uniforms.step_!.value.set((x * 4) / w, (y * 4) / h);
          this.pass(this.soften, this.glow[to]);
        }
      }
    }
    const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const cut = this.was.at.distanceTo(camera.position) > 12; // new camera or restart: nothing to smear
    u.before!.value.copy(cut ? vp : this.was.vp);
    u.toWorld!.value.copy(vp).invert();
    u.eye!.value.copy(camera.position);
    u.racer!.value.set(racer.x, racer.y, racer.z, sharp);
    u.shutter!.value = Math.min(1, SHUTTER / Math.max(dt, 1e-3));
    u.px!.value.set(1 / w, 1 / h);
    u.near!.value = camera.near;
    u.far!.value = camera.far;
    u.time!.value = this.time += dt;
    this.was.vp.copy(vp);
    this.was.at.copy(camera.position);
    this.pass(this.final, null);
  }

  dispose(): void {
    this.main.depthTexture?.dispose();
    this.main.dispose();
    for (const g of this.glow) g.dispose();
    for (const m of [this.bright, this.soften, this.final]) m.dispose();
    this.quad.geometry.dispose();
  }
}
