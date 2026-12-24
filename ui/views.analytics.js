/**
 * Vista Analítica rediseñada: KPIs, mapa de constancia por periodos,
 * ritmo de actividad, distribución por categoría, energía y drill-down
 * Categoría -> Subcategoría -> Tipo.
 */
import {
  HEATMAP_RANGES,
  buildHeatmapRange,
  buildActivityTrend,
  buildRecurringBreakdown,
  buildWeekdayPattern,
  buildTimeSlotPattern,
  buildCategoryBreakdown,
  buildSubcategoryBreakdown,
  buildTypeBreakdown,
  buildEnergyBreakdown,
  computeKpis,
  isCurrentPeriod
} from '../features/analytics.heatmap.js';
import { parseISODate, formatDateShortEs, getTodayISO } from '../core/clock.service.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMinutesShort(mins) {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  if (total < 60) return `${total}m`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function shortDate(iso) {
  const dt = parseISODate(iso);
  return dt.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }).replace('.', '');
}

function renderBars(items, { activeKey = '', keyField, actionDataset, emptyText, showPoms = false, interactive = true }) {
  if (!items.length) return `<div class="empty-state">${esc(emptyText)}</div>`;
  const max = Math.max(1, ...items.map((item) => item.total));
  return items.map((item) => {
    const key = item[keyField];
    const active = activeKey && activeKey === key;
    const pct = Math.round((item.total / max) * 100);
    const poms = showPoms ? ` · ${item.poms} pom` : '';
    const inner = `
      <span class="bar-label"><span>${esc(item.label || item.category)}</span><span class="tabular">${item.done}/${item.total}${poms}</span></span>
      <span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span>`;
    if (!interactive) return `<div class="bar-row">${inner}</div>`;
    return `
      <button class="bar-row bar-row-btn ${active ? 'bar-row-active' : ''}" type="button" ${actionDataset(item)}>
        ${inner}
      </button>`;
  }).join('');
}

