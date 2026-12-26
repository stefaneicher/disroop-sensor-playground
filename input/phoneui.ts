/** Menu entry "Mit dem Handy steuern" with QR code, for every game with a #menu. Stays hidden without a relay. */
import { isNative, type MotionLink } from './link.ts';
import { qrSvg } from './qr.ts';
import { loadRelay, PhoneRoom, type PadGame, type RoomEvents } from './room.ts';
import { TOUCH } from './touch.ts';

export interface PhoneUi {
  readonly room: PhoneRoom | null;
}

export async function phoneMenu(root: URL, link: MotionLink, game: PadGame, on: Pick<RoomEvents, 'calibrate' | 'tap'>, how: string): Promise<PhoneUi> {
  const ui: { room: PhoneRoom | null } = { room: null };
  if (isNative() || TOUCH) return ui; // the phone itself is no big screen
  const config = await loadRelay(root);
  if (!config) return ui;

  const button = document.createElement('button');
  button.id = 'm-phone';
  button.textContent = '📱 Mit dem Handy steuern';
  document.getElementById('m-start')!.after(button);
  const box = document.createElement('div');
  box.id = 'phone';
  box.className = 'overlay';
  box.hidden = true;
  box.innerHTML = `<div class="card"><h2>Handy als Controller</h2><div class="qr" id="p-qr"></div><p class="code" id="p-code">…</p>
    <p>Mit der Handy-Kamera scannen. ${how}</p><p class="small muted" id="p-state" aria-live="polite"></p><button id="p-back">Zurück</button></div>`;
  document.getElementById('menu')!.after(box);
  const $ = (id: string): HTMLElement => document.getElementById(id)!;
  $('p-back').onclick = () => { box.hidden = true; };

  let shown = '';
  const change = (): void => {
    const r = ui.room;
    if (!r) return;
    if (r.code && r.padUrl !== shown) {
      shown = r.padUrl;
      $('p-qr').innerHTML = qrSvg(shown);
      $('p-code').textContent = r.code;
    }
    $('p-state').textContent = r.ended ? 'Raum abgelaufen. «Zurück» und neu öffnen.' : r.phone ? 'Handy ist da. Auf dem Handy «Los geht’s» tippen.' : r.code ? 'Warte auf dein Handy …' : 'Verbinde mit dem Relay …';
    button.textContent = r.phone ? `📱 Handy verbunden${r.latencyMs ? ` · ${Math.round(r.latencyMs)} ms` : ''}` : '📱 Mit dem Handy steuern';
    window.__thingyLink?.(r.phone ? 'phone' : null, r.phone ? 'Handy verbunden' : 'keine Daten');
  };
  button.onclick = () => {
    box.hidden = false;
    ui.room ??= new PhoneRoom(config, {
      frame: (f) => link.phoneFrame(f),
      calibrate: (f) => {
        link.phoneFrame(f);
        box.hidden = true;
        on.calibrate(f);
      },
      tap: on.tap,
      change,
    }, game);
    if (ui.room.ended) ui.room.open();
    link.phone = ui.room;
    change();
  };
  if (new URLSearchParams(location.search).has('handy')) button.click(); // the start page links straight to the code
  return ui;
}
