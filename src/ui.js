// Drawing the habit list and the add/edit sheet.
import { PALETTE, ALL_DAYS } from './habits.js';
import { progress, streak, missedInRow, isActiveDay, isAnytime } from './schedule.js';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- Habit list ----------

function ring(color, count, target, done) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const frac = Math.min(1, count / target);
  const label = done ? '✓' : target > 1 ? count : '';
  return `
    <svg class="ring" viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r="${r}" class="ring-track"/>
      <circle cx="22" cy="22" r="${r}" class="ring-fill" stroke="${color}"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - frac)}"/>
      ${done ? `<circle cx="22" cy="22" r="13" fill="${color}"/>` : ''}
      <text x="22" y="23">${label}</text>
    </svg>`;
}

function metaLine(h, p, s, missed) {
  const parts = [];
  const period = h.cycle === 'weekly' ? 'this week' : 'today';
  if (h.target > 1 || h.cycle === 'weekly') parts.push(`${p.count} / ${p.target} ${period}`);
  if (s > 0) parts.push(`${s} ${h.cycle === 'weekly' ? 'week' : 'day'} streak`);
  else if (isAnytime(h)) parts.push('anytime');
  if (missed >= 2) parts.push(`<span class="warn">missed ${missed} in a row</span>`);
  else if (!p.done && h.tiny) parts.push(`tiny: ${esc(h.tiny)}`);
  return parts.join(' · ');
}

function row(h, logs, today, offToday) {
  const p = progress(h, logs, today);
  const s = streak(h, logs, today);
  const missed = missedInRow(h, logs, today);
  const color = PALETTE[h.color];
  const meta = metaLine(h, p, s, missed);
  return `
    <li class="habit ${p.done ? 'is-done' : ''} ${offToday ? 'is-off' : ''}" style="--c:${color}">
      <button class="log" data-log="${h.id}" ${offToday ? 'disabled' : ''}
        aria-label="Log ${esc(h.name)}">${ring(color, p.count, p.target, p.done)}</button>
      <button class="info" data-edit="${h.id}" aria-label="Edit ${esc(h.name)}">
        <span class="name">${esc(h.name)}</span>
        ${h.cue ? `<span class="cue">After I ${esc(h.cue.replace(/^after i\s*/i, ''))}</span>` : ''}
        ${meta ? `<span class="meta">${meta}</span>` : ''}
      </button>
    </li>`;
}

export function renderList(el, state, today) {
  const habits = state.habits.filter((h) => !h.archived);
  if (!habits.length) {
    el.innerHTML = `
      <div class="empty">
        <p class="hint">Your town starts here.</p>
        <p class="sub">Add your first habit to lay the first stone.</p>
        <button class="primary" data-new>Add a habit</button>
      </div>`;
    return;
  }
  const on = habits.filter((h) => isActiveDay(h, today));
  const off = habits.filter((h) => !isActiveDay(h, today));
  el.innerHTML = `
    ${on.length ? `<ul class="habits">${on.map((h) => row(h, state.log, today, false)).join('')}</ul>`
      : `<p class="sub center">Nothing scheduled today. Enjoy the rest.</p>`}
    ${off.length ? `<h3 class="section">Not today</h3>
      <ul class="habits">${off.map((h) => row(h, state.log, today, true)).join('')}</ul>` : ''}`;
}

// ---------- Add / edit sheet ----------

