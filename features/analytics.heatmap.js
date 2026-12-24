/**
 * Analítica: Heatmap tipo GitHub + desglose por Categoría, drill-down por
 * Subcategoría y Tipo, además de energía (alta, media, baja).
 */
import { addDaysISO, getTodayISO, parseISODate, getWeekStartISO } from '../core/clock.service.js';
import { resolveTaxonomy, normalizeKey } from './taxonomy.catalog.js';

const SIN_SUBCATEGORIA = 'Sin subcategoría';
const SIN_TIPO = 'Sin tipo';
const MS_DAY = 86400000;

export const HEATMAP_RANGES = [
  { key: 'week', label: 'Semanal', description: 'Semana actual (7 días)' },
  { key: 'month', label: 'Mensual', description: 'Mes actual' },
  { key: 'quarter', label: 'Trimestral', description: 'Trimestre actual' },
  { key: 'half', label: 'Semestral', description: 'Semestre actual' },
  { key: 'year', label: 'Anual', description: 'Año actual' }
];

const RANGE_KEYS = new Set(HEATMAP_RANGES.map((r) => r.key));

function normalizeRangeKey(rangeKey) {
  return RANGE_KEYS.has(rangeKey) ? rangeKey : 'week';
}

function daysBetweenISO(aISO, bISO) {
  const a = parseISODate(aISO);
  const b = parseISODate(bISO);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / MS_DAY);
}

export function getISOWeeksInYear(year) {
  const thursdayOfDec28 = new Date(year, 11, 28);
  const dayNum = (thursdayOfDec28.getDay() + 6) % 7;
  thursdayOfDec28.setDate(thursdayOfDec28.getDate() - dayNum + 3);
  const jan4 = new Date(year, 0, 4);
  const jan4DayNum = (jan4.getDay() + 6) % 7;
  const firstThursday = new Date(year, 0, 4);
  firstThursday.setDate(firstThursday.getDate() - jan4DayNum + 3);
  return 1 + Math.round((thursdayOfDec28 - firstThursday) / (7 * MS_DAY));
}

function countWeekColumns(startISO, endISO) {
  let columns = 0;
  let cursor = getWeekStartISO(startISO);
  while (cursor <= endISO) {
    columns += 1;
    cursor = addDaysISO(cursor, 7);
  }
  return columns;
}

export function getPeriodBounds(rangeKey = 'week', todayISO = getTodayISO()) {
  const key = normalizeRangeKey(rangeKey);
  const dt = parseISODate(todayISO);
  const year = dt.getFullYear();
  const month = dt.getMonth();
  let start;
  let end;
  if (key === 'week') {
    start = parseISODate(getWeekStartISO(todayISO));
    end = parseISODate(addDaysISO(getWeekStartISO(todayISO), 6));
  } else if (key === 'month') {
    start = new Date(year, month, 1);
    end = new Date(year, month + 1, 0);
  } else if (key === 'quarter') {
    const q = Math.floor(month / 3);
    start = new Date(year, q * 3, 1);
    end = new Date(year, q * 3 + 3, 0);
  } else if (key === 'half') {
    const half = month < 6 ? 0 : 1;
    start = new Date(year, half * 6, 1);
    end = new Date(year, half * 6 + 6, 0);
  } else {
    start = new Date(year, 0, 1);
    end = new Date(year, 11, 31);
  }
  const startISO = getTodayISO(start);
  const endISO = getTodayISO(end);
  const totalDays = daysBetweenISO(startISO, endISO) + 1;
  const weeks = key === 'week'
    ? 1
    : key === 'year'
      ? getISOWeeksInYear(year)
      : countWeekColumns(startISO, endISO);
  const meta = HEATMAP_RANGES.find((r) => r.key === key);
  return {
    key,
    label: meta?.label || 'Semanal',
    description: meta?.description || '',
    startISO,
    endISO,
    todayISO,
    totalDays,
    weeks
  };
}

