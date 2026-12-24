/**
 * Arrastre de pendientes: pasa tareas vencidas a flotantes y reubica hoy /
 * próximos días respetando la ventana horaria de cada día y los bloques fijos.
 */
import { addDaysISO } from '../core/clock.service.js';

export const DAY_WINDOW = { start: 8 * 60, end: 20 * 60 };
export const FLEX_WINDOW = { start: 7 * 60, end: 22 * 60 };
export const MAX_RESCHEDULE_DAYS = 14;

function pad2(n) {
  return String(Math.floor(Math.max(0, n))).padStart(2, '0');
}

export function parseHM(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatHM(minutes) {
  const safe = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${pad2(Math.floor(safe / 60))}:${pad2(safe % 60)}`;
}

function durationOf(task) {
  return Math.max(5, Math.min(720, Number(task?.durationMin) || 30));
}

function isPending(task) {
  return task && task.status !== 'done' && task.status !== 'cancelled';
}

export function isOverduePending(task, todayISO) {
  return Boolean(task && task.date && task.date < todayISO && !task.recurring && isPending(task));
}

export function rollRecurringTasks(state, todayISO) {
  let changed = false;
  const now = new Date().toISOString();
  const tasks = (state?.tasks || []).map((t) => {
    if (!t.recurring || !t.date || t.date >= todayISO) return t;
    changed = true;
    return { ...t, date: todayISO, status: 'pending', updatedAt: now };
  });
  return changed ? { ...state, tasks } : state;
}

export function findOverdueTasks(state, todayISO) {
  return (state?.tasks || [])
    .filter((t) => isOverduePending(t, todayISO))
    .sort((a, b) => (a.date || '').localeCompare(b.date || '')
      || (a.startTime || '99:99').localeCompare(b.startTime || '99:99')
      || (a.createdAt || '').localeCompare(b.createdAt || ''));
}

export function carryOverdueToFloating(state, todayISO) {
  const overdue = findOverdueTasks(state, todayISO);
  if (!overdue.length) return state;
  const ids = new Set(overdue.map((t) => t.id));
  const now = new Date().toISOString();
  return {
    ...state,
    tasks: (state.tasks || []).map((t) => (
      ids.has(t.id) ? { ...t, date: null, updatedAt: now } : t
    ))
  };
}

function windowForDate(state, dateISO) {
  const flexible = Boolean(state?.dailySettings?.[dateISO]?.flexibleWindow);
  return flexible ? FLEX_WINDOW : DAY_WINDOW;
}

function scheduledIntervals(tasks, dateISO) {
  const out = [];
  for (const t of tasks) {
    if (t.date !== dateISO || t.status === 'cancelled') continue;
    const start = parseHM(t.startTime);
    if (start === null) continue;
    out.push({
      id: t.id,
      start,
      end: start + durationOf(t)
    });
  }
  return out;
}

function freeGaps(occupied, winStart, winEnd) {
  const clipped = occupied
    .map((i) => [Math.max(winStart, i.start), Math.min(winEnd, i.end)])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const gaps = [];
  let cursor = winStart;
  for (const [s, e] of clipped) {
    if (s > cursor) gaps.push([cursor, Math.min(s, winEnd)]);
    cursor = Math.max(cursor, e);
    if (cursor >= winEnd) break;
  }
  if (cursor < winEnd) gaps.push([cursor, winEnd]);
  return gaps.filter(([s, e]) => e - s > 0);
}

function findSlot(gaps, duration, preferred = null) {
  if (preferred !== null) {
    for (const [s, e] of gaps) {
      if (preferred >= s && preferred + duration <= e) return preferred;
    }
  }
  for (const [s, e] of gaps) {
    if (e - s >= duration) return s;
  }
  return null;
}

function intervalFor(task, start) {
  return { id: task.id, start, end: start + durationOf(task) };
}

/**
 * Programa las tareas seleccionadas en hoy. Si hoy no hay hueco, desplaza las
 * tareas pendientes ya programadas (de más tarde a más temprano) y reubica lo
 * que no quepa en los próximos días; si en 14 días no hay hueco, queda flotante.
 */
export function scheduleCarryoverToday(state, todayISO, taskIds, options = {}) {
  const maxDays = Math.max(1, Number(options.maxDays) || MAX_RESCHEDULE_DAYS);
  const wanted = new Set(taskIds || []);
  const working = (state.tasks || []).map((t) => ({ ...t }));
  const now = new Date().toISOString();

  const incoming = working
    .filter((t) => wanted.has(t.id) && isPending(t) && (!t.date || t.date < todayISO))
    .sort((a, b) => {
      const pa = parseHM(a.startTime);
      const pb = parseHM(b.startTime);
      if (pa !== null && pb !== null) return pa - pb || durationOf(b) - durationOf(a);
      if (pa !== null) return -1;
      if (pb !== null) return 1;
      return durationOf(b) - durationOf(a) || (a.createdAt || '').localeCompare(b.createdAt || '');
    });

  if (!incoming.length) {
    return {
      state: { ...state, tasks: working },
      scheduledTodayIds: [],
      rescheduled: [],
      leftFloatingIds: [],
      bumpedIds: []
    };
  }

  const incomingIds = new Set(incoming.map((t) => t.id));
  const fixedToday = scheduledIntervals(
    working.filter((t) => t.date === todayISO && t.status === 'done'),
    todayISO
  );
  let residentPending = working
    .filter((t) => t.date === todayISO && isPending(t) && !incomingIds.has(t.id) && parseHM(t.startTime) !== null)
    .map((t) => ({ task: t, start: parseHM(t.startTime), end: parseHM(t.startTime) + durationOf(t) }));

  const placedToday = new Map();
  const bumped = [];
  const unplacedIncoming = [];
  const win = windowForDate(state, todayISO);

  function occupiedToday() {
    return [
      ...fixedToday,
      ...residentPending.map((r) => intervalFor(r.task, r.start)),
      ...Array.from(placedToday.entries()).map(([id, start]) => {
        const task = working.find((t) => t.id === id);
        return intervalFor(task, start);
      })
    ];
  }

  for (const task of incoming) {
    const duration = durationOf(task);
    const preferred = parseHM(task.startTime);
    let slot = findSlot(freeGaps(occupiedToday(), win.start, win.end), duration, preferred);
    while (slot === null && residentPending.length) {
      // Desplaza la tarea pendiente más tardía de hoy para hacer espacio.
      let victimIdx = 0;
      for (let i = 1; i < residentPending.length; i++) {
        if (residentPending[i].start > residentPending[victimIdx].start
          || (residentPending[i].start === residentPending[victimIdx].start
            && residentPending[i].end > residentPending[victimIdx].end)) {
          victimIdx = i;
        }
      }
      const [victim] = residentPending.splice(victimIdx, 1);
      bumped.push(victim.task);
      slot = findSlot(freeGaps(occupiedToday(), win.start, win.end), duration, preferred);
    }
    if (slot === null) unplacedIncoming.push(task);
    else placedToday.set(task.id, slot);
  }

  // Intenta recolocar lo desplazado en los huecos restantes de hoy.
  const bumpedIds = new Set(bumped.map((t) => t.id));
  const bumpedStillUnplaced = [];
  const bumpedSorted = [...bumped].sort((a, b) => (
    (parseHM(a.startTime) ?? 0) - (parseHM(b.startTime) ?? 0)
  ));
  for (const task of bumpedSorted) {
    const preferred = parseHM(task.startTime);
    const slot = findSlot(freeGaps(occupiedToday(), win.start, win.end), durationOf(task), preferred);
    if (slot === null) bumpedStillUnplaced.push(task);
    else placedToday.set(task.id, slot);
  }

  for (const task of incoming) {
    const slot = placedToday.get(task.id);
    if (slot !== undefined) {
      task.date = todayISO;
      task.startTime = formatHM(slot);
      task.updatedAt = now;
    }
  }

  for (const task of bumped) {
    const slot = placedToday.get(task.id);
    if (slot !== undefined) {
      task.date = todayISO;
      task.startTime = formatHM(slot);
      task.updatedAt = now;
    }
  }

  const needsFuture = [...unplacedIncoming, ...bumpedStillUnplaced];
  const rescheduled = [];
  const leftFloating = [];
  for (const task of needsFuture) {
    const preferred = parseHM(task.startTime);
    let placed = false;
    for (let offset = 1; offset <= maxDays && !placed; offset++) {
      const dateISO = addDaysISO(todayISO, offset);
      const dayWin = windowForDate(state, dateISO);
      const occupied = scheduledIntervals(working, dateISO);
      const slot = findSlot(freeGaps(occupied, dayWin.start, dayWin.end), durationOf(task), preferred);
      if (slot === null) continue;
      task.date = dateISO;
      task.startTime = formatHM(slot);
      task.updatedAt = now;
      rescheduled.push({ id: task.id, date: task.date, startTime: task.startTime });
      placed = true;
    }
    if (!placed) {
      task.date = null;
      task.startTime = '';
      task.updatedAt = now;
      leftFloating.push(task.id);
    }
  }

  const scheduledTodayIds = Array.from(placedToday.keys());
  return {
    state: { ...state, tasks: working },
    scheduledTodayIds,
    rescheduled,
    leftFloatingIds: leftFloating,
    bumpedIds: Array.from(bumpedIds)
  };
}
