/**
 * Vista Analítica: Heatmap GitHub + KPIs + barras por categoría y energía.
 */
import {
  buildHeatmapData,
  buildCategoryBreakdown,
  buildEnergyBreakdown,
  computeKpis
} from '../features/analytics.heatmap.js';

function esc(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function renderAnalyticsView(state) {
  const kpi = computeKpis(state);
  const heatmap = buildHeatmapData(state, 91);
  const cats = buildCategoryBreakdown(state);
  const energies = buildEnergyBreakdown(state);
  const maxCat = Math.max(1, ...cats.map((c) => c.total));

  return `
    <div class="kpi-grid">
      <div class="card">
        <div class="card-title">Completadas</div>
        <div class="kpi-value tabular">${kpi.done} / ${kpi.total}</div>
        <div style="font-size:12px;color:var(--ink-muted);">${kpi.completionRate}% de avance</div>
      </div>
      <div class="card">
        <div class="card-title">Pomodoros Reales</div>
        <div class="kpi-value tabular">${kpi.pomsDone}</div>
        <div style="font-size:12px;color:var(--ink-muted);">Sesiones registradas</div>
      </div>
      <div class="card">
        <div class="card-title">Tiempo Enfocado</div>
        <div class="kpi-value tabular">${Math.round((kpi.minutesDone / 60) * 10) / 10}h</div>
        <div style="font-size:12px;color:var(--ink-muted);">${kpi.minutesDone} minutos completados</div>
      </div>
      <div class="card">
        <div class="card-title">Flotantes Activas</div>
        <div class="kpi-value tabular">${kpi.floating}</div>
        <div style="font-size:12px;color:var(--ink-muted);">En el backlog</div>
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

    <div class="print-hub-grid" style="margin-top:12px;">
      <div class="card">
        <div class="card-header"><h2 class="card-title">Desglose por Categoría</h2></div>
        ${cats.length ? cats.map((c) => `
          <div class="bar-row">
            <div class="bar-label"><span>${esc(c.category)}</span><span class="tabular">${c.done}/${c.total} · ${c.poms} pom</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round((c.total / maxCat) * 100)}%"></div></div>
          </div>`).join('') : '<div class="empty-state">Aún no hay tareas para analizar.</div>'}
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Desglose por Energía</h2></div>
        ${energies.map((e) => `
          <div class="bar-row">
            <div class="bar-label"><span>${esc(e.label)}</span><span class="tabular">${e.done}/${e.total}</span></div>
            <div class="bar-track"><div class="bar-fill" style="width:${e.total ? Math.round((e.done / e.total) * 100) : 0}%;background:${e.energy === 'alta' ? 'var(--accent)' : e.energy === 'media' ? 'var(--amber)' : 'var(--terra)'};"></div></div>
          </div>`).join('')}
      </div>
    </div>
  `;
}
