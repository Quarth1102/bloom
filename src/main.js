import './style.css';
import { load, save, validate } from './storage.js';
import { addHabit, updateHabit, archiveHabit, restoreHabit, addLog, logsToday, removeLastLogToday } from './habits.js';
import { progress, missedInRow, dateKey } from './schedule.js';
import { renderList, openSheet, openItemSheet, openSettings } from './ui.js';
import {
  addTodo, updateTodo, completeTodo, reopenTodo, deleteTodo,
  addGoal, updateGoal, completeGoal, reopenGoal, deleteGoal, canUndo, sizeOf, GOAL_SIZE,
} from './tasks.js';
import { buildTown, LANDMARKS } from './town/layout.js';

let state = load();
let version = 0; // bumps on every change, so the town layout is only rebuilt when needed
const $ = (id) => document.getElementById(id);

let townCache = { version: -1, town: null };
function getTown() {
  if (townCache.version !== version) townCache = { version, town: buildTown(state) };
  return townCache.town;
}

// What your place is called, by buildings finished.
const STAGES = [
  [1000, 'Metropolis'],
  [400, 'City'],
  [150, 'Town'],
  [50, 'Village'],
  [0, 'Hamlet'],
];
const LANDMARK_NAMES = {
  school: 'a school', plaza: 'a plaza', market: 'a market', hospital: 'a hospital', library: 'a library',
  firestation: 'a fire station', townhall: 'a town hall', stadium: 'a stadium', museum: 'a museum',
  centralpark: 'a central park', arena: 'an arena',
};

// ---------- 3D town (loaded separately so the habit list appears instantly) ----------
let town = null;
const townReady = import('./town/scene.js')
  .then(({ createTown }) => {
    town = createTown($('town'));
    town.setInsetBottom(TABBAR_SPACE);
    setNight(town.setTime(new Date()));
    town.setPaused(page !== 'city');
    drawTown(false);
  })
  .catch((err) => {
    console.warn('3D town unavailable', err);
    $('town').classList.add('no-3d');
  });

function statuses(now) {
  const map = new Map();
  // Finished to-dos and goals always have warm windows at night.
  for (const t of state.todos) if (t.doneAt) map.set(`todo:${t.id}`, { lit: true });
  for (const g of state.goals) if (g.doneAt) map.set(`goal:${g.id}`, { lit: true });
  for (const h of state.habits) {
    map.set(h.id, {
      lit: progress(h, state.log, now).done,
      shut: !h.archived && missedInRow(h, state.log, now) >= 2,
    });
  }
  return map;
}

// The town is only redrawn while the City page is showing. Changes made on the
// Actions page wait, then grow in with animation when you switch to the City.
let drawnVersion = -1;
let seenCompletions = null;
function drawTown(animate) {
  if (!town || page !== 'city') return;
  town.update(getTown(), statuses(new Date()), { animate: animate && drawnVersion !== -1, fresh });
  fresh = new Map();
  drawnVersion = version;
  seenCompletions = getTown().completions;
  updateBadge();
}

// A small "+3" on the City tab: buildings you haven't seen yet.
function updateBadge() {
  const now = getTown().completions;
  if (seenCompletions === null) seenCompletions = now;
  const fresh = now - seenCompletions;
  const badge = $('city-badge');
  badge.hidden = fresh <= 0;
  badge.textContent = `+${fresh}`;
}

function setNight(isNight) {
  document.body.classList.toggle('is-night', isNight);
  // Paint the page behind the city in the sky's colour, so no strip ever shows at the screen's edge.
  if (town) document.documentElement.style.setProperty('--sky', town.skyColor());
}

// ---------- Rendering ----------
function render({ animate = false } = {}) {
  const now = new Date();
  renderCityHeader();
  const summary = renderList($('list'), state, now, kind);
  const date = now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  $('today-label').textContent = summary ? `${date} · ${summary}` : date;
  document.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-checked', b.dataset.kind === kind));
  updateBadge();
  drawTown(animate);
}

