// Phone as controller, end to end: relay + Pages site + ski and tennis on the "big screen" + a simulated phone with fake sensors.
// Usage (repo root): node games/tennis/dev/pad-smoke.js [--shots dir] [--only duell] [--port 8079]   (needs build/relay-linux and build/site)
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { launchBrowser } from './cdp.js';

const { values: opts } = parseArgs({ options: { shots: { type: 'string' }, relay: { type: 'string', default: 'build/relay-linux' }, port: { type: 'string', default: '8079' }, only: { type: 'string' } } });
const PORT = Number(opts.port);
const base = `http://localhost:${PORT}/tennis/static/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, what, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail === '' ? '' : ` (${detail})`}`);
  if (!ok) failed++;
};

const relay = spawn(opts.relay, ['--addr', `127.0.0.1:${PORT}`, '--static', 'build/site'], { stdio: 'inherit' });
const browser = await launchBrowser({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];

async function open(url, width, height, mobile, angle = 90) {
  const page = await browser.newPage();
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  await page.send('Emulation.setFocusEmulationEnabled', { enabled: true }); // two devices: no page is in the background
  page.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails.exception?.description ?? e.exceptionDetails.text));
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile, ...(mobile && { screenOrientation: { type: angle ? 'landscapePrimary' : 'portraitPrimary', angle } }) });
  if (mobile) await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  // this test is about control; the picture is checked by ski-smoke.js. Without drawing the game runs at full speed.
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) WebGL2RenderingContext.prototype[f] = () => {};` });
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.sockets = []; window.WebSocket = class extends WebSocket { constructor(...a) { super(...a); window.sockets.push(this); } };` });
  await page.send('Page.navigate', { url });
  page.js = async (expression) => {
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  page.until = async (expression, ms = 8000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await page.js(expression).catch(() => false)) return true;
    return false;
  };
  page.shot = async (name) => {
    if (!opts.shots) return;
    await mkdir(opts.shots, { recursive: true });
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(opts.shots, `${name}.png`), Buffer.from(data, 'base64'));
  };
  return page;
}

/** Fake sensors, 60 Hz: the phone lies sideways (turned left); roll > 0 = right side down, nose < 0 = tipped forward. */
const SENSORS = `window.hold = { roll: 0, nose: 0 }; setInterval(() => {
  // turned left: "picture right side down" is the phone's own top edge up (beta), "tipped forward" its right edge down (gamma > 0)
  const h = window.hold;
  dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 10, beta: h.roll, gamma: -h.nose }));
  dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: 0, y: 0, z: 9.81 }, rotationRate: { alpha: 0, beta: 0, gamma: 0 }, interval: 16 }));
}, 16);`;

/** The same for a phone held upright like the handle of a racket: tilt in °, turn = swing about the vertical in °/s. */
const RACKET = `window.hold = { roll: 0, swing: null }; setInterval(() => {
  const h = window.hold, age = h.swing ? performance.now() - h.swing.at : 1e9, turn = age < 240 ? h.swing.peak * Math.sin(Math.PI * age / 240) : 0;
  dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 10, beta: 0, gamma: h.roll }));
  dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: 0, y: 0, z: 9.81 }, rotationRate: { alpha: turn, beta: 0, gamma: 0 }, interval: 16 }));
}, 16);`;

async function tennis() {
  const game = await open(`${base}index.html?nohint`, 640, 360, false);
  check(await game.until(`!!window.tennis && !!document.getElementById('m-phone')`, 60000), 'Tennis zeigt den Menüpunkt');
  await game.js(`document.getElementById('m-phone').click()`);
  await game.until(`/^[A-Z2-9]{4}$/.test(document.getElementById('p-code').textContent)`);
  const code = await game.js(`document.getElementById('p-code').textContent`);
  const pad = await open(`${base}pad/#${code}`, 360, 740, true, 0); // typed code: the game tells the phone what it is
  await pad.until(`document.getElementById('code').value === '${code}'`);
  await pad.js(RACKET);
  await pad.js(`document.getElementById('start').click()`);
  check(await pad.until(`document.getElementById('state').textContent === 'Neutral gestellt' && document.body.dataset.game === 'tennis'`), 'Handy kennt das Spiel und ist neutral');
  check(await game.until(`document.getElementById('badge').textContent === 'HANDY'`), 'Tennis zeigt HANDY');
  await pad.shot('handy-tennis');
  await game.js(`document.getElementById('m-test').click()`);
  for (const [peak, name] of [[900, 'Vorhand'], [-900, 'Rückhand']]) {
    await pad.js(`window.hold.swing = { at: performance.now(), peak: ${peak} }`);
    check(await game.until(`document.querySelector('[data-k="swing"]').textContent.startsWith('${name}')`), `Schwung erkannt: ${name}`, await game.js(`document.querySelector('[data-k="swing"]').textContent`));
    await sleep(500);
  }
  await pad.js(`window.hold.roll = 80`);
  check(await game.until(`document.querySelector('.limit-alarm').dataset.level === 'alarm'`), 'unmögliche Drehung gibt Alarm');
  await game.shot('tennis-testmodus');
  await pad.js(`window.hold.roll = 0`);
  await game.js(`document.querySelector('[data-a="back"]').click()`);
  await pad.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 300 }] });
  await pad.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check(await game.until(`window.tennis.mode() === 'play'`), 'Tippen startet das Match');
  const x = await game.js(`window.tennis.game().player.x`);
  await pad.js(`window.hold.roll = 30`);
  check(await game.until(`window.tennis.input().steer > 0.9`), 'kippen läuft', `Start bei x = ${x}`);
}

