/** Small QR code generator for links: byte mode, error correction M, versions 1-6 (up to 106 characters). */

/** Per version: data codewords, error correction codewords per block, blocks. */
const VERSIONS = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [64, 18, 2], [86, 24, 2], [108, 16, 4]] as const;

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = x & 128 ? (x << 1) ^ 0x11d : x << 1;
}

/** Reed-Solomon error correction codewords over GF(256). */
export function errorCorrection(data: readonly number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next = [...gen, 0];
    gen.forEach((g, k) => { if (g) next[k + 1]! ^= EXP[LOG[g]! + i]!; });
    gen = next;
  }
  const rest = [...data, ...new Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const f = rest[i]!;
    if (f) gen.forEach((g, k) => { rest[i + k]! ^= EXP[LOG[g]! + LOG[f]!]!; });
  }
  return rest.slice(data.length);
}

export const MASKS: readonly ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** 15 format bits for error correction level M. */
export function formatBits(mask: number): number {
  let v = mask << 10; // level M = 00
  for (let i = 14; i >= 10; i--) if (v & (1 << i)) v ^= 0x537 << (i - 10);
  return ((mask << 10) | v) ^ 0x5412;
}

/** Lower is easier to scan (rules of the standard). */
function penalty(m: readonly boolean[][]): number {
  const n = m.length;
  let p = 0;
  let dark = 0;
  for (let a = 0; a < n; a++) {
    for (const line of [m[a]!, m.map((row) => row[a]!)]) {
      let run = 1;
      for (let i = 1; i <= n; i++) {
        if (i < n && line[i] === line[i - 1]) run++;
        else {
          if (run >= 5) p += run - 2;
          run = 1;
        }
      }
      const s = line.map((d) => (d ? '1' : '0')).join('');
      for (let i = 0; i + 11 <= n; i++) if (['10111010000', '00001011101'].includes(s.slice(i, i + 11))) p += 40;
    }
    for (let b = 0; b < n; b++) {
      if (m[a]![b]) dark++;
      if (a && b && m[a]![b] === m[a - 1]![b] && m[a]![b] === m[a]![b - 1] && m[a]![b] === m[a - 1]![b - 1]) p += 3;
    }
  }
  return p + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

/** The code as rows of modules, true = dark (without the quiet zone). */
export function qr(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const v = VERSIONS.findIndex(([d]) => bytes.length + 2 <= d); // 4 bits mode + 8 bits length + 4 bits end
  if (v < 0) throw new Error('text too long for a QR code');
  const [total, ecLen, blocks] = VERSIONS[v]!;
  // 0100 llllllll dddddddd ... 0000, then padding
  const nibbles = [4, bytes.length >> 4, bytes.length & 15, ...bytes.flatMap((b) => [b >> 4, b & 15]), 0];
  const data: number[] = [];
  for (let i = 0; i < nibbles.length; i += 2) data.push((nibbles[i]! << 4) | nibbles[i + 1]!);
  for (let i = 0; data.length < total; i++) data.push(i % 2 ? 0x11 : 0xec);
  const size = total / blocks;
  const parts = Array.from({ length: blocks }, (_, i) => data.slice(i * size, (i + 1) * size));
  const ec = parts.map((d) => errorCorrection(d, ecLen));
  const words: number[] = [];
  for (let i = 0; i < size; i++) for (const d of parts) words.push(d[i]!);
  for (let i = 0; i < ecLen; i++) for (const e of ec) words.push(e[i]!);

  const n = 21 + 4 * v;
  const fixed = Array.from({ length: n }, () => new Array<boolean | null>(n).fill(null));
  const finder = (r0: number, c0: number): void => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      if (r0 + r < 0 || r0 + r >= n || c0 + c < 0 || c0 + c >= n) continue;
      const d = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      fixed[r0 + r]![c0 + c] = d <= 1 || d === 3;
    }
  };
  for (let i = 8; i < n - 8; i++) fixed[6]![i] = fixed[i]![6] = i % 2 === 0;
  finder(0, 0);
  finder(0, n - 7);
  finder(n - 7, 0);
  if (v > 0) for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) fixed[n - 7 + r]![n - 7 + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1;
  const format = (m: (boolean | null)[][], mask: number): void => {
    const f = formatBits(mask);
    for (let i = 0; i < 15; i++) {
      const bit = ((f >> i) & 1) === 1; // bit 0 = least significant
      m[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i]![8] = bit;
      m[8]![i < 8 ? n - 1 - i : i === 8 ? 7 : 14 - i] = bit;
    }
    m[n - 8]![8] = true;
  };
  format(fixed, 0); // reserves the places

  const cells: [number, number][] = [];
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right = 5; // timing column
    for (let i = 0; i < n; i++) for (const c of [right, right - 1]) {
      const r = up ? n - 1 - i : i;
      if (fixed[r]![c] === null) cells.push([r, c]);
    }
  }
  let best: boolean[][] = [];
  let least = Infinity;
  MASKS.forEach((mask, k) => {
    const m = fixed.map((row) => [...row]);
    cells.forEach(([r, c], i) => { m[r]![c] = (((words[i >> 3] ?? 0) >> (7 - (i & 7))) & 1) === 1 !== mask(r, c); });
    format(m, k);
    const p = penalty(m as boolean[][]);
    if (p < least) {
      least = p;
      best = m as boolean[][];
    }
  });
  return best;
}

/** SVG with the quiet zone of 4 modules, dark on white. */
export function qrSvg(text: string): string {
  const m = qr(text);
  const n = m.length + 8;
  const d = m.flatMap((row, r) => row.map((on, c) => (on ? `M${c + 4} ${r + 4}h1v1h-1z` : ''))).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR-Code"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path d="${d}"/></svg>`;
}
