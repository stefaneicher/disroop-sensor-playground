/** From tilting a controller to steering a skier; shared by the ski games and the phone page. */

/**
 * Roll in degrees to steering -1..1: low-pass (~70 ms) against sensor noise, soft dead zone of 3° and an expo curve,
 * so small tilts give fine corrections and full lock needs about 32°.
 */
export class TiltSteer {
  private smooth = 0;

  update(rollDeg: number, dt: number): number {
    this.smooth += (rollDeg - this.smooth) * (1 - Math.exp(-dt / 0.07));
    const x = Math.min(1, Math.max(0, Math.abs(this.smooth) - 3) / 29);
    return Math.sign(this.smooth) * (0.45 * x + 0.55 * x * x);
  }
}

/** Nose down is the tuck: 0 upright .. 1 full, from 6° to 28°. */
export const tuckFromPitch = (deg: number): number => Math.max(0, Math.min(1, (-deg - 6) / 22));
