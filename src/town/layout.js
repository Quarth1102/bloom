// Turns habits + logs into a town: buildings, floors, roof features and details.
// Pure and deterministic: the same history always gives the same town.
// No 3D code here; scene.js draws whatever this returns.
import { parseKey, dateKey, cycleStart, addDays, isActiveDay } from '../schedule.js';

export const MAX_FLOORS = 4;
const DETAIL_KINDS = ['tree', 'lamp', 'bench', 'flowers', 'tree', 'bush'];

// [completions needed, [high-rise radius, townhouse radius]] as fractions of the town's reach.
const ERA_RINGS = [
  [1000, [0.6, 0.9]], // metropolis
  [400, [0.45, 0.8]], // city
  [150, [0.25, 0.55]], // town
  [50, [-1, 0.3]], // village: a few townhouses at the heart
  [0, [-1, -1]], // hamlet: all cottages
];

// ---------- Seeded randomness ----------
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
function rng(seed) {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Grid ----------
// Square cells. Every third row and column is a street, leaving 2×2 blocks of lots.
const mod = (n, m) => ((n % m) + m) % m;
export const isStreet = (x, y) => mod(x, 3) === 0 || mod(y, 3) === 0;
const key = (x, y) => `${x},${y}`;

function cellsAround(x, y, r) {
  const out = [];
  for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) out.push([x + dx, y + dy]);
  return out;
}

// Door faces the street next to the lot. Returns a rotation in quarter turns.
function doorTurns(x, y, rand) {
  const options = [mod(y, 3) === 1 ? 2 : 0, mod(x, 3) === 1 ? 3 : 1];
  return options[rand() < 0.5 ? 0 : 1];
}

function prevCycle(habit, c) {
  if (habit.cycle === 'weekly') return addDays(c, -7);
  let d = addDays(c, -1);
  for (let i = 0; i < 7 && !isActiveDay(habit, d); i++) d = addDays(d, -1);
  return d;
}

export function buildTown(state) {
  // Archived habits are included: their buildings stay in the town.
  const habits = new Map(state.habits.map((h) => [h.id, h]));
  const logs = state.log
    .filter((l) => habits.has(l.habitId))
    .slice()
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

  const buildings = [];
  const details = [];
  const occupied = new Set();
  const frontier = new Map(); // empty lot cells next to the town
  const detailSlots = new Map(); // street cell -> details on it
  const nearStreets = new Set(); // street cells touching a building
  const per = new Map(); // habitId -> running state
  let completions = 0;

  const addFrontier = (x, y) => {
    for (const [cx, cy] of cellsAround(x, y, 2)) {
      const k = key(cx, cy);
      if (!isStreet(cx, cy) && !occupied.has(k)) frontier.set(k, [cx, cy]);
    }
  };
  addFrontier(0, 0);

  function placeBuilding(h, rand) {
    let best = null;
    let bestScore = Infinity;
    for (const [x, y] of frontier.values()) {
      const score = Math.hypot(x, y) + rand() * 1.4;
      if (score < bestScore) [best, bestScore] = [[x, y], score];
    }
    const [x, y] = best;
    const k = key(x, y);
    occupied.add(k);
    frontier.delete(k);
    addFrontier(x, y);
    for (const [cx, cy] of cellsAround(x, y, 1)) if (isStreet(cx, cy)) nearStreets.add(key(cx, cy));
    const b = {
      id: `b${buildings.length}`,
      habitId: h.id,
      x,
      y,
      turns: doorTurns(x, y, rand),
      style: h.style,
      color: h.color,
      floors: 1,
      feature: false,
      variant: Math.floor(rand() * 4),
    };
    buildings.push(b);
    return b;
  }

  function placeDetail(h, anchor, rand) {
    const [ax, ay] = anchor ? [anchor.x, anchor.y] : [0, 0];
    for (const r of [2, 4, 7]) {
      let best = null;
      let bestScore = Infinity;
      for (const [x, y] of cellsAround(ax, ay, r)) {
        if (!isStreet(x, y)) continue;
        const k = key(x, y);
        if ((detailSlots.get(k) || 0) >= 2) continue;
        // Keep details next to buildings, so they never float in the sea.
        if (occupied.size && !nearStreets.has(k)) continue;
        const score = Math.hypot(x - ax, y - ay) + rand() * 1.5;
        if (score < bestScore) [best, bestScore] = [[x, y], score];
      }
      if (best) {
        const [x, y] = best;
        const k = key(x, y);
        const slot = detailSlots.get(k) || 0;
        detailSlots.set(k, slot + 1);
        const corner = slot === 0 ? -1 : 1;
        details.push({
          id: `d${details.length}`,
          habitId: h.id,
          x,
          y,
          ox: corner * (0.28 + rand() * 0.08),
          oy: (rand() - 0.5) * 0.6,
          rot: rand() * Math.PI * 2,
          kind: DETAIL_KINDS[Math.floor(rand() * DETAIL_KINDS.length)],
          color: h.color,
        });
        return;
      }
    }
  }

  for (const l of logs) {
    const h = habits.get(l.habitId);
    const d = parseKey(l.at);
    if (!isActiveDay(h, d)) continue;
    const st = per.get(h.id) || { counts: new Map(), lastDone: null, streak: 0, newest: null, n: 0 };
    per.set(h.id, st);
    st.n++;
    const rand = rng(`${h.id}:${st.n}`);

    const c = cycleStart(h, d);
    const ck = dateKey(c);
    const n = (st.counts.get(ck) || 0) + 1;
    st.counts.set(ck, n);

    // Logs that don't complete the cycle add a small detail.
    if (n !== h.target) {
      placeDetail(h, st.newest, rand);
      continue;
    }

    // The completing log adds a building, a floor or a roof feature.
    completions++;
    st.streak = st.lastDone === dateKey(prevCycle(h, c)) ? st.streak + 1 : 1;
    st.lastDone = ck;
    const [floorAt, featureAt] = h.cycle === 'weekly' ? [2, 6] : [7, 30];
    const b = st.newest;
    if (b && st.streak >= featureAt && b.floors >= 2 && !b.feature) b.feature = true;
    else if (b && st.streak >= floorAt && b.floors < MAX_FLOORS) b.floors++;
    else st.newest = placeBuilding(h, rand);
  }

  // Village → town → city: as the town grows, buildings near the center
  // modernize. era 0 = cottage, 1 = townhouse, 2 = high-rise.
  const far = Math.max(1, ...buildings.map((b) => Math.hypot(b.x, b.y)));
  const rings = ERA_RINGS.find(([min]) => completions >= min)[1];
  for (const b of buildings) {
    const d = Math.hypot(b.x, b.y) / far;
    b.era = d <= rings[0] ? 2 : d <= rings[1] ? 1 : 0;
  }

  // Paths appear only next to buildings and details; the rest of the plot is grass.
  const paths = new Map();
  for (const k of nearStreets) paths.set(k, k.split(',').map(Number));
  for (const dt of details) paths.set(key(dt.x, dt.y), [dt.x, dt.y]);

  // The plot is a square that grows in whole blocks as the town spreads.
  const reach = Math.max(0, ...buildings.map((b) => Math.max(Math.abs(b.x), Math.abs(b.y))));
  const plot = Math.max(3, Math.ceil((reach + 2) / 3) * 3);

  return { buildings, details, paths: [...paths.values()], plot, completions };
}