/** Two phones, each with its own picture, in the same race. */
async function duell() {
  const host = await open(`${base}skicross/index.html?q=0.5`, 390, 780, true, 0);
  check(await host.until(`!!window.skicross && !document.getElementById('l-duel').hidden`, 60000), 'Duell: Menüpunkt auf dem Handy');
  await host.js(`document.getElementById('l-duel').click()`);
  check(await host.until(`/^[A-Z2-9]{4}$/.test(window.skicross.duel().code)`), 'Duell: Raum mit Code');
  await host.shot('duell-einladung');
  const { code, url } = await host.js(`window.skicross.duel()`);
  check(url === `${base}skicross/?duell=${code}`, 'Duell: Link für das andere Handy', url);
  const guest = await open(url, 390, 780, true, 0);
  check(await guest.until(`window.skicross?.duel()?.paired === true`, 60000), 'Duell: der Link führt in den Raum');
  await guest.js(`(() => { const n = document.getElementById('d-name'); n.value = 'Zoë <b>'; n.onchange(); })()`);
  check(await host.until(`document.getElementById('d-state').textContent === 'Zoë <b> ist da.'`), 'Duell: Name kommt an');
  await guest.js(`document.getElementById('d-ready').click()`);
  await host.until(`document.getElementById('d-state').textContent.endsWith('ist bereit.')`);
  await host.js(`document.getElementById('d-ready').click()`);
  const racing = `window.skicross.game().mode === 'race'`;
  check((await host.until(racing, 15000)) && (await guest.until(racing, 15000)), 'Duell: beide starten');
  // hard turns on an upright phone: the own racer must never leave the picture
  const worst = `new Promise((done) => {
    const key = (type, k) => dispatchEvent(new KeyboardEvent(type, { key: k }));
    let [n, max, hidden, deep, last] = [0, 0, 0, 0, ''];
    const tick = () => {
      const v = window.skicross.see();
      if (++n > 5) { max = Math.max(max, Math.abs(v.x), Math.abs(v.y)); hidden += v.shown ? 0 : 1; deep = Math.max(deep, v.deep); }
      if (n % 50 === 1) { key('keyup', last); key('keydown', (last = n % 100 === 1 ? 'ArrowLeft' : 'ArrowRight')); }
      if (n < 360) return requestAnimationFrame(tick);
      key('keyup', last);
      done({ max, hidden, deep });
    };
    tick();
  })`;
  const seen = await Promise.all([host.js(worst), guest.js(worst)]);
  check(seen.every((v) => v.max < 0.75 && !v.hidden), 'Duell: der eigene Fahrer bleibt im Bild', seen.map((v) => v.max.toFixed(2)).join(' / '));
  check(seen.every((v) => v.deep < 0.12), 'Duell: die Ski bleiben auf dem Schnee', `${Math.max(...seen.map((v) => v.deep)).toFixed(2)} m`);
  const look = `(() => { const g = window.skicross.game(); return { t: g.t, me: g.riders.find((r) => r.id === 100), rival: g.riders.find((r) => r.id === 101), bots: g.riders.filter((r) => r.bot).length }; })()`;
  const [a, b] = await Promise.all([host.js(look), guest.js(look)]);
  const off = Math.max(Math.abs(a.me.s - b.rival.s), Math.abs(b.me.s - a.rival.s));
  check(a.me.s > 20 && off < 8 && a.bots === 6 && b.bots === 6, 'Duell: beide sehen dasselbe Rennen', `${off.toFixed(1)} m Unterschied, ${(await guest.js(`window.skicross.duel().latency`)).toFixed(3)} s`);
  await guest.js(`for (const ws of window.sockets) ws.close()`);
  check(await host.until(`!window.skicross.duel().paired`), 'Duell: Abbruch bemerkt');
  check((await host.until(`window.skicross.duel().paired`)) && (await host.until(`!window.skicross.game().riders.find((r) => r.id === 101).bot`)), 'Duell: nach dem Abbruch wieder dabei');
  const third = await open(url, 390, 780, true, 0);
  check(await third.until(`/schon zwei/.test(document.getElementById('d-state')?.textContent)`, 60000), 'Duell: ein drittes Handy erfährt, dass voll ist');
  const over = `window.skicross.game().mode === 'result'`;
  check((await host.until(over, 110000)) && (await guest.until(over, 5000)), 'Duell: Ergebnis auf beiden');
  const list = `[...document.querySelectorAll('#r-list li')].map((li) => li.querySelector('b').textContent + ' ' + li.querySelector('.val').textContent)`;
  const [la, lb] = await Promise.all([host.js(list), guest.js(list)]);
  check(la.length === 8 && la.map((x) => x.replace(/^Du /, 'H ').replace(/^Zoë <b> /, 'G ')).join() === lb.map((x) => x.replace(/^Du /, 'G ').replace(/^Handy 1 /, 'H ')).join(), 'Duell: gleiche Rangliste', la.join(' | '));
  await guest.js(`document.getElementById('r-again').click()`);
  await host.js(`document.getElementById('r-again').click()`);
  check((await host.until(racing, 15000)) && (await guest.until(racing, 15000)), 'Duell: Revanche');
}

