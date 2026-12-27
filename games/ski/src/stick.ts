/**
 * Steering circle for keyboard, mouse and touch: all move the same dot. x = steer (right positive), y = down tuck, up brake.
 * The arrow keys push the dot outwards bit by bit, so a tap steers a little and holding steers more.
 */
export interface StickKeys {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
}

const PUSH = 4; // how fast a held key moves the dot (1/s)
const RETURN = 9; // back to the middle after letting go
const FOLLOW = 30; // finger or mouse
const REACH = 1.25; // full effect a little before the rim, also on the diagonal

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

export class Stick {
  x = 0;
  y = 0;
  private held: { x: number; y: number } | null = null;

  /** Finger or mouse at x, y (1 = rim); null lets go. */
  drag(at: { x: number; y: number } | null): void {
    this.held = at && { x: clamp(at.x * REACH, -1, 1), y: clamp(at.y * REACH, -1, 1) };
  }

  update(k: StickKeys, dt: number): void {
    const axis = (now: number, key: number, held: number | undefined): number => {
      const to = held ?? key;
      const rate = held !== undefined ? FOLLOW : key ? PUSH : RETURN;
      return now + (to - now) * (1 - Math.exp(-dt * rate));
    };
    this.x = axis(this.x, Number(k.right) - Number(k.left), this.held?.x);
    this.y = axis(this.y, Number(k.down) - Number(k.up), this.held?.y);
  }

  reset(): void {
    this.x = this.y = 0;
    this.held = null;
  }

  get steer(): number {
    return Math.abs(this.x) < 0.05 ? 0 : this.x;
  }
  /** The middle band is free, so steering does not brake or tuck by accident. */
  get tuck(): number {
    return clamp((this.y - 0.35) / 0.4, 0, 1);
  }
  get brake(): number {
    return clamp((-this.y - 0.35) / 0.4, 0, 1);
  }
}

const MARKUP = `<svg id="stick" class="stick" viewBox="-82 -82 164 164" role="img" aria-label="Steuerkreis: seitlich lenken, unten Hocke, oben Bremse">
  <circle class="rim" r="79"/><path id="stick-arc"/>
  <path class="arrows" d="M-55-11-67 0-55 11M55-11 67 0 55 11"/>
  <text class="t-brake" y="-52">Bremse</text><text class="t-tuck" y="64">Hocke</text>
  <circle id="stick-dot" r="27"/>
</svg>
<button id="stick-jump" class="stick-jump" type="button">Sprung</button>`;

/** Arrow keys and WASD for the stick. */
export const stickKeys = (keys: ReadonlySet<string>): StickKeys => ({
  left: keys.has('ArrowLeft') || keys.has('a'), right: keys.has('ArrowRight') || keys.has('d'),
  up: keys.has('ArrowUp') || keys.has('w'), down: keys.has('ArrowDown') || keys.has('s'),
});

/** Puts the circle and the jump button into `hud` (look: static/stick.css) and connects them. Returns the drawing function. */
export function stickUi(hud: HTMLElement, stick: Stick, jump: () => void): () => void {
  hud.insertAdjacentHTML('beforeend', MARKUP);
  const pad = document.getElementById('stick')!;
  const dot = document.getElementById('stick-dot')!;
  const arc = document.getElementById('stick-arc')!;
  let finger = -1;
  const move = (e: PointerEvent): void => {
    const r = pad.getBoundingClientRect();
    const reach = r.width * 0.32;
    const x = (e.clientX - r.left - r.width / 2) / reach;
    const y = (e.clientY - r.top - r.height / 2) / reach;
    const l = Math.max(1, Math.hypot(x, y));
    stick.drag({ x: x / l, y: y / l });
  };
  pad.addEventListener('pointerdown', (e) => {
    if (finger >= 0) return;
    e.preventDefault();
    finger = e.pointerId;
    pad.setPointerCapture(finger);
    move(e);
  });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === finger) move(e); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    pad.addEventListener(type, (e) => {
      if (e.pointerId !== finger) return;
      finger = -1;
      stick.drag(null);
    });
  }
  const button = document.getElementById('stick-jump')!;
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    jump();
  });
  for (const o of [pad, button]) o.addEventListener('contextmenu', (e) => e.preventDefault());

  return () => {
    const l = Math.max(1, Math.hypot(stick.x, stick.y));
    dot.setAttribute('cx', String((stick.x / l) * 46));
    dot.setAttribute('cy', String((stick.y / l) * 46));
    const a = stick.steer * 1.15;
    arc.setAttribute('d', a ? `M0-79A79 79 0 0 ${a > 0 ? 1 : 0} ${79 * Math.sin(a)} ${-79 * Math.cos(a)}` : '');
    pad.classList.toggle('tuck', stick.tuck > 0.5);
    pad.classList.toggle('brake', stick.brake > 0.5);
  };
}
