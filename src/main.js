import './style.css';
import { load, save, validate } from './storage.js';
import { addHabit, updateHabit, archiveHabit, restoreHabit, addLog, logsToday, removeLastLogToday } from './habits.js';
import { progress, missedInRow, dateKey } from './schedule.js';
import { renderList, openSheet, openSettings } from './ui.js';
import { buildTown } from './town/layout.js';

let state = load();
let version = 0; // bumps on every change, so the town layout is only rebuilt when needed
const $ = (id) => document.getElementById(id);

let townCache = { version: -1, town: null };
function getTown() {
  if (townCache.version !== version) townCache = { version, town: buildTown(state) };
  return townCache.town;
}

const STAGES = [
  [1000, 'Metropolis'],
  [400, 'City'],
  [150, 'Town'],
  [50, 'Village'],
  [15, 'Hamlet'],
  [0, 'Plot'],
];

// ---------- 3D town (loaded separately so the habit list appears instantly) ----------
let town = null;
const townReady = import('./town/scene.js')
  .then(({ createTown }) => {
    town = createTown($('town'));
    town.setInsetBottom($('drawer').offsetHeight);
    new ResizeObserver(() => town.setInsetBottom($('drawer').offsetHeight)).observe($('drawer'));
    setNight(town.setTime(new Date()));
    drawTown(false);
  })
  .catch((err) => {
    console.warn('3D town unavailable', err);
    $('town').classList.add('no-3d');
  });

function statuses(now) {
  const map = new Map();
  for (const h of state.habits) {
    map.set(h.id, {
      lit: progress(h, state.log, now).done,
      shut: !h.archived && missedInRow(h, state.log, now) >= 2,
    });
  }
  return map;
}

function drawTown(animate) {
  if (!town) return;
  town.update(getTown(), statuses(new Date()), { animate });
}

function setNight(isNight) {
  document.body.classList.toggle('is-night', isNight);
}

// ---------- Rendering ----------
function render({ animate = false } = {}) {
  const now = new Date();
  const { completions, population } = getTown();
  const stage = STAGES.find(([min]) => completions >= min)[1];
  $('stage').textContent = population
    ? `${stage} · ${population.toLocaleString()} ${population === 1 ? 'resident' : 'residents'}`
    : stage;
  const { done, total } = renderList($('list'), state, now);
  const date = now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  $('today-label').textContent = total ? `${date} · ${done} of ${total} done` : date;
  drawTown(animate);
}

function commit(opts) {
  version++;
  save(state);
  render(opts);
}

// ---------- Toast with undo ----------
let toastTimer;
function toast(text, undo) {
  const t = $('toast');
  $('toast-text').textContent = text;
  $('toast-undo').hidden = !undo;
  $('toast-undo').onclick = () => {
    undo();
    hideToast();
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
  if (before.done && h.target === 1) {
    toast(`${h.name} is done for ${h.cycle === 'weekly' ? 'this week' : 'today'}`);
    return;
  }
  const buildingsBefore = getTown().completions;
  addLog(state, id, now);
  commit({ animate: true });
  navigator.vibrate?.(12);
  const after = progress(h, state.log, now);
  const grew = getTown().completions > buildingsBefore;
  const text = grew ? `${h.name} complete · your town grows` : `${h.name} · ${after.count} / ${after.target}`;
  toast(text, () => {
    removeLastLogToday(state, id);
    commit();
  });
}

function newHabit() {
  openSheet({
    onSave: (fields) => {
      addHabit(state, fields);
      commit();
    },
  });
}

function editHabit(id) {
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
    const msg = `Replace everything with this backup?\n${data.habits.length} habits · ${data.log.length} logs`;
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

$('list').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.log) logHabit(b.dataset.log);
  else if (b.dataset.edit) editHabit(b.dataset.edit);
  else if ('new' in b.dataset) newHabit();
});
$('add').addEventListener('click', newHabit);
$('gear').addEventListener('click', settings);