function renderHeatmapCard(range, rangeKey, isCurrent, todayISO) {
  const rangeButtons = HEATMAP_RANGES.map((r) => `
    <button class="seg-btn ${r.key === rangeKey ? 'active' : ''}" type="button" data-action="analytics-range" data-range="${r.key}" aria-pressed="${r.key === rangeKey}">${esc(r.label)}</button>`).join('');
  const periodDescription = isCurrent ? range.description : 'Periodo seleccionado';

  let mapHtml = '';
  if (range.mode === 'week') {
    mapHtml = `
      <div class="hm-week-grid" role="img" aria-label="Mapa de constancia semanal: ${esc(range.summary.doneTasks)} tareas hechas y ${esc(range.summary.pomsDone)} pomodoros en ${esc(range.startISO)} a ${esc(range.endISO)}">
        ${range.cells.map((cell) => {
          const dt = parseISODate(cell.iso);
          const weekday = dt.toLocaleDateString('es-ES', { weekday: 'short' }).replace('.', '');
          const cls = ['hm-cell', `lvl-${cell.level}`, cell.future ? 'future' : '', cell.iso === range.todayISO ? 'is-today' : ''].filter(Boolean).join(' ');
          return `
            <div class="hm-week-day">
              <span class="hm-week-label">${esc(weekday)}</span>
              <span class="${cls}" title="${esc(cell.title)}" aria-hidden="true"></span>
              <span class="hm-week-date tabular">${dt.getDate()}</span>
            </div>`;
        }).join('')}
      </div>`;
  } else {
    const colCount = range.columns.length;
    const monthLabels = range.monthLabels.map((label) => `<span style="grid-column:${label.col + 1}">${esc(label.label)}</span>`).join('');
    const cellsHtml = range.columns.map((col) => col.map((cell) => {
      if (!cell) return '<span class="hm-cell hm-empty" aria-hidden="true"></span>';
      const cls = ['hm-cell', `lvl-${cell.level}`, cell.future ? 'future' : '', cell.iso === range.todayISO ? 'is-today' : ''].filter(Boolean).join(' ');
      return `<span class="${cls}" title="${esc(cell.title)}" aria-hidden="true"></span>`;
    }).join('')).join('');
    mapHtml = `
      <div class="hm-calendar-layout">
        <div class="hm-weekday-axis" aria-hidden="true"><span>L</span><span>M</span><span>X</span><span>J</span><span>V</span><span>S</span><span>D</span></div>
        <div class="hm-calendar-scroll">
          <div class="hm-calendar-inner" style="min-width:${Math.max(260, colCount * 14)}px">
            <div class="hm-month-labels" style="grid-template-columns:repeat(${colCount}, minmax(10px, 1fr));" aria-hidden="true">${monthLabels}</div>
            <div class="hm-calendar-grid" style="grid-template-columns:repeat(${colCount}, minmax(10px, 1fr));" role="img" aria-label="Mapa de constancia ${esc(range.label.toLowerCase())}: ${esc(range.summary.doneTasks)} tareas hechas y ${esc(range.summary.pomsDone)} pomodoros">
              ${cellsHtml}
            </div>
          </div>
        </div>
      </div>`;
  }

  return `
    <div class="card analytics-map-card">
      <div class="card-header analytics-card-header">
        <div>
          <h2 class="card-title">Mapa de constancia</h2>
          <div class="analytics-subtitle">Tareas completadas + pomodoros completados + hábitos · ${esc(periodDescription)}</div>
        </div>
        <div class="segmented-control" role="group" aria-label="Periodo del mapa de constancia">${rangeButtons}</div>
      </div>

      <div class="map-period-line">
        <div class="map-period-nav">
          <button class="btn btn-sm" type="button" data-action="analytics-period-prev" aria-label="Periodo anterior">‹ Anterior</button>
          <span><strong>${esc(range.label)}</strong> · ${esc(formatDateShortEs(range.startISO))} – ${esc(formatDateShortEs(range.endISO))}</span>
          <button class="btn btn-sm" type="button" data-action="analytics-period-next" aria-label="Periodo siguiente" ${isCurrent ? 'disabled' : ''}>Siguiente ›</button>
          ${!isCurrent ? '<button class="btn btn-sm btn-ghost" type="button" data-action="analytics-period-today">Hoy</button>' : ''}
        </div>
        <span class="badge tabular">${range.totalDays} días${range.key === 'week' ? '' : ` · ${range.weeks} semanas`}</span>
      </div>

      ${mapHtml}

      <div class="hm-footer">
        <div class="hm-legend" aria-label="Intensidad de actividad">
          <span>Menos</span>
          <span class="hm-legend-cell lvl-0"></span>
          <span class="hm-legend-cell lvl-1"></span>
          <span class="hm-legend-cell lvl-2"></span>
          <span class="hm-legend-cell lvl-3"></span>
          <span class="hm-legend-cell lvl-4"></span>
          <span>Más</span>
        </div>
        <div class="hm-summary">
          <span><strong class="tabular">${range.summary.doneTasks}</strong> ${range.summary.doneTasks === 1 ? 'tarea hecha' : 'tareas hechas'}</span>
          ${range.summary.habitCompletions ? `<span><strong class="tabular">${range.summary.habitCompletions}</strong> ${range.summary.habitCompletions === 1 ? 'hábito' : 'hábitos'}${range.summary.habitMinutes ? ` · ${formatMinutesShort(range.summary.habitMinutes)}` : ''}</span>` : ''}
          <span><strong class="tabular">${range.summary.pomsDone}</strong> ${range.summary.pomsDone === 1 ? 'pomodoro' : 'pomodoros'}</span>
          <span><strong class="tabular">${range.summary.activeDays}</strong> ${range.summary.activeDays === 1 ? 'día activo' : 'días activos'}</span>
          ${range.summary.manualMinutes ? `<span><strong class="tabular">${formatMinutesShort(range.summary.manualMinutes)}</strong> tiempo real</span>` : ''}
        </div>
      </div>
    </div>`;
}

