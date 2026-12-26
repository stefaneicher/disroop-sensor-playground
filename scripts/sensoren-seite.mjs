// Dashboard für die Webseite: node scripts/sensoren-seite.mjs build/site/sensoren   (Aufruf durch scripts/site.sh)
// Kopiert das gebaute Dashboard der Bridge und hängt den Simulator davor, siehe web/dev/site-demo.js.
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2];
const bridge = 'hardware/thingy-bridge';
cpSync(`${bridge}/web/static`, out, { recursive: true });
cpSync(`${bridge}/web/dev/sim.js`, join(out, 'sim.js'));
cpSync(`${bridge}/web/dev/site-demo.js`, join(out, 'site-demo.js'));
writeFileSync(join(out, 'chorus.js'), `export default ${readFileSync(`${bridge}/shared/chorus.json`, 'utf8')};\n`);

const file = join(out, 'index.html');
let html = readFileSync(file, 'utf8');
const swap = (from, to) => {
  if (html.split(from).length !== 2) throw new Error(`index.html: genau einmal erwartet: ${from}`);
  html = html.replace(from, () => to);
};
swap('<script type="module" src="js/app.js">', '<script type="module" src="site-demo.js"></script>\n  <script type="module" src="js/app.js">');
swap('<a href="/" class="on" aria-current="page">', '<a href="../" target="_top">Start</a><a href="./" class="on" aria-current="page">');
for (const icon of ['📈 ', '🎾 ', '⛷ ']) swap(icon, ''); // sonst ist die Leiste auf dem Handy zu breit
swap('href="/tennis/"', 'href="../tennis/static/"');
swap('href="/ski/"', 'href="../tennis/static/ski/"');
swap('Simulator-Modus: Werte sind simuliert.', 'Vorführung: Alle Werte sind simuliert. Echte Messwerte zeigt das <a href="https://github.com/stefaneicher/disroop-sensor-playground/releases" style="color:inherit">Windows-Programm</a> mit einem Thingy:52.');
writeFileSync(file, html);