/** Lobby of input/versus.ts: invitation, names, ready. Returns both pages in the running match. */
async function invite(what, path, hook, size) {
  const host = await open(`${base}${path}?nohint&q=0.5`, ...size, true, size[0] > size[1] ? 90 : 0);
  check(await host.until(`!!window.${hook} && !!document.getElementById('m-versus')`, 60000), `${what}: Menüpunkt auf dem Handy`);
  await host.js(`document.getElementById('m-versus').click()`);
  check(await host.until(`/^[A-Z2-9]{4}$/.test(document.getElementById('v-code').textContent) && !!document.querySelector('#v-qr svg')`), `${what}: Raum mit Code`);
  const url = await host.js(`window.${hook}.versus().pair.url`);
  const guest = await open(url, ...size, true, size[0] > size[1] ? 90 : 0);
  check(await guest.until(`window.${hook}?.versus()?.pair?.paired === true`, 60000), `${what}: der Link führt in den Raum`, url);
  await guest.js(`(() => { const n = document.getElementById('v-name'); n.value = 'Zoë <b>'; n.onchange(); })()`);
  check(await host.until(`document.getElementById('v-state').textContent === 'Zoë <b> ist da.'`), `${what}: Name kommt an`);
  await guest.js(`document.getElementById('v-ready').click()`);
  await host.until(`document.getElementById('v-state').textContent.endsWith('ist bereit.')`);
  await host.js(`document.getElementById('v-ready').click()`);
  const on = `window.${hook}.versus().playing && document.getElementById('versus').hidden`;
  check((await host.until(on)) && (await guest.until(on)), `${what}: beide spielen`);
  return { host, guest, on, url };
}

/** The line breaks, the guest loads the page again: the match waits and goes on. */
async function comeBack(what, { host, guest, on, url }, hook) {
  await guest.js(`for (const ws of window.sockets) ws.close()`);
  check(await host.until(`/wartet/.test(document.getElementById('v-state').textContent) && !document.getElementById('versus').hidden`), `${what}: nach einem Abbruch wartet das Spiel`);
  check((await host.until(on)) && (await guest.until(on)), `${what}: und geht weiter`);
  await guest.send('Page.navigate', { url: 'about:blank' });
  await host.until(`window.${hook}.versus().away`);
  await guest.send('Page.navigate', { url });
  check((await guest.until(on, 60000)) && (await host.until(on)), `${what}: Seite neu geladen, wieder dabei`);
}

const PILOT = `window.pilot = setInterval(() => {
  const g = window.tennis.game(), key = (type) => dispatchEvent(new KeyboardEvent(type, { key: ' ' }));
  const now = g.phase === 'serve' ? g.server === 'player' && g.tossAge > 0.44 && g.tossAge < 0.6 : g.expect?.who === 'player' && g.expect.t - g.t < 0.14 && g.expect !== window.done;
  if (now && !window.wait) { window.wait = true; window.done = g.expect; key('keydown'); key('keyup'); setTimeout(() => { window.wait = false; }, 500); }
}, 8)`;

