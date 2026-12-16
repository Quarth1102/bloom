// All Bloom data lives under one localStorage key.
// Only habits, logs, goals and to-dos are stored; the town is always redrawn from them.
export const STORAGE_KEY = 'bloom.v1';
const DIFFS = ['easy', 'medium', 'hard'];

const emptyState = () => ({ version: 1, habits: [], log: [], goals: [], todos: [] });

export function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const data = JSON.parse(raw);
    if (data?.version !== 1) return emptyState();
    return { ...emptyState(), ...data };
  } catch {
    return emptyState();
  }
}

export function save(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

// Check and clean an imported backup. Throws if it isn't a Bloom backup.
export function validate(data) {
  if (!data || data.version !== 1 || !Array.isArray(data.habits) || !Array.isArray(data.log)) {
    throw new Error('This file is not a Bloom backup.');
  }
  const habits = data.habits
    .filter((h) => h && typeof h.id === 'string' && typeof h.name === 'string')
    .map((h) => ({
      id: h.id,
      name: h.name.slice(0, 40),
      cue: typeof h.cue === 'string' ? h.cue.slice(0, 60) : '',
      tiny: typeof h.tiny === 'string' ? h.tiny.slice(0, 60) : '',
      cycle: h.cycle === 'weekly' ? 'weekly' : 'daily',
      days: Array.isArray(h.days) ? [...new Set(h.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [0, 1, 2, 3, 4, 5, 6],
      target: Math.min(20, Math.max(1, Math.round(h.target) || 1)),
      color: Number.isInteger(h.color) ? h.color : 0,
      style: ['house', 'tower', 'hall', 'garden'].includes(h.style) ? h.style : 'house',
      createdAt: /^\d{4}-\d{2}-\d{2}$/.test(h.createdAt) ? h.createdAt : '2026-01-01',
      archived: !!h.archived,
      difficulty: DIFFS.includes(h.difficulty) ? h.difficulty : 'easy',
    }));
  const ids = new Set(habits.map((h) => h.id));
  const log = data.log
    .filter((l) => l && ids.has(l.habitId) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(l.at))
    .map((l) => ({ habitId: l.habitId, at: l.at.slice(0, 16), ...([1, 3, 5].includes(l.size) ? { size: l.size } : {}) }));
  const stamp = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) ? s.slice(0, 16) : null);
  const day = (s) => (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '2026-01-01');
  const items = (list) => (Array.isArray(list) ? list : []).filter((x) => x && typeof x.id === 'string' && typeof x.name === 'string');
  const todos = items(data.todos).map((t) => ({
    id: t.id,
    name: t.name.slice(0, 60),
    difficulty: DIFFS.includes(t.difficulty) ? t.difficulty : 'easy',
    createdAt: day(t.createdAt),
    doneAt: stamp(t.doneAt),
  }));
  const goals = items(data.goals).map((g) => ({ id: g.id, name: g.name.slice(0, 60), createdAt: day(g.createdAt), doneAt: stamp(g.doneAt) }));
  return { version: 1, habits, log, goals, todos };
}
