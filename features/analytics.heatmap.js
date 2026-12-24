/**
 * Analítica: Heatmap tipo GitHub + desglose por Categoría, drill-down por
 * Subcategoría y Tipo, además de energía (alta, media, baja).
 */
import { addDaysISO, getTodayISO } from '../core/clock.service.js';
import { resolveTaxonomy, normalizeKey } from './taxonomy.catalog.js';

const SIN_SUBCATEGORIA = 'Sin subcategoría';
const SIN_TIPO = 'Sin tipo';

export function buildHeatmapData(state, days = 91) {
  const today = getTodayISO();
  const counts = new Map();

  for (const t of state.tasks || []) {
    if (!t.date) continue;
    const manualFocus = (t.timeLogs || [])
      .filter((log) => log.kind !== 'interruption')
      .reduce((sum, log) => sum + (Number(log.minutes) || 0), 0);
    const score = (t.status === 'done' ? 2 : 0) + (t.pomsDone || 0) + Math.floor(manualFocus / 25);
    if (score > 0) {
      counts.set(t.date, (counts.get(t.date) || 0) + score);
    }
  }

  const cells = [];
  for (let i = days - 1; i >= 0; i--) {
    const iso = addDaysISO(today, -i);
    const value = counts.get(iso) || 0;
    let level = 0;
    if (value >= 1) level = 1;
    if (value >= 3) level = 2;
    if (value >= 6) level = 3;
    if (value >= 9) level = 4;
    cells.push({ iso, value, level });
  }
  return cells;
}

function matchesName(rawValue, label, wanted) {
  if (!wanted || wanted === 'all') return true;
  const key = normalizeKey(wanted);
  return normalizeKey(rawValue) === key || normalizeKey(label) === key;
}

function addToBucket(map, key, extra, task) {
  const prev = map.get(key) || { ...extra, total: 0, done: 0, minutes: 0, poms: 0 };
  prev.total += 1;
  if (task.status === 'done') prev.done += 1;
  prev.minutes += task.durationMin || 0;
  prev.poms += task.pomsDone || 0;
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
  const manualMinutes = tasks.reduce((acc, t) => acc + (t.timeLogs || [])
    .filter((log) => log.kind !== 'interruption')
    .reduce((sum, log) => sum + (Number(log.minutes) || 0), 0), 0);
  const minutesDone = tasks.filter((t) => t.status === 'done').reduce((acc, t) => acc + (t.durationMin || 0), 0) + manualMinutes;
  return {
    total,
    done,
    floating,
    pomsDone,
    manualMinutes,
    minutesDone,
    completionRate: total ? Math.round((done / total) * 100) : 0
  };
}
