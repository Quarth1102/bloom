// Drawing the habit list and the add/edit sheet.
import { PALETTE, ALL_DAYS } from './habits.js';
import { progress, streak, missedInRow, isActiveDay, isAnytime } from './schedule.js';
import { sizeOf, GOAL_SIZE, DIFFICULTIES, canUndo } from './tasks.js';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// ---------- Habit list ----------

const ICON_PLUS = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13"/></svg>';
const ICON_MINUS = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12h13"/></svg>';

function ring(count, target, done) {
  const r = 17;
  const c = 2 * Math.PI * r;
  const frac = Math.min(1, count / target);
  const inner = done
    ? `<circle cx="20" cy="20" r="${r + 1.2}" class="ring-done"/><path class="ring-check" d="M13.5 20.5l4.2 4.2 8.3-8.6"/>`
    : target > 1 ? `<text x="20" y="20.5">${count}</text>` : '';
  return `
    <svg class="ring" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="${r}" class="ring-track"/>
      <circle cx="20" cy="20" r="${r}" class="ring-fill"
        stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - frac)}"/>
      ${inner}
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

const plural = (n) => `${n} building${n === 1 ? '' : 's'}`;
const DIFF_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
// "+3": how many buildings finishing this adds to the city.
const yieldChip = (n) => `<span class="yield" aria-label="Builds ${plural(n)}">+${n}</span>`;
const shortDate = (stamp) =>
  new Date(stamp.slice(0, 10) + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

function row(h, logs, today, offToday) {
  const p = progress(h, logs, today);
  const s = streak(h, logs, today);
  const missed = missedInRow(h, logs, today);
  const color = PALETTE[h.color];
  const meta = metaLine(h, p, s, missed);
  return `
    <li class="habit ${p.done ? 'is-done' : ''} ${offToday ? 'is-off' : ''}" style="--c:${color}">
      <button class="log" data-log="${h.id}" ${offToday ? 'disabled' : ''}
        aria-label="${p.done ? 'Untick' : 'Log'} ${esc(h.name)}">${ring(p.count, p.target, p.done)}</button>
      <button class="info" data-edit="${h.id}" aria-label="Edit ${esc(h.name)}">
        <span class="name"><i class="swatch"></i><span>${esc(h.name)}</span></span>
        ${h.cue ? `<span class="cue">After I ${esc(h.cue.replace(/^after i\s*/i, ''))}</span>` : ''}
        ${meta ? `<span class="meta">${meta}</span>` : ''}
      </button>
      ${yieldChip(sizeOf(h.difficulty))}
    </li>`;
}

// A goal or to-do row: tap the ring to finish it, tap the name to edit it.
function itemRow(kind, item, n, meta) {
  const done = !!item.doneAt;
  return `
    <li class="habit ${done ? 'is-done' : ''}">
      <button class="log" data-done="${kind}:${item.id}" aria-label="${done ? 'Undo' : 'Finish'} ${esc(item.name)}">${ring(done ? 1 : 0, 1, done)}</button>
      <button class="info" data-open="${kind}:${item.id}" aria-label="Edit ${esc(item.name)}">
        <span class="name"><span>${esc(item.name)}</span></span>
        ${meta ? `<span class="meta">${meta}</span>` : ''}
      </button>
      ${done ? '' : yieldChip(n)}
    </li>`;
}

const empty = (hint, sub, label) => `
  <div class="empty">
    <p class="hint">${hint}</p>
    <p class="sub">${sub}</p>
    <button class="primary" data-new>${label}</button>
  </div>`;

function renderHabits(state, today) {
  const habits = state.habits.filter((h) => !h.archived);
  if (!habits.length) {
    return {
      html: empty('Small things, done often.', 'Each time you finish a habit, your city grows.', 'Add a habit'),
      summary: '',
    };
  }
  const on = habits.filter((h) => isActiveDay(h, today));
  const off = habits.filter((h) => !isActiveDay(h, today));
  const done = on.filter((h) => progress(h, state.log, today).done).length;
  return {
    html: `
      ${on.length ? `<ul class="habits">${on.map((h) => row(h, state.log, today, false)).join('')}</ul>`
        : `<p class="sub center">Nothing scheduled today. Enjoy the rest.</p>`}
      ${off.length ? `<h3 class="section eyebrow">Not today</h3>
        <ul class="habits">${off.map((h) => row(h, state.log, today, true)).join('')}</ul>` : ''}`,
    summary: on.length ? `${done} of ${on.length} done` : '',
  };
}

function renderGoals(state, today) {
  const goals = state.goals || [];
  if (!goals.length) {
    return { html: empty('Aim for something bigger.', `Reaching a goal builds ${GOAL_SIZE} buildings at once.`, 'Add a goal'), summary: '' };
  }
  const open = goals.filter((g) => !g.doneAt);
  const done = goals.filter((g) => g.doneAt).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1));
  return {
    html: `
      ${open.length ? `<ul class="habits">${open.map((g) => itemRow('goal', g, GOAL_SIZE, `Set ${shortDate(g.createdAt)}`)).join('')}</ul>`
        : `<p class="sub center">Every goal reached. Set the next one.</p>`}
      ${done.length ? `<h3 class="section eyebrow">Reached</h3>
        <ul class="habits">${done.map((g) => itemRow('goal', g, GOAL_SIZE, `Reached ${shortDate(g.doneAt)} · ${plural(GOAL_SIZE)}`)).join('')}</ul>` : ''}`,
    summary: open.length ? `${open.length} in progress` : '',
  };
}

function renderTodos(state, today) {
  const todos = state.todos || [];
  const open = todos.filter((t) => !t.doneAt);
  // Finished to-dos stay listed for the day they were done, then tidy themselves away.
  const doneToday = todos.filter((t) => t.doneAt && canUndo(t, today)).sort((a, b) => (a.doneAt < b.doneAt ? 1 : -1));
  if (!open.length && !doneToday.length) {
    return { html: empty('Nothing on your list.', 'Easy builds 1, medium 3, hard 5.', 'Add a to-do'), summary: '' };
  }
  return {
    html: `
      ${open.length ? `<ul class="habits">${open.map((t) => itemRow('todo', t, sizeOf(t.difficulty), DIFF_LABEL[t.difficulty])).join('')}</ul>`
        : `<p class="sub center">All clear. Nicely done.</p>`}
      ${doneToday.length ? `<h3 class="section eyebrow">Done today</h3>
        <ul class="habits">${doneToday.map((t) => itemRow('todo', t, sizeOf(t.difficulty), `${DIFF_LABEL[t.difficulty]} · ${plural(sizeOf(t.difficulty))}`)).join('')}</ul>` : ''}`,
    summary: open.length ? `${open.length} to do` : '',
  };
}

const RENDERERS = { habits: renderHabits, goals: renderGoals, todos: renderTodos };

// Draws the chosen list. Returns a short summary for the header.
export function renderList(el, state, today, kind = 'habits') {
  const { html, summary } = RENDERERS[kind](state, today);
  el.innerHTML = html;
  return summary;
}

// ---------- Difficulty picker (habits and to-dos) ----------
const diffPicker = () => `
  <div class="field">
    <span>Difficulty</span>
    <div class="seg three" role="radiogroup">
      ${DIFFICULTIES.map((d) => `<button type="button" data-diff="${d}"><b>${DIFF_LABEL[d]}</b><small>${plural(sizeOf(d))}</small></button>`).join('')}
    </div>
  </div>`;
const syncDiff = (form, diff) =>
  form.querySelectorAll('[data-diff]').forEach((b) => b.setAttribute('aria-checked', b.dataset.diff === diff));

// ---------- Add / edit sheet ----------

export function openSheet({ habit, todayLogs = 0, onSave, onArchive, onUndo }) {
  const editing = !!habit;
  const v = habit || { name: '', cue: '', tiny: '', cycle: 'daily', days: ALL_DAYS, target: 1, difficulty: 'easy' };
  let cycle = v.cycle;
  let diff = v.difficulty || 'easy';
  let days = new Set(v.days);
  let target = v.target;
  let repeat = v.target > 1;

  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.innerHTML = `
    <form class="sheet" novalidate>
      <div class="sheet-head">
        <button type="button" class="ghost" data-cancel>Cancel</button>
        <h2>${editing ? 'Edit habit' : 'New habit'}</h2>
        <button type="submit" class="text-accent">${editing ? 'Save' : 'Add'}</button>
      </div>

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

      ${diffPicker()}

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
        <button type="button" data-step="-1" aria-label="Fewer">${ICON_MINUS}</button>
        <output data-target></output>
        <button type="button" data-step="1" aria-label="More">${ICON_PLUS}</button>
        <span data-per></span>
      </div>

      ${editing ? `
        <div class="today-logs">
          <span>Logged today <b data-today>${todayLogs}</b></span>
          <button type="button" class="link" data-undo ${todayLogs ? '' : 'disabled'}>Remove last log</button>
        </div>` : ''}

      ${editing ? '<button type="button" class="quiet-danger" data-archive>Archive habit</button>' : ''}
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
    syncDiff(form, diff);
    $('[data-repeat]').setAttribute('aria-checked', repeat);
    $('[data-stepper]').hidden = !repeat;
    $('[data-target]').textContent = target;
    $('[data-per]').textContent = `log${target === 1 ? '' : 's'} per ${cycle === 'weekly' ? 'week' : 'day'}`;
  }

  function close() {
    backdrop.classList.remove('open');
    setTimeout(() => backdrop.remove(), 450);
  }

  form.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.cycle) cycle = b.dataset.cycle;
    if (b.dataset.diff) diff = b.dataset.diff;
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
      difficulty: diff,
    });
    close();
  });

  backdrop.addEventListener('click', (e) => e.target === backdrop && close());

  sync();
  document.body.append(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('open'));
  if (!editing) setTimeout(() => form.elements.name.focus(), 250);
}