// City header: the stage name, how close the next stage is, and the next landmark.
function renderCityHeader() {
  const { completions, population, buildings } = getTown();
  const i = STAGES.findIndex(([min]) => completions >= min);
  const [floor, name] = STAGES[i];
  $('stage-name').textContent = name;
  $('stage').textContent =
    `${population.toLocaleString()} ${population === 1 ? 'resident' : 'residents'} · ` +
    `${buildings.length.toLocaleString()} ${buildings.length === 1 ? 'building' : 'buildings'}`;
  const next = STAGES[i - 1];
  $('stage-bar').style.width = next ? `${Math.round(((completions - floor) / (next[0] - floor)) * 100)}%` : '100%';
  $('stage-next').textContent = next ? `${(next[0] - completions).toLocaleString()} more to ${next[1]}` : 'The biggest it gets';
  const lm = LANDMARKS.find(([n]) => n > completions);
  $('teaser').hidden = !lm;
  if (lm) $('teaser-text').textContent = `${lm[0] - completions} more for ${LANDMARK_NAMES[lm[1]] || 'a landmark'}`;
}

function commit(opts) {
  const before = snapshot();
  version++;
  save(state);
  noteGrowth(before);
  render(opts);
}

// What each change added to the city, so the City can animate exactly those
// pieces next time it's drawn, even if it never saw them disappear first.
let fresh = new Map(); // id -> 'new' | 'grow'
function snapshot() {
  const t = getTown();
  const m = new Map();
  for (const b of t.buildings) m.set(b.id, [b.floors, !!b.feature]);
  for (const l of t.landmarks) m.set(l.id, [0, false]);
  return m;
}
function noteGrowth(before) {
  const after = snapshot();
  for (const [id, [floors, feature]] of after) {
    const was = before.get(id);
    if (!was) fresh.set(id, 'new');
    else if (floors > was[0] || (feature && !was[1])) fresh.set(id, fresh.get(id) === 'new' ? 'new' : 'grow');
    else if (floors < was[0] || (!feature && was[1])) fresh.delete(id); // an untick took it back
  }
  for (const id of fresh.keys()) if (!after.has(id)) fresh.delete(id);
}

// ---------- Toast with undo ----------
let toastTimer;
function toast(text, undo) {
  const t = $('toast');
  $('toast-text').textContent = text;
  $('toast-undo').hidden = !undo;
  $('toast-undo').onclick = () => {
    // Undo calls off a tour for what's being undone; if the City is already
    // showing for it, head straight back to Actions.
    const touring = !!tour;
    cancelTour();
    undo();
    hideToast();
    if (touring && page === 'city') showPage('actions');
  };
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 4000);
}
function hideToast() {
  const t = $('toast');
  t.classList.remove('show');
  setTimeout(() => (t.hidden = true), 200);
}

// ---------- Actions ----------
function logHabit(id) {
  const h = state.habits.find((x) => x.id === id);
  const now = new Date();
  const before = progress(h, state.log, now);
  // Tapping a finished habit unticks it: today's last log comes off, and so
  // does whatever it built. Undo in the toast puts it straight back.
  if (before.done) {
    if (!logsToday(state, id, now)) {
      toast(`${h.name} is done for this week`);
      return;
    }
    const buildingsBefore = getTown().completions;
    removeLastLogToday(state, id, now);
    commit();
    navigator.vibrate?.(8);
    const lost = buildingsBefore - getTown().completions;
    toast(lost ? `${h.name} unticked · −${lost} from your city` : `${h.name} unticked`, () => {
      addLog(state, id, new Date());
      commit({ animate: true });
      if (lost) showGrowth();
    });
    return;
  }
  const buildingsBefore = getTown().completions;
  addLog(state, id, now);
  commit({ animate: true });
  navigator.vibrate?.(12);
  const after = progress(h, state.log, now);
  const grew = getTown().completions > buildingsBefore;
  const added = getTown().completions - buildingsBefore;
  const text = grew ? `${h.name} complete · +${added} to your city` : `${h.name} · ${after.count} / ${after.target}`;
  if (grew) showGrowth();
  toast(text, () => {
    removeLastLogToday(state, id);
    commit();
  });
}