// ---------- Drawer: tap the handle, or drag it with your finger ----------
const drawer = $('drawer');
// The toast floats just above the drawer, wherever it is.
new ResizeObserver(() =>
  document.documentElement.style.setProperty('--drawer-h', `${drawer.offsetHeight}px`),
).observe(drawer);
const list = $('list');
const vh = () => window.innerHeight;
const OPEN = 0.86;

function snapDrawer(expand, fromHeight) {
  drawer.classList.toggle('expanded', expand);
  if (fromHeight == null) return;
  // Measure where the drawer wants to rest, then glide there from the finger.
  drawer.style.maxHeight = '';
  const target = drawer.offsetHeight;
  drawer.style.maxHeight = `${fromHeight}px`;
  void drawer.offsetHeight;
  drawer.classList.remove('dragging');
  drawer.style.maxHeight = `${target}px`;
  const done = () => {
    drawer.style.maxHeight = '';
    drawer.removeEventListener('transitionend', done);
  };
  drawer.addEventListener('transitionend', done);
  setTimeout(done, 400);
}

$('handle').addEventListener('click', () => drawer.classList.toggle('expanded'));

// Touch: follow the finger. Inside the list, a swipe scrolls the list unless it
// should move the drawer instead (swipe up while collapsed, or pull down from the top).
let touch = null;
drawer.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1) return (touch = null);
  touch = {
    y: e.touches[0].clientY,
    t: performance.now(),
    h: drawer.offsetHeight,
    inList: list.contains(e.target),
    mode: null,
  };
}, { passive: true });

drawer.addEventListener('touchmove', (e) => {
  if (!touch) return;
  const dy = e.touches[0].clientY - touch.y;
  if (!touch.mode) {
    if (Math.abs(dy) < 6) return e.cancelable && !touch.inList && e.preventDefault();
    const expanded = drawer.classList.contains('expanded');
    const scrollable = list.scrollHeight > list.clientHeight + 1;
    const drag = !touch.inList || !scrollable ||
      (dy < 0 && !expanded) || (dy > 0 && list.scrollTop <= 0);
    touch.mode = drag ? 'drag' : 'scroll';
    if (drag) drawer.classList.add('dragging');
  }
  if (touch.mode !== 'drag') return;
  if (e.cancelable) e.preventDefault();
  const h = Math.max(140, Math.min(vh() * OPEN, touch.h - dy));
  drawer.style.maxHeight = `${h}px`;
}, { passive: false });

const endTouch = (e) => {
  if (!touch) return;
  const t = touch;
  touch = null;
  if (t.mode !== 'drag') return;
  const y = (e.changedTouches[0] || {}).clientY ?? t.y;
  const dy = y - t.y;
  const speed = dy / Math.max(1, performance.now() - t.t);
  const h = drawer.offsetHeight;
  let expand;
  if (Math.abs(speed) > 0.5) expand = dy < 0;          // a flick decides
  else expand = h > vh() * 0.62;                        // otherwise, nearest
  snapDrawer(expand, h);
};
drawer.addEventListener('touchend', endTouch);
drawer.addEventListener('touchcancel', endTouch);

// Mouse: drag the handle up or down.
let mouseY = null;
$('handle').addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') mouseY = e.clientY;
});
window.addEventListener('pointerup', (e) => {
  if (mouseY === null) return;
  const dy = e.clientY - mouseY;
  if (dy < -30) drawer.classList.add('expanded');
  if (dy > 30) drawer.classList.remove('expanded');
  mouseY = null;
});

// Last line of defence against iOS dragging the whole page: block touch
// scrolling anywhere except inside a list or sheet that can actually scroll.
document.addEventListener('touchmove', (e) => {
  if (!e.cancelable) return;
  const box = e.target.closest?.('.drawer-body, .sheet');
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
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js'));
}