/** Tennis on two phones: both hit the ball, each sees the own side in front. */
async function tennisduell() {
  const both = await invite('Tennis-Duell', 'index.html', 'tennis', [390, 780]);
  const { host, guest } = both;
  for (const p of [host, guest]) await p.js(PILOT);
  const hit = `/^\\d+ km/.test(document.getElementById('sw-kmh').textContent)`;
  check((await host.until(hit, 40000)) && (await guest.until(hit, 40000)), 'Tennis-Duell: beide treffen den Ball');
  check(await guest.js(`document.getElementById('sc-me').textContent === 'Du' && document.getElementById('sc-other').textContent === 'Handy 1' && window.tennis.game().player.z > 5`), 'Tennis-Duell: der Gast steht im eigenen Bild vorne');
  await comeBack('Tennis-Duell', both, 'tennis');
  const score = `(() => { const s = window.tennis.game().score; return [...s.points, ...s.games, window.tennis.game().server]; })()`;
  await host.js(`(() => { const s = window.tennis.game().score; s.games = [2, 1]; s.points = [3, 0]; })()`);
  const since = Date.now();
  await guest.until(`window.tennis.game().score.games.join() === '1,2'`);
  const took = Date.now() - since;
  const [a, b] = await Promise.all([host.js(score), guest.js(score)]);
  check(a[0] === b[1] && a[1] === b[0] && a[2] === b[3] && a[3] === b[2] && a[4] !== b[4], 'Tennis-Duell: gleicher Stand, von beiden Seiten', `${a} / ${b}, nach ${took} ms`);
  await host.js(`window.push = setInterval(() => { const g = window.tennis.game(); if (g.phase === 'over') clearInterval(window.push); else if (g.phase === 'serve') { g.score.games = [2, 1]; g.score.points = [3, 0]; } }, 50)`);
  check((await host.until(`document.getElementById('v-title').textContent === 'Gewonnen!'`, 90000)) && (await guest.until(`document.getElementById('v-title').textContent === 'Verloren'`)), 'Tennis-Duell: Ergebnis auf beiden', await guest.js(`document.getElementById('v-state').textContent`));
  await guest.js(`document.getElementById('v-ready').click()`);
  await host.until(`/ist bereit/.test(document.getElementById('v-state').textContent)`);
  await host.js(`document.getElementById('v-ready').click()`);
  check((await host.until(both.on)) && (await guest.until(both.on)) && (await guest.until(`window.tennis.game().score.games.join() === '0,0'`)), 'Tennis-Duell: Revanche');
}

/** Football on two phones: the guest plays the other team. */
async function kickduell() {
  const both = await invite('Fussball-Duell', 'fussball/index.html', 'fussball', [780, 390]);
  const { host, guest } = both;
  check(await guest.js(`window.fussball.me() === 1 && window.fussball.match().clubs[1].name === ${JSON.stringify(await host.js(`window.fussball.match().clubs[1].name`))}`), 'Fussball-Duell: der Gast spielt das andere Team');
  const key = (type, k) => guest.js(`dispatchEvent(new KeyboardEvent('${type}', { key: '${k}' }))`);
  await key('keydown', 'ArrowLeft');
  check(await host.until(`window.fussball.match().seats[1].input.x < -0.9`), 'Fussball-Duell: der Gast steuert seine Figur');
  await key('keyup', 'ArrowLeft');
  const free = (x) => host.js(`(() => { const m = window.fussball.match(); m.restart = null; m.phase = 'play'; const c = m.seats[1].ctrl; m.players.forEach((p, i) => { if (p !== c) Object.assign(p, { x: 20 - i, z: p.team ? 12 : -20, vx: 0, vz: 0 }); }); Object.assign(c, { x: ${x}, z: 0, vx: 0, vz: 0, act: 0, cd: 0 }); Object.assign(m.ball, { x: ${x} - 0.4, y: 0.11, z: 0, vx: 0, vy: 0, vz: 0 }); m.owner = m.last = c; })()`);
  await free(0);
  await guest.until(`window.fussball.match().owner?.team === 1`);
  await key('keydown', ' ');
  await key('keyup', ' ');
  check(await host.until(`window.fussball.match().stats[1].passes > 0`), 'Fussball-Duell: Pass des Gasts');
  const spots = `window.fussball.match().players.map((p) => [p.x, p.z])`;
  const [a, b] = await Promise.all([host.js(spots), guest.js(spots)]);
  const off = Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));
  check(off < 2, 'Fussball-Duell: beide sehen dasselbe Spiel', `${off.toFixed(2)} m Unterschied`);
  await comeBack('Fussball-Duell', both, 'fussball');
  await free(-31);
  await guest.until(`window.fussball.match().owner?.team === 1`);
  await host.js(`Object.assign(window.fussball.match().ball, { x: -33.9, y: 0.3, z: 0, vx: -12 }); window.fussball.match().owner = null; window.fussball.match().keeper(0).z = 15`);
  check((await host.until(`window.fussball.match().score[1] === 1`)) && (await guest.until(`window.fussball.match().score[1] === 1 && document.querySelector('#banner b').textContent === 'TOOOR!'`)), 'Fussball-Duell: Tor für den Gast');
  check((await host.until(`!!window.fussball.replay()`, 20000)) && (await guest.until(`!!window.fussball.replay()`)), 'Fussball-Duell: Wiederholung auf beiden');
  await key('keydown', ' ');
  await key('keyup', ' ');
  check((await host.until(`!window.fussball.replay()`)) && (await guest.until(`!window.fussball.replay()`)), 'Fussball-Duell: der Gast überspringt sie');
  await host.js(`(() => { const m = window.fussball.match(); m.half = 2; m.clock = 2 * m.halfS - 1; m.restart = null; })()`);
  check((await guest.until(`document.getElementById('v-title').textContent === 'Sieg!'`, 60000)) && (await host.until(`document.getElementById('v-title').textContent === 'Verloren'`)), 'Fussball-Duell: Ergebnis auf beiden', await guest.js(`document.getElementById('v-state').textContent`));
}

