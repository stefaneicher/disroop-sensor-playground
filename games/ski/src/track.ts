/** Downhill course model: sections (length, gradient, turn) -> smooth 3D centre line sampled every STEP metres. */

export const STEP = 2;

export type PropKind =
  | 'startHouse' | 'finish' | 'wixi' | 'tunnel' | 'bridge' | 'stand' | 'house' | 'hut' | 'lift' | 'forest' | 'cliff' | 'cablecar' | 'tower' | 'train';

export interface Prop {
  kind: PropKind;
  /** Position inside the section, 0..1. */
  at: number;
  /** Side of the piste: -1 left, 1 right, 0 across/over the piste. */
  side?: -1 | 0 | 1;
  size?: number;
}

export interface Jump {
  /** Position inside the section, 0..1, of the take-off lip. */
  at: number;
  /** The ground falls away by this many metres ... */
  drop: number;
  /** ... over this many metres of piste. */
  gap: number;
  /** Height of the built-up take-off in metres (default 0.3, a rounded edge). */
  kick?: number;
}

export interface Section {
  name: string;
  length: number;
  /** Gradient in percent (positive: downhill). */
  slope: number;
  /** Total heading change in degrees (positive: right turn). */
  turn: number;
  /** Piste width in metres. */
  width: number;
  jump?: Jump;
  /** Waves across the run, evenly spread over the section. */
  rollers?: { count: number; height: number };
  props?: Prop[];
  /** Tree density 0..1 along the piste (0 = alpine, no trees). */
  trees?: number;
  /** Edge protection: orange fence (default), tall B-nets, or nothing. */
  nets?: 'fence' | 'high' | 'none';
  /** Side on which the run is cut into the slope: a snow wall instead of the net. */
  cut?: -1 | 1;
  /** Short description for the HUD banner. */
  info?: string;
  /** Share of blank ice, 0..1. */
  icy?: number;
}

/** Hills with real ground. */
export type Hill = 'lauberhorn' | 'streif' | 'stelvio';
export type Skyline = 'bernese' | 'kaiser' | 'ortles';

export interface CourseDef {
  id: Hill | 'skicross';
  /** Real ground of another course this one runs on. */
  ground?: Hill;
  title: string;
  place: string;
  /** Official numbers (shown in the menu). */
  facts: string[];
  /** Official vertical drop in metres, used to scale the gradients. */
  drop: number;
  sections: Section[];
  /** Length of the run-out behind the finish line (the last section(s)), metres. */
  runout: number;
  /** Air-drag factor (course calibration so the ideal tuck run lands near the record). */
  drag?: number;
  /** Reference time of a clean run in seconds (for the ghost/medal thresholds). */
  goldTime: number;
  /** Mountain skyline: names of the peaks seen from the course. */
  skyline: Skyline;
  /** Whose height model it is, shown in the menu. */
  source?: string;
  /** Real centre line (x, height, z every 5 m). Slopes and turns come from it, the section values are ignored. */
  line?: readonly number[];
  /** Cross slope along the line: rise per metre towards the right. */
  bank?: readonly number[];
}

export interface Sample {
  s: number;
  x: number;
  y: number;
  z: number;
  /** Heading in radians; 0 looks along -z, positive turns right (towards +x). */
  heading: number;
  /** Heading change per metre. */
  curv: number;
  /** Local gradient as fraction (positive: downhill), including jumps. */
  grad: number;
  width: number;
  section: number;
  /** Cross slope: rise per metre towards the right. */
  bank: number;
}

const smoothstep = (k: number) => {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
};

function boxFilter(a: Float64Array, radius: number): Float64Array {
  const out = new Float64Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(a.length - 1, i + radius); j++) {
      sum += a[j]!;
      n++;
    }
    out[i] = sum / n;
  }
  return out;
}

export class Track {
  readonly def: CourseDef;
  readonly samples: Sample[] = [];
  readonly length: number;
  /** Distance of the finish line. */
  readonly finish: number;
  /** Start of each section in metres. */
  readonly starts: number[] = [];

