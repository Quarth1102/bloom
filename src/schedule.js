// Schedule rules: cycles, progress, streaks and misses.
// All dates are local. Days of the week: 0 = Sunday … 6 = Saturday.
// Weeks run Sunday–Saturday.

const MAX_STEPS = 4000; // safety cap when walking back through history

export function dateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseKey(key) {
  const [y, m, d] = key.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function localStamp(d) {
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dateKey(d)}T${h}:${min}`;
}

export function addDays(d, n) {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  r.setDate(r.getDate() + n);
  return r;
}

export function weekStart(d) {
  return addDays(d, -d.getDay());
}

const isWeekly = (habit) => habit.cycle === 'weekly';

export function cycleStart(habit, d) {
  return isWeekly(habit) ? weekStart(d) : addDays(d, 0);
}

// No days picked = an "anytime" habit: every day counts, none is ever missed.
export function isAnytime(habit) {
  return !habit.days || habit.days.length === 0;
}

export function isActiveDay(habit, d) {
  return isAnytime(habit) || habit.days.includes(d.getDay());
}

// A log only counts on one of the habit's active days.
function countingLogs(habit, logs) {
  return logs.filter((l) => l.habitId === habit.id && isActiveDay(habit, parseKey(l.at)));
}

// Map of cycle key -> number of counting logs in that cycle.
export function cycleCounts(habit, logs) {
  const counts = new Map();
  for (const l of countingLogs(habit, logs)) {
    const key = dateKey(cycleStart(habit, parseKey(l.at)));
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

export function progress(habit, logs, today) {
  const count = cycleCounts(habit, logs).get(dateKey(cycleStart(habit, today))) || 0;
  return { count, target: habit.target, done: count >= habit.target };
}

// A daily cycle only exists on an active day. A weekly cycle always exists.
function isRealCycle(habit, start) {
  return isWeekly(habit) || isActiveDay(habit, start);
}

function* cyclesBackFrom(habit, start, stopBefore) {
  const step = isWeekly(habit) ? -7 : -1;
  let c = start;
  for (let i = 0; i < MAX_STEPS && c >= stopBefore; i++, c = addDays(c, step)) {
    if (isRealCycle(habit, c)) yield c;
  }
}

// Completed cycles in a row. The current cycle adds to the streak once it is
// done, but never breaks it while it is still open.
export function streak(habit, logs, today) {
  const counts = cycleCounts(habit, logs);
  const current = cycleStart(habit, today);
  const first = cycleStart(habit, parseKey(habit.createdAt));
  let s = 0;
  for (const c of cyclesBackFrom(habit, current, first)) {
    const done = (counts.get(dateKey(c)) || 0) >= habit.target;
    if (+c === +current) {
      if (done) s++;
      continue;
    }
    if (!done) break;
    s++;
  }
  return s;
}

// Ended cycles missed in a row ("never miss twice" looks for 2+).
// The cycle the habit was created in is always forgiven.
export function missedInRow(habit, logs, today) {
  if (isAnytime(habit)) return 0;
  const counts = cycleCounts(habit, logs);
  const step = isWeekly(habit) ? -7 : -1;
  const previous = addDays(cycleStart(habit, today), step);
  const first = cycleStart(habit, parseKey(habit.createdAt));
  let m = 0;
  for (const c of cyclesBackFrom(habit, previous, addDays(first, 1))) {
    if ((counts.get(dateKey(c)) || 0) >= habit.target) break;
    m++;
  }
  return m;
}

// Total completed cycles across all habits (each one becomes a building).
export function completedCycles(habits, logs) {
  let total = 0;
  for (const h of habits) {
    for (const n of cycleCounts(h, logs).values()) if (n >= h.target) total++;
  }
  return total;
}