/** Skicross: one phone page and 19 bare connections, all steering at 30 Hz. */
async function skicross() {
  const game = await open(`${base}skicross/index.html?nohint&q=0.5`, 640, 360, false);
  check(await game.until(`!!window.skicross && window.skicross.room().code.length === 4`, 60000), 'Skicross öffnet einen Raum');
  const code = await game.js(`window.skicross.room().code`);
  const pad = await open(`${base}pad/#${code}-skicross`, 740, 360, true);
  await pad.until(`document.getElementById('code').value === '${code}' && !document.getElementById('nick').hidden`);
  await pad.js(SENSORS);
  await pad.js(`document.getElementById('name').value = 'Zoë <b>'; document.getElementById('start').click()`);
  check(await game.until(`window.skicross.players().some((p) => p.name === 'Zoë <b>')`), 'Handy ist mit Spitzname dabei');
  check(await game.js(`document.querySelector('#l-list b').textContent === 'Zoë <b>'`), 'Name erscheint als Text');
  const bare = Array.from({ length: 19 }, (_, i) => {
    const ws = new WebSocket(`ws://localhost:${PORT}/api/pad?code=${code}`);
    ws.heard = [];
    ws.onmessage = (e) => ws.heard.push(JSON.parse(e.data));
    ws.onopen = () => { ws.send(JSON.stringify({ type: 'hello', name: `Gast ${i + 1}` })); };
    ws.beat = setInterval(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ s: Math.round(Math.sin(Date.now() / 700 + i) * 40) / 100, k: 0.5 })); }, 33);
    return ws;
  });
  check(await game.until(`window.skicross.players().length === 20`), '20 Handys im Warteraum');
  const full = new WebSocket(`ws://localhost:${PORT}/api/pad?code=${code}`);
  check(await new Promise((r) => { full.onclose = (e) => r(e.code === 4403); setTimeout(() => r(false), 4000); }), 'das 21. Handy erfährt, dass der Raum voll ist');
  await game.shot('skicross-warteraum');
  await pad.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 370, y: 150 }] });
  await pad.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  check(await game.until(`window.skicross.players().find((p) => p.name === 'Zoë <b>').ready`), 'Tippen meldet bereit');
  for (const ws of bare) ws.send('{"type":"tap"}');
  await game.until(`window.skicross.players().every((p) => p.ready) || window.skicross.game().mode !== 'lobby'`);
  await game.js(`window.skicross.skip(8)`); // software graphics: the clock of the game crawls
  check(await game.js(`window.skicross.game().mode === 'race'`), 'alle bereit: das Rennen startet von selbst');
  await pad.js(`window.hold.roll = 40`);
  check(await game.until(`window.skicross.game().riders.find((r) => r.name === 'Zoë <b>').steer > 0.9`), 'kippen lenkt den eigenen Fahrer');
  check(await game.until(`window.skicross.game().riders.filter((r) => !r.bot).length === 20`), 'alle 20 werden von Handys gelenkt');
  await game.shot('skicross-rennen');
  bare[0].close(); // battery empty in the middle of the race
  check(await game.until(`window.skicross.game().riders.filter((r) => r.bot).length === 1`), 'verlorenes Handy: der Computer fährt weiter');
  await pad.js(`window.hold.roll = 0`);
  check(await game.js(`(() => { for (let i = 0; i < 120 && window.skicross.game().mode === 'race'; i++) window.skicross.skip(1); return window.skicross.game().mode === 'result'; })()`), 'Rennen kommt zu einem Ende');
  await game.shot('skicross-ergebnis');
  check(await pad.until(`/\\d+\\. Platz/.test(document.getElementById('big').textContent)`), 'das Handy zeigt den Platz', await pad.js(`document.getElementById('big').textContent`));
  await sleep(200);
  check(bare[1].heard.some((m) => m.type === 'you' && /Platz/.test(m.big)), 'jedes Handy bekommt seinen Platz');
  for (const ws of bare) { clearInterval(ws.beat); ws.close(); }
  await game.send('Page.navigate', { url: 'about:blank' });
}