// ---------- Goal / to-do sheet ----------
export function openItemSheet({ kind, item, onSave, onDelete }) {
  const editing = !!item;
  const isGoal = kind === 'goal';
  let diff = item?.difficulty || 'easy';
  const locked = !!item?.doneAt; // a finished to-do keeps its size
  const noun = isGoal ? 'goal' : 'to-do';

  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  backdrop.innerHTML = `
    <form class="sheet" novalidate>
      <div class="sheet-head">
        <button type="button" class="ghost" data-cancel>Cancel</button>
        <h2>${editing ? `Edit ${noun}` : `New ${noun}`}</h2>
        <button type="submit" class="text-accent">${editing ? 'Save' : 'Add'}</button>
      </div>

      <label class="field">
        <span>${isGoal ? 'Goal' : 'To-do'}</span>
        <input name="name" maxlength="60" placeholder="${isGoal ? 'Run a half marathon' : 'Call the dentist'}" value="${esc(item?.name || '')}" required />
      </label>

      ${isGoal
        ? `<div class="note"><span class="yield big">+${GOAL_SIZE}</span><p>Reaching a goal builds ${GOAL_SIZE} buildings at once, a whole new neighbourhood.</p></div>`
        : locked ? `<div class="note"><span class="yield big">+${sizeOf(diff)}</span><p>Done. This built ${plural(sizeOf(diff))}.</p></div>` : diffPicker()}

      ${editing && onDelete ? `<button type="button" class="quiet-danger" data-delete>Delete ${noun}</button>` : ''}
    </form>`;

  const form = backdrop.querySelector('form');
  const close = () => {
    backdrop.classList.remove('open');
    setTimeout(() => backdrop.remove(), 450);
  };
  form.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.diff) diff = b.dataset.diff;
    if ('cancel' in b.dataset) close();
    if ('delete' in b.dataset && confirm(`Delete "${item.name}"?`)) {
      onDelete();
      close();
    }
    syncDiff(form, diff);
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
    onSave({ name, difficulty: diff });
    close();
  });
  backdrop.addEventListener('click', (e) => e.target === backdrop && close());
  syncDiff(form, diff);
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
      <div class="sheet-head">
        <span></span>
        <h2>Settings</h2>
        <button type="button" class="text-accent" data-close>Done</button>
      </div>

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

      <p class="build">Bloom · version ${__BUILD__} · ${__BUILT_AT__} UTC</p>
    </div>`;

  const close = () => {
    backdrop.classList.remove('open');
    setTimeout(() => backdrop.remove(), 450);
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
