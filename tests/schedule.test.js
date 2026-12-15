import { test } from 'node:test';
import assert from 'node:assert/strict';
import { progress, streak, missedInRow, completedCycles } from '../src/schedule.js';
import { addHabit, addLog, removeLastLogToday } from '../src/habits.js';

// 2026-12-13 is a Sunday.
const day = (d, h = 9) => new Date(2026, 11, d, h);
const log = (habitId, d) => ({ habitId, at: `2026-12-${String(d).padStart(2, '0')}T09:00` });

const daily = (extra = {}) => ({
  id: 'd', cycle: 'daily', days: [0, 1, 2, 3, 4, 5, 6], target: 1, createdAt: '2026-12-01', ...extra,
});
const weekly = (extra = {}) => ({
  id: 'w', cycle: 'weekly', days: [0, 1, 2, 3, 4, 5, 6], target: 3, createdAt: '2026-11-01', ...extra,
});

test('daily progress and done', () => {
  const h = daily();
  assert.deepEqual(progress(h, [], day(14)), { count: 0, target: 1, done: false });
  assert.equal(progress(h, [log('d', 14)], day(14)).done, true);
});

test('repeat target needs N logs in the cycle', () => {
  const h = daily({ target: 3 });
  const logs = [log('d', 14), log('d', 14)];
  assert.deepEqual(progress(h, logs, day(14)), { count: 2, target: 3, done: false });
  assert.equal(progress(h, [...logs, log('d', 14)], day(14)).done, true);
});

test('daily streak counts back and skips off days', () => {
  // Weekdays only (Mon–Fri). Fri 11, Mon 14 done; weekend 12–13 is off.
  const h = daily({ days: [1, 2, 3, 4, 5] });
  const logs = [log('d', 10), log('d', 11), log('d', 14)];
  assert.equal(streak(h, logs, day(14)), 3);
  // Today not done yet does not break the streak.
  assert.equal(streak(h, logs.slice(0, 2), day(14)), 2);
});

test('logs on off days do not count', () => {
  const h = daily({ days: [1, 2, 3, 4, 5] });
  assert.equal(progress(h, [log('d', 13)], day(13)).count, 0);
});

test('missed in a row ignores off days and the open cycle', () => {
  const h = daily({ days: [1, 2, 3, 4, 5] });
  // Done Wed 9; missed Thu 10, Fri 11; weekend off; today Mon 14 is open.
  assert.equal(missedInRow(h, [log('d', 9)], day(14)), 2);
  assert.equal(missedInRow(h, [log('d', 11)], day(14)), 0);
});

test('creation cycle is forgiven', () => {
  const h = daily({ createdAt: '2026-12-13' });
  assert.equal(missedInRow(h, [], day(14)), 0);
  assert.equal(missedInRow(h, [], day(15)), 1);
});

test('weekly habit: 3 per week, Sunday start', () => {
  const h = weekly();
  // Week of Dec 6–12: 3 logs (done). Week of Dec 13–19: 1 so far.
  const logs = [log('w', 6), log('w', 8), log('w', 12), log('w', 13)];
  assert.deepEqual(progress(h, logs, day(14)), { count: 1, target: 3, done: false });
  assert.equal(streak(h, logs, day(14)), 1);
  assert.equal(missedInRow(h, logs, day(14)), 0);
  assert.equal(missedInRow(h, [], day(14)), 5); // Nov 8 … Dec 6 (Nov 1 week forgiven)
});

test('completed cycles become buildings', () => {
  const logs = [log('d', 10), log('d', 11), log('w', 6), log('w', 8), log('w', 12)];
  assert.equal(completedCycles([daily(), weekly()], logs), 3);
});

test('add habit, log, undo today only', () => {
  const state = { version: 1, habits: [], log: [] };
  const h = addHabit(state, { name: ' Read ', cycle: 'daily', days: [], target: 0 }, day(14));
  assert.equal(h.name, 'Read');
  assert.deepEqual(h.days, []); // no days picked = anytime
  assert.equal(h.target, 1);
  state.log.push(log(h.id, 13));
  addLog(state, h.id, day(14));
  assert.equal(removeLastLogToday(state, h.id, day(14)), true);
  assert.equal(removeLastLogToday(state, h.id, day(14)), false); // yesterday's log stays
  assert.equal(state.log.length, 1);
});

test('anytime habits (no days picked) count every day and are never missed', () => {
  const h = daily({ days: [] });
  assert.equal(missedInRow(h, [], day(14)), 0);
  assert.equal(progress(h, [log('d', 13)], day(13)).done, true); // a Sunday counts too
  assert.equal(streak(h, [log('d', 12), log('d', 13)], day(13)), 2);
  assert.equal(missedInRow(daily({ days: [], cycle: 'weekly' }), [], day(14)), 0);
  const s = { habits: [], log: [] };
  const made = addHabit(s, { name: 'Read', days: [], cycle: 'daily', target: 1 });
  assert.deepEqual(made.days, []);
});