/** Ski stand: a queue of phones, one race after the other, best times of the day. */
async function stand() {
  const ski = await open(`${base}ski/index.html?stand=1&nohint&q=0.5`, 640, 360, false);
  check(await ski.until(`/^[A-Z2-9]{4}$/.test(document.getElementById('s-code')?.textContent)`, 60000), 'Ski-Stand öffnet einen Raum');
  const code = await ski.js(`document.getElementById('s-code').textContent`);
  const phones = [];
  for (const name of ['Anna', 'Beat']) {
    const ws = new WebSocket(`ws://localhost:${PORT}/api/pad?code=${code}`);
    ws.you = '';
    ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'you') ws.you = m.big; };
    await new Promise((r) => { ws.onopen = r; });
    ws.send(JSON.stringify({ type: 'hello', name }));
    await ski.until(`window.ski.stand().waiting.some((g) => g.name === '${name}')`);
    phones.push(ws);
  }
  const [anna, beat] = phones;
  await sleep(200);
  check(/Du bist dran/.test(anna.you) && /Noch 1/.test(beat.you), 'Warteschlange auf den Handys', `${anna.you} / ${beat.you}`);
  await ski.shot('ski-stand');
  beat.send('{"type":"tap"}');
  await sleep(200);
  check(await ski.js(`window.ski.stand().racer === null`), 'vordrängen geht nicht');
  anna.send('{"type":"tap"}');
  check(await ski.until(`window.ski.stand().racer?.name === 'Anna'`), 'wer dran ist, startet');
  await ski.js(`window.ski.skip(4)`);
  anna.send('{"s":0.8,"k":0}');
  check(await ski.until(`window.ski.input().steer > 0.7 && window.ski.game().mode === 'run'`), 'das Handy lenkt');
  anna.send('{"s":0,"k":1}');
  await ski.js(`window.ski.teleport(window.ski.length() - 60)`);
  await ski.until(`window.ski.stand().steer?.tuck === 1`);
  check(await ski.js(`(() => { for (let i = 0; i < 30 && window.ski.game().mode === 'run'; i++) window.ski.skip(1); return window.ski.game().mode === 'done'; })()`), 'Fahrt endet im Ziel');
  check(await ski.until(`document.querySelector('#s-day b')?.textContent === 'Anna'`), 'Tagesrangliste');
  await ski.shot('ski-stand-ziel');
  await ski.js(`window.ski.skip(13)`);
  await sleep(200);
  check(/Du bist dran/.test(beat.you), 'danach ist die nächste Person dran', beat.you);
  for (const ws of phones) ws.close();
  await ski.send('Page.navigate', { url: 'about:blank' });
}

/** Football: tilt runs, tap passes, hold and let go shoots. */
async function kick() {
  const game = await open(`${base}fussball/?nohint&level=profi&handy=1`, 640, 360, false);
  check(await game.until(`!!window.fussball && !!document.getElementById('m-phone')`, 60000), 'Fussball zeigt den Menüpunkt');
  check(await game.until(`!document.getElementById('phone').hidden && /^[A-Z2-9]{4}$/.test(document.getElementById('p-code').textContent)`), '?handy=1 zeigt den Code sofort (Link der Startseite)');
  const code = await game.js(`document.getElementById('p-code').textContent`);
  const pad = await open(`${base}pad/#${code}-kick`, 740, 360, true, 90);
  await pad.until(`document.getElementById('code').value === '${code}'`);
  await pad.js(SENSORS);
  await pad.js(`document.getElementById('start').click()`);
  check(await game.until(`window.fussball.mode() === 'play'`), 'Handy ist da: Anpfiff');
  // our kick-off, everybody waits
  await game.js(`(() => { const m = window.fussball.match(); m.restart = null; const c = m.ctrl; m.players.forEach((p, i) => { if (p !== c) Object.assign(p, { x: -20 + i, z: p.team ? -20 : 20 }); }); Object.assign(c, { x: 5, z: 0 }); Object.assign(m.ball, { x: 5.4, y: 0.11, z: 0, vx: 0, vz: 0 }); m.owner = m.last = c; })()`);
  await pad.js(`window.hold.roll = 30`);
  check(await game.until(`window.fussball.match().input.x > 0.9 && window.fussball.match().input.sprint`), 'nach rechts kippen läuft nach rechts');
  await pad.js(`window.hold.roll = 0; window.hold.nose = -16`);
  check(await game.until(`window.fussball.match().input.z < -0.5 && Math.abs(window.fussball.match().input.x) < 0.2`), 'nach vorne neigen läuft nach oben');
  await pad.js(`window.hold.nose = 0`);
  await game.js(`window.did = { pass: 0, shot: 0, up: 0 }; (() => { const p = Object.getPrototypeOf(window.fussball.match()); for (const [k, n] of [['pressPass', 'pass'], ['pressShot', 'shot'], ['releaseShot', 'up']]) { const f = p[k]; p[k] = function (...a) { window.did[n]++; return f.apply(this, a); }; } })()`);
  const touch = (type) => pad.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 370, y: 150 }] });
  await touch('touchStart');
  await touch('touchEnd');
  check(await game.until(`window.did.pass === 1`), 'tippen passt');
  await touch('touchStart');
  check(await game.until(`window.did.shot === 1`), 'halten lädt den Schuss');
  await touch('touchEnd');
  check(await game.until(`window.did.up === 1`), 'loslassen schiesst');
  await game.shot('fussball-handy');
  await game.send('Page.navigate', { url: 'about:blank' });
}

