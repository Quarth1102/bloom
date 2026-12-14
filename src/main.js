import './style.css';
import { load, save } from './storage.js';
import { addHabit, updateHabit, archiveHabit, addLog, logsToday, removeLastLogToday } from './habits.js';
import { progress, completedCycles } from './schedule.js';
import { renderList, openSheet } from './ui.js';

const state = load();
const $ = (id) => document.getElementById(id);

const STAGES = [
  [400, 'City'],
  [150, 'Town'],
  [50, 'Village'],
  [15, 'Hamlet'],
  [0, 'Islet'],
];

function render() {
  const now = new Date();
  const buildings = completedCycles(state.habits, state.log);
  const stage = STAGES.find(([min]) => buildings >= min)[1];
  $('stage').textContent = `${stage} · ${buildings} building${buildings === 1 ? '' : 's'}`;
  $('today-label').textContent = now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  renderList($('list'), state, now);
}

function commit() {
  save(state);
  render();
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
  addLog(state, id, now);
  commit();
  navigator.vibrate?.(12);
  const after = progress(h, state.log, now);
  const text = after.done && !before.done ? `${h.name} complete · a building rises` : `${h.name} · ${after.count} / ${after.target}`;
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

$('list').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.log) logHabit(b.dataset.log);
  else if (b.dataset.edit) editHabit(b.dataset.edit);
  else if ('new' in b.dataset) newHabit();
});
$('add').addEventListener('click', newHabit);

// ---------- Drawer: tap or drag the handle to expand ----------
const drawer = $('drawer');
let dragY = null;
$('handle').addEventListener('click', () => drawer.classList.toggle('expanded'));
$('handle').addEventListener('pointerdown', (e) => (dragY = e.clientY));
window.addEventListener('pointerup', (e) => {
  if (dragY === null) return;
  const dy = e.clientY - dragY;
  if (dy < -30) drawer.classList.add('expanded');
  if (dy > 30) drawer.classList.remove('expanded');
  dragY = null;
});

// Refresh when the app comes back to the foreground (the day may have changed).
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && render());

render();

// Offline support + home-screen install.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js'));
}