export function shiftPeriodAnchor(anchorISO, rangeKey, dir) {
  const key = normalizeRangeKey(rangeKey);
  const dt = parseISODate(anchorISO);
  const step = Number(dir) || 0;
  if (key === 'week') return addDaysISO(anchorISO, step * 7);
  if (key === 'month') return getTodayISO(new Date(dt.getFullYear(), dt.getMonth() + step, 1));
  if (key === 'quarter') return getTodayISO(new Date(dt.getFullYear(), dt.getMonth() + step * 3, 1));
  if (key === 'half') return getTodayISO(new Date(dt.getFullYear(), dt.getMonth() + step * 6, 1));
  return getTodayISO(new Date(dt.getFullYear() + step, dt.getMonth(), 1));
}

export function isCurrentPeriod(rangeKey, anchorISO = getTodayISO(), todayISO = getTodayISO()) {
  const anchorBounds = getPeriodBounds(rangeKey, anchorISO);
  const currentBounds = getPeriodBounds(rangeKey, todayISO);
  return anchorBounds.startISO === currentBounds.startISO && anchorBounds.endISO === currentBounds.endISO;
}

function emptyDayMetrics() {
  return { taskCount: 0, pomCount: 0, habitCount: 0, habitMinutes: 0, manualMinutes: 0, interruptionMinutes: 0 };
}

function buildDailyMetrics(state) {
  const map = new Map();
  for (const task of state?.tasks || []) {
    const fallbackDate = (task.status === 'done' || (Number(task.pomsDone) || 0) > 0)
      ? String(task.updatedAt || '').slice(0, 10)
      : '';
    const iso = task.date || fallbackDate;
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      const entry = map.get(iso) || emptyDayMetrics();
      if (task.status === 'done') entry.taskCount += 1;
      entry.pomCount += Math.max(0, Number(task.pomsDone) || 0);
      for (const log of task.timeLogs || []) {
        const minutes = Math.max(0, Number(log.minutes) || 0);
        if (log.kind === 'interruption') entry.interruptionMinutes += minutes;
        else entry.manualMinutes += minutes;
      }
      map.set(iso, entry);
    }
    for (const entryLog of task.recurringLog || []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(entryLog.date || '')) continue;
      const entry = map.get(entryLog.date) || emptyDayMetrics();
      entry.habitCount += 1;
      entry.habitMinutes += Math.max(0, Number(entryLog.minutes) || 0);
      map.set(entryLog.date, entry);
    }
  }
  return map;
}

function levelForValue(value) {
  if (value <= 0) return 0;
  if (value <= 2) return 1;
  if (value <= 4) return 2;
  if (value <= 7) return 3;
  return 4;
}

function makeHeatmapCell(iso, metrics, todayISO) {
  const m = metrics.get(iso) || emptyDayMetrics();
  const value = m.taskCount + m.pomCount + m.habitCount;
  const parts = [];
  if (m.taskCount) parts.push(`${m.taskCount} ${m.taskCount === 1 ? 'tarea hecha' : 'tareas hechas'}`);
  if (m.pomCount) parts.push(`${m.pomCount} ${m.pomCount === 1 ? 'pomodoro' : 'pomodoros'}`);
  if (m.habitCount) parts.push(`${m.habitCount} ${m.habitCount === 1 ? 'hábito' : 'hábitos'}${m.habitMinutes ? ` (${m.habitMinutes}m)` : ''}`);
  if (m.manualMinutes) parts.push(`${m.manualMinutes}m tiempo real`);
  if (m.interruptionMinutes) parts.push(`${m.interruptionMinutes}m interrupción`);
  const summary = parts.length ? parts.join(' · ') : 'Sin actividad';
  return {
    iso,
    ...m,
    value,
    level: levelForValue(value),
    future: iso > todayISO,
    summary,
    title: `${iso} · ${summary}`
  };
}

function buildCalendarColumns(bounds, metrics, todayISO) {
  const start = parseISODate(bounds.startISO);
  const columns = [];
  if (bounds.key === 'year') {
    const week1StartISO = getWeekStartISO(`${start.getFullYear()}-01-04`);
    const totalWeeks = getISOWeeksInYear(start.getFullYear());
    for (let w = 0; w < totalWeeks; w++) {
      const weekStart = addDaysISO(week1StartISO, w * 7);
      const col = [];
      for (let d = 0; d < 7; d++) {
        const iso = addDaysISO(weekStart, d);
        col.push(iso >= bounds.startISO && iso <= bounds.endISO
          ? makeHeatmapCell(iso, metrics, todayISO)
          : null);
      }
      columns.push(col);
    }
    return columns;
  }
  let cursor = getWeekStartISO(bounds.startISO);
  const lastWeekStart = getWeekStartISO(bounds.endISO);
  while (cursor <= lastWeekStart) {
    const col = [];
    for (let d = 0; d < 7; d++) {
      const iso = addDaysISO(cursor, d);
      col.push(iso >= bounds.startISO && iso <= bounds.endISO
        ? makeHeatmapCell(iso, metrics, todayISO)
        : null);
    }
    columns.push(col);
    cursor = addDaysISO(cursor, 7);
  }
  return columns;
}

