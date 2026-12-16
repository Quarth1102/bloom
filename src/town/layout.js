// Turns habits + logs into a town: buildings, floors, roof features and details.
// Pure and deterministic: the same history always gives the same town.
// No 3D code here; scene.js draws whatever this returns.
import { parseKey, dateKey, cycleStart, addDays, isActiveDay } from '../schedule.js';
import { sizeOf, GOAL_SIZE } from '../tasks.js';

export const MAX_FLOORS = 4;
const STYLES = ['house', 'tower', 'hall', 'garden'];
const PALETTE_SIZE = 10;
const DETAIL_KINDS = ['tree', 'lamp', 'bench', 'flowers', 'tree', 'bush'];

// Landmarks that appear on their own as the town grows: [completions, kind, size in lots].
// Size 2 takes a whole block (2×2 lots).
export const LANDMARKS = [
  [20, 'school', 1],
  [40, 'plaza', 1],
  [65, 'market', 1],
  [100, 'hospital', 2],
  [135, 'library', 1],
  [175, 'firestation', 1],
  [230, 'townhall', 1],
  [300, 'stadium', 2],
  [420, 'museum', 2],
  [560, 'centralpark', 2],
  [750, 'arena', 2],
];
const PARKS = ['park', 'pond', 'playground'];
const PARK_EVERY = 12;

