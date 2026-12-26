/** Stadium sound without files: murmur and roar of the crowd, kick, post, net, whistle. */
export class Sound {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private bed: GainNode | null = null;
  private chant: GainNode | null = null;
  private level = 0;
  muted = false;

  /** Only after a tap or key: browsers want it that way. */
  unlock(): void {
    if (this.ctx) return void this.ctx.resume();
    if (!window.AudioContext) return;
    const c = (this.ctx = new AudioContext());
    const n = c.sampleRate;
    this.noise = c.createBuffer(1, n * 3, n);
    const d = this.noise.getChannelData(0);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      low += (Math.random() * 2 - 1 - low) * 0.35;
      d[i] = low * 1.6;
    }
    const layer = (freq: number, q: number): GainNode => {
      const src = c.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(c.destination);
      src.start(0, Math.random() * 2);
      return g;
    };
    this.bed = layer(480, 0.5);
    this.chant = layer(900, 0.9);
  }

  /** Every frame: tension 0..1 and joy 0..1. */
  crowd(tension: number, joy: number, dt: number, on: boolean): void {
    const c = this.ctx;
    if (!c || !this.bed || !this.chant) return;
    this.level += (Math.max(tension * 0.5, joy) - this.level) * Math.min(1, dt * (joy > this.level ? 6 : 0.9));
    const g = this.muted || !on ? 0 : 1;
    const wave = 1 + 0.12 * Math.sin(c.currentTime * 0.9) + 0.08 * Math.sin(c.currentTime * 2.3);
    this.bed.gain.setTargetAtTime(g * (0.05 + 0.2 * this.level) * wave, c.currentTime, 0.08);
    this.chant.gain.setTargetAtTime(g * (0.012 + 0.24 * this.level ** 1.5) * wave, c.currentTime, 0.08);
  }

  private burst(gain: number, decay: number, freq: number, type: BiquadFilterType, q = 1): void {
    const c = this.ctx;
    if (!c || this.muted || !this.noise) return;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + decay);
    src.connect(f).connect(g).connect(c.destination);
    src.start(0, Math.random() * 2);
    src.stop(c.currentTime + decay + 0.02);
  }
  private tone(from: number, to: number, gain: number, decay: number, at = 0, type: OscillatorType = 'sine'): void {
    const c = this.ctx;
    if (!c || this.muted) return;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + decay);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + decay + 0.02);
  }

  /** Leather on ball: a dull thump and a short slap. */
  kick(speed: number): void {
    const k = Math.min(1, speed / 28);
    this.tone(150 + 60 * k, 62, 0.25 + 0.5 * k, 0.11);
    this.burst(0.15 + 0.45 * k, 0.045, 1500 + 900 * k, 'bandpass', 1.2);
  }
  bounce(speed: number): void { this.tone(120, 60, Math.min(0.2, speed * 0.02), 0.08); }
  post(): void {
    this.tone(1250, 1180, 0.4, 0.7, 0, 'triangle');
    this.tone(2730, 2600, 0.16, 0.45);
  }
  net(): void { this.burst(0.35, 0.28, 2600, 'highpass', 0.7); }
  tackle(): void { this.burst(0.25, 0.2, 520, 'lowpass', 0.7); }
  whistle(n: number): void {
    const c = this.ctx;
    if (!c || this.muted) return;
    for (let i = 0; i < n; i++) {
      const long = i === n - 1 && n > 1 ? 0.75 : 0.32;
      const t = c.currentTime + i * 0.42;
      const o = c.createOscillator();
      const wob = c.createOscillator(); // the pea in the whistle
      const depth = c.createGain();
      const g = c.createGain();
      o.type = 'square';
      o.frequency.value = 2950;
      wob.frequency.value = 38;
      depth.gain.value = 190;
      wob.connect(depth).connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.02);
      g.gain.setValueAtTime(0.055, t + long - 0.05);
      g.gain.linearRampToValueAtTime(0.0001, t + long);
      o.connect(g).connect(c.destination);
      for (const x of [o, wob]) {
        x.start(t);
        x.stop(t + long + 0.02);
      }
    }
  }
}
