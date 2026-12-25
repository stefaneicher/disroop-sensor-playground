/** three.js arena: stadium in daylight (stands, crowd, photo sky), PBR court, articulated players, ball with glow trail, cameras. */
import * as THREE from 'three';
import { COURT } from './core/court.ts';
import type { Quat } from '../../../input/quat.ts';
import { TOUCH } from '../../../input/touch.ts';
import type { StrokeInfo } from './core/game.ts';
import { Court, FLOOR_L, FLOOR_W } from './gfx/court.ts';
import { Humanoid, type Kit } from './gfx/humanoid.ts';
import { buildSky, skyLight } from './gfx/sky.ts';
import { Stadium } from './gfx/stadium.ts';
import { ballTexture, radialTexture } from './gfx/textures.ts';

export type CameraMode = 'third' | 'first' | 'tv';
export const CAMERA_LABEL: Record<CameraMode, string> = { third: '3rd-Person', first: '1st-Person', tv: 'TV' };
export const CAMERAS: CameraMode[] = ['third', 'first', 'tv'];

export interface View {
  ball: [number, number, number];
  ballVisible: boolean;
  player: { x: number; z: number };
  cpu: { x: number; z: number };
  /** Game clock (s) and what the rackets are doing. */
  t: number;
  strokes: { player: StrokeInfo | null; cpu: StrokeInfo | null };
  /** Who holds the ball before the toss. */
  holder: 'player' | 'cpu' | null;
  /** Live racket rotation (three.js axes, relative to the neutral pose) or null for the animation. */
  racket: Quat | null;
  /** Two people: the far player's racket; the picture is split, each looks from behind the own player. */
  rival?: { racket: Quat | null };
}

const TRAIL = 14;
/** Direction to the sun: afternoon, from behind left. */
const SUN = new THREE.Vector3(-0.62, 0.72, 0.42).normalize();

const ME: Kit = { shirt: 0x84cc16, shorts: 0x1f2937, skin: 0xe0b48a, hair: 0x3b2a1e, shoes: 0xf9fafb, accent: 0x14532d, cap: true };
const CPU: Kit = { shirt: 0x2aa5a1, shorts: 0xf9fafb, skin: 0xb98260, hair: 0x15110d, shoes: 0x111827, accent: 0xf9fafb };

interface Quality { low: boolean; maxDpr: number; shadow: number }

/** Weak desktop GPUs (Intel/AMD iGPU) get a cheaper profile; override with ?q=low or ?q=high. */
function integratedGpu(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    return /Intel|\(TM\) Graphics|SwiftShader|llvmpipe/i.test(name);
  } catch {
    return false;
  }
}

function quality(): Quality {
  const p = new URLSearchParams(location.search).get('q');
  const low = p ? p === 'low' : TOUCH || integratedGpu(); // phones: every millisecond between tap and picture counts
  return low ? { low, maxDpr: TOUCH ? 1.5 : 1, shadow: 1024 } : { low, maxDpr: 2, shadow: 4096 };
}