function renderTrendChart(trend) {
  const points = trend.points;
  const bars = points.map((p, idx) => {
    const heightPct = p.total ? Math.max(6, Math.round((p.total / trend.maxTotal) * 100)) : 2;
    const taskShare = p.total ? Math.round((p.taskCount / p.total) * 100) : 0;
    const habitShare = p.total ? Math.round((p.habitCount / p.total) * 100) : 0;
    const pomShare = p.total ? Math.max(0, 100 - taskShare - habitShare) : 0;
    const showLabel = points.length <= 12 || idx % 5 === 0 || idx === points.length - 1;
    const span = p.startISO === p.endISO ? p.startISO : `${p.startISO} – ${p.endISO}`;
    const title = `${span}: ${p.taskCount} tareas, ${p.habitCount} hábitos, ${p.pomCount} pomodoros${p.manualMinutes ? `, ${p.manualMinutes}m reales` : ''}`;
    return `
      <div class="trend-col" title="${esc(title)}">
        <div class="trend-plot-cell">
          <div class="trend-stack ${p.total ? '' : 'is-empty'}" style="height:${heightPct}%">
            ${p.total ? `<span class="trend-seg trend-task" style="height:${taskShare}%"></span><span class="trend-seg trend-habit" style="height:${habitShare}%"></span><span class="trend-seg trend-pom" style="height:${pomShare}%"></span>` : ''}
          </div>
        </div>
        <span class="trend-label">${showLabel ? esc(p.label) : ''}</span>
      </div>`;
  }).join('');

  return `
    <div class="trend-chart" role="img" aria-label="Ritmo de actividad ${esc(trend.label.toLowerCase())}: máximo ${trend.maxTotal} actividades por ${esc(trend.granularity === 'day' ? 'día' : trend.granularity === 'week' ? 'semana' : 'mes')}">
      <div class="trend-legend">
        <span class="trend-key"><i class="trend-swatch trend-swatch-task"></i>Tareas completadas</span>
        <span class="trend-key"><i class="trend-swatch trend-swatch-habit"></i>Hábitos</span>
        <span class="trend-key"><i class="trend-swatch trend-swatch-pom"></i>Pomodoros</span>
      </div>
      <div class="trend-bars">${bars}</div>
    </div>`;
}

function renderEnergy(energies) {
  const colors = { alta: 'var(--accent)', media: 'var(--amber)', baja: 'var(--terra)' };
  return `
    <div class="energy-grid">
      ${energies.map((e) => {
        const pct = e.total ? Math.round((e.done / e.total) * 100) : 0;
        return `
          <div class="energy-item">
            <div class="energy-ring" style="--ring-color:${colors[e.energy]};--pct:${pct}%">
              <span class="tabular">${pct}%</span>
            </div>
            <div class="energy-info">
              <strong>${esc(e.label)}</strong>
              <span class="tabular">${e.done}/${e.total} tareas</span>
            </div>
          </div>`;
      }).join('')}
    </div>`;
}

function renderCategoryDonut(cats, activeCategory) {
  if (!cats.length) return '<div class="empty-state">Aún no hay tareas para analizar.</div>';
  const palette = ['#3F6254', '#B07D3B', '#A65A4A', '#5B8674', '#8A6F4D', '#6E7F6B', '#9B7B5A', '#4E6A5D'];
  const totalTasks = cats.reduce((sum, c) => sum + c.total, 0);
  const total = Math.max(1, totalTasks);
  let accumulated = 0;
  const stops = [];
  const rows = cats.map((c, index) => {
    const pct = Math.round((c.total / total) * 100);
    const start = Math.round((accumulated / total) * 100);
    accumulated += c.total;
    const end = Math.round((accumulated / total) * 100);
    const color = palette[index % palette.length];
    stops.push(`${color} ${start}% ${end}%`);
    const active = activeCategory === c.category;
    return `
      <button class="cat-row ${active ? 'active' : ''}" type="button" data-action="analytics-drill" data-category="${esc(c.category)}" data-subcategory="" aria-pressed="${active}">
        <span class="cat-dot" style="background:${color}" aria-hidden="true"></span>
        <span class="cat-row-main">
          <span class="cat-row-name">${esc(c.category)}</span>
          <span class="cat-row-meta tabular">${c.done}/${c.total} hechas${c.poms ? ` · ${c.poms} pom` : ''}${c.habitCount ? ` · ${c.habitCount} hábitos` : ''}</span>
        </span>
        <span class="cat-row-pct tabular">${pct}%</span>
      </button>`;
  }).join('');

  return `
    <div class="category-layout">
      <div class="donut" style="background:conic-gradient(${stops.join(', ')})" role="img" aria-label="Distribución por categoría: ${esc(cats.map((c) => `${c.category} ${c.total}`).join(', '))}">
        <div class="donut-hole"><strong class="tabular">${totalTasks}</strong><span>tareas</span></div>
      </div>
      <div class="cat-list">${rows}</div>
    </div>`;
}

