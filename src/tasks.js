// Goals and to-dos. Each function changes `state` in place; the caller saves it.
import { dateKey, localStamp } from './schedule.js';

// How many buildings a finished item adds to the town.
export const SIZES = { easy: 1, medium: 3, hard: 5 };
export const GOAL_SIZE = 10;
export const DIFFICULTIES = ['easy', 'medium', 'hard'];

export const sizeOf = (difficulty) => SIZES[difficulty] || 1;
const cleanDifficulty = (d) => (DIFFICULTIES.includes(d) ? d : 'easy');
const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const isToday = (stamp, now) => !!stamp && stamp.startsWith(dateKey(now));

// ---------- To-dos ----------
export function addTodo(state, { name, difficulty }, now = new Date()) {
  const todo = { id: newId('t'), name: name.trim().slice(0, 60), difficulty: cleanDifficulty(difficulty), createdAt: dateKey(now), doneAt: null };
  state.todos.push(todo);
  return todo;
}

export function updateTodo(state, id, { name, difficulty }) {
  const t = state.todos.find((x) => x.id === id);
  if (!t) return;
  t.name = name.trim().slice(0, 60);
  // A finished to-do keeps the size it was built with.
  if (!t.doneAt) t.difficulty = cleanDifficulty(difficulty);
}

export function completeTodo(state, id, now = new Date()) {
  const t = state.todos.find((x) => x.id === id);
  if (t && !t.doneAt) t.doneAt = localStamp(now);
  return t;
}

// Undo is allowed for today only, like habit logs.
export function reopenTodo(state, id, now = new Date()) {
  const t = state.todos.find((x) => x.id === id);
  if (!t || !isToday(t.doneAt, now)) return false;
  t.doneAt = null;
  return true;
}

// Only open to-dos (or ones finished today) can be deleted: older ones are part of the town.
export function deleteTodo(state, id, now = new Date()) {
  const t = state.todos.find((x) => x.id === id);
  if (!t || (t.doneAt && !isToday(t.doneAt, now))) return false;
  state.todos = state.todos.filter((x) => x.id !== id);
  return true;
}

// ---------- Goals ----------
export function addGoal(state, { name }, now = new Date()) {
  const goal = { id: newId('g'), name: name.trim().slice(0, 60), createdAt: dateKey(now), doneAt: null };
  state.goals.push(goal);
  return goal;
}

export function updateGoal(state, id, { name }) {
  const g = state.goals.find((x) => x.id === id);
  if (g) g.name = name.trim().slice(0, 60);
}

export function completeGoal(state, id, now = new Date()) {
  const g = state.goals.find((x) => x.id === id);
  if (g && !g.doneAt) g.doneAt = localStamp(now);
  return g;
}

export function reopenGoal(state, id, now = new Date()) {
  const g = state.goals.find((x) => x.id === id);
  if (!g || !isToday(g.doneAt, now)) return false;
  g.doneAt = null;
  return true;
}

export function deleteGoal(state, id, now = new Date()) {
  const g = state.goals.find((x) => x.id === id);
  if (!g || (g.doneAt && !isToday(g.doneAt, now))) return false;
  state.goals = state.goals.filter((x) => x.id !== id);
  return true;
}

export const canUndo = (item, now = new Date()) => isToday(item.doneAt, now);
