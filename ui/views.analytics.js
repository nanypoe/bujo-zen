/**
 * Vista Analítica: Heatmap GitHub + KPIs + desglose por Categoría con
 * drill-down interactivo a Subcategoría y Tipo, además de energía.
 */
import {
  buildHeatmapData,
  buildCategoryBreakdown,
  buildSubcategoryBreakdown,
  buildTypeBreakdown,
  buildEnergyBreakdown,
  computeKpis
} from '../features/analytics.heatmap.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderBars(items, { activeKey = '', keyField, actionDataset, emptyText, showPoms = false, interactive = true }) {
  if (!items.length) return `<div class="empty-state">${esc(emptyText)}</div>`;
  const max = Math.max(1, ...items.map((item) => item.total));
  return items.map((item) => {
    const key = item[keyField];
    const active = activeKey && activeKey === key;
    const pct = Math.round((item.total / max) * 100);
    const dataset = actionDataset(item);
    const poms = showPoms ? ` · ${item.poms} pom` : '';
    const inner = `
      <span class="bar-label"><span>${esc(item.label || item.category)}</span><span class="tabular">${item.done}/${item.total}${poms}</span></span>
      <span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span>`;
    if (!interactive) return `<div class="bar-row">${inner}</div>`;
    return `
      <button class="bar-row bar-row-btn ${active ? 'bar-row-active' : ''}" type="button" ${dataset}>
        ${inner}
      </button>`;
  }).join('');
}

export function renderAnalyticsView(state, ui = {}) {
  const kpi = computeKpis(state);
  const heatmap = buildHeatmapData(state, 91);
  const cats = buildCategoryBreakdown(state);
  const energies = buildEnergyBreakdown(state);
  const activeCategory = ui.analyticsCategory || '';
  const activeSubcategory = ui.analyticsSubcategory || '';
  const subcats = activeCategory ? buildSubcategoryBreakdown(state, activeCategory) : [];
  const types = activeCategory
    ? buildTypeBreakdown(state, activeCategory, activeSubcategory || null)
    : [];

  return `
    <div class="kpi-grid">
      <div class="card">
        <div class="card-title">Completadas</div>
        <div class="kpi-value tabular">${kpi.done} / ${kpi.total}</div>
        <div class="kpi-sub">${kpi.completionRate}% de avance</div>
      </div>
      <div class="card">
        <div class="card-title">Pomodoros Reales</div>
        <div class="kpi-value tabular">${kpi.pomsDone}</div>
        <div class="kpi-sub">Sesiones registradas</div>
      </div>
      <div class="card">
        <div class="card-title">Tiempo Enfocado</div>
        <div class="kpi-value tabular">${Math.round((kpi.minutesDone / 60) * 10) / 10}h</div>
        <div class="kpi-sub">${kpi.minutesDone} min (tareas + tiempo real)</div>
      </div>
      <div class="card">
        <div class="card-title">Flotantes Activas</div>
        <div class="kpi-value tabular">${kpi.floating}</div>
        <div class="kpi-sub">En el backlog</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Mapa de Constancia (91 días)</h2>
        <span class="badge badge-accent">Estilo GitHub</span>
      </div>
      <div class="heatmap-grid" style="grid-template-columns:repeat(13, minmax(12px, 28px));">
        ${heatmap.map((c) => `<div class="hm-cell lvl-${c.level}" title="${esc(c.iso)}: ${c.value} pts"></div>`).join('')}
      </div>
    </div>

    <div class="analytics-drill-grid">
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Desglose por Categoría</h2>
          ${activeCategory ? '<button class="btn btn-sm btn-ghost" type="button" data-action="analytics-drill" data-category="">Ver todas</button>' : ''}
        </div>
        ${renderBars(cats, {
          activeKey: activeCategory,
          keyField: 'category',
          actionDataset: (item) => `data-action="analytics-drill" data-category="${esc(item.category)}" data-subcategory=""`,
          emptyText: 'Aún no hay tareas para analizar.',
          showPoms: true
        })}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Subcategorías</h2>
          ${activeCategory ? `<span class="badge badge-accent">${esc(activeCategory)}</span>` : ''}
        </div>
        ${activeCategory
          ? renderBars(subcats, {
              activeKey: activeSubcategory,
              keyField: 'subcategory',
              actionDataset: (item) => `data-action="analytics-drill" data-category="${esc(activeCategory)}" data-subcategory="${esc(item.subcategory)}"`,
              emptyText: 'Sin subcategorías en esta categoría.'
            })
          : '<div class="empty-state">Elige una categoría para ver su desglose por subcategoría.</div>'}
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Tipos</h2>
          ${activeSubcategory ? `<span class="badge badge-amber">${esc(activeSubcategory)}</span>` : ''}
        </div>
        ${activeCategory
          ? renderBars(types, {
              keyField: 'type',
              actionDataset: () => '',
              emptyText: 'Sin tipos registrados para esta selección.',
              interactive: false
            })
          : '<div class="empty-state">Los tipos se despliegan al elegir una categoría y subcategoría.</div>'}
      </div>
    </div>

    <div class="card" style="margin-top:12px;">
      <div class="card-header"><h2 class="card-title">Desglose por Energía</h2></div>
      ${energies.map((e) => `
        <div class="bar-row">
          <div class="bar-label"><span>${esc(e.label)}</span><span class="tabular">${e.done}/${e.total}</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${e.total ? Math.round((e.done / e.total) * 100) : 0}%;background:${e.energy === 'alta' ? 'var(--accent)' : e.energy === 'media' ? 'var(--amber)' : 'var(--terra)'};"></div></div>
        </div>`).join('')}
    </div>
  `;
}