function renderRecurringHabits(habits) {
  if (!habits.length) return '';
  return `
    <div class="card analytics-habits-card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Hábitos recurrentes</h2>
          <div class="analytics-subtitle">Acumulado por hábito y categoría · el tiempo suma aunque sea la misma tarea cada día</div>
        </div>
      </div>
      <div class="habit-grid">
        ${habits.map((h) => `
          <button class="habit-card" type="button" data-action="edit-task" data-id="${esc(h.taskId)}" aria-label="Editar hábito ${esc(h.title)}">
            <span class="habit-title">${esc(h.title)}</span>
            <span class="badge badge-accent">${esc(h.categoryLabel)}</span>
            <span class="habit-stats">
              <strong class="tabular">${formatMinutesShort(h.totalMinutes)}</strong>
              <span class="tabular">${h.completions} ${h.completions === 1 ? 'vez' : 'veces'}</span>
            </span>
            <span class="habit-meta">${h.active ? 'Activo' : 'Finalizado'}${h.lastDate ? ` · último: ${esc(h.lastDate)}` : ''}</span>
          </button>`).join('')}
      </div>
    </div>`;
}

function renderPatterns(weekdayPattern, timeSlotPattern) {
  const hasWeekday = weekdayPattern.buckets.some((b) => b.total > 0);
  const hasSlots = timeSlotPattern.buckets.some((b) => b.activity > 0);
  return `
    <div class="card analytics-patterns-card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Patrones de productividad</h2>
          <div class="analytics-subtitle">Días de la semana y franjas horarias con más actividad</div>
        </div>
      </div>
      <div class="patterns-grid">
        <div class="pattern-panel">
          <div class="drill-title">Por día de la semana</div>
          ${hasWeekday ? `
            <div class="weekday-bars" role="img" aria-label="Actividad por día de la semana">
              ${weekdayPattern.buckets.map((b) => {
                const pct = b.total ? Math.max(8, Math.round((b.total / weekdayPattern.maxTotal) * 100)) : 2;
                return `
                  <div class="weekday-col" title="${esc(`${b.label}: ${b.taskCount} tareas, ${b.habitCount} hábitos, ${b.pomCount} poms`)}">
                    <div class="weekday-plot"><div class="weekday-bar ${b.total ? '' : 'empty'}" style="height:${pct}%"></div></div>
                    <span class="weekday-label">${esc(b.label)}</span>
                    <span class="weekday-total tabular">${b.total || ''}</span>
                  </div>`;
              }).join('')}
            </div>` : '<div class="empty-state">Aún no hay actividad suficiente para ver patrones por día.</div>'}
        </div>
        <div class="pattern-panel">
          <div class="drill-title">Por franja horaria</div>
          ${hasSlots ? `
            <div class="slot-list">
              ${timeSlotPattern.buckets.map((b) => {
                const pct = Math.round((b.activity / timeSlotPattern.maxActivity) * 100);
                return `
                  <div class="slot-row" title="${esc(`${b.label}: ${b.activity} actividades, ${b.minutes} min reales`)}">
                    <span class="slot-label tabular">${esc(b.label)}</span>
                    <span class="slot-track"><span class="slot-fill" style="width:${pct}%"></span></span>
                    <span class="slot-value tabular">${b.activity}${b.minutes ? ` · ${b.minutes}m` : ''}</span>
                  </div>`;
              }).join('')}
            </div>` : '<div class="empty-state">Añade hora de inicio o registros de tiempo para ver tus franjas más activas.</div>'}
        </div>
      </div>
    </div>`;
}