function newHabit() {
  hideToast();
  openSheet({
    onSave: (fields) => {
      addHabit(state, fields);
      commit();
    },
  });
}

function editHabit(id) {
  hideToast();
  const h = state.habits.find((x) => x.id === id);
  openSheet({
    habit: h,
    todayLogs: logsToday(state, id),
    onSave: (fields) => {
      updateHabit(state, id, fields);
      commit();
    },
    onArchive: () => {
      archiveHabit(state, id);
      commit();
    },
    onUndo: () => {
      removeLastLogToday(state, id);
      commit();
      return logsToday(state, id);
    },
  });
}

async function exportBackup() {
  const json = JSON.stringify(state, null, 2);
  const name = `bloom-backup-${dateKey(new Date())}.json`;
  const file = new File([json], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'Bloom backup' });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importBackup(file) {
  try {
    const data = validate(JSON.parse(await file.text()));
    const msg = `Replace everything with this backup?\n${data.habits.length} habits · ${data.goals.length} goals · ${data.todos.length} to-dos`;
    if (!confirm(msg)) return false;
    state = data;
    commit();
    toast('Backup restored');
    return true;
  } catch (e) {
    alert(e.message.includes('Bloom') ? e.message : 'That file could not be read as a Bloom backup.');
    return false;
  }
}

function settings() {
  hideToast();
  openSettings({
    archived: state.habits.filter((h) => h.archived),
    onExport: exportBackup,
    onImport: importBackup,
    onRestore: (id) => {
      restoreHabit(state, id);
      commit();
    },
  });
}

// ---------- Goals and to-dos ----------
const KINDS = {
  todo: { list: () => state.todos, complete: completeTodo, reopen: reopenTodo, remove: deleteTodo, update: updateTodo, add: addTodo },
  goal: { list: () => state.goals, complete: completeGoal, reopen: reopenGoal, remove: deleteGoal, update: updateGoal, add: addGoal },
};

function toggleItem(type, id) {
  const k = KINDS[type];
  const item = k.list().find((x) => x.id === id);
  if (!item) return;
  if (item.doneAt) {
    if (!canUndo(item)) {
      toast(`Finished on ${item.doneAt.slice(0, 10)} · part of your city now`);
      return;
    }
    k.reopen(state, id);
    commit();
    return;
  }
  k.complete(state, id);
  commit({ animate: true });
  navigator.vibrate?.(type === 'goal' ? [12, 60, 12] : 12);
  const n = type === 'goal' ? GOAL_SIZE : sizeOf(item.difficulty);
  showGrowth();
  toast(type === 'goal' ? `Goal reached · +${n} to your city` : `${item.name} done · +${n} to your city`, () => {
    k.reopen(state, id);
    commit();
  });
}

function newItem(type) {
  hideToast();
  openItemSheet({
    kind: type,
    onSave: (fields) => {
      KINDS[type].add(state, fields);
      commit();
    },
  });
}

function editItem(type, id) {
  hideToast();
  const k = KINDS[type];
  const item = k.list().find((x) => x.id === id);
  if (!item) return;
  const removable = !item.doneAt || canUndo(item);
  openItemSheet({
    kind: type,
    item,
    onSave: (fields) => {
      k.update(state, id, fields);
      commit();
    },
    onDelete: removable
      ? () => {
          k.remove(state, id);
          commit();
        }
      : null,
  });
}

// ---------- Actions page ----------
let kind = 'habits';
const addNew = () => (kind === 'habits' ? newHabit() : newItem(kind === 'goals' ? 'goal' : 'todo'));

