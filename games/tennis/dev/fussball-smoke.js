// Headless Chromium check of Flutlicht-Kick (games/tennis/dist/fussball): stadium renders, match and replay run, season and end panel work, no JS errors.
// Usage (repo root): node games/tennis/dev/fussball-smoke.js [--shots docs/img]  (writes fussball.png)
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { launchBrowser } from './cdp.js';

const { values: opts } = parseArgs({ options: { shots: { type: 'string' } } });
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const srv = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(dist, path.endsWith('/') ? `${path}index.html` : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/fussball/`;

const fail = (m) => {
  console.error(`FAIL ${m}`);
  process.exitCode = 1;
};

const browser = await launchBrowser({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
try {
  const page = await browser.newPage();
  await page.send('Runtime.enable');
  page.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails.exception?.description ?? e.exceptionDetails.text));
  page.on('Runtime.consoleAPICalled', (e) => { if (e.type === 'error') errors.push(`console.error: ${e.args.map((a) => a.value ?? a.description).join(' ')}`); });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await page.send('Page.navigate', { url: `${base}?preserve` });
  const js = async (expression) => {
    const { result, exceptionDetails } = await page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const until = async (expression, ms = 60000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await js(expression).catch(() => false)) return true;
    return false;
  };
  if (!(await until('!!window.fussball && window.fussball.stats().calls > 50'))) fail('nothing drawn');
  // season: table with four clubs, first match day
  await js("document.getElementById('m-season').click()");
  if ((await js("document.querySelectorAll('#s-table tr').length")) !== 4) fail('season table');
  await js("document.getElementById('s-play').click()");
  if ((await js('window.fussball.mode()')) !== 'play') fail('match does not start');
  const t0 = await js('window.fussball.match().clock');
  await sleep(1500);
  if ((await js('window.fussball.match().clock')) <= t0) fail('game clock does not run');
  const st = await js('window.fussball.stats()');
  console.log('fussball', JSON.stringify(st));
  if (st.triangles > 1_100_000) fail(`${st.triangles} triangles per frame`);
  if (st.calls > 600) fail(`${st.calls} draw calls per frame`);
  if (opts.shots) {
    await js("window.fussball.skip(9); document.getElementById('banner').style.display = 'none'");
    await sleep(1500);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    await mkdir(opts.shots, { recursive: true });
    await writeFile(join(opts.shots, 'fussball.png'), Buffer.from(data, 'base64'));
  }
  // a goal, its replay, and on with the kick-off
  await js("(() => { const m = window.fussball.match(); m.restart = null; m.owner = null; Object.assign(m.keeper(1), { x: 0, z: 10 }); m.last = m.shooter = m.teams[0][6]; Object.assign(m.ball, { x: 32, y: 0.8, z: 0, vx: 22, vy: 0, vz: 0 }); window.fussball.skip(0.3); })()");
  if ((await js('window.fussball.match().score.join()')) !== '1,0') fail('goal does not count');
  await js('window.fussball.skip(4.2)');
  if (!(await js('!!window.fussball.replay()'))) fail('no replay');
  await sleep(600);
  await js('window.fussball.skip(9)');
  if (await js("!!window.fussball.replay() || window.fussball.match().phase !== 'play'")) fail('match does not go on after the replay');
  // to the end: result goes into the table
  await js("(() => { for (let i = 0; i < 80 && window.fussball.match().phase !== 'end'; i++) window.fussball.skip(8); })()");
  if (!(await until("window.fussball.mode() === 'end'", 20000))) fail('no end panel');
  await js("document.getElementById('e-again').click()");
  if (!/Spieltag 2/.test(await js("document.getElementById('s-next').textContent"))) fail('result not in the season');
  if (errors.length) fail(`JS errors:\n  ${[...new Set(errors)].join('\n  ')}`);
} finally {
  await browser.close();
  srv.close();
}
if (!process.exitCode) console.log('fussball smoke OK');
