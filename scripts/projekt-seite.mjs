// Setzt die Anforderungen aus docs/MISSION.md in console/projekt.html ein: node scripts/projekt-seite.mjs <zieldatei>
import { readFileSync, writeFileSync } from 'node:fs';

const table = /<!-- anforderungen -->\s*([\s\S]*?)\s*<!-- \/anforderungen -->/.exec(readFileSync('docs/MISSION.md', 'utf8'))?.[1];
const page = readFileSync('console/projekt.html', 'utf8');
if (!table || !page.includes('<!-- ANFORDERUNGEN -->')) throw new Error('Marke für die Anforderungen fehlt');
const html = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/`([^`]+)`/g, '<code>$1</code>');
const [head, , ...rows] = table.split('\n').map((l) => l.split('|').slice(1, -1).map((c) => html(c.trim())));
const cells = (row, tag) => row.map((c) => (tag === 'td' && ['erfüllt', 'teilweise', 'offen'].includes(c) ? `<td class="s-${c}">${c}</td>` : `<${tag}>${c}</${tag}>`)).join('');
writeFileSync(process.argv[2], page.replace('<!-- ANFORDERUNGEN -->', () => `<table><thead><tr>${cells(head, 'th')}</tr></thead><tbody>${rows.map((r) => `<tr>${cells(r, 'td')}</tr>`).join('')}</tbody></table>`));