export function renderAnalyticsView(state, ui = {}) {
  const todayISO = getTodayISO();
  const kpi = computeKpis(state);
  const rangeKey = HEATMAP_RANGES.some((r) => r.key === ui.analyticsRange) ? ui.analyticsRange : 'week';
  const anchorISO = ui.analyticsPeriodAnchor || todayISO;
  const range = buildHeatmapRange(state, rangeKey, anchorISO, todayISO);
  const trend = buildActivityTrend(state, rangeKey, anchorISO);
  const isCurrent = isCurrentPeriod(rangeKey, anchorISO, todayISO);
  const habits = buildRecurringBreakdown(state);
  const weekdayPattern = buildWeekdayPattern(state);
  const timeSlotPattern = buildTimeSlotPattern(state);
  const cats = buildCategoryBreakdown(state);
  const energies = buildEnergyBreakdown(state);
  const activeCategory = ui.analyticsCategory || '';
  const activeSubcategory = ui.analyticsSubcategory || '';
  const subcats = activeCategory ? buildSubcategoryBreakdown(state, activeCategory) : [];
  const types = activeCategory
    ? buildTypeBreakdown(state, activeCategory, activeSubcategory || null)
    : [];
  const completionPct = kpi.completionRate;
  const bestDayLabel = range.summary.bestDay ? shortDate(range.summary.bestDay.iso) : '—';

  return `
    <div class="kpi-grid analytics-kpi-grid">
      <div class="card kpi-card">
        <div class="card-title">Tareas completadas</div>
        <div class="kpi-value tabular">${kpi.done} <span class="kpi-divider">/</span> ${kpi.total}</div>
        <div class="kpi-bar"><span style="width:${completionPct}%"></span></div>
        <div class="kpi-sub">${completionPct}% de avance total</div>
      </div>
      <div class="card kpi-card">
        <div class="card-title">Pomodoros completados</div>
        <div class="kpi-value tabular">${kpi.pomsDone}</div>
        <div class="kpi-sub">${range.summary.pomsDone} en ${esc(range.description.toLowerCase())}</div>
      </div>
      <div class="card kpi-card">
        <div class="card-title">Tiempo enfocado</div>
        <div class="kpi-value tabular">${Math.round((kpi.minutesDone / 60) * 10) / 10}h</div>
        <div class="kpi-sub">${kpi.minutesDone} min${kpi.recurringMinutes ? ` · ${formatMinutesShort(kpi.recurringMinutes)} hábitos` : ''}${kpi.interruptionMinutes ? ` · ${kpi.interruptionMinutes} min interrup.` : ''}</div>
      </div>
      <div class="card kpi-card">
        <div class="card-title">Días activos · ${esc(range.label)}</div>
        <div class="kpi-value tabular">${range.summary.activeDays} <span class="kpi-divider">/</span> ${range.totalDays}</div>
        <div class="kpi-sub">Racha ${range.summary.streak} día${range.summary.streak === 1 ? '' : 's'} · Mejor día: ${esc(bestDayLabel)}</div>
      </div>
    </div>

    ${renderHeatmapCard(range, rangeKey, isCurrent, todayISO)}

    <div class="analytics-two-col">
      <div class="card trend-card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Ritmo de actividad</h2>
            <div class="analytics-subtitle">Tareas, hábitos y pomodoros por ${trend.granularity === 'day' ? 'día' : trend.granularity === 'week' ? 'semana' : 'mes'}</div>
          </div>
          <span class="badge badge-accent">${esc(trend.label)}</span>
        </div>
        ${renderTrendChart(trend)}
      </div>

      <div class="card energy-card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Energía</h2>
            <div class="analytics-subtitle">Avance según energía de la tarea</div>
          </div>
        </div>
        ${renderEnergy(energies)}
      </div>
    </div>

    ${renderRecurringHabits(habits)}

    ${renderPatterns(weekdayPattern, timeSlotPattern)}

    <div class="analytics-two-col analytics-two-col-wide">
      <div class="card category-card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Distribución por categoría</h2>
            <div class="analytics-subtitle">Toca una categoría para explorar su detalle</div>
          </div>
        </div>
        ${renderCategoryDonut(cats, activeCategory)}
      </div>

      <div class="card taxonomy-drill-card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Desglose jerárquico</h2>
            <div class="analytics-subtitle">${activeCategory ? `${esc(activeCategory)}${activeSubcategory ? ` › ${esc(activeSubcategory)}` : ''}` : 'Elige una categoría para ver subcategorías y tipos'}</div>
          </div>
          ${activeCategory ? '<button class="btn btn-sm btn-ghost" type="button" data-action="analytics-drill" data-category="" data-subcategory="">Ver todas</button>' : ''}
        </div>
        <div class="analytics-drill-grid">
          <div class="drill-col">
            <div class="drill-title">Subcategorías</div>
            ${activeCategory
              ? renderBars(subcats, {
                  activeKey: activeSubcategory,
                  keyField: 'subcategory',
                  actionDataset: (item) => `data-action="analytics-drill" data-category="${esc(activeCategory)}" data-subcategory="${esc(item.subcategory)}"`,
                  emptyText: 'Sin subcategorías en esta categoría.'
                })
              : '<div class="empty-state">Selecciona una categoría en el panel de al lado.</div>'}
          </div>
          <div class="drill-col">
            <div class="drill-title">Tipos</div>
            ${activeCategory
              ? renderBars(types, {
                  activeKey: '',
                  keyField: 'label',
                  actionDataset: () => '',
                  interactive: false,
                  emptyText: activeSubcategory ? 'Sin tipos en esta subcategoría.' : 'Elige una subcategoría para ver sus tipos.'
                })
              : '<div class="empty-state">Los tipos aparecen al elegir una subcategoría.</div>'}
          </div>
        </div>
      </div>
    </div>
  `;
}