export class Arena {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 400);
  private readonly me = new Humanoid(ME);
  private readonly cpu = new Humanoid(CPU);
  private readonly stadium: Stadium;
  private readonly ball: THREE.Mesh;
  private readonly glow: THREE.Sprite;
  private readonly blob: THREE.Mesh;
  private readonly trailPos = new Float32Array(TRAIL * 3);
  private readonly trailGeo = new THREE.BufferGeometry();
  private readonly camPos = new THREE.Vector3(0, 3.4, 18);
  private readonly camLook = new THREE.Vector3(0, 1, -4);
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpV = new THREE.Vector3();
  private readonly camPos2 = new THREE.Vector3(0, 3.4, -18);
  private readonly camLook2 = new THREE.Vector3(0, 1, 4);
  private split = false;
  private time = 0;
  camera_mode: CameraMode = 'third';
  private readonly q: Quality;
  /** Render scale 0.6..1, lowered while the device cannot keep up. */
  private scale = 1;
  private frameAvg = 1 / 60;
  private slowFor = 0;
  private warmup = 2.5;
  private resize: () => void = () => {};

  constructor(parent: HTMLElement) {
    const q = quality();
    this.q = q;
    // preserveDrawingBuffer only for the smoke test, which reads the canvas back; it costs a full-screen copy per frame
    const preserveDrawingBuffer = new URLSearchParams(location.search).has('preserve');
    const r = new THREE.WebGLRenderer({ antialias: !q.low, powerPreference: 'high-performance', preserveDrawingBuffer });
    r.setPixelRatio(Math.min(window.devicePixelRatio, q.maxDpr));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.85;
    r.outputColorSpace = THREE.SRGBColorSpace;
    parent.prepend(r.domElement);
    this.renderer = r;

    const s = this.scene;
    s.background = new THREE.Color(0xa9c6e4);
    s.fog = new THREE.Fog(0xb9cfe4, 90, 420);
    this.buildLights();
    this.stadium = new Stadium(FLOOR_W, FLOOR_L);
    s.add(this.stadium.group);
    s.add(new Court('hart').group);

    this.me.root.position.set(0, 0, 11.4);
    this.cpu.root.position.set(0, 0, -11.4);
    this.cpu.root.rotation.y = Math.PI;
    s.add(this.me.root, this.cpu.root);

    const bt = ballTexture();
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 32, 20),
      new THREE.MeshStandardMaterial({ map: bt, color: 0xe8ff4a, roughness: 0.85, emissive: 0x9acd1a, emissiveIntensity: 0.22 }),
    );
    this.ball.castShadow = true;
    s.add(this.ball);
    this.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: radialTexture([[0, 0.9], [0.4, 0.25], [1, 0]]), color: 0xc6f24a, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    this.glow.scale.setScalar(0.24);
    s.add(this.glow);

    const fade = new Float32Array(TRAIL * 3);
    for (let i = 0; i < TRAIL; i++) {
      const k = 0.22 * (1 - i / TRAIL) ** 2; // faint streak like motion blur
      fade.set([0.64 * k, 0.9 * k, 0.2 * k], i * 3);
    }
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(fade, 3));
    const trail = new THREE.Points(
      this.trailGeo,
      new THREE.PointsMaterial({
        size: 0.085,
        map: radialTexture(),
        vertexColors: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        sizeAttenuation: true,
      }),
    );
    trail.frustumCulled = false;
    s.add(trail);
    this.blob = new THREE.Mesh(
      new THREE.PlaneGeometry(0.5, 0.5),
      new THREE.MeshBasicMaterial({ map: radialTexture([[0, 0.6], [1, 0]]), color: 0x000000, transparent: true, depthWrite: false }),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.y = 0.02;
    s.add(this.blob);

    const resize = (this.resize = () => {
      const w = parent.clientWidth || window.innerWidth;
      const h = parent.clientHeight || window.innerHeight;
      r.setPixelRatio(Math.min(window.devicePixelRatio, q.maxDpr) * this.scale);
      r.setSize(w, h, false);
      const aspect = (this.split ? 0.5 : 1) * (w / h);
      this.camera.aspect = aspect;
      this.camera.fov = aspect < 1.1 ? 70 : 50;
      this.camera.updateProjectionMatrix();
    });
    new ResizeObserver(resize).observe(parent);
    resize();
  }

  private buildLights(): void {
    const s = this.scene;
    const hemi = new THREE.HemisphereLight(0xcfe2ff, 0x54705c, 1.1); // until the sky photo is there
    s.add(hemi);
    new THREE.TextureLoader().load(new URL('ski/assets/sky.webp', document.baseURI).href, (map) => {
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = THREE.RepeatWrapping;
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      s.add(buildSky(SUN, map, 0xb9cfe4));
      s.environment = skyLight(this.renderer, SUN, map, 0x5f7a72);
      s.environmentIntensity = 0.75;
      s.remove(hemi);
    });
    const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
    sun.position.copy(SUN).multiplyScalar(60);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.q.shadow, this.q.shadow);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 120 });
    s.add(sun);
  }

  /** Distance between the middle of the strings and the ball (m), for tests. */
  racketToBall(who: 'player' | 'cpu'): number {
    return (who === 'player' ? this.me : this.cpu).racketHead().distanceTo(this.ball.position);
  }

  private stroke(s: StrokeInfo | null, t: number) {
    if (!s) return null;
    const forward = s.from === null ? null : THREE.MathUtils.clamp((t - s.from) / Math.max(0.03, s.t - s.from), 0, 1);
    return { kind: s.kind, slice: s.slice, since: t - s.t, forward, ball: new THREE.Vector3(...s.p) };
  }

  /** Drops the resolution after 0.8 s below 45 FPS: a prompt picture feels better than a sharp one. */
  private adapt(dt: number): void {
    if (document.hidden || new URLSearchParams(location.search).has('q')) return;
    if (this.warmup > 0) {
      this.warmup -= dt;
      return;
    }
    this.frameAvg += (dt - this.frameAvg) * 0.1;
    this.slowFor = this.frameAvg > 1 / 45 ? this.slowFor + dt : 0;
    if (this.slowFor > 0.8 && this.scale > 0.6) {
      this.scale = Math.max(0.6, this.scale - 0.12);
      this.slowFor = 0;
      this.resize();
    }
  }

  render(v: View, dt: number): void {
    this.time += dt;
    this.adapt(dt);
    if (this.split !== !!v.rival) {
      this.split = !!v.rival;
      this.resize();
    }
    this.me.root.position.set(v.player.x, 0, v.player.z);
    this.cpu.root.position.set(v.cpu.x, 0, v.cpu.z);
    this.tmpV.set(...v.ball);
    this.me.lookAt(this.tmpV);
    this.cpu.lookAt(this.tmpV);
    this.follow(this.me, v.racket, dt);
    this.follow(this.cpu, v.rival?.racket ?? null, dt);
    this.me.play(this.stroke(v.strokes.player, v.t));
    this.cpu.play(this.stroke(v.strokes.cpu, v.t));
    this.me.holding = v.holder === 'player' && !v.racket ? this.tmpV.clone() : null;
    this.cpu.holding = v.holder === 'cpu' && !v.rival?.racket ? this.tmpV.clone() : null;
    this.me.update(dt);
    this.cpu.update(dt);
    this.stadium.update(this.time);

    const [x, y, z] = v.ball;
    this.ball.visible = v.ballVisible;
    this.glow.visible = v.ballVisible;
    this.blob.visible = v.ballVisible;
    this.ball.position.set(x, y, z);
    this.ball.rotation.x += dt * 14;
    this.glow.position.set(x, y, z);
    this.blob.position.set(x, 0.02, z);
    this.blob.scale.setScalar(1 + y * 0.35);
    (this.blob.material as THREE.MeshBasicMaterial).opacity = Math.max(0.06, 0.3 - y * 0.1);
    const tp = this.trailPos;
    const jump = Math.hypot(tp[0]! - x, tp[1]! - y, tp[2]! - z) > 3; // new point / first frame: no streak
    if (jump || !v.ballVisible) {
      for (let i = 0; i < TRAIL; i++) tp.set([x, y, z], i * 3);
    } else {
      tp.copyWithin(3, 0, (TRAIL - 1) * 3);
      tp.set([x, y, z], 0);
    }
    this.trailGeo.attributes.position!.needsUpdate = true;

    this.placeCamera(v, dt);
    const r = this.renderer;
    if (!v.rival) {
      r.render(this.scene, this.camera);
      return;
    }
    const { x: w, y: h } = r.getSize(new THREE.Vector2());
    const half = w / 2;
    r.setScissorTest(true);
    for (const side of [0, 1]) {
      if (side) this.placeFar(v.cpu, dt);
      r.setViewport(side * half, 0, half, h);
      r.setScissor(side * half, 0, half, h);
      r.shadowMap.autoUpdate = side === 0; // the shadows are the same in both halves
      r.render(this.scene, this.camera);
    }
    r.shadowMap.autoUpdate = true;
    r.setScissorTest(false);
    r.setViewport(0, 0, w, h);
  }

  /** The racket follows the hand of the person. */
  private follow(who: Humanoid, racket: Quat | null, dt: number): void {
    if (!racket) {
      who.live = null;
      return;
    }
    this.tmpQ.set(racket[1], racket[2], racket[3], racket[0]);
    if (!who.live) who.live = this.tmpQ.clone();
    else who.live.slerp(this.tmpQ, Math.min(1, dt * 30));
  }

  /** Behind the far player, the mirrored view of the near one. */
  private placeFar(p: { x: number; z: number }, dt: number): void {
    const k = Math.min(1, dt * 4);
    this.camPos2.lerp(new THREE.Vector3(p.x * 0.6, 3.8, p.z - 5.6), k);
    this.camLook2.lerp(new THREE.Vector3(p.x * 0.3, 1.0, 4), k);
    this.camera.position.copy(this.camPos2);
    this.camera.lookAt(this.camLook2);
  }

  private placeCamera(v: View, dt: number): void {
    const p = v.player;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    if (this.camera_mode === 'third' || v.rival) {
      pos.set(p.x * 0.6, 3.8, p.z + 5.6);
      look.set(p.x * 0.3, 1.0, -4);
    } else if (this.camera_mode === 'first') {
      pos.set(p.x, 1.75, p.z + 0.25);
      look.set(v.ball[0] * 0.5, 1.1, -8);
    } else {
      pos.set(17, 10, 0);
      look.set(0, 0, 0);
    }
    const k = Math.min(1, dt * 4);
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  /** Jumps the camera to its target (no easing), e.g. after a camera switch in the demo. */
  snapCamera(v: View): void {
    this.placeCamera(v, 1);
  }
}
