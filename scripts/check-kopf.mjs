// Prüft, dass Startseite, Motion One und Sensoren dieselbe Kopf- und Fusszeile haben: node scripts/check-kopf.mjs build/site
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

const site = process.argv[2] ?? 'build/site';
const pages = ['index.html', 'devices/motion-one/media/presentation/index.html', 'docs/sensoren.html'];
const parts = pages.map((page) => {
  const html = readFileSync(join(site, page), 'utf8');
  return ['kopf', 'fuss'].map((c) => {
    const part = html.match(new RegExp(`<(header|footer) class="wrap ${c}">[\\s\\S]*?</\\1>`))?.[0];
    if (!part) throw new Error(`${page}: ${c} fehlt`);
    // Links auf den Ort in der Webseite umrechnen, der Rest muss Zeichen für Zeichen stimmen
    return part.replace(' aria-current="page"', '').replace(/href="([^"#][^":]*)"/g, (_, h) => `href="/${posix.join(posix.dirname(page), h).replace(/^\.\/?/, '')}"`);
  }).join('\n');
});
const bad = pages.filter((_, i) => parts[i] !== parts[0]);
console.log(bad.length ? `Kopf- oder Fusszeile weicht ab: ${bad.join(', ')}` : `Kopf- und Fusszeile gleich (${pages.length} Seiten)`);
process.exitCode = bad.length ? 1 : 0;
