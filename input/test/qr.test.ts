import { test } from 'node:test';
import assert from 'node:assert/strict';
import { errorCorrection, formatBits, MASKS, qr } from '../qr.ts';

test('error correction and format bits match the published values', () => {
  // "HELLO WORLD" as 1-M, the usual worked example
  assert.deepEqual(errorCorrection([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(formatBits), [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0]);
});

/** Reads a code the way a scanner does, from the picture alone. */
function scan(m: boolean[][]): string {
  const n = m.length;
  const v = (n - 17) / 4;
  let f1 = 0;
  let f2 = 0;
  // first copy, most significant bit first: row 8 from the left, then column 8 upwards
  const a = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  // second copy: column 8 from the bottom upwards, then row 8 to the right edge
  const b = [...[1, 2, 3, 4, 5, 6, 7].map((i) => [n - i, 8]), ...[8, 7, 6, 5, 4, 3, 2, 1].map((i) => [8, n - i])];
  for (const [r, c] of a) f1 = (f1 << 1) | Number(m[r!]![c!]);
  for (const [r, c] of b) f2 = (f2 << 1) | Number(m[r!]![c!]);
  assert.equal(f1, f2, 'both format copies agree');
  const k = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0].indexOf(f1);
  assert.ok(k >= 0, 'format is level M');
  assert.ok(m[n - 8]![8], 'dark module');
  const reserved = (r: number, c: number): boolean => r === 6 || c === 6 || (r < 9 && (c < 9 || c >= n - 8)) || (r >= n - 8 && c < 9)
    || (v > 1 && Math.abs(r - (n - 7)) <= 2 && Math.abs(c - (n - 7)) <= 2);
  const bits: number[] = [];
  let up = true;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let i = 0; i < n; i++) for (const c of [right, right - 1]) {
      const r = up ? n - 1 - i : i;
      if (!reserved(r, c)) bits.push(Number(m[r]![c]) ^ Number(MASKS[k]!(r, c)));
    }
    up = !up;
  }
  const words: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  assert.equal(words.length, [26, 44, 70, 100, 134, 172][v - 1], 'codewords of this version');
  const [size, ec, blocks] = [[16, 10, 1], [28, 16, 1], [44, 26, 1], [32, 18, 2], [43, 24, 2], [27, 16, 4]][v - 1] as [number, number, number];
  const data: number[] = [];
  for (let i = 0; i < blocks; i++) {
    const d = Array.from({ length: size }, (_, j) => words[i + j * blocks]!);
    const e = Array.from({ length: ec }, (_, j) => words[size * blocks + i + j * blocks]!);
    assert.deepEqual(errorCorrection(d, ec), e, `block ${i}`);
    data.push(...d);
  }
  assert.equal(data[0]! >> 4, 4, 'byte mode');
  const len = ((data[0]! & 15) << 4) | (data[1]! >> 4);
  return new TextDecoder().decode(new Uint8Array(Array.from({ length: len }, (_, i) => ((data[i + 1]! & 15) << 4) | (data[i + 2]! >> 4))));
}

test('codes of every size can be read back', () => {
  for (const length of [1, 14, 15, 26, 27, 42, 43, 62, 63, 84, 85, 106]) {
    const text = 'https://stefaneicher.github.io/disroop-sensor-playground/tennis/static/pad/#K7Q2'.repeat(2).slice(0, length);
    assert.equal(scan(qr(text)), text);
  }
  assert.throws(() => qr('x'.repeat(107)));
});