export function openSheet({ habit, todayLogs = 0, onSave, onArchive, onUndo }) {
  const editing = !!habit;
  const v = habit || { name: '', cue: '', tiny: '', cycle: 'daily', days: ALL_DAYS, target: 1 };
  let cycle = v.cycle;
  let days = new Set(v.days);
  let target = v.target;
  let repeat = v.target > 1;

  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.innerHTML = `
    <form class="sheet" novalidate>
      <span class="grip"></span>
      <h2>${editing ? 'Edit habit' : 'New habit'}</h2>

      <label class="field">
        <span>Name</span>
        <input name="name" maxlength="40" placeholder="Read" value="${esc(v.name)}" required />
      </label>
      <label class="field">
        <span>Cue <em>optional</em></span>
        <div class="prefix"><b>After I</b><input name="cue" maxlength="60" placeholder="make coffee" value="${esc(v.cue.replace(/^after i\s*/i, ''))}" /></div>
      </label>
      <label class="field">
        <span>Tiny version <em>optional</em></span>
        <input name="tiny" maxlength="60" placeholder="Read 1 page" value="${esc(v.tiny)}" />
      </label>

      <div class="field">
        <span>Cycle</span>
        <div class="seg" role="radiogroup">
          <button type="button" data-cycle="daily">Daily</button>
          <button type="button" data-cycle="weekly">Weekly</button>
        </div>
      </div>

      <div class="field">
        <span>Active days</span>
        <div class="days">
          ${DAY_LETTERS.map((l, i) => `<button type="button" data-day="${i}" aria-label="${DAY_NAMES[i]}">${l}</button>`).join('')}
        </div>
        <small class="days-note"></small>
      </div>

      <div class="field row">
        <span>Repeat</span>
        <button type="button" class="switch" role="switch" data-repeat></button>
      </div>
      <div class="stepper" data-stepper>
        <button type="button" data-step="-1" aria-label="Fewer">−</button>
        <output data-target></output>
        <button type="button" data-step="1" aria-label="More">+</button>
        <span data-per></span>
      </div>

      ${editing ? `
        <div class="today-logs">
          <span>Logged today: <b data-today>${todayLogs}</b></span>
          <button type="button" class="link" data-undo ${todayLogs ? '' : 'disabled'}>Remove last log</button>
        </div>` : ''}

      <div class="actions">
        ${editing ? '<button type="button" class="ghost danger" data-archive>Archive</button>' : ''}
        <span class="spacer"></span>
        <button type="button" class="ghost" data-cancel>Cancel</button>
        <button type="submit" class="primary">Save</button>
      </div>
    </form>`;

  const form = backdrop.querySelector('form');
  const $ = (sel) => form.querySelector(sel);

  function sync() {
    form.querySelectorAll('[data-cycle]').forEach((b) => b.setAttribute('aria-checked', b.dataset.cycle === cycle));
    form.querySelectorAll('[data-day]').forEach((b) => b.classList.toggle('on', days.has(+b.dataset.day)));
    $('.days-note').textContent =
      !days.size ? 'Anytime: do it whenever you like. It is never counted as missed.'
        : cycle === 'weekly' ? 'Logs only count on these days. Pick none to do it anytime.'
        : 'Off days are skipped, never missed. Pick none to do it anytime.';
    $('[data-repeat]').setAttribute('aria-checked', repeat);
    $('[data-stepper]').hidden = !repeat;
    $('[data-target]').textContent = target;
    $('[data-per]').textContent = `log${target === 1 ? '' : 's'} per ${cycle === 'weekly' ? 'week' : 'day'}`;
  }

  function close() {
    backdrop.classList.remove('open');
    setTimeout(() => backdrop.remove(), 200);
  }

  form.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.cycle) cycle = b.dataset.cycle;
    if (b.dataset.day) {
      const d = +b.dataset.day;
      if (days.has(d)) days.delete(d);
      else days.add(d);
    }
    if ('repeat' in b.dataset) {
      repeat = !repeat;
      if (repeat && target < 2) target = cycle === 'weekly' ? 3 : 2;
    }
    if (b.dataset.step) target = Math.min(20, Math.max(1, target + +b.dataset.step));
    if ('cancel' in b.dataset) close();
    if ('archive' in b.dataset && confirm(`Archive "${habit.name}"? Its buildings stay in your town.`)) {
      onArchive?.();
      close();
    }
    if ('undo' in b.dataset) {
      const left = onUndo?.();
      $('[data-today]').textContent = left;
      b.disabled = !left;
    }
    sync();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = form.elements.name.value.trim();
    if (!name) {
      form.elements.name.focus();
      form.elements.name.classList.add('shake');
      setTimeout(() => form.elements.name.classList.remove('shake'), 400);
      return;
    }
    onSave({
      name,
      cue: form.elements.cue.value.trim(),
      tiny: form.elements.tiny.value.trim(),
      cycle,
      days: [...days],
      target: repeat ? target : 1,
    });
    close();
  });

  backdrop.addEventListener('click', (e) => e.target === backdrop && close());

  sync();
  document.body.append(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('open'));
  if (!editing) setTimeout(() => form.elements.name.focus(), 250);
}

// ---------- Settings sheet ----------
export function openSettings({ archived, onExport, onImport, onRestore }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.innerHTML = `
    <div class="sheet">
      <span class="grip"></span>
      <h2>Settings</h2>

      <div class="field">
        <span>Backup</span>
        <small>Your habits live only on this phone. Save a backup now and then.</small>
        <div class="btn-row">
          <button type="button" class="secondary" data-export>Export backup</button>
          <label class="secondary file">Import backup<input type="file" accept="application/json,.json" data-import hidden /></label>
        </div>
      </div>

      <div class="field">
        <span>Archived habits</span>
        ${archived.length
          ? `<ul class="archived">${archived
              .map((h) => `<li><span class="dot" style="background:${PALETTE[h.color]}"></span><span class="grow">${esc(h.name)}</span>
                <button type="button" class="link" data-restore="${h.id}">Restore</button></li>`)
              .join('')}</ul>`
          : '<small>None. Archived habits keep their buildings in your town.</small>'}
      </div>

      <div class="actions">
        <span class="spacer"></span>
        <button type="button" class="primary" data-close>Done</button>
      </div>
    </div>`;

  const close = () => {
    backdrop.classList.remove('open');
    setTimeout(() => backdrop.remove(), 200);
  };
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-close]')) close();
    if (e.target.closest('[data-export]')) onExport();
    const r = e.target.closest('[data-restore]');
    if (r) {
      onRestore(r.dataset.restore);
      r.closest('li').remove();
    }
  });
  backdrop.querySelector('[data-import]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (await onImport(file)) close();
    e.target.value = '';
  });
  document.body.append(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('open'));
}
