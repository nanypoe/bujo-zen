/**
 * Plantillas imprimibles estrictas para 1 sola hoja Carta:
 * - Día (Vertical, SIN tareas flotantes)
 * - Flotantes (separada, Vertical u Horizontal)
 * - Semana (Horizontal)
 * - Mes (Horizontal)
 */
import { formatDateLongEs, formatDateShortEs } from '../core/clock.service.js';
import { getTasksForDate, getFloatingTasks, splitFloatingTasks } from '../features/tasks.service.js';
import { getWeekDates, getMonthGrid, buildDaySummary } from '../features/timeblock.planner.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function renderPrintHubView() {
  return `
    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Centro de Impresión (1 hoja tamaño Carta)</h2>
        <span class="badge badge-accent">Sin emojis · Trazos limpios</span>
      </div>
      <div class="print-hub-grid">
        <div class="card">
          <h3 style="margin:0 0 6px;font-size:14px;">Hoja Diaria (Vertical)</h3>
          <p style="margin:0 0 10px;font-size:12.5px;color:var(--ink-muted);">Solo bloques horarios del día (sin tareas flotantes), checkboxes grandes, campos Inicio/Fin est., círculos de Pomodoro y notas.</p>
          <button class="btn btn-primary btn-sm" type="button" data-action="print-mode" data-mode="daily">Imprimir Día</button>
        </div>
        <div class="card">
          <h3 style="margin:0 0 6px;font-size:14px;">Hoja de Tareas Flotantes</h3>
          <p style="margin:0 0 10px;font-size:12.5px;color:var(--ink-muted);">Listado limpio y separado de todas las tareas flotantes para organizarlas a mano después.</p>
          <div class="flex-row">
            <button class="btn btn-sm" type="button" data-action="print-mode" data-mode="floating" data-orientation="portrait">Carta Vertical</button>
            <button class="btn btn-sm" type="button" data-action="print-mode" data-mode="floating" data-orientation="landscape">Carta Horizontal</button>
          </div>
        </div>
        <div class="card">
          <h3 style="margin:0 0 6px;font-size:14px;">Hoja Semanal (Horizontal)</h3>
          <p style="margin:0 0 10px;font-size:12.5px;color:var(--ink-muted);">Matriz de 7 días tipo calendario más franja inferior de checklist diario en 1 sola hoja.</p>
          <button class="btn btn-primary btn-sm" type="button" data-action="print-mode" data-mode="weekly">Imprimir Semana</button>
        </div>
        <div class="card">
          <h3 style="margin:0 0 6px;font-size:14px;">Hoja Mensual (Horizontal)</h3>
          <p style="margin:0 0 10px;font-size:12.5px;color:var(--ink-muted);">Calendario mensual compacto optimizado para caber en 1 sola hoja Carta horizontal.</p>
          <button class="btn btn-primary btn-sm" type="button" data-action="print-mode" data-mode="monthly">Imprimir Mes</button>
        </div>
      </div>
    </div>
  `;
}

export function renderDailySheet(state, dateISO) {
  const tasks = getTasksForDate(state, dateISO);
  const rows = [];

  for (const t of tasks) {
    rows.push(`
      <div class="daily-row">
        <span class="print-check"></span>
        <div>
          <strong>${esc(t.title)}</strong>
          <div class="sheet-sub">${esc(t.category)} · ${t.durationMin}m · Energía ${esc(t.energy)}</div>
        </div>
        <div class="sheet-sub">Inicio: ${t.startTime ? esc(t.startTime) : '____'} · Fin est.: ____</div>
        <div class="print-poms">
          <span class="print-pom-circle"></span>
          <span class="print-pom-circle"></span>
          <span class="print-pom-circle"></span>
        </div>
      </div>
    `);
  }

  // Relleno limpio para completar la hoja a mano
  const minRows = Math.max(tasks.length, 16);
  for (let i = tasks.length; i < minRows; i++) {
    rows.push(`
      <div class="daily-row">
        <span class="print-check"></span>
        <div></div>
        <div class="sheet-sub">Inicio: ____ · Fin est.: ____</div>
        <div class="print-poms">
          <span class="print-pom-circle"></span>
          <span class="print-pom-circle"></span>
          <span class="print-pom-circle"></span>
        </div>
      </div>
    `);
  }

  return `
    <div class="sheet">
      <div class="sheet-header">
        <div>
          <h1 class="sheet-title">Bujo Zen — Hoja Diaria</h1>
          <div class="sheet-sub" style="text-transform:capitalize;">${esc(formatDateLongEs(dateISO))}</div>
        </div>
        <div class="sheet-sub">Carta Vertical · Sin tareas flotantes</div>
      </div>
      <div>${rows.join('')}</div>
      <div class="print-notes-box">
        <div class="sheet-sub" style="font-weight:700;margin-bottom:4px;">NOTAS / IMPREVISTOS</div>
      </div>
    </div>
  `;
}

