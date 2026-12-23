/**
 * Analítica: Heatmap tipo GitHub + desglose por categoría y tipo de energía.
 */
import { addDaysISO, getTodayISO } from '../core/clock.service.js';

export function buildHeatmapData(state, days = 91) {
  const today = getTodayISO();
  const counts = new Map();

  for (const t of state.tasks || []) {
    if (!t.date) continue;
    const score = (t.status === 'done' ? 2 : 0) + (t.pomsDone || 0);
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

export function buildCategoryBreakdown(state) {
  const map = new Map();
  for (const t of state.tasks || []) {
    const cat = t.category || 'General';
    const prev = map.get(cat) || { category: cat, total: 0, done: 0, minutes: 0, poms: 0 };
    prev.total += 1;
    if (t.status === 'done') prev.done += 1;
    prev.minutes += t.durationMin || 0;
    prev.poms += t.pomsDone || 0;
    map.set(cat, prev);
  }
  return Array.from(map.values()).sort((a, b) => b.total - a.total);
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
  const minutesDone = tasks.filter((t) => t.status === 'done').reduce((acc, t) => acc + (t.durationMin || 0), 0);
  return {
    total,
    done,
    floating,
    pomsDone,
    minutesDone,
    completionRate: total ? Math.round((done / total) * 100) : 0
  };
}
