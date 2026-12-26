// Handy-Prüfung der veröffentlichten Seite (build/site, siehe scripts/site.sh): Startseite, Projekt, Motion One, Tennis und Ski in Handygrössen.
// Fehler, wenn sich Kopfzeile oder Spielanzeigen überlappen, etwas aus dem Bild ragt oder ein Menülink ins Leere zeigt.
// Aufruf (Repo-Root): node games/tennis/dev/phone-check.js [--shots ordner]
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { parseArgs } from 'node:util';
import { launchBrowser } from './cdp.js';

const { values: opts } = parseArgs({ options: { shots: { type: 'string' }, site: { type: 'string', default: 'build/site' } } });
const PREFIX = '/playground'; // wie GitHub Pages: die Seite liegt nicht im Wurzelverzeichnis
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replaceAll('\\', '/');
  const rel = path.startsWith(`${PREFIX}/`) ? path.slice(PREFIX.length + 1) : null;
  try {
    if (rel === null) throw new Error('outside');
    const file = join(opts.site, path.endsWith('/') ? `${rel}index.html` : rel);
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}${PREFIX}/`;

const SIZES = [['hoch', 360, 640], ['hoch-gross', 412, 760], ['quer', 740, 360], ['desktop', 1280, 720]];
const PAGES = [
  ['start', '', ''],
  ['motion-one', 'devices/motion-one/media/presentation/', ''],
  ['sensoren', 'sensoren/', ''],
  ['tennis', 'tennis/static/', 'window.tennis'],
  ['ski', 'tennis/static/ski/?at=1500', 'window.ski'],
  ['skicross', 'tennis/static/skicross/', 'window.skicross'],
  ['fussball', 'tennis/static/fussball/', 'window.fussball'],
];
// Läuft in der Seite: sichtbare Kästen der obersten Ebene paarweise vergleichen.
const CHECK = `(() => {
  const vis = (e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity > .05 && r.width > 1 && r.height > 1 && (e.textContent.trim() || e.matches('button') || e.querySelector('img,canvas')); };
  const sel = ['#thingy-header .brand', '#thingy-header nav', '#thingy-header .st .pill', '#thingy-header .tomenu', '#thingy-header .full', '#thingy-header .score', '#thingy-header .badge', '.swing', '.hint', '.msg', '.infobox', '.keys', '#fps', '#radar', '#t-pass', '#t-shot'];
  // Spielanzeigen gibt es nur in Tennis und Ski; Seiten zum Scrollen dürfen bloss seitlich nicht herausragen
  const box = !document.querySelector('#thingy-header') ? [] : sel.flatMap((s) => [...document.querySelectorAll(s)].filter(vis).map((e) => ({ s, r: e.getBoundingClientRect() })));
  const bad = [];
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  box.forEach((a, i) => { box.slice(i + 1).forEach((b) => { if (hit(a.r, b.r)) bad.push(a.s + ' × ' + b.s); });
    if (a.r.left < -1 || a.r.top < -1 || a.r.right > innerWidth + 1 || a.r.bottom > innerHeight + 1) bad.push(a.s + ' ragt aus dem Bild'); });
  [...document.querySelectorAll('header nav a')].filter(vis).forEach((e) => { if (e.getBoundingClientRect().right > innerWidth + 1) bad.push('Menüpunkt ' + e.textContent + ' abgeschnitten'); });
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('Seite breiter als das Handy');
  // die Spielfigur steht unten in der Mitte: dort darf keine Anzeige liegen
  const c = { left: innerWidth * .35, right: innerWidth * .65, top: innerHeight * .55, bottom: innerHeight * .88 };
  box.filter((b) => b.s === '.swing' && hit(b.r, c)).forEach(() => bad.push('.swing verdeckt die Spielfigur'));
  return { bad, links: [...document.querySelectorAll('#thingy-header a')].map((a) => a.href), on: document.querySelector('#thingy-header nav .on')?.textContent ?? null };
})()`;

const browser = await launchBrowser({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let failed = 0;
try {
  await Promise.all(PAGES.map(async ([name, url, ready]) => {
    const page = await browser.newPage();
    await page.send('Runtime.enable');
    const evalJs = async (expression) => (await page.send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
    await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    let first = true;
    for (const [size, width, height] of SIZES) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
      if (first) {
        await page.send('Page.navigate', { url: base + url });
        for (let i = 0; i < 200 && !(await evalJs(`document.readyState === 'complete' && !!(${ready || 'true'})`).catch(() => false)); i++) await sleep(200);
        // Menü vor dem Start: nur die Kopfzeile, die Spielanzeigen liegen dort unter dem Menü
        if (ready) for (const [s, w, h] of [...SIZES.slice(1), SIZES[0]]) {
          await page.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: true });
          await sleep(300);
          const menu = (await evalJs(CHECK)).bad.filter((b) => b.includes('#thingy-header') && !/ × [.#](?!thingy)/.test(b));
          if (menu.length) console.log(`FAIL ${name} Menü ${s}: ${menu.join('; ')}`);
          failed += menu.length;
        }
        if (ready) await evalJs(`document.querySelector('#m-start').click(); document.querySelector('.swing').classList.remove('empty'); document.querySelector('#h-info-box')?.style.setProperty('opacity', '1', 'important')`);
        await sleep(3000);
        first = false;
      } else await sleep(1200);
      const { bad, links, on } = await evalJs(CHECK);
      if (size === 'hoch') {
        for (const l of new Set(links)) if (!(await fetch(l)).ok) bad.push(`toter Menülink ${l.replace(base, '/')}`);
        if (ready && !on?.toLowerCase().includes(name)) bad.push(`falscher Menüpunkt aktiv: ${on}`);
      }
      console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name} ${size} ${width}×${height}${bad.length ? `: ${bad.join('; ')}` : ''}`);
      failed += bad.length;
      if (opts.shots) {
        await mkdir(opts.shots, { recursive: true });
        const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
        await writeFile(join(opts.shots, `${name}-${size}.png`), Buffer.from(data, 'base64'));
      }
    }
  }));
} finally {
  await browser.close();
  srv.close();
}
console.log(failed ? `phone check: ${failed} Probleme` : 'phone check OK');
process.exitCode = failed ? 1 : 0;
