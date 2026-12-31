/**
 * Picture quality that follows the measured frame time: the reflections on ice go first, then resolution, and when
 * that is not enough the film effects. They do not come back during a visit, so the picture does not flip back and forth.
 */
export class Quality {
  scale: number;
  effects: boolean;
  /** Reflections on ice. */
  mirror: boolean;
  private tried: boolean;
  private readonly max: number;
  private readonly min: number;
  private slowFor = 0;
  private fastFor = 0;
  private average = 1 / 60;
  /** Seconds that do not count: shader compilation and uploads. */
  warmup = 2.5;

  /** Below 65 % the picture turns to mush, a few FPS less look better. */
  constructor(max: number, effects: boolean, mirror = true) {
    this.mirror = this.tried = effects && mirror; // otherwise it has to prove fast first
    this.max = this.scale = max;
    this.min = Math.min(max, 0.65);
    this.effects = effects;
  }

  /** Feeds one frame time in seconds; true if something changed. Lower after 1 s below ~42 FPS, higher after 3 s at ~55. */
  frame(real: number): boolean {
    if (this.warmup > 0) {
      this.warmup -= real;
      return false;
    }
    this.average += (real - this.average) * 0.1;
    this.slowFor = this.average > 1 / 42 ? this.slowFor + real : 0;
    this.fastFor = this.average < 1 / 55 && (this.scale < this.max || (this.effects && !this.tried)) ? this.fastFor + real : 0;
    if (this.slowFor > 1) {
      this.slowFor = 0;
      if (this.mirror) {
        this.mirror = false;
        this.average = 1 / 60;
      } else if (this.scale > this.min) this.scale = Math.max(this.min, +(this.scale - 0.1).toFixed(2));
      else if (this.effects) this.effects = false;
      else return false;
      return true;
    }
    if (this.scale === this.max && this.fastFor > 6) {
      this.fastFor = 0;
      this.mirror = this.tried = true;
      return true;
    }
    if (this.scale < this.max && this.fastFor > 3) {
      this.fastFor = 0;
      this.scale = Math.min(this.max, +(this.scale + 0.1).toFixed(2));
      return true;
    }
    return false;
  }
}
