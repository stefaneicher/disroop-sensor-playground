// Findet tote Links. Dokumente: node scripts/check-links.mjs   Fertige Webseite: node scripts/check-links.mjs build/site
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';

const site = process.argv[2];
// historische Nachweise, werden nicht nachgeführt
const SKIP = /\/releases\/|\/logs\/|\/adr\/.*\.html$|^docs\/archiv\/(?!README)|DATEI_AUDIT/;
const files = site
  ? readdirSync(site, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.html') && !/^games\/|DATEI_AUDIT/.test(f))
  : execFileSync('git', ['-c', 'safe.directory=*', 'ls-files', '-z', '*.md'], { encoding: 'utf8' }).split('\0').filter((f) => f && !SKIP.test(f) && existsSync(f));
const base = site ?? '.';
const slug = (h) => h.trim().toLowerCase().replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
let bad = 0;
for (const f of files) {
  let text = readFileSync(join(base, f), 'utf8');
  if (!site) text = text.replace(/```[\s\S]*?```/g, '');
  const refs = [...text.matchAll(/(?:src|href)="([^"$+]+)"/g), ...(site ? [] : text.matchAll(/\]\(<?([^)>\s]+)>?(?:\s"[^"]*")?\)/g))].map((m) => m[1]);
  for (const ref of new Set(refs)) {
    if (/^([a-z]+:|#|\/)/.test(ref)) continue;
    const [path, anchor] = ref.split('#');
    const target = join(base, posix.join(posix.dirname(f), decodeURI(path.split('?')[0])));
    const ok = existsSync(target) && (!site || !statSync(target).isDirectory() || existsSync(join(target, 'index.html')));
    const heading = !anchor || !target.endsWith('.md') || !ok
      || [...readFileSync(target, 'utf8').matchAll(/^#+\s+(.*)$/gm)].some((m) => slug(m[1]) === decodeURIComponent(anchor));
    if (ok && heading) continue;
    console.log(`${f}: ${ref} ${ok ? '(Abschnitt fehlt)' : 'fehlt'}`);
    bad++;
  }
}
console.log(bad ? `${bad} tote Links` : `Links OK (${files.length} Dateien)`);
process.exitCode = bad ? 1 : 0;