// Residents per floor, by era: cottages, townhouses, high-rises.
const RESIDENTS = [4, 9, 16];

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
  // Everything that builds, in the order it happened: habit logs, finished to-dos, reached goals.
  const events = [
    ...state.log.filter((l) => habits.has(l.habitId)).map((l) => ({ at: l.at, log: l })),
    ...(state.todos || []).filter((t) => t.doneAt).map((t) => ({ at: t.doneAt, todo: t })),
    ...(state.goals || []).filter((g) => g.doneAt).map((g) => ({ at: g.doneAt, goal: g })),
  ].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

  const buildings = [];
  const details = [];
  const landmarks = [];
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
    claim([[x, y]]);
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

  // Reserve lots (and the streets around them) for a building or landmark.
  function claim(cells) {
    for (const [x, y] of cells) {
      const k = key(x, y);
      occupied.add(k);
      frontier.delete(k);
    }
    for (const [x, y] of cells) {
      addFrontier(x, y);
      for (const [cx, cy] of cellsAround(x, y, 1)) if (isStreet(cx, cy)) nearStreets.add(key(cx, cy));
    }
  }

  const blockLots = (bx, by) => [[3 * bx + 1, 3 * by + 1], [3 * bx + 2, 3 * by + 1], [3 * bx + 1, 3 * by + 2], [3 * bx + 2, 3 * by + 2]];
  const blockFree = (bx, by) => blockLots(bx, by).every(([x, y]) => !occupied.has(key(x, y)));

  function placeLandmark(kind, size) {
    const rand = rng(`landmark:${landmarks.length}`);
    let x;
    let y;
    let cells;
    if (size === 1) {
      let bestScore = Infinity;
      for (const [cx, cy] of frontier.values()) {
        const score = Math.hypot(cx, cy) + rand() * 1.4;
        if (score < bestScore) [x, y, bestScore] = [cx, cy, score];
      }
      cells = [[x, y]];
    } else {
      // The free block nearest the center, searching outward ring by ring.
      let best = null;
      let bestScore = Infinity;
      for (let r = 0; r < 40 && !best; r++) {
        for (let bx = -r; bx <= r; bx++) {
          for (let by = -r; by <= r; by++) {
            if (Math.max(Math.abs(bx), Math.abs(by)) !== r || !blockFree(bx, by)) continue;
            const score = Math.hypot(3 * bx + 1.5, 3 * by + 1.5) + rand() * 2;
            if (score < bestScore) [best, bestScore] = [[bx, by], score];
          }
        }
      }
      const [bx, by] = best;
      cells = blockLots(bx, by);
      [x, y] = [3 * bx + 1.5, 3 * by + 1.5];
    }
    claim(cells);
    landmarks.push({ id: `c${landmarks.length}`, kind, size, x, y, cells, turns: size === 1 ? doorTurns(x, y, rand) : Math.floor(rand() * 4) });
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
        // Sit on the sidewalk, beside the road rather than on it.
        const side = (slot === 0 ? -1 : 1) * (0.37 + rand() * 0.04);
        const along = (rand() - 0.5) * 0.6;
        const vertical = mod(x, 3) === 0 && mod(y, 3) !== 0;
        const horizontal = mod(y, 3) === 0 && mod(x, 3) !== 0;
        const [ox, oy] = vertical ? [side, along] : horizontal ? [along, side] : [side, (rand() < 0.5 ? -1 : 1) * 0.38];
        details.push({
          id: `d${details.length}`,
          habitId: h.id,
          x,
          y,
          ox,
          oy,
          rot: rand() * Math.PI * 2,
          kind: DETAIL_KINDS[Math.floor(rand() * DETAIL_KINDS.length)],
          color: h.color,
        });
        return;
      }
    }
  }

  // Each unit of growth adds one to the count; milestones add landmarks.
  function grow() {
    completions++;
    const landmark = LANDMARKS.find(([n]) => n === completions);
    if (landmark) placeLandmark(landmark[1], landmark[2]);
    else if (completions % PARK_EVERY === 0) placeLandmark(PARKS[(completions / PARK_EVERY) % PARKS.length], 1);
  }

  for (const ev of events) {
    // A finished to-do or goal: a cluster of new buildings at once.
    if (!ev.log) {
      const item = ev.todo || ev.goal;
      const isGoal = !!ev.goal;
      const n = isGoal ? GOAL_SIZE : sizeOf(item.difficulty);
      const rand = rng(`${item.id}`);
      for (let i = 0; i < n; i++) {
        const owner = {
          id: `${isGoal ? 'goal' : 'todo'}:${item.id}`,
          style: STYLES[Math.floor(rand() * STYLES.length)],
          color: Math.floor(rand() * PALETTE_SIZE),
        };
        const b = placeBuilding(owner, rand);
        // Goals build grander: taller, and the first one gets a roof feature.
        if (isGoal) {
          b.floors = 2 + (i % 2);
          b.feature = i === 0;
        }
        grow();
      }
      continue;
    }

    const l = ev.log;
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

    // The completing log adds a building, a floor or a roof feature,
    // plus more buildings for a medium (3) or hard (5) habit.
    st.streak = st.lastDone === dateKey(prevCycle(h, c)) ? st.streak + 1 : 1;
    st.lastDone = ck;
    const [floorAt, featureAt] = h.cycle === 'weekly' ? [2, 6] : [7, 30];
    const b = st.newest;
    if (b && st.streak >= featureAt && b.floors >= 2 && !b.feature) b.feature = true;
    else if (b && st.streak >= floorAt && b.floors < MAX_FLOORS) b.floors++;
    else st.newest = placeBuilding(h, rand);
    grow();
    const units = [1, 3, 5].includes(l.size) ? l.size : 1;
    for (let i = 1; i < units; i++) {
      st.newest = placeBuilding(h, rand);
      grow();
    }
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
  const reach = Math.max(0, ...[...occupied].map((k) => Math.max(...k.split(',').map((n) => Math.abs(+n)))));
  const plot = Math.max(3, Math.ceil((reach + 2) / 3) * 3);

  const population = buildings.reduce((n, b) => {
    const floors = b.era === 2 ? b.floors * 2 + 4 : b.era === 1 ? b.floors + 1 : b.floors;
    return n + floors * RESIDENTS[b.era];
  }, 0);

  return { buildings, details, landmarks, paths: [...paths.values()], plot, completions, population };
}