/** Tennis for two: two phones, split picture, both can serve and swing. */
async function duo() {
  const game = await open(`${base}index.html?duo=1&nohint`, 640, 360, false);
  check(await game.until(`/^[A-Z2-9]{4}$/.test(document.getElementById('u-code')?.textContent)`, 60000), 'Tennis zu zweit öffnet einen Raum');
  const code = await game.js(`document.getElementById('u-code').textContent`);
  const pads = [];
  for (const name of ['Anna', 'Beat']) {
    const pad = await open(`${base}pad/#${code}-duo`, 360, 740, true, 0);
    await pad.until(`document.getElementById('code').value === '${code}' && !document.getElementById('nick').hidden`);
    await pad.js(RACKET);
    await pad.js(`document.getElementById('name').value = '${name}'; document.getElementById('start').click()`);
    check(await game.until(`window.tennis.duo().club.list.some((m) => m.name === '${name}')`), `${name} ist dabei`);
    await pad.until(`document.getElementById('state').textContent === 'Neutral gestellt'`);
    pads.push(pad);
  }
  await game.shot('tennis-zu-zweit');
  const tap = async (pad) => {
    await pad.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 300 }] });
    await pad.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await tap(pads[0]);
  check(await pads[0].until(`document.getElementById('big').textContent === 'Bereit!'`), 'erste Person bereit');
  await tap(pads[1]);
  check(await game.until(`window.tennis.mode() === 'duo' && window.tennis.game().names.cpu === 'Beat'`), 'beide bereit: das Match beginnt');
  check(await pads[1].until(`/Rechte/.test(document.getElementById('big').textContent)`), 'jede Person kennt ihre Bildhälfte');
  for (const [i, who] of [[0, 'player'], [1, 'cpu']]) {
    await pads[i].js(`window.hold.swing = { at: performance.now(), peak: 900 }`);
    // the ball is not there: the racket swings through the air, or the serve counts as badly timed
    check(await game.until(`window.tennis.duo().hand('${who}').count === 1`), `Schwung kommt auf der richtigen Seite an: ${who}`);
  }
  await pads[1].js(`window.hold.roll = 30`);
  check(await game.until(`window.tennis.duo().hand('cpu').ctrl.steer() > 0.9 && Math.abs(window.tennis.duo().hand('player').ctrl.steer()) < 0.1`), 'kippen bewegt nur die eigene Figur');
  await game.shot('tennis-geteilt');
  await pads[1].send('Page.navigate', { url: 'about:blank' });
  await sleep(500);
  await game.js(`window.tennis.duo().step(11)`); // software graphics: the clock of the game crawls
  check(await game.js(`window.tennis.mode() === 'menu' && window.tennis.duo().club.list.length === 1`), 'Handy weg: nach kurzer Frist ist der Platz frei');
  await game.send('Page.navigate', { url: 'about:blank' });
}

