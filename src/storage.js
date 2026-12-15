// All Bloom data lives under one localStorage key.
// Only habits and logs are stored; the town is always redrawn from them.
export const STORAGE_KEY = 'bloom.v1';

const emptyState = () => ({ version: 1, habits: [], log: [] });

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
      days: (Array.isArray(h.days) && h.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).length) ? [...new Set(h.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [0, 1, 2, 3, 4, 5, 6],
      target: Math.min(20, Math.max(1, Math.round(h.target) || 1)),
      color: Number.isInteger(h.color) ? h.color : 0,
      style: ['house', 'tower', 'hall', 'garden'].includes(h.style) ? h.style : 'house',
      createdAt: /^\d{4}-\d{2}-\d{2}$/.test(h.createdAt) ? h.createdAt : '2026-01-01',
      archived: !!h.archived,
    }));
  const ids = new Set(habits.map((h) => h.id));
  const log = data.log
    .filter((l) => l && ids.has(l.habitId) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(l.at))
    .map((l) => ({ habitId: l.habitId, at: l.at.slice(0, 16) }));
  return { version: 1, habits, log };
}