  constructor(def: CourseDef) {
    this.def = def;
    let total = 0;
    for (const s of def.sections) {
      this.starts.push(total);
      total += s.length;
    }
    this.length = total;
    this.finish = total - def.runout;
    if (def.line) {
      this.followLine(def.line);
      this.applyJumps();
      return;
    }
    const n = Math.floor(total / STEP) + 1;
    const grad = new Float64Array(n);
    const curv = new Float64Array(n);
    const sec = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const s = i * STEP;
      let k = def.sections.length - 1;
      while (k > 0 && s < this.starts[k]!) k--;
      sec[i] = k;
      const sc = def.sections[k]!;
      grad[i] = sc.slope / 100;
      curv[i] = (sc.turn * Math.PI) / 180 / sc.length;
    }
    // soften the transitions between sections
    const g = boxFilter(grad, 6);
    const c = boxFilter(curv, 8);
    // scale the gradients so that the profile drops by exactly the official vertical drop
    let sum = 0;
    for (let i = 0; i < n - 1; i++) sum += g[i]! * STEP;
    const jumpDrop = def.sections.reduce((a, sc) => a + (sc.jump?.drop ?? 0), 0);
    const scale = sum > 0 ? (def.drop - jumpDrop) / sum : 1;
    let x = 0;
    let y = def.drop;
    let z = 0;
    let h = 0;
    for (let i = 0; i < n; i++) {
      const s = i * STEP;
      const sc = def.sections[sec[i]!]!;
      this.samples.push({ s, x, y, z, heading: h, curv: c[i]!, grad: g[i]! * scale, width: sc.width, section: sec[i]!, bank: 0 });
      h += c[i]! * STEP;
      x += Math.sin(h) * STEP;
      z -= Math.cos(h) * STEP;
      y -= g[i]! * scale * STEP;
    }
    this.applyJumps();
  }

  /** Samples along the surveyed line; heights and bends are smoothed like a groomed race course. */
  private followLine(line: readonly number[]): void {
    const pts = line.length / 3;
    const n = Math.floor(this.length / STEP) + 1;
    const at = (i: number, c: number): number => line[Math.max(0, Math.min(pts - 1, i)) * 3 + c]!;
    const spline = (f: number, c: number): number => {
      const i = Math.floor(f);
      const t = f - i;
      const [a, b, d, e] = [at(i - 1, c), at(i, c), at(i + 1, c), at(i + 2, c)];
      return b + 0.5 * t * (d - a + t * (2 * a - 5 * b + 4 * d - e + t * (3 * (b - d) + e - a)));
    };
    const f = (i: number): number => (i / (n - 1)) * (pts - 1);
    const height = boxFilter(boxFilter(Float64Array.from({ length: n }, (_, i) => spline(f(i), 1)), 4), 4);
    const width = boxFilter(Float64Array.from({ length: n }, (_, i) => this.def.sections[this.sectionAt(i * STEP)]!.width), 9);
    const heading = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = f(Math.max(0, i - 1));
      const b = f(Math.min(n - 1, i + 1));
      const h = Math.atan2(spline(b, 0) - spline(a, 0), -(spline(b, 2) - spline(a, 2)));
      const last = i ? heading[i - 1]! : h;
      heading[i] = last + Math.atan2(Math.sin(h - last), Math.cos(h - last));
    }
    const curv = boxFilter(heading.map((_, i) => (heading[Math.min(n - 1, i + 1)]! - heading[Math.max(0, i - 1)]!) / (2 * STEP)), 4);
    // start house, underpass and finish stand level
    const level = this.def.sections.flatMap((sc, k) => (sc.props ?? []).filter((p) => ['startHouse', 'tunnel', 'finish'].includes(p.kind)).map((p) => this.starts[k]! + p.at * sc.length));
    const across = (i: number): number => {
      const u = f(i);
      const b = this.def.bank;
      if (!b) return 0;
      const v = b[Math.floor(u)]! + ((b[Math.min(pts - 1, Math.floor(u) + 1)] ?? 0) - b[Math.floor(u)]!) * (u % 1);
      return level.reduce((a, at) => a * smoothstep((Math.abs(i * STEP - at) - 14) / 45), v);
    };
    for (let i = 0; i < n; i++) {
      this.samples.push({ s: i * STEP, x: spline(f(i), 0), y: height[i]!, z: spline(f(i), 2), heading: heading[i]!, curv: curv[i]!, grad: 0, width: width[i]!, section: this.sectionAt(i * STEP), bank: across(i) });
    }
  }

  /** Jumps lower the ground over `gap` metres; a small kicker rises just before the lip. */
  private applyJumps(): void {
    const sm = this.samples;
    const secs = this.def.sections;
    const offset = new Float64Array(sm.length);
    secs.forEach((sc, k) => {
      if (sc.rollers) {
        for (let i = 0; i < sm.length; i++) {
          const u = (sm[i]!.s - this.starts[k]!) / sc.length;
          if (u > 0 && u < 1) offset[i] = offset[i]! + sc.rollers.height * Math.sin(Math.PI * u * sc.rollers.count) ** 2;
        }
      }
      const j = sc.jump;
      if (!j) return;
      const s0 = this.starts[k]! + j.at * sc.length;
      for (let i = 0; i < sm.length; i++) {
        const s = sm[i]!.s;
        // a rounded edge as in the race videos, no ramp of snow
        const kicker = (j.kick ?? 0.3) * smoothstep((s - (s0 - 16)) / 16) * (1 - smoothstep((s - s0) / 6));
        // on the real line the hill itself falls away: the dug-out landing runs back into the ground
        const back = this.def.line ? 1 - smoothstep((s - s0 - j.gap) / 70) : 1;
        offset[i] = (offset[i] ?? 0) + kicker - j.drop * smoothstep((s - s0) / j.gap) * back;
      }
    });
    for (let i = 0; i < sm.length; i++) sm[i]!.y += offset[i]!;
    for (let i = 0; i < sm.length - 1; i++) sm[i]!.grad = (sm[i]!.y - sm[i + 1]!.y) / STEP;
    sm[sm.length - 1]!.grad = sm[sm.length - 2]!.grad;
  }

  sampleAt(s: number): Sample {
    const f = Math.max(0, Math.min(this.samples.length - 1.001, s / STEP));
    const i = Math.floor(f);
    const a = this.samples[i]!;
    const b = this.samples[i + 1]!;
    const k = f - i;
    return {
      s,
      x: a.x + (b.x - a.x) * k,
      y: a.y + (b.y - a.y) * k,
      z: a.z + (b.z - a.z) * k,
      heading: a.heading + (b.heading - a.heading) * k,
      curv: a.curv + (b.curv - a.curv) * k,
      grad: a.grad + (b.grad - a.grad) * k,
      width: a.width + (b.width - a.width) * k,
      section: k < 0.5 ? a.section : b.section,
      bank: a.bank + (b.bank - a.bank) * k,
    };
  }

  /** World position of a point `d` metres to the right of the centre line at `s`. */
  point(s: number, d: number): { x: number; y: number; z: number; heading: number } {
    const p = this.sampleAt(s);
    return { x: p.x + Math.cos(p.heading) * d, y: p.y + p.bank * d, z: p.z + Math.sin(p.heading) * d, heading: p.heading };
  }

  sectionAt(s: number): number {
    let k = this.starts.length - 1;
    while (k > 0 && s < this.starts[k]!) k--;
    return k;
  }

  /** Control gates: every ~70 m, red (Streif: alternating red/blue), shifted towards the inside of the next bend. */
  gates(): { s: number; offset: number; width: number; colour: 'red' | 'blue' }[] {
    const out: { s: number; offset: number; width: number; colour: 'red' | 'blue' }[] = [];
    if (this.def.id === 'skicross') return out; // nets and banked turns show the way
    let i = 0;
    for (let s = 90; s < this.finish - 40; s += 64 + (i % 3) * 8, i++) {
      const p = this.sampleAt(s);
      const ahead = this.sampleAt(Math.min(this.length - 2, s + 40));
      const bend = Math.max(-1, Math.min(1, (p.curv + ahead.curv) * 60));
      const half = p.width / 2;
      out.push({ s, offset: bend * half * 0.35, width: Math.min(14, p.width * 0.5), colour: this.def.line || i % 2 === 0 ? 'red' : 'blue' });
    }
    return out;
  }
}