/** Ski with one phone: code, tilt, taps, lost connection, a second phone. */
async function skiPhone() {
  const ski = await open(`${base}ski/index.html?nohint&q=0.5`, 640, 360, false);
  check(await ski.until(`!!window.ski && !!document.getElementById('m-phone')`, 60000), 'Ski zeigt den Menüpunkt');
  await ski.js(`document.getElementById('m-phone').click()`);
  check(await ski.until(`/^[A-Z2-9]{4}$/.test(document.getElementById('p-code').textContent) && !!document.querySelector('#p-qr svg')`), 'QR-Code und Raum');
  const code = await ski.js(`document.getElementById('p-code').textContent`);
  await ski.shot('handy-qr');

  const stray = await open(`${base}pad/#0000`, 740, 360, true);
  await stray.until(`!document.getElementById('start').disabled && document.getElementById('code').value === '0000'`);
  await stray.js(`document.getElementById('start').click()`);
  check(await stray.until(`/gibt es nicht/.test(document.getElementById('why').textContent)`), 'falscher Code wird erklärt');

  const pad = await open(`${base}pad/#${code}`, 740, 360, true);
  await pad.until(`document.getElementById('code').value === '${code}'`);
  await pad.shot('handy-start');
  await pad.js(SENSORS);
  await pad.js(`document.getElementById('start').click()`);
  check(await pad.until(`document.getElementById('state').textContent === 'Neutral gestellt'`), 'Handy verbunden und neutral gestellt');
  check(await ski.until(`document.getElementById('phone').hidden && window.ski.input().source === 'phone' && document.getElementById('badge').textContent === 'HANDY'`), 'Bildschirm zeigt HANDY');
  await pad.shot('handy-spiel');

  const touch = (type, x) => pad.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 150 }] });
  await touch('touchStart', 370);
  await touch('touchEnd');
  check(await ski.until(`['ready', 'run'].includes(window.ski.game().mode)`), 'Tippen startet die Fahrt');
  await pad.js(`window.hold.roll = 40`);
  check(await ski.until(`window.ski.input().steer > 0.9`), 'rechts kippen lenkt rechts');
  await pad.js(`window.hold.roll = -40`);
  check(await ski.until(`window.ski.input().steer < -0.9`), 'links kippen lenkt links');
  await pad.js(`window.hold.roll = 0`);
  check(await ski.until(`Math.abs(window.ski.input().steer) < 0.05 && window.ski.input().tuck < 0.05`), 'gerade halten fährt geradeaus');
  await pad.js(`window.hold.nose = -35`);
  check(await ski.until(`window.ski.input().tuck > 0.9`), 'nach vorne neigen ist die Hocke');
  await pad.js(`window.hold.nose = 0`);
  await ski.until(`window.ski.input().tuck < 0.05`);
  await touch('touchStart', 370);
  check(await ski.until(`window.ski.input().tuck > 0.9`), 'Finger halten ist die Hocke');
  await touch('touchEnd');
  // connection lost in a turn: comes back by itself and keeps the neutral position
  await pad.js(`window.hold.roll = 40; window.sockets.at(-1).close()`);
  check((await pad.until(`window.sockets.length === 2 && document.getElementById('state').textContent === 'Verbunden'`)) && (await sleep(800), await ski.until(`window.ski.input().source === 'phone' && window.ski.input().steer > 0.9`, 3000)), 'nach einem Abbruch geht die Kurve weiter');
  await pad.js(`window.hold.roll = 25; document.getElementById('neutral').click()`);
  await sleep(600);
  check(await ski.until(`Math.abs(window.ski.input().steer) < 0.05`), 'Neutral stellen übernimmt die Haltung');

  check(await ski.until(`window.ski.input().latencyMs > 0`), 'Latenz gemessen', `${(await ski.js(`window.ski.input().latencyMs`)).toFixed(1)} ms lokal`);

  // software graphics: the countdown takes about 30 frames of a second each, it ran during the checks above
  check(await ski.until(`window.ski.game().mode === 'run' && window.ski.game().v > 0`, 45000), 'Fahrt läuft');

  const second = await open(`${base}pad/#${code}`, 740, 360, true);
  await second.until(`!document.getElementById('start').disabled && document.getElementById('code').value === '${code}'`);
  await second.js(`document.getElementById('start').click()`);
  check(await second.until(`/anderes Handy/.test(document.getElementById('why').textContent)`), 'zweites Handy wird nicht einfach übernommen');
  await second.js(`document.getElementById('start').click()`);
  check(await pad.until(`/übernommen/.test(document.getElementById('why').textContent)`), 'Übernehmen auf Wunsch');
  // no sensors on this one: touch steers
  check(await second.until(`document.body.classList.contains('playing') && document.body.classList.contains('touch') && document.getElementById('state').textContent === 'Neutral gestellt'`), 'ohne Sensor: Touch-Steuerung');
  await second.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 680, y: 150 }] });
  check(await ski.until(`window.ski.input().steer > 0.9`), 'rechts drücken lenkt rechts');
  await second.shot('handy-touch');
  await second.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await second.send('Page.navigate', { url: 'about:blank' });
  check(await ski.until(`window.ski.input().source !== 'phone' && document.getElementById('badge').textContent === 'TASTATUR'`), 'Handy weg: zurück zur Tastatur');
  await ski.send('Page.navigate', { url: 'about:blank' });
}

try {
  for (let i = 0; i < 50 && !(await fetch(`http://localhost:${PORT}/health`).then((r) => r.ok, () => false)); i++) await sleep(100);
  const parts = { ski: skiPhone, tennis, skicross, duell, tennisduell, kickduell, stand, duo, kick };
  for (const [name, part] of Object.entries(parts)) if (!opts.only || opts.only === name) await part();
  if (errors.length) check(false, 'keine JS-Fehler', [...new Set(errors)].join(' | '));
} finally {
  await browser.close();
  relay.kill();
}
console.log(failed ? `pad smoke: ${failed} Probleme` : 'pad smoke OK');
process.exitCode = failed ? 1 : 0;