function buildMonthLabels(columns) {
  const labels = [];
  let lastMonth = null;
  columns.forEach((col, index) => {
    const first = col.find(Boolean);
    if (!first) return;
    const monthKey = first.iso.slice(0, 7);
    if (monthKey !== lastMonth) {
      const dt = parseISODate(first.iso);
      labels.push({
        col: index,
        label: dt.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '')
      });
      lastMonth = monthKey;
    }
  });
  return labels;
}

function summarizeRange(cells, metrics, bounds, todayISO) {
  const summary = {
    doneTasks: 0,
    pomsDone: 0,
    habitCompletions: 0,
    habitMinutes: 0,
    manualMinutes: 0,
    interruptionMinutes: 0,
    activeDays: 0,
    bestDay: null,
    streak: 0
  };
  for (const cell of cells) {
    summary.doneTasks += cell.taskCount;
    summary.pomsDone += cell.pomCount;
    summary.habitCompletions += cell.habitCount;
    summary.habitMinutes += cell.habitMinutes;
    summary.manualMinutes += cell.manualMinutes;
    summary.interruptionMinutes += cell.interruptionMinutes;
    if (cell.value > 0) {
      summary.activeDays += 1;
      if (!summary.bestDay || cell.value > summary.bestDay.value) {
        summary.bestDay = { iso: cell.iso, value: cell.value };
      }
    }
  }
  const valueOf = (iso) => {
    const m = metrics.get(iso);
    return m ? m.taskCount + m.pomCount + m.habitCount : 0;
  };
  let cursor = todayISO < bounds.endISO ? todayISO : bounds.endISO;
  if (cursor < bounds.startISO) return summary;
  if (valueOf(cursor) === 0) cursor = addDaysISO(cursor, -1);
  while (cursor >= bounds.startISO && valueOf(cursor) > 0) {
    summary.streak += 1;
    cursor = addDaysISO(cursor, -1);
  }
  return summary;
}

export function buildHeatmapRange(state, rangeKey = 'week', anchorISO = getTodayISO(), todayISO = getTodayISO()) {
  const bounds = getPeriodBounds(rangeKey, anchorISO);
  const metrics = buildDailyMetrics(state);
  const cells = [];
  let cursor = bounds.startISO;
  while (cursor <= bounds.endISO) {
    cells.push(makeHeatmapCell(cursor, metrics, todayISO));
    cursor = addDaysISO(cursor, 1);
  }
  const mode = bounds.key === 'week' ? 'week' : 'calendar';
  const columns = mode === 'calendar' ? buildCalendarColumns(bounds, metrics, todayISO) : null;
  return {
    ...bounds,
    anchorISO,
    todayISO,
    mode,
    cells,
    columns,
    monthLabels: columns ? buildMonthLabels(columns) : [],
    summary: summarizeRange(cells, metrics, bounds, todayISO)
  };
}

export function buildHeatmapData(state, daysOrRange = 65, todayISO = getTodayISO()) {
  if (typeof daysOrRange === 'string') {
    return buildHeatmapRange(state, daysOrRange, todayISO, todayISO).cells;
  }
  const days = Math.max(1, Math.floor(Number(daysOrRange) || 65));
  const metrics = buildDailyMetrics(state);
  const cells = [];
  for (let i = days - 1; i >= 0; i--) {
    const iso = addDaysISO(todayISO, -i);
    cells.push(makeHeatmapCell(iso, metrics, todayISO));
  }
  return cells;
}

