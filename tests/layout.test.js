import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTown, isStreet, MAX_FLOORS } from '../src/town/layout.js';

const habit = (extra = {}) => ({
  id: 'a', name: 'A', cycle: 'daily', days: [0, 1, 2, 3, 4, 5, 6], target: 1,
  color: 0, style: 'house', createdAt: '2026-01-01', archived: false, ...extra,
});
// Consecutive daily logs starting 2026-01-01.
const days = (id, n, start = 0) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(2026, 0, 1 + start + i);
    const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { habitId: id, at: `${s}T09:00` };
  });

test('empty town is a bare plot with no paths', () => {
  const t = buildTown({ habits: [], log: [] });
  assert.equal(t.buildings.length, 0);
  assert.equal(t.paths.length, 0);
  assert.equal(t.plot, 3);
});

test('plot grows in whole blocks and always contains the town', () => {
  const t = buildTown({ habits: [habit()], log: days('a', 200) });
  assert.equal(t.plot % 3, 0);
  for (const b of t.buildings) assert.ok(Math.abs(b.x) < t.plot && Math.abs(b.y) < t.plot);
});

test('village stays cottages; a city grows high-rises at its center', () => {
  const small = buildTown({ habits: [habit()], log: days('a', 20) });
  assert.ok(small.buildings.every((b) => b.era === 0));
  const habits = ['a', 'b', 'c'].map((id, i) => habit({ id, color: i }));
  const big = buildTown({ habits, log: ['a', 'b', 'c'].flatMap((id) => days(id, 150)) });
  assert.ok(big.completions >= 400);
  const eras = big.buildings.map((b) => b.era);
  assert.ok(eras.includes(2) && eras.includes(1) && eras.includes(0));
  const inner = big.buildings.filter((b) => b.era === 2).map((b) => Math.hypot(b.x, b.y));
  const outer = big.buildings.filter((b) => b.era === 0).map((b) => Math.hypot(b.x, b.y));
  assert.ok(Math.max(...inner) < Math.min(...outer));
});

test('first 6 days build 6 houses, day 7 adds a floor', () => {
  const t6 = buildTown({ habits: [habit()], log: days('a', 6) });
  assert.equal(t6.buildings.length, 6);
  const t7 = buildTown({ habits: [habit()], log: days('a', 7) });
  assert.equal(t7.buildings.length, 6);
  assert.equal(t7.buildings[5].floors, 2);
  assert.equal(t7.completions, 7);
});

test('long streak caps floors, then starts new buildings and adds roof features', () => {
  const t = buildTown({ habits: [habit()], log: days('a', 60) });
  assert.ok(t.buildings.every((b) => b.floors <= MAX_FLOORS));
  assert.ok(t.buildings.some((b) => b.feature));
  assert.equal(t.completions, 60);
});

test('a broken streak goes back to new buildings', () => {
  const log = [...days('a', 8), ...days('a', 3, 10)]; // gap on days 9–10
  const t = buildTown({ habits: [habit()], log });
  assert.equal(t.buildings.length, 6 + 3);
});

test('partial logs add details, the completing log adds a building', () => {
  const h = habit({ target: 3 });
  const log = [{ habitId: 'a', at: '2026-01-01T08:00' }, { habitId: 'a', at: '2026-01-01T09:00' }, { habitId: 'a', at: '2026-01-01T10:00' }];
  const t = buildTown({ habits: [h], log });
  assert.equal(t.buildings.length, 1);
  assert.equal(t.details.length, 2);
});

test('buildings never sit on streets or overlap', () => {
  const habits = [habit(), habit({ id: 'b', color: 1, style: 'tower' })];
  const t = buildTown({ habits, log: [...days('a', 40), ...days('b', 25)] });
  const cells = new Set();
  for (const b of t.buildings) {
    assert.ok(!isStreet(b.x, b.y));
    const k = `${b.x},${b.y}`;
    assert.ok(!cells.has(k));
    cells.add(k);
  }
  for (const d of t.details) assert.ok(isStreet(d.x, d.y));
});

test('same history gives the same town', () => {
  const s = { habits: [habit()], log: days('a', 20) };
  assert.deepEqual(buildTown(s), buildTown(s));
});

test('archived habits keep their buildings', () => {
  const t = buildTown({ habits: [habit({ archived: true })], log: days('a', 3) });
  assert.equal(t.buildings.length, 3);
});
