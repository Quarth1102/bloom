// Changes to habits and logs. Each function changes `state` in place;
// the caller saves it.
import { dateKey, localStamp } from './schedule.js';
import { DIFFICULTIES, sizeOf } from './tasks.js';

// Wall colors, assigned in rotation. Index is stored, so the palette can be retuned later.
export const PALETTE = [
  '#ff8a65', // coral
  '#3fcf9e', // mint
  '#ffcf33', // sunflower
  '#56a8ff', // sky
  '#a87bff', // violet
  '#ff6fae', // pink
  '#8bd94a', // lime
  '#ffa23d', // tangerine
  '#2fcbe0', // aqua
  '#f2bb5c', // honey
]

export const STYLES = ['house', 'tower', 'hall', 'garden'];

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

const newId = () => 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function clean(fields) {
  const days = [...new Set(fields.days)].filter((d) => d >= 0 && d <= 6).sort();
  return {
    name: fields.name.trim().slice(0, 40),
    cue: (fields.cue || '').trim().slice(0, 60),
    tiny: (fields.tiny || '').trim().slice(0, 60),
    cycle: fields.cycle === 'weekly' ? 'weekly' : 'daily',
    days,
    target: Math.min(20, Math.max(1, Math.round(fields.target) || 1)),
    difficulty: DIFFICULTIES.includes(fields.difficulty) ? fields.difficulty : 'easy',
  };
}

export function addHabit(state, fields, now = new Date()) {
  const n = state.habits.length; // archived habits keep their slot, so colors stay varied
  const habit = {
    id: newId(),
    ...clean(fields),
    color: n % PALETTE.length,
    style: STYLES[n % STYLES.length],
    createdAt: dateKey(now),
    archived: false,
  };
  state.habits.push(habit);
  return habit;
}

export function updateHabit(state, id, fields) {
  const h = state.habits.find((x) => x.id === id);
  if (h) Object.assign(h, clean(fields));
  return h;
}

export function archiveHabit(state, id) {
  const h = state.habits.find((x) => x.id === id);
  if (h) h.archived = true;
}

// Each log remembers the habit's size when it was made, so changing a habit's
// difficulty later only affects new buildings, never the ones already built.
export function addLog(state, habitId, now = new Date()) {
  const h = state.habits.find((x) => x.id === habitId);
  state.log.push({ habitId, at: localStamp(now), size: sizeOf(h?.difficulty) });
}

export function logsToday(state, habitId, now = new Date()) {
  const today = dateKey(now);
  return state.log.filter((l) => l.habitId === habitId && l.at.startsWith(today)).length;
}

// Undo is allowed for today only: removes the most recent log made today.
export function removeLastLogToday(state, habitId, now = new Date()) {
  const today = dateKey(now);
  for (let i = state.log.length - 1; i >= 0; i--) {
    const l = state.log[i];
    if (l.habitId === habitId && l.at.startsWith(today)) {
      state.log.splice(i, 1);
      return true;
    }
  }
  return false;
}

export function restoreHabit(state, id) {
  const h = state.habits.find((x) => x.id === id);
  if (h) h.archived = false;
}
