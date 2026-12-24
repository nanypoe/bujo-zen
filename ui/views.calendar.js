/**
 * Vistas Semana y Mes interactivas (click en cualquier día para programar).
 */
import { addDaysISO, formatDateShortEs, getTodayISO } from '../core/clock.service.js';
import { getWeekDates, getMonthGrid, buildDaySummary } from '../features/timeblock.planner.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export function renderCalendarView(state, ui) {
  const mode = ui.calendarMode || 'week';
  const anchor = ui.calendarAnchor || ui.activeDate;
  const today = getTodayISO();

  let gridHtml = '';
  let label = '';

  if (mode === 'week') {
    const dates = getWeekDates(anchor);
    label = `${formatDateShortEs(dates[0])} — ${formatDateShortEs(dates[6])}`;
    gridHtml = `
      <div class="cal-week-grid">
        ${dates.map((iso) => {
          const sum = buildDaySummary(state, iso);
          return `
            <div class="cal-day-cell ${iso === today ? 'today' : ''}" data-action="open-day-modal" data-date="${esc(iso)}">
              <div class="cal-day-num">
                <span style="text-transform:capitalize;">${esc(formatDateShortEs(iso))}</span>
                ${sum.flexibleWindow ? '<span class="badge badge-amber">Flex</span>' : ''}
              </div>
              ${sum.tasks.slice(0, 6).map((t) => `<div class="cal-pill ${t.status === 'done' ? 'done' : ''}">${t.startTime ? esc(t.startTime) + ' ' : ''}${esc(t.shortLabel || t.title)}</div>`).join('')}
              ${sum.total > 6 ? `<div style="font-size:11px;color:var(--ink-muted);">+${sum.total - 6} más</div>` : ''}
            </div>`;
        }).join('')}
      </div>`;
  } else {
    const month = getMonthGrid(anchor);
    label = month.monthLabel;
    gridHtml = `
      <div class="cal-month-grid" style="margin-bottom:4px;">
        ${WEEKDAYS.map((w) => `<div class="cal-weekday">${w}</div>`).join('')}
      </div>
      <div class="cal-month-grid">
        ${month.cells.map((c) => {
          const sum = buildDaySummary(state, c.iso);
          return `
            <div class="cal-day-cell ${c.inMonth ? '' : 'muted'} ${c.iso === today ? 'today' : ''}" data-action="open-day-modal" data-date="${esc(c.iso)}">
              <div class="cal-day-num">
                <span class="tabular">${c.day}</span>
                ${sum.total ? `<span class="badge badge-accent tabular">${sum.done}/${sum.total}</span>` : ''}
              </div>
              ${sum.tasks.slice(0, 3).map((t) => `<div class="cal-pill ${t.status === 'done' ? 'done' : ''}">${esc(t.shortLabel || t.title)}</div>`).join('')}
            </div>`;
        }).join('')}
      </div>`;
  }

  return `
    <div class="card">
      <div class="cal-toolbar">
        <div class="flex-row">
          <button class="btn btn-sm" type="button" data-action="cal-nav" data-dir="-1">Anterior</button>
          <button class="btn btn-sm" type="button" data-action="cal-today">Hoy</button>
          <button class="btn btn-sm" type="button" data-action="cal-nav" data-dir="1">Siguiente</button>
          <strong style="margin-left:8px;text-transform:capitalize;">${esc(label)}</strong>
        </div>
        <div class="flex-row">
          <button class="btn btn-sm ${mode === 'week' ? 'btn-primary' : ''}" type="button" data-action="cal-mode" data-mode="week">Semana</button>
          <button class="btn btn-sm ${mode === 'month' ? 'btn-primary' : ''}" type="button" data-action="cal-mode" data-mode="month">Mes</button>
          <button class="btn btn-sm btn-amber" type="button" data-action="open-ai-prompt">Prompt IA</button>
        </div>
      </div>
      <div style="font-size:12px;color:var(--ink-muted);margin-bottom:10px;">Toca un día para ver sus tareas. Dentro del día, toca una tarea para editarla o pulsa "+ Nueva tarea" para agregar una.</div>
      ${gridHtml}
    </div>
  `;
}

export function shiftCalendarAnchor(anchorISO, mode, dir) {
  return addDaysISO(anchorISO, mode === 'week' ? dir * 7 : dir * 30);
}