function metricsBetween(metrics, startISO, endISO) {
  const total = emptyDayMetrics();
  let cursor = startISO;
  while (cursor <= endISO) {
    const day = metrics.get(cursor);
    if (day) {
      total.taskCount += day.taskCount;
      total.pomCount += day.pomCount;
      total.habitCount += day.habitCount;
      total.habitMinutes += day.habitMinutes;
      total.manualMinutes += day.manualMinutes;
      total.interruptionMinutes += day.interruptionMinutes;
    }
    cursor = addDaysISO(cursor, 1);
  }
  return total;
}

function makeTrendPoint(label, startISO, endISO, data) {
  const total = data.taskCount + data.pomCount + data.habitCount;
  return {
    label,
    startISO,
    endISO,
    taskCount: data.taskCount,
    pomCount: data.pomCount,
    habitCount: data.habitCount,
    habitMinutes: data.habitMinutes,
    manualMinutes: data.manualMinutes,
    total
  };
}

export function buildActivityTrend(state, rangeKey = 'week', anchorISO = getTodayISO()) {
  const bounds = getPeriodBounds(rangeKey, anchorISO);
  const metrics = buildDailyMetrics(state);
  const points = [];

  if (bounds.key === 'week' || bounds.key === 'month') {
    let cursor = bounds.startISO;
    while (cursor <= bounds.endISO) {
      const dt = parseISODate(cursor);
      const label = bounds.key === 'week'
        ? dt.toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '')
        : String(dt.getDate());
      points.push(makeTrendPoint(label, cursor, cursor, metrics.get(cursor) || emptyDayMetrics()));
      cursor = addDaysISO(cursor, 1);
    }
  } else if (bounds.key === 'quarter') {
    let weekStart = getWeekStartISO(bounds.startISO);
    while (weekStart <= bounds.endISO) {
      const weekEnd = addDaysISO(weekStart, 6);
      const clippedStart = weekStart < bounds.startISO ? bounds.startISO : weekStart;
      const clippedEnd = weekEnd > bounds.endISO ? bounds.endISO : weekEnd;
      const dt = parseISODate(clippedStart);
      const label = `${dt.getDate()}/${dt.getMonth() + 1}`;
      points.push(makeTrendPoint(label, clippedStart, clippedEnd, metricsBetween(metrics, clippedStart, clippedEnd)));
      weekStart = addDaysISO(weekStart, 7);
    }
  } else {
    const startDt = parseISODate(bounds.startISO);
    const endDt = parseISODate(bounds.endISO);
    for (let y = startDt.getFullYear(), m = startDt.getMonth(); y < endDt.getFullYear() || (y === endDt.getFullYear() && m <= endDt.getMonth()); ) {
      const monthStart = getTodayISO(new Date(y, m, 1));
      const monthEnd = getTodayISO(new Date(y, m + 1, 0));
      const clippedStart = monthStart < bounds.startISO ? bounds.startISO : monthStart;
      const clippedEnd = monthEnd > bounds.endISO ? bounds.endISO : monthEnd;
      const label = new Date(y, m, 1).toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');
      points.push(makeTrendPoint(label, clippedStart, clippedEnd, metricsBetween(metrics, clippedStart, clippedEnd)));
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
  }

  const maxTotal = Math.max(1, ...points.map((p) => p.total));
  return {
    key: bounds.key,
    label: bounds.label,
    startISO: bounds.startISO,
    endISO: bounds.endISO,
    granularity: bounds.key === 'week' ? 'day' : bounds.key === 'month' ? 'day' : bounds.key === 'quarter' ? 'week' : 'month',
    maxTotal,
    points
  };
}

export function buildRecurringBreakdown(state) {
  const groups = new Map();
  for (const task of state?.tasks || []) {
    const log = Array.isArray(task.recurringLog) ? task.recurringLog : [];
    if (!task.recurring && !log.length) continue;
    const tax = resolveTaxonomy(task);
    const current = groups.get(task.id) || {
      taskId: task.id,
      title: task.title,
      categoryLabel: tax.categoryLabel,
      subcategoryLabel: tax.subcategoryLabel,
      completions: 0,
      totalMinutes: 0,
      lastDate: null,
      active: Boolean(task.recurring)
    };
    current.title = task.title;
    current.categoryLabel = tax.categoryLabel;
    current.subcategoryLabel = tax.subcategoryLabel;
    current.active = Boolean(task.recurring);
    for (const entry of log) {
      current.completions += 1;
      current.totalMinutes += Math.max(0, Number(entry.minutes) || 0);
      if (!current.lastDate || entry.date > current.lastDate) current.lastDate = entry.date;
    }
    groups.set(task.id, current);
  }
  return Array.from(groups.values())
    .filter((item) => item.completions > 0 || item.active)
    .sort((a, b) => b.totalMinutes - a.totalMinutes || b.completions - a.completions || a.title.localeCompare(b.title, 'es'));
}