export function renderFloatingSheet(state, orientation = 'portrait') {
  const floatingAll = getFloatingTasks(state, {});
  const { root } = splitFloatingTasks(state, floatingAll);
  const ordered = [];
  const visited = new Set();
  const addBranch = (task, depth) => {
    if (!task || visited.has(task.id)) return;
    visited.add(task.id);
    ordered.push({ task, depth });
    for (const child of floatingAll) {
      if (child.parentId === task.id) addBranch(child, depth + 1);
    }
  };
  for (const t of root) addBranch(t, 0);
  for (const t of floatingAll) {
    if (!visited.has(t.id)) ordered.push({ task: t, depth: 1 });
  }
  const floating = ordered.map((entry) => entry.task);
  const rows = ordered.map(({ task: t, depth }) => `
    <tr>
      <td style="width:28px;text-align:center;"><span class="print-check"></span></td>
      <td>${depth ? `${'&nbsp;&nbsp;'.repeat(depth)}↳ ` : ''}${esc(t.title)}</td>
      <td style="width:100px;">${esc(t.category)}</td>
      <td style="width:70px;">${t.durationMin}m</td>
      <td style="width:70px;">${esc(t.energy)}</td>
      <td style="width:90px;"></td>
    </tr>
  `).join('');

  const empties = Array.from({ length: Math.max(0, 14 - floating.length) }).map(() => `
    <tr>
      <td style="text-align:center;"><span class="print-check"></span></td>
      <td>&nbsp;</td><td></td><td></td><td></td><td></td>
    </tr>
  `).join('');

  return `
    <div class="sheet">
      <div class="sheet-header">
        <div>
          <h1 class="sheet-title">Bujo Zen — Tareas Flotantes</h1>
          <div class="sheet-sub">Listado separado para organizar a mano</div>
        </div>
        <div class="sheet-sub">Carta ${orientation === 'landscape' ? 'Horizontal' : 'Vertical'} · Total: ${floating.length}</div>
      </div>
      <table class="floating-table">
        <thead>
          <tr>
            <th></th>
            <th>Tarea</th>
            <th>Categoría</th>
            <th>Dur.</th>
            <th>Energía</th>
            <th>Fecha asignada</th>
          </tr>
        </thead>
        <tbody>${rows}${empties}</tbody>
      </table>
    </div>
  `;
}

export function renderWeeklySheet(state, anchorISO) {
  const dates = getWeekDates(anchorISO);
  return `
    <div class="sheet">
      <div class="sheet-header">
        <div>
          <h1 class="sheet-title">Bujo Zen — Plan Semanal</h1>
          <div class="sheet-sub">${esc(formatDateShortEs(dates[0]))} — ${esc(formatDateShortEs(dates[6]))}</div>
        </div>
        <div class="sheet-sub">Carta Horizontal</div>
      </div>
      <div class="week-matrix">
        ${dates.map((iso) => {
          const sum = buildDaySummary(state, iso);
          return `
            <div class="week-col">
              <div class="week-col-head" style="text-transform:capitalize;">${esc(formatDateShortEs(iso))}</div>
              ${sum.tasks.map((t) => `<div class="week-item">${t.startTime ? esc(t.startTime) + ' ' : ''}${esc(t.shortLabel || t.title)}</div>`).join('')}
            </div>`;
        }).join('')}
      </div>
      <div class="week-checklist">
        <div><span class="print-check" style="width:10px;height:10px;vertical-align:middle;"></span> Prioridad 1</div>
        <div><span class="print-check" style="width:10px;height:10px;vertical-align:middle;"></span> Prioridad 2</div>
        <div><span class="print-check" style="width:10px;height:10px;vertical-align:middle;"></span> Revisión diaria</div>
        <div><span class="print-check" style="width:10px;height:10px;vertical-align:middle;"></span> Cierre semanal</div>
      </div>
    </div>
  `;
}

export function renderMonthlySheet(state, anchorISO) {
  const month = getMonthGrid(anchorISO);
  const weekdays = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  return `
    <div class="sheet">
      <div class="sheet-header">
        <div>
          <h1 class="sheet-title" style="text-transform:capitalize;">Bujo Zen — ${esc(month.monthLabel)}</h1>
          <div class="sheet-sub">Calendario Mensual Compacto</div>
        </div>
        <div class="sheet-sub">Carta Horizontal</div>
      </div>
      <div class="month-matrix">
        ${weekdays.map((w) => `<div class="month-head">${w}</div>`).join('')}
        ${month.cells.map((c) => {
          const sum = buildDaySummary(state, c.iso);
          return `
            <div class="month-cell ${c.inMonth ? '' : 'muted'}">
              <div class="month-num">${c.day}</div>
              ${sum.tasks.slice(0, 4).map((t) => `<div>· ${esc(t.shortLabel || t.title)}</div>`).join('')}
            </div>`;
        }).join('')}
      </div>
    </div>
  `;
}
