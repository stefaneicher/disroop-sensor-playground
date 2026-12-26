import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAYS, HOME, newSeason, next, played, restore, table } from '../src/core/league.ts';
import { CLUBS } from '../src/core/teams.ts';

test('sechs Spieltage, jeder zweimal gegen jeden', () => {
  assert.equal(DAYS.length, 6);
  const pairs = DAYS.flat().map((p) => p.join('-'));
  assert.equal(new Set(pairs).size, 12);
  for (const day of DAYS) assert.equal(new Set(day.flat()).size, 4);
  assert.deepEqual(CLUBS.map((c) => c.squad.length), [7, 7, 7, 7]);
});

test('Saison mit Siegen führt in den Final', () => {
  let s = newSeason(5);
  for (let i = 0; i < 6; i++) {
    assert.equal(next(s).kind, 'day');
    s = played(s, 3, 1);
  }
  const t = table(s);
  assert.equal(t[0]!.id, HOME);
  assert.deepEqual([t[0]!.points, t[0]!.goals, t[0]!.against], [18, 18, 6]);
  assert.ok(t.every((r) => r.played === 6));
  assert.equal(next(s).kind, 'final');
  s = played(s, 2, 1);
  assert.equal(next(s).kind, 'done');
  assert.deepEqual(restore(JSON.parse(JSON.stringify(s))), s);
});

test('wer immer verliert, ist draussen; kaputte Spielstände werden verworfen', () => {
  let s = newSeason(5);
  for (let i = 0; i < 6; i++) s = played(s, 0, 4);
  assert.equal(next(s).kind, 'out');
  assert.equal(restore({ seed: 1, results: [[['x']]], final: null }), null);
  assert.equal(restore('nein'), null);
});