const WEEKDAY_LABELS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function buildWeekdayPattern(state) {
  const metrics = buildDailyMetrics(state);
  const buckets = WEEKDAY_LABELS.map((label, weekday) => ({
    weekday,
    label,
    taskCount: 0,
    pomCount: 0,
    habitCount: 0,
    manualMinutes: 0,
    total: 0
  }));
  for (const [iso, day] of metrics) {
    const jsDay = parseISODate(iso).getDay();
    const weekday = jsDay === 0 ? 6 : jsDay - 1;
    const bucket = buckets[weekday];
    bucket.taskCount += day.taskCount;
    bucket.pomCount += day.pomCount;
    bucket.habitCount += day.habitCount;
    bucket.manualMinutes += day.manualMinutes;
    bucket.total += day.taskCount + day.pomCount + day.habitCount;
  }
  return {
    maxTotal: Math.max(1, ...buckets.map((b) => b.total)),
    buckets
  };
}

const TIME_SLOTS = [
  { key: 'early', label: '00–06', start: 0, end: 6 },
  { key: 'morning', label: '06–12', start: 6, end: 12 },
  { key: 'midday', label: '12–15', start: 12, end: 15 },
  { key: 'afternoon', label: '15–19', start: 15, end: 19 },
  { key: 'evening', label: '19–24', start: 19, end: 24 }
];

function hourFromHM(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour;
}

export function buildTimeSlotPattern(state) {
  const buckets = TIME_SLOTS.map((slot) => ({
    ...slot,
    activity: 0,
    minutes: 0,
    taskCount: 0,
    pomCount: 0
  }));
  const add = (hour, field, amount = 1) => {
    if (hour === null || hour < 0 || hour > 23) return;
    const bucket = buckets.find((b) => hour >= b.start && hour < b.end);
    if (bucket) bucket[field] += amount;
  };
  for (const task of state?.tasks || []) {
    let hour = hourFromHM(task.startTime);
    if (hour === null && task.status === 'done' && task.updatedAt) {
      const parsed = new Date(task.updatedAt);
      if (!Number.isNaN(parsed.getTime())) hour = parsed.getHours();
    }
    if (hour !== null) {
      if (task.status === 'done') {
        add(hour, 'taskCount', 1);
        add(hour, 'activity', 1);
      }
      const poms = Math.max(0, Number(task.pomsDone) || 0);
      if (poms > 0) {
        add(hour, 'pomCount', poms);
        add(hour, 'activity', poms);
      }
    }
    for (const log of task.timeLogs || []) {
      const logHour = hourFromHM(log.startTime);
      if (logHour === null) continue;
      const minutes = Math.max(0, Number(log.minutes) || 0);
      add(logHour, 'minutes', minutes);
      if (minutes > 0) add(logHour, 'activity', 1);
    }
  }
  return {
    maxActivity: Math.max(1, ...buckets.map((b) => b.activity)),
    maxMinutes: Math.max(1, ...buckets.map((b) => b.minutes)),
    buckets
  };
}

function matchesName(rawValue, label, wanted) {
  if (!wanted || wanted === 'all') return true;
  const key = normalizeKey(wanted);
  return normalizeKey(rawValue) === key || normalizeKey(label) === key;
}

function addToBucket(map, key, extra, task) {
  const prev = map.get(key) || { ...extra, total: 0, done: 0, minutes: 0, poms: 0, habitCount: 0, habitMinutes: 0 };
  prev.total += 1;
  if (task.status === 'done') prev.done += 1;
  prev.minutes += task.durationMin || 0;
  prev.poms += task.pomsDone || 0;
  if (Array.isArray(task.recurringLog) && task.recurringLog.length) {
    prev.habitCount += task.recurringLog.length;
    prev.habitMinutes += task.recurringLog.reduce((sum, entry) => sum + (Number(entry.minutes) || 0), 0);
  }
  map.set(key, prev);
}

