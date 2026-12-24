/**
 * Planificador día / semana / mes + click-to-schedule + límite suave de activas + Ventana Flexible.
 */
import { addDaysISO, getWeekStartISO, parseISODate, getTodayISO } from '../core/clock.service.js';
import { getTasksForDate } from './tasks.service.js';

export function getDaySettings(state, dateISO) {
  const raw = (state.dailySettings || {})[dateISO] || {};
  return {
    flexibleWindow: Boolean(raw.flexibleWindow),
    notes: String(raw.notes || '')
  };
}

export function updateDaySettings(state, dateISO, patch) {
  const prev = getDaySettings(state, dateISO);
  return {
    ...state,
    dailySettings: {
      ...(state.dailySettings || {}),
      [dateISO]: { ...prev, ...patch }
    }
  };
}

export function toggleFlexibleWindow(state, dateISO) {
  const prev = getDaySettings(state, dateISO);
  return updateDaySettings(state, dateISO, { flexibleWindow: !prev.flexibleWindow });
}

export function getWipStatus(state) {
  const limit = state.preferences?.wipLimit || 5;
  const floatingPending = (state.tasks || []).filter((t) => t.date === null && t.status !== 'done' && !t.parentId).length;
  return {
    count: floatingPending,
    limit,
    over: floatingPending > limit
  };
}

export function getWeekDates(anchorISO) {
  const start = getWeekStartISO(anchorISO);
  return Array.from({ length: 7 }, (_, i) => addDaysISO(start, i));
}

export function getMonthGrid(anchorISO) {
  const dt = parseISODate(anchorISO);
  const year = dt.getFullYear();
  const month = dt.getMonth();
  const firstDay = new Date(year, month, 1);
  const startOffset = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1; // Lunes primero
  const gridStart = new Date(year, month, 1 - startOffset);

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const cur = new Date(gridStart);
    cur.setDate(gridStart.getDate() + i);
    const iso = getTodayISO(cur);
    cells.push({
      iso,
      day: cur.getDate(),
      inMonth: cur.getMonth() === month
    });
  }
  return {
    year,
    month,
    monthLabel: firstDay.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' }),
    cells
  };
}

export function buildDaySummary(state, dateISO) {
  const tasks = getTasksForDate(state, dateISO);
  const done = tasks.filter((t) => t.status === 'done').length;
  const pomsDone = tasks.reduce((sum, t) => sum + (t.pomsDone || 0), 0);
  const totalMin = tasks.reduce((sum, t) => sum + (t.durationMin || 0), 0);
  const settings = getDaySettings(state, dateISO);
  return {
    dateISO,
    tasks,
    total: tasks.length,
    done,
    pomsDone,
    totalMin,
    flexibleWindow: settings.flexibleWindow,
    notes: settings.notes
  };
}
