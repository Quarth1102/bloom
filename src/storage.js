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