$('list').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.log) logHabit(b.dataset.log);
  else if (b.dataset.edit) editHabit(b.dataset.edit);
  else if (b.dataset.done) toggleItem(...b.dataset.done.split(':'));
  else if (b.dataset.open) editItem(...b.dataset.open.split(':'));
  else if ('new' in b.dataset) addNew();
});
$('add').addEventListener('click', addNew);
$('gear').addEventListener('click', settings);
$('recenter').addEventListener('click', () => town?.recenter());
$('kinds').addEventListener('click', (e) => {
  const b = e.target.closest('[data-kind]');
  if (!b || b.dataset.kind === kind) return;
  kind = b.dataset.kind;
  $('add').setAttribute('aria-label', `Add ${{ habits: 'habit', goals: 'goal', todos: 'to-do' }[kind]}`);
  render();
});

// ---------- Pages: Actions and City ----------
const TABBAR_SPACE = 70; // room the tab bar takes at the bottom of the City
let page = 'city';
let pauseTimer;
function showPage(next) {
  page = next;
  document.body.dataset.page = next;
  document.querySelectorAll('[data-page]').forEach((b) => b.setAttribute('aria-current', b.dataset.page === next ? 'page' : 'false'));
  if (!town) return;
  clearTimeout(pauseTimer);
  // Keep the city moving while the Actions page fades in over it, then rest.
  if (next === 'city') town.setPaused(false);
  else pauseTimer = setTimeout(() => page !== 'city' && town.setPaused(true), 600);
  if (next === 'city') {
    if (drawnVersion !== version) drawTown(true); // new buildings grow in now, while you watch
    else updateBadge();
    setNight(town.setTime(new Date()));
  }
}
document.querySelector('.tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-page]');
  if (!b) return;
  cancelTour();
  showPage(b.dataset.page);
});

// ---------- Growth tour ----------
// Finishing something glides over to the City, swoops in on the new building
// as it rises, then glides back to Actions. Touch the city to stay and look.
const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
let tour = null;
function cancelTour() {
  if (!tour) return;
  clearTimeout(tour.go);
  clearTimeout(tour.back);
  tour = null;
}
function showGrowth() {
  if (calm || !town || page !== 'actions') return;
  cancelTour();
  const t = (tour = {});
  // A beat for the ring to fill, then over to the City.
  t.go = setTimeout(() => {
    showPage('city');
    // Head back once the camera has finished zooming out.
    const left = town.tourLeft();
    t.back = setTimeout(() => {
      if (tour === t && page === 'city') showPage('actions');
      if (tour === t) tour = null;
    }, left ? left + 50 : 900);
  }, 450);
}
$('town').addEventListener('pointerdown', cancelTour);
showPage('city');

// Last line of defence against iOS dragging the whole page: block touch
// scrolling anywhere except inside a list or sheet that can actually scroll.
document.addEventListener('touchmove', (e) => {
  if (!e.cancelable) return;
  const box = e.target.closest?.('.scroll, .sheet');
  if (box && box.scrollHeight > box.clientHeight + 1) return;
  if (e.target.closest?.('.town')) return;
  e.preventDefault();
}, { passive: false });

// ---------- Keep up with the clock ----------
let lastDay = dateKey(new Date());
function tickClock() {
  if (town) setNight(town.setTime(new Date()));
  const today = dateKey(new Date());
  if (today !== lastDay) {
    lastDay = today;
    render();
  } else drawTown(false);
}
setInterval(tickClock, 60_000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    tickClock();
    render();
  }
});

render();

// Offline support + home-screen install.
// Updates: check for a new version whenever the app comes back to the front,
// and reload once the new version has taken over, so you never get stuck on an old one.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', async () => {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
    });
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    } catch {
      // Some hosts (embedded previews) don't allow offline support; the app works without it.
    }
  });
}