export function buildCategoryBreakdown(state) {
  const map = new Map();
  for (const task of state.tasks || []) {
    const tax = resolveTaxonomy(task);
    addToBucket(map, tax.categoryLabel, { category: tax.categoryLabel }, task);
  }
  return Array.from(map.values()).sort((a, b) =>
    b.total - a.total || a.category.localeCompare(b.category, 'es')
  );
}

export function buildSubcategoryBreakdown(state, category = null) {
  const categoryFilter = typeof category === 'object' && category
    ? category.category
    : category;
  const map = new Map();
  for (const task of state.tasks || []) {
    const tax = resolveTaxonomy(task);
    if (!matchesName(tax.category, tax.categoryLabel, categoryFilter)) continue;
    const sub = tax.subcategoryLabel || SIN_SUBCATEGORIA;
    addToBucket(map, `${tax.categoryLabel}||${sub}`, { category: tax.categoryLabel, subcategory: sub, label: sub }, task);
  }
  return Array.from(map.values()).sort((a, b) =>
    b.total - a.total || a.label.localeCompare(b.label, 'es')
  );
}

export function buildTypeBreakdown(state, category = null, subcategory = null) {
  let categoryFilter = category;
  let subcategoryFilter = subcategory;
  if (typeof category === 'object' && category) {
    categoryFilter = category.category;
    subcategoryFilter = category.subcategory;
  }
  const map = new Map();
  for (const task of state.tasks || []) {
    const tax = resolveTaxonomy(task);
    if (!matchesName(tax.category, tax.categoryLabel, categoryFilter)) continue;
    const sub = tax.subcategoryLabel || SIN_SUBCATEGORIA;
    if (!matchesName(tax.subcategoryLabel, sub, subcategoryFilter)) continue;
    const type = tax.typeLabel || SIN_TIPO;
    addToBucket(map, `${tax.categoryLabel}||${sub}||${type}`, {
      category: tax.categoryLabel,
      subcategory: sub,
      type,
      label: type
    }, task);
  }
  return Array.from(map.values()).sort((a, b) =>
    b.total - a.total || a.label.localeCompare(b.label, 'es')
  );
}

export function buildTaxonomyBreakdown(state, filter = {}) {
  return {
    categories: buildCategoryBreakdown(state),
    subcategories: buildSubcategoryBreakdown(state, filter.category || null),
    types: buildTypeBreakdown(state, filter.category || null, filter.subcategory || null)
  };
}

export function buildEnergyBreakdown(state) {
  const buckets = {
    alta: { energy: 'alta', label: 'Alta', total: 0, done: 0 },
    media: { energy: 'media', label: 'Media', total: 0, done: 0 },
    baja: { energy: 'baja', label: 'Baja', total: 0, done: 0 }
  };
  for (const t of state.tasks || []) {
    const key = buckets[t.energy] ? t.energy : 'media';
    buckets[key].total += 1;
    if (t.status === 'done') buckets[key].done += 1;
  }
  return Object.values(buckets);
}

export function computeKpis(state) {
  const tasks = state.tasks || [];
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === 'done').length;
  const floating = tasks.filter((t) => t.date === null && t.status !== 'done').length;
  const pomsDone = tasks.reduce((acc, t) => acc + (t.pomsDone || 0), 0);
  let manualMinutes = 0;
  let interruptionMinutes = 0;
  let recurringCompletions = 0;
  let recurringMinutes = 0;
  for (const t of tasks) {
    for (const log of t.timeLogs || []) {
      const mins = Math.max(0, Number(log.minutes) || 0);
      if (log.kind === 'interruption') interruptionMinutes += mins;
      else manualMinutes += mins;
    }
    for (const entry of t.recurringLog || []) {
      recurringCompletions += 1;
      recurringMinutes += Math.max(0, Number(entry.minutes) || 0);
    }
  }
  const minutesDone = tasks.filter((t) => t.status === 'done').reduce((acc, t) => acc + (t.durationMin || 0), 0)
    + manualMinutes + recurringMinutes;
  return {
    total,
    done,
    floating,
    pomsDone,
    manualMinutes,
    interruptionMinutes,
    recurringCompletions,
    recurringMinutes,
    minutesDone,
    completionRate: total ? Math.round((done / total) * 100) : 0
  };
}
