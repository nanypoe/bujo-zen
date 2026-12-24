/**
 * ORQUESTADOR DE BUJO ZEN
 * Mapa de responsabilidades (core / features / ui):
 * - core/: reloj, IndexedDB (normaliza respaldos heredados), schema.validator
 *   (JSON plano o jerárquico) y sync.merge (fusión por ID/huella con taxonomía).
 * - features/taxonomy.catalog.js: árbol Categoría -> Subcategoría -> Tipo,
 *   Personalizado, rutas compactas "Cat > Sub > Tipo", filtros y shortLabel.
 * - features/tasks.service.js: CRUD/lotes/flotantes y filtros por cualquier nivel.
 * - features/analytics.heatmap.js: heatmap GitHub + desglose Categoría/Sub/Tipo/Energía.
 * - features/prompt-generator.service.js: plantilla JSON para IA con taxonomía.
 * - features/timeblock.planner.js, pomodoro.engine.js, ram-queue.service.js,
 *   print.export.js: programación diaria, Pomodoro, notas rápidas e impresión Carta.
 * - ui/: vistas (board, calendario, analítica con drill-down, hojas imprimibles),
 *   selectores en cascada (taxonomy.selectors.js) y estilos Minimalista-Zen.
 * - sw.js: caché offline de todos los módulos; manifest.webmanifest: PWA.
 * - Bus de eventos, delegación de acciones, inicialización local-first sin datos
 *   precargados, error boundary de render y registro de Service Worker.
 */
import { startLiveClock, formatTimeHMS, getTodayISO, addDaysISO } from './core/clock.service.js';
import { loadState, saveState } from './core/storage.indexeddb.js';
import { listBackups, saveRotatingBackup, restoreBackup } from './core/backup.service.js';
import { validateAndNormalizePayload } from './core/schema.validator.js';
import { planSyncPayload, syncStateWithPayload, mergePayloads } from './core/sync.merge.js';
import {
  createTask,
  createBatchTasks,
  createDerivedTask,
  toggleTaskDone,
  finishRecurringTask,
  deleteTask,
  moveTaskToDate,
  incrementPomodoroDone,
  incrementTaskSegment,
  moveSubtask,
  addTaskTimeLog,
  updateTask,
  getTaskTimeSummary,
  getCategories,
  getTasksForDate,
  getFloatingTasks,
  getSubtasks,
  splitFloatingTasks,
  createSubtaskBatch
} from './features/tasks.service.js';
import { toggleFlexibleWindow, getDaySettings } from './features/timeblock.planner.js';
import {
  getPomodoroSnapshot,
  setPomodoroDuration,
  startPomodoro,
  pausePomodoro,
  adjustPomodoroMinutes,
  resetPomodoro,
  bindPomodoroTask,
  stopPomodoroEarly,
  getPomodoroElapsedSeconds
} from './features/pomodoro.engine.js';
import {
  addRamItem,
  discardRamItem,
  promoteRamToTask,
  getNotePreview
} from './features/ram-queue.service.js';
import {
  findOverdueTasks,
  rollRecurringTasks,
  carryOverdueToFloating,
  scheduleCarryoverToday,
  parseHM
} from './features/carryover.planner.js';
import { buildAiPromptTemplate } from './features/prompt-generator.service.js';
import { shiftPeriodAnchor } from './features/analytics.heatmap.js';
import { buildTaskAiPrompt, applyTaskJsonUnit, taskUnitToPayload } from './features/ai.task.service.js';
import { triggerPrint } from './features/print.export.js';
import { renderBoardView, DONE_HIDE_DELAY_MS } from './ui/views.board.js';
import { renderCalendarView, shiftCalendarAnchor } from './ui/views.calendar.js';
import { renderAnalyticsView } from './ui/views.analytics.js';
import { renderHistoryView } from './ui/views.history.js';
import { renderPrintHubView } from './ui/views.print-sheets.js';
import {
  renderTaxonomyChips,
  syncTaxonomyChips,
  readTaxonomyChips
} from './ui/taxonomy.selectors.js';

const ui = {
  view: 'today',
  activeDate: getTodayISO(),
  calendarMode: 'week',
  calendarAnchor: getTodayISO(),
  mobileBoardTab: 'plan',
  floatingSearch: '',
  floatingCategory: 'all',
  floatingPage: 0,
  showDoneFloating: false,
  showDoneDay: false,
  completedAt: {},
  analyticsCategory: '',
  analyticsSubcategory: '',
  analyticsRange: 'week',
  analyticsPeriodAnchor: null,
  historySearch: '',
  historyCategory: 'all',
  historyFrom: '',
  historyTo: ''
};

let state = null;
let lastPomNotify = false;
let activeModal = null;
let lastFocusedBeforeModal = null;
let modalReturn = null;
let pendingOpenSubtask = null;
let liveToday = getTodayISO();

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const host = document.getElementById('toast-container');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

async function commit(nextState) {
  state = nextState;
  render();
  await saveState(state);
  saveRotatingBackup(state);
}

function formatBackupTime(iso) {
  try {
    return new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
  } catch (_) {
    return String(iso || '');
  }
}

function renderBackupsHtml() {
  const backups = listBackups();
  if (!backups.length) return '<div class="subtask-empty">Se crearán automáticamente al guardar cambios.</div>';
  return backups.map((backup, index) => `
    <div class="backup-row">
      <span class="tabular">${esc(formatBackupTime(backup.savedAt))}</span>
      <button class="btn btn-sm" type="button" data-action="restore-backup" data-index="${index}">Restaurar</button>
    </div>`).join('');
}

function openModal(title, bodyHtml, type = '', options = {}) {
  if (options.returnTo !== undefined) modalReturn = options.returnTo || null;
  const overlay = document.getElementById('modal-overlay');
  if (!lastFocusedBeforeModal && overlay.classList.contains('hidden')) {
    lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  activeModal = type || 'generic';
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  overlay.classList.remove('hidden');
  const first = document.querySelector('#modal-body input:not([type="hidden"]), #modal-body textarea, #modal-body select, #modal-body button');
  first?.focus({ preventScroll: true });
}

function reopenModalTarget(target) {
  if (!target) return;
  if (target.kind === 'day') openDayModal(target.date);
  else if (target.kind === 'edit') openEditTaskModal(target.taskId, target.return || null);
  else if (target.kind === 'notes') openRamModal();
  else if (target.kind === 'note') openNoteModal(target.id);
}

function closeModal() {
  const target = modalReturn;
  modalReturn = null;
  document.getElementById('modal-overlay').classList.add('hidden');
  activeModal = null;
  if (lastFocusedBeforeModal?.isConnected) {
    lastFocusedBeforeModal.focus({ preventScroll: true });
  }
  lastFocusedBeforeModal = null;
  reopenModalTarget(target);
}

function render() {
  const main = document.getElementById('main-content');
  if (!main || !state) return;

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === ui.view);
  });

  const ramCount = (state.ramQueue || []).length;
  const ramFab = document.getElementById('ram-fab');
  const ramBadge = document.getElementById('ram-fab-badge');
  const quickToggle = document.getElementById('quick-fab-toggle');
  if (ramFab) {
    ramFab.setAttribute('aria-label', `Abrir notas rápidas, ${ramCount} ${ramCount === 1 ? 'nota' : 'notas'}`);
  }
  if (quickToggle) {
    quickToggle.setAttribute('aria-label', `Abrir acciones rápidas, ${ramCount} ${ramCount === 1 ? 'nota' : 'notas'}`);
  }
  if (ramBadge) {
    ramBadge.textContent = String(ramCount);
    ramBadge.classList.toggle('hidden', ramCount === 0);
  }

  try {
    if (ui.view === 'today') main.innerHTML = renderBoardView(state, ui);
    else if (ui.view === 'calendar') main.innerHTML = renderCalendarView(state, ui);
    else if (ui.view === 'history') main.innerHTML = renderHistoryView(state, ui);
    else if (ui.view === 'analytics') main.innerHTML = renderAnalyticsView(state, ui);
    else if (ui.view === 'print') main.innerHTML = renderPrintHubView();
  } catch (err) {
    console.error('Error de renderizado:', err);
    main.innerHTML = `<div class="card">Ocurrió un error al renderizar la vista. Tus datos locales están seguros.</div>`;
  }
}

function openRamModal() {
  const items = state.ramQueue || [];
  const listHtml = items.length
    ? items.map((r) => `
      <div class="ram-item">
        <div class="ram-item-main">
          <span class="ram-preview">${esc(getNotePreview(r.text, 90))}</span>
          <span class="ram-meta tabular">${esc((r.createdAt || '').slice(0, 10))}</span>
        </div>
        <button class="btn btn-sm" type="button" data-action="ram-open" data-id="${esc(r.id)}" aria-label="Abrir nota: ${esc(getNotePreview(r.text, 40))}">Abrir nota</button>
      </div>`).join('')
    : '';

  openModal(`Notas rápidas (${items.length})`, `
    <div class="stack">
      <form id="ram-form" class="stack">
        <div class="form-field">
          <label for="ram-input">Nota rápida</label>
          <textarea id="ram-input" class="textarea" rows="3" placeholder="Idea, pendiente, reflexión o apunte..."></textarea>
        </div>
        <div class="flex-row" style="justify-content:flex-end;">
          <button class="btn btn-amber" type="submit">Guardar nota</button>
        </div>
      </form>
      ${items.length
        ? `<div class="ram-list" aria-label="Notas guardadas">${listHtml}</div>`
        : '<div class="empty-state">Sin notas todavía. Escribe una idea, pendiente, reflexión o apunte; después decides si se convierte en tarea.</div>'}
    </div>
  `, 'ram', { returnTo: null });
}

function openNoteModal(noteId) {
  const note = (state.ramQueue || []).find((r) => r.id === noteId);
  if (!note) {
    openRamModal();
    return;
  }
  const created = (note.createdAt || '').slice(0, 16).replace('T', ' ');
  openModal('Nota rápida', `
    <div class="stack">
      <div class="note-full">${esc(note.text)}</div>
      <div class="note-meta tabular">Guardada: ${esc(created)}</div>
      <div class="flex-row" style="justify-content:space-between;flex-wrap:wrap;">
        <button class="btn btn-terra btn-sm" type="button" data-action="ram-discard" data-id="${esc(note.id)}">Descartar nota</button>
        <div class="flex-row" style="flex-wrap:wrap;">
          <button class="btn" type="button" data-action="ram-open" data-id="${esc(note.id)}">Volver a notas</button>
          <button class="btn btn-primary" type="button" data-action="ram-to-task-form" data-id="${esc(note.id)}">Convertir en tarea</button>
        </div>
      </div>
    </div>
  `, 'note', { returnTo: { kind: 'notes' } });
}

function openNoteToTaskModal(noteId) {
  const note = (state.ramQueue || []).find((r) => r.id === noteId);
  if (!note) {
    openRamModal();
    return;
  }
  openModal('Convertir nota en tarea', `
    <form id="note-task-form" data-note-id="${esc(note.id)}" class="stack">
      <p class="carryover-hint">El texto completo de la nota se guardará en las notas/observaciones de la tarea.</p>
      <div class="form-field">
        <label for="note-task-title">Título de la tarea</label>
        <input id="note-task-title" class="input" type="text" required maxlength="180" placeholder="Ej. Llamar al mecánico" />
      </div>
      <fieldset class="chip-field">
        <legend>Destino</legend>
        <div class="chip-row">
          <label class="chip"><input type="radio" name="note-task-dest" value="floating" checked /><span>Flotante</span></label>
          <label class="chip"><input type="radio" name="note-task-dest" value="today" /><span>Hoy</span></label>
        </div>
      </fieldset>
      <div class="flex-row" style="justify-content:flex-end;">
        <button class="btn" type="button" data-action="close-modal">Cancelar</button>
        <button class="btn btn-primary" type="submit">Crear tarea</button>
      </div>
    </form>
  `, 'note-task', { returnTo: { kind: 'note', id: note.id } });
}

function openCarryoverModal(overdue) {
  const rows = overdue.map((t) => `
    <div class="carryover-item">
      <label class="flex-row" style="cursor:pointer;align-items:flex-start;">
        <input type="checkbox" name="carryover-select" value="${esc(t.id)}" checked />
        <span>
          <strong>${esc(t.title)}</strong>
          <span class="carryover-meta tabular">${esc(t.date)}${t.startTime ? ` · ${esc(t.startTime)}` : ''} · ${t.durationMin}m</span>
        </span>
      </label>
    </div>`).join('');

  openModal('Pendientes de días anteriores', `
    <div class="stack">
      <p class="carryover-hint">Estas tareas quedaron pendientes y pasaron a Flotantes. Elige cuáles quieres intentar hoy: se acomodan en huecos libres y lo que no quepa se reubica en los próximos días.</p>
      <div class="carryover-list" role="group" aria-label="Pendientes de días anteriores">${rows}</div>
      <div class="flex-row" style="justify-content:flex-end;flex-wrap:wrap;">
        <button class="btn" type="button" data-action="close-modal">Dejar flotantes</button>
        <button class="btn btn-primary" type="button" data-action="carryover-apply">Programar hoy</button>
      </div>
    </div>
  `, 'carryover', { returnTo: null });
}

function openQuickCaptureModal() {
  const cats = getCategories(state);
  openModal('Captura rápida o por lotes', `
    <form id="capture-form" class="stack">
      <div class="form-field">
        <label>Una tarea por línea (admite hora, duración y #categoría, ej: <code>09:30 45m Revisar informe #Trabajo</code>)</label>
        <textarea id="capture-text" class="textarea" rows="4" placeholder="Escribir borrador 45m #Creativo&#10;15:00 30m Llamada de seguimiento #Trabajo"></textarea>
      </div>
      <div class="form-grid">
        <div class="form-field">
          <label>Destino (vacío = flotante)</label>
          <input id="capture-date" class="input" type="date" value="${ui.activeDate}" />
        </div>
        <div class="form-field">
          <label>Energía</label>
          <select id="capture-energy" class="select">
            <option value="media">Media</option>
            <option value="alta">Alta</option>
            <option value="baja">Baja</option>
          </select>
        </div>
        ${renderTaxonomyChips('capture', {}, { categories: cats })}
        <div class="form-field" style="justify-content:flex-end;">
          <label class="flex-row"><input id="capture-floating" type="checkbox" /><span>Guardar como flotante</span></label>
        </div>
      </div>
      <div class="flex-row" style="justify-content:flex-end;margin-top:6px;">
        <button class="btn" type="button" data-action="close-modal">Cancelar</button>
        <button class="btn btn-primary" type="submit">Agregar</button>
      </div>
    </form>
  `, 'capture', { returnTo: null });
}

function formatMinutesShort(mins) {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  if (total < 60) return `${total}m`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function openDayModal(dateISO) {
  const tasks = getTasksForDate(state, dateISO);
  const floatingAll = getFloatingTasks(state, {}).filter((t) => t.status !== 'done');
  const { root: floatingRoot, subtasks: floatingSubtasks } = splitFloatingTasks(state, floatingAll);
  const settings = getDaySettings(state, dateISO);
  const checkSvg = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  const trashSvg = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>';

  const rows = tasks.length ? tasks.map((t) => {
    const isDone = t.status === 'done';
    const parent = t.parentId ? (state.tasks || []).find((x) => x.id === t.parentId) : null;
    const subtasks = getSubtasks(state, t.id);
    const subDone = subtasks.filter((x) => x.status === 'done').length;
    const timeSummary = getTaskTimeSummary(t);
    const progress = (Number(t.segmentsTotal) || 0) > 0
      ? `<span class="badge badge-accent tabular">${Number(t.segmentsDone) || 0}/${t.segmentsTotal} ${esc(t.segmentUnit || 'segmentos')}</span>`
      : '';
    const poms = (Number(t.pomsDone) || 0) > 0
      ? `<span class="badge tabular">${t.pomsDone}/${t.pomsPlanned || 1} pom</span>`
      : '';
    const timeLabel = [
      timeSummary.focusMinutes ? formatMinutesShort(timeSummary.focusMinutes) : '',
      timeSummary.interruptionMinutes ? `${formatMinutesShort(timeSummary.interruptionMinutes)} interrup.` : ''
    ].filter(Boolean).join(' · ');
    const timeBadge = timeLabel
      ? `<span class="badge tabular" title="Tiempo real registrado sin Pomodoro">⏱ ${esc(timeLabel)}</span>`
      : '';
    const recurringBadge = t.recurring ? '<span class="badge badge-amber">↻ Cada día</span>' : '';
    const parentBadge = parent
      ? `<span class="badge badge-sub task-parent-badge" title="${esc(parent.title)}">${t.relation === 'next' ? 'Siguiente de' : 'Subtarea de'} ${esc(parent.title)}</span>`
      : '';
    const subtaskBadge = subtasks.length
      ? `<span class="badge badge-amber tabular">${subDone}/${subtasks.length} subtareas</span>`
      : '';
    return `
      <div class="day-task-row ${isDone ? 'done' : ''}">
        <button class="task-check ${isDone ? 'checked' : ''}" type="button" data-action="toggle-task-modal" data-id="${esc(t.id)}" data-date="${dateISO}" aria-label="${isDone ? 'Marcar como pendiente' : 'Marcar como completada'}: ${esc(t.title)}">
          ${isDone ? checkSvg : ''}
        </button>
        <button class="day-task-main" type="button" data-action="edit-task" data-id="${esc(t.id)}" data-date="${dateISO}" aria-label="Editar tarea ${esc(t.title)}">
          <span class="task-title">${esc(t.title)}</span>
          <span class="task-meta">
            ${t.startTime ? `<span class="badge badge-accent tabular">${esc(t.startTime)}</span>` : ''}
            <span>${t.durationMin}m</span>
            ${progress}
            ${poms}
            ${timeBadge}
            ${recurringBadge}
            ${parentBadge}
            ${subtaskBadge}
            ${isDone ? '<span class="badge badge-accent">Completada</span>' : ''}
          </span>
        </button>
        <button class="icon-btn icon-btn-terra" type="button" data-action="delete-task-modal" data-id="${esc(t.id)}" data-date="${dateISO}" title="Eliminar tarea" aria-label="Eliminar ${esc(t.title)}">
          ${trashSvg}
        </button>
      </div>`;
  }).join('') : '<div class="empty-state">Sin tareas para este día. Pulsa "+ Nueva tarea" para agregar una.</div>';

  const floatingRow = (t, showParent = false) => {
    const parent = showParent && t.parentId ? (state.tasks || []).find((p) => p.id === t.parentId) : null;
    return `
      <div class="day-floating-row">
        <span>${parent ? `<span class="day-floating-parent">${esc(parent.title)} ›</span> ` : ''}${esc(t.title)}</span>
        <button class="btn btn-sm" type="button" data-action="move-to-date" data-id="${esc(t.id)}" data-date="${dateISO}" aria-label="Mover ${esc(t.title)} a ${dateISO}">Mover</button>
      </div>`;
  };

  openModal(`Tareas de ${dateISO}`, `
    <div class="stack">
      <div class="day-modal-head">
        <label class="flex-row" style="cursor:pointer;font-size:12.5px;">
          <input type="checkbox" data-action="toggle-flex" data-date="${dateISO}" ${settings.flexibleWindow ? 'checked' : ''} />
          <span>Ventana Flexible</span>
        </label>
        <button class="btn btn-primary btn-sm" type="button" data-action="open-day-create" data-date="${dateISO}">+ Nueva tarea</button>
      </div>

      <div class="day-task-list">${rows}</div>

      ${floatingRoot.length ? `
        <details class="day-floating-details">
          <summary>Mover flotante a este día (${floatingRoot.length})</summary>
          <div class="stack" style="margin-top:8px;">
            ${floatingRoot.map((t) => floatingRow(t)).join('')}
          </div>
        </details>` : ''}

      ${floatingSubtasks.length ? `
        <details class="day-floating-details">
          <summary>Subtareas flotantes (${floatingSubtasks.length})</summary>
          <div class="stack" style="margin-top:8px;">
            ${floatingSubtasks.map((t) => floatingRow(t, true)).join('')}
          </div>
        </details>` : ''}
    </div>
  `, 'day', { returnTo: null });
}

function getChildTasks(taskId) {
  return (state.tasks || []).filter((t) => t.parentId === taskId);
}

function buildDeleteTree(taskId, seen = new Set()) {
  if (seen.has(taskId)) return null;
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return null;
  const branch = new Set(seen);
  branch.add(taskId);
  return {
    task,
    children: getChildTasks(taskId).map((child) => buildDeleteTree(child.id, branch)).filter(Boolean)
  };
}

function countDeleteTree(node) {
  if (!node) return 0;
  return 1 + node.children.reduce((sum, child) => sum + countDeleteTree(child), 0);
}

function renderDeleteTree(node, depth = 0) {
  if (!node) return '';
  const label = depth === 0 ? 'Tarea principal' : depth === 1 ? 'Subtarea' : 'Subtarea anidada';
  return `
    <li class="delete-tree-node depth-${Math.min(depth, 4)}">
      <div class="delete-tree-row">
        <span><span class="delete-tree-kind">${label}:</span> <strong>${esc(node.task.title)}</strong></span>
        ${node.task.status === 'done' ? '<span class="badge badge-accent">Completada</span>' : ''}
      </div>
      ${node.children.length ? `<ul class="delete-tree-children">${node.children.map((child) => renderDeleteTree(child, depth + 1)).join('')}</ul>` : ''}
    </li>`;
}

function openDeleteTaskModal(taskId, returnTo = null) {
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return;
  const parent = task.parentId ? (state.tasks || []).find((t) => t.id === task.parentId) : null;
  const tree = buildDeleteTree(taskId);
  const total = countDeleteTree(tree);
  const descendants = total - 1;
  const parentNote = parent
    ? `<div class="delete-parent-note">Esta subtarea pertenece a: <strong>${esc(parent.title)}</strong></div>`
    : '';
  const cascade = descendants > 0
    ? `<div class="delete-warning"><strong>Se eliminarán ${total} tareas en cascada.</strong> Revisa el árbol completo antes de confirmar:</div>
       <ul class="delete-tree">${renderDeleteTree(tree)}</ul>`
    : `<div class="delete-warning">${parent ? '¿Seguro que quieres eliminar esta subtarea?' : '¿Seguro que quieres eliminar esta tarea?'}</div>`;

  openModal(descendants > 0 ? 'Eliminar tarea y subtareas' : 'Eliminar tarea', `
    <div class="stack">
      ${parentNote}
      ${cascade}
      <div class="flex-row" style="justify-content:flex-end;flex-wrap:wrap;">
        <button class="btn" type="button" data-action="close-modal">Cancelar</button>
        <button class="btn btn-terra" type="button" data-action="confirm-delete-task" data-id="${esc(task.id)}">Sí, estoy seguro de eliminarla</button>
      </div>
    </div>
  `, 'confirm-delete', { returnTo });
}

function openDayCreateModal(dateISO, returnTo = { kind: 'day', date: dateISO }) {
  const cats = getCategories(state);
  openModal(`Nueva tarea · ${dateISO}`, `
    <form id="day-task-form" data-date="${dateISO}" class="form-grid">
      <div class="form-field full">
        <label for="dt-title">Título</label>
        <input id="dt-title" class="input" type="text" required placeholder="Título de la tarea..." />
      </div>
      <div class="form-field">
        <label for="dt-time">Hora inicio</label>
        <input id="dt-time" class="input" type="time" />
      </div>
      <div class="form-field">
        <label for="dt-dur">Duración (min)</label>
        <input id="dt-dur" class="input" type="number" min="5" max="720" value="30" />
      </div>
      <div class="form-field">
        <label for="dt-energy">Energía</label>
        <select id="dt-energy" class="select">
          <option value="media">Media</option>
          <option value="alta">Alta</option>
          <option value="baja">Baja</option>
        </select>
      </div>
      ${renderTaxonomyChips('day', {}, { categories: cats })}
      <div class="form-field">
        <label for="dt-seg-total">Segmentos totales (opcional)</label>
        <input id="dt-seg-total" class="input" type="number" min="0" max="999" placeholder="Ej. 32" />
      </div>
      <div class="form-field">
        <label for="dt-seg-unit">Unidad (opcional)</label>
        <input id="dt-seg-unit" class="input" type="text" maxlength="24" placeholder="capítulos, pasos..." />
      </div>
      <div class="form-field full">
        <label class="flex-row"><input id="dt-retro" type="checkbox" /><span>Registrar como retroactiva</span></label>
      </div>
      <div class="form-field full">
        <label class="flex-row"><input id="dt-recurring" type="checkbox" /><span>Repetir cada día (al tacharla pasa al día siguiente)</span></label>
      </div>
      <div class="form-field full">
        <div class="flex-row" style="justify-content:flex-end;">
          <button class="btn" type="button" data-action="close-modal">Cancelar</button>
          <button class="btn btn-primary" type="submit">Agregar tarea</button>
        </div>
      </div>
    </form>
  `, 'day-create', { returnTo });
}

function openEditTaskModal(taskId, returnTo = null) {
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return;
  const today = getTodayISO();
  const tomorrow = addDaysISO(today, 1);
  const currentDate = task.date || '';
  const quickDate = currentDate === today ? today : (currentDate === tomorrow ? tomorrow : (currentDate ? '' : 'floating'));
  const energyOptions = [['alta', 'Alta'], ['media', 'Media'], ['baja', 'Baja']];
  const durationOptions = [15, 25, 30, 45, 60];
  const currentDuration = Number(task.durationMin) || 30;
  const currentStatus = task.status || 'pending';
  const parent = task.parentId ? (state.tasks || []).find((t) => t.id === task.parentId) : null;
  const subtasks = getSubtasks(state, task.id);
  const subtasksDone = subtasks.filter((t) => t.status === 'done').length;
  const timeSummary = getTaskTimeSummary(task);
  const timeLogs = task.timeLogs || [];
  const taskAiPrompt = buildTaskAiPrompt(task, state);
  const recurringMinutes = (task.recurringLog || []).reduce((sum, entry) => sum + (Number(entry.minutes) || 0), 0);
  const recurringCount = (task.recurringLog || []).length;

  const timeItems = timeLogs.map((log) => `
    <div class="time-log-item" data-log-id="${esc(log.id)}">
      <span class="tabular">${esc(log.startTime)}–${esc(log.endTime)} · ${log.minutes}m</span>
      ${log.kind === 'interruption' ? '<span class="badge badge-amber">Interrupción</span>' : ''}
      ${log.note ? `<span class="time-log-note">${esc(log.note)}</span>` : ''}
      <button class="icon-btn icon-btn-terra time-log-remove" type="button" data-action="time-log-remove" aria-label="Quitar registro de ${esc(log.startTime)} a ${esc(log.endTime)}" title="Quitar registro">✕</button>
    </div>`).join('');

  const subtaskItems = subtasks.map((st, idx) => `
    <div class="subtask-item ${st.status === 'done' ? 'done' : ''}" data-subtask-id="${esc(st.id)}">
      <span class="subtask-dot" aria-hidden="true">${st.status === 'done' ? '✓' : ''}</span>
      <input class="input subtask-title-input" type="text" value="${esc(st.title)}" maxlength="180" aria-label="Nombre de subtarea ${idx + 1}" />
      <span class="badge ${st.date ? 'badge-accent' : ''} tabular">${st.date ? esc(st.date) : 'Flotante'}</span>
      <div class="subtask-actions">
        <button class="icon-btn" type="button" data-action="subtask-move" data-dir="-1" data-id="${esc(st.id)}" title="Subir prioridad" aria-label="Subir prioridad de ${esc(st.title)}" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button class="icon-btn" type="button" data-action="subtask-move" data-dir="1" data-id="${esc(st.id)}" title="Bajar prioridad" aria-label="Bajar prioridad de ${esc(st.title)}" ${idx === subtasks.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="icon-btn icon-btn-accent" type="button" data-action="edit-subtask" data-id="${esc(st.id)}" title="Abrir subtarea" aria-label="Editar subtarea ${esc(st.title)}">✎</button>
      </div>
    </div>`).join('');

  openModal('Editar tarea', `
    <form id="edit-task-form" data-id="${esc(task.id)}" class="stack edit-task-form">
      ${parent ? `<div class="edit-context">${task.relation === 'subtask' ? 'Subtarea de' : 'Siguiente tarea de'}: <strong>${esc(parent.title)}</strong></div>` : ''}
      <div class="form-field">
        <label for="et-title">Título</label>
        <input id="et-title" class="input edit-title-input" type="text" required value="${esc(task.title)}" />
      </div>

      <div class="edit-row">
        <div class="form-field" style="flex:1 1 160px;">
          <label for="et-date">Fecha (vacío = flotante)</label>
          <input id="et-date" class="input" type="date" value="${esc(currentDate)}" />
        </div>
        <fieldset class="chip-field">
          <legend>Rápido</legend>
          <div class="chip-row">
            <button class="chip ${quickDate === today ? 'active' : ''}" type="button" data-action="et-quick-date" data-date="${today}" aria-pressed="${quickDate === today}">Hoy</button>
            <button class="chip ${quickDate === tomorrow ? 'active' : ''}" type="button" data-action="et-quick-date" data-date="${tomorrow}" aria-pressed="${quickDate === tomorrow}">Mañana</button>
            <button class="chip ${quickDate === 'floating' ? 'active' : ''}" type="button" data-action="et-quick-date" data-date="" aria-pressed="${quickDate === 'floating'}">Flotante</button>
          </div>
        </fieldset>
      </div>

      <div class="edit-row">
        <div class="form-field" style="flex:1 1 160px;">
          <label for="et-status">Estado</label>
          <select id="et-status" class="select">
            <option value="pending" ${currentStatus === 'pending' ? 'selected' : ''}>Pendiente</option>
            <option value="done" ${currentStatus === 'done' ? 'selected' : ''}>Completada</option>
            <option value="cancelled" ${currentStatus === 'cancelled' ? 'selected' : ''}>Cancelada</option>
          </select>
        </div>
        ${currentStatus === 'done' ? `<button class="btn btn-amber btn-sm" type="button" data-action="et-reopen-today" data-id="${esc(task.id)}">Reabrir y traer a Hoy</button>` : ''}
      </div>

      <fieldset class="chip-field recurring-field">
        <legend>Repetición</legend>
        <div class="flex-row" style="justify-content:space-between;flex-wrap:wrap;">
          <label class="flex-row"><input id="et-recurring" type="checkbox" ${task.recurring ? 'checked' : ''} /><span>Repetir cada día (al tacharla pasa al día siguiente)</span></label>
          ${task.recurring ? `<button class="btn btn-amber btn-sm" type="button" data-action="et-finish-recurring" data-id="${esc(task.id)}">Finalizar definitivamente</button>` : ''}
        </div>
        ${task.recurring || recurringCount ? `
          <div class="recurring-summary">
            <span class="badge badge-accent tabular">${recurringCount} ${recurringCount === 1 ? 'vez registrada' : 'veces registradas'}</span>
            <span class="badge badge-amber tabular">${esc(formatMinutesShort(recurringMinutes))} acumulados</span>
          </div>` : ''}
      </fieldset>

      <div class="form-grid">
        <div class="form-field">
          <label for="et-time">Hora inicio</label>
          <input id="et-time" class="input" type="time" value="${esc(task.startTime || '')}" />
        </div>
        <div class="form-field">
          <label for="et-dur">Duración (min)</label>
          <input id="et-dur" class="input" type="number" min="5" max="720" value="${currentDuration}" />
        </div>
      </div>

      <fieldset class="chip-field">
        <legend>Duración rápida</legend>
        <div class="chip-row">
          ${durationOptions.map((m) => `<button class="chip ${currentDuration === m ? 'active' : ''}" type="button" data-action="et-duration" data-min="${m}" aria-pressed="${currentDuration === m}">${m}m</button>`).join('')}
        </div>
      </fieldset>

      <fieldset class="chip-field">
        <legend>Energía</legend>
        <div class="chip-row">
          ${energyOptions.map(([value, label]) => `<label class="chip"><input type="radio" name="et-energy" value="${value}" ${task.energy === value ? 'checked' : ''} /><span>${label}</span></label>`).join('')}
        </div>
      </fieldset>

      <fieldset class="chip-field">
        <legend>Avance por segmentos (opcional)</legend>
        <div class="form-grid segment-grid">
          <div class="form-field">
            <label for="et-seg-done">Completados</label>
            <input id="et-seg-done" class="input" type="number" min="0" max="999" value="${Number(task.segmentsDone) || 0}" />
          </div>
          <div class="form-field">
            <label for="et-seg-total">Total</label>
            <input id="et-seg-total" class="input" type="number" min="0" max="999" value="${Number(task.segmentsTotal) || 0}" />
          </div>
          <div class="form-field">
            <label for="et-seg-unit">Unidad</label>
            <input id="et-seg-unit" class="input" type="text" maxlength="24" placeholder="capítulos, pasos..." value="${esc(task.segmentUnit || '')}" />
          </div>
        </div>
      </fieldset>

      <fieldset class="chip-field subtask-field">
        <legend>Subtareas (${subtasks.length}${subtasks.length ? ` · ${subtasksDone}/${subtasks.length} completadas` : ''})</legend>
        ${subtasks.length ? `
          <div class="subtask-list">
            ${subtaskItems}
            <div class="subtask-help">Renombra aquí, reordena con ↑/↓ o abre una subtarea para editarla completa.</div>
          </div>` : '<div class="subtask-empty">Sin subtareas todavía. Divídela en fases o pasos abajo.</div>'}
        <div class="form-field">
          <label for="et-new-subtasks">Agregar subtareas (una por línea)</label>
          <textarea id="et-new-subtasks" class="textarea" rows="2" placeholder="Ideación&#10;Planeación&#10;Guion"></textarea>
        </div>
      </fieldset>

      <fieldset class="chip-field time-log-field">
        <legend>Tiempo real (sin Pomodoro)</legend>
        <details class="time-log-details" ${timeLogs.length ? 'open' : ''}>
          <summary>Registrar tiempo manual${timeSummary.totalMinutes ? ` · ${esc(formatMinutesShort(timeSummary.totalMinutes))}` : ''}</summary>
          <div class="time-log-body">
            ${timeLogs.length ? `<div class="time-log-list">${timeItems}</div>` : '<div class="subtask-empty">Sin registros manuales todavía.</div>'}
            <div class="form-grid time-log-grid">
              <div class="form-field">
                <label for="et-log-start">Desde</label>
                <input id="et-log-start" class="input" type="time" />
              </div>
              <div class="form-field">
                <label for="et-log-end">Hasta</label>
                <input id="et-log-end" class="input" type="time" />
              </div>
              <div class="form-field">
                <label for="et-log-kind">Tipo</label>
                <select id="et-log-kind" class="select">
                  <option value="activity">Actividad</option>
                  <option value="interruption">Interrupción</option>
                </select>
              </div>
              <div class="form-field">
                <label for="et-log-note">Nota (opcional)</label>
                <input id="et-log-note" class="input" type="text" maxlength="200" placeholder="Lectura, sesión virtual..." />
              </div>
            </div>
            <div class="subtask-empty">El registro se añade al guardar los cambios.</div>
          </div>
        </details>
      </fieldset>

      ${renderTaxonomyChips('edit', task)}

      <fieldset class="chip-field ai-task-field">
        <legend>Organizar con IA</legend>
        <details class="ai-prompt-details">
          <summary>1. Prompt para reorganizar esta tarea</summary>
          <div class="stack" style="margin-top:8px;">
            <textarea id="et-ai-prompt" class="textarea" rows="6" readonly>${esc(taskAiPrompt)}</textarea>
            <div class="flex-row" style="justify-content:flex-end;">
              <button class="btn btn-amber btn-sm" type="button" id="btn-copy-task-ai-prompt">Copiar prompt</button>
            </div>
          </div>
        </details>
        <details class="ai-prompt-details" style="margin-top:8px;">
          <summary>2. Pegar JSON para actualizar esta tarea</summary>
          <div class="stack" style="margin-top:8px;">
            <div class="form-field">
              <label for="et-ai-file">Importar archivo .json de esta tarea (opcional)</label>
              <input id="et-ai-file" class="input" type="file" accept=".json,application/json" />
            </div>
            <textarea id="et-ai-json" class="textarea" rows="5" placeholder='{"task": {"id": "...", "title": "...", "subtasks": [...]}}'></textarea>
            <div class="flex-row" style="justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
              <span class="subtask-help">Actualiza los campos de esta tarea y crea o actualiza sus subtareas. Conserva fecha, estado, pomodoros, tiempo e historial.</span>
              <button class="btn btn-primary btn-sm" type="button" data-action="apply-task-ai-json">Aplicar JSON a esta tarea</button>
            </div>
            <div id="et-ai-feedback" class="subtask-help" role="status"></div>
          </div>
        </details>
      </fieldset>

      <div class="form-field">
        <label for="et-notes">Notas</label>
        <textarea id="et-notes" class="textarea" rows="2">${esc(task.notes || '')}</textarea>
      </div>

      <div class="flex-row" style="justify-content:flex-end;">
        <button class="btn" type="button" data-action="close-modal">Cancelar</button>
        <button class="btn btn-primary" type="submit">Guardar cambios</button>
      </div>
    </form>
  `, 'edit-task', { returnTo });
}

function openCompletionModal(taskId, returnTo = null) {
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return;
  const bits = [];
  if ((Number(task.segmentsTotal) || 0) > 0) {
    bits.push(`${Number(task.segmentsDone) || 0}/${task.segmentsTotal} ${task.segmentUnit || 'segmentos'}`);
  }
  if ((Number(task.pomsDone) || 0) > 0) {
    bits.push(`${task.pomsDone}/${task.pomsPlanned || 1} pom`);
  }
  const defaultDur = Math.max(5, Math.min(720, Number(task.durationMin) || 30));

  openModal('Tarea completada', `
    <div class="stack">
      <div class="completion-summary">
        <strong>${esc(task.title)}</strong>
        ${bits.length ? `<span class="completion-meta tabular">${esc(bits.join(' · '))}</span>` : ''}
      </div>
      <p class="carryover-hint">¿Quieres derivar una siguiente tarea o subtarea? Se creará como flotante para hacerla el día que quieras.</p>
      <form id="derive-task-form" data-source-id="${esc(task.id)}" class="stack">
        <fieldset class="chip-field">
          <legend>Tipo de derivación</legend>
          <div class="chip-row">
            <label class="chip"><input type="radio" name="derive-relation" value="next" checked /><span>Siguiente tarea</span></label>
            <label class="chip"><input type="radio" name="derive-relation" value="subtask" /><span>Subtarea</span></label>
          </div>
        </fieldset>
        <div class="form-field">
          <label for="derive-title">Título</label>
          <input id="derive-title" class="input" type="text" placeholder="Ej. Análisis de la lectura" />
        </div>
        <div class="form-grid">
          <div class="form-field">
            <label for="derive-dur">Duración (min)</label>
            <input id="derive-dur" class="input" type="number" min="5" max="720" value="${defaultDur}" />
          </div>
          <div class="form-field" style="justify-content:flex-end;">
            <label class="flex-row"><input id="derive-floating" type="checkbox" checked /><span>Dejar flotante (si no, Hoy)</span></label>
          </div>
        </div>
        <div class="flex-row" style="justify-content:flex-end;flex-wrap:wrap;">
          <button class="btn" type="button" data-action="close-modal">Solo completar</button>
          <button class="btn btn-terra" type="button" data-action="undo-complete-task" data-id="${esc(task.id)}">Deshacer</button>
          <button class="btn btn-primary" type="submit">Crear derivada</button>
        </div>
      </form>
    </div>
  `, 'completion', { returnTo });
}

function openPomodoroStopModal() {
  const now = new Date();
  const snap = getPomodoroSnapshot(state.pomodoro, now);
  const elapsedSeconds = getPomodoroElapsedSeconds(state.pomodoro, now);
  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  const elapsedRest = elapsedSeconds % 60;
  const task = snap.taskId ? (state.tasks || []).find((t) => t.id === snap.taskId) : null;
  const elapsedLabel = `${elapsedMinutes}m ${String(elapsedRest).padStart(2, '0')}s`;
  openModal('¿Detener Pomodoro?', `
    <div class="stack">
      <div class="completion-summary">
        <strong>${esc(snap.display)} restantes</strong>
        <span class="completion-meta tabular">Transcurrido: ${esc(elapsedLabel)} de ${snap.modeMinutes} min</span>
      </div>
      <p class="carryover-hint">${task
        ? `El tiempo transcurrido se guardará como tiempo real en <strong>${esc(task.title)}</strong> y el temporizador volverá a ${snap.modeMinutes} min.`
        : `No hay una tarea vinculada al Pomodoro, así que solo se detendrá y reiniciará el temporizador a ${snap.modeMinutes} min.`}</p>
      <div class="flex-row" style="justify-content:flex-end;flex-wrap:wrap;">
        <button class="btn" type="button" data-action="close-modal">Seguir con el Pomodoro</button>
        <button class="btn btn-terra" type="button" data-action="pom-stop-confirm">Sí, detener</button>
      </div>
    </div>
  `, 'pom-stop', { returnTo: null });
}

function openAiImportModal() {
  const prompt = buildAiPromptTemplate(ui.activeDate);
  openModal('Agregar tareas desde IA', `
    <div class="stack">
      <p class="carryover-hint">Este flujo <strong>solo añade</strong> tareas y notas nuevas a lo que ya tienes: no reemplaza ni borra tareas locales. Ideal para pegar la respuesta JSON de una IA.</p>
      <details class="ai-prompt-details">
        <summary>Ver y copiar prompt para IA</summary>
        <div class="stack" style="margin-top:8px;">
          <textarea id="ai-prompt-box" class="textarea" rows="6" readonly>${esc(prompt)}</textarea>
          <div class="flex-row" style="justify-content:flex-end;">
            <button class="btn btn-amber btn-sm" type="button" id="btn-copy-prompt">Copiar prompt</button>
          </div>
        </div>
      </details>
      <div class="form-field">
        <label for="ai-import-file">Cargar archivo .json de la IA (opcional)</label>
        <input id="ai-import-file" class="input" type="file" accept=".json,application/json" />
      </div>
      <div class="form-field">
        <label for="ai-import-textarea">Pegar respuesta JSON de la IA</label>
        <textarea id="ai-import-textarea" class="textarea" rows="7" placeholder='{"tasks": [{"title": "Nueva tarea", "date": "2026-12-25", "category": "Trabajo"}]}'></textarea>
      </div>
      <div id="ai-import-preview" style="font-size:12.5px;color:var(--ink-muted);"></div>
      <div class="flex-row" style="justify-content:flex-end;flex-wrap:wrap;">
        <button class="btn btn-sm" type="button" id="btn-ai-preview">Vista previa</button>
        <button class="btn btn-primary" type="button" id="btn-ai-apply">Agregar tareas nuevas</button>
      </div>
    </div>
  `, 'ai-import', { returnTo: null });
}

function parseAiImportInput(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (_) {
    return validateAndNormalizePayload(raw);
  }
  const isStandardPayload = Array.isArray(parsed)
    || (parsed && typeof parsed === 'object' && ['tasks', 'tareas', 'floating', 'flotantes', 'ramQueue'].some((key) => Array.isArray(parsed[key])));
  if (!isStandardPayload && parsed && typeof parsed === 'object' && (parsed.task || parsed.tarea || parsed.title || parsed.titulo)) {
    const unit = taskUnitToPayload(raw);
    if (!unit.ok) return { ok: false, errors: [unit.error], payload: null };
    return { ok: true, errors: [], payload: unit.payload };
  }
  return validateAndNormalizePayload(raw);
}

function openImportModal() {
  openModal('Sincronizar / Importar JSON', `
    <div class="stack">
      <div class="form-field">
        <label for="import-file">Cargar archivo .json</label>
        <input id="import-file" class="input" type="file" accept=".json,application/json" />
      </div>
      <div class="form-field">
        <label for="import-textarea">...o pegar el JSON directamente</label>
        <textarea id="import-textarea" class="textarea" rows="7" placeholder='{"tasks": [...], "ramQueue": [...]}'></textarea>
      </div>
      <fieldset class="chip-field">
        <legend>Modo de importación</legend>
        <div class="chip-row">
          <label class="chip"><input type="radio" name="import-mode" value="sync" checked /><span>Sincronizar (reemplazar)</span></label>
          <label class="chip"><input type="radio" name="import-mode" value="merge" /><span>Fusionar sin borrar</span></label>
        </div>
      </fieldset>
      <p class="carryover-hint">Sincronizar deja este dispositivo exactamente como el archivo: añade lo nuevo, actualiza lo existente y elimina lo que ya no está en el JSON. Fusionar solo añade lo que falta sin borrar datos locales.</p>
      <div id="import-preview" style="font-size:12.5px;color:var(--ink-muted);"></div>
      <div id="import-sync-warning" class="import-sync-warning hidden"></div>
      <details class="ai-prompt-details backup-details">
        <summary>Copias automáticas locales (${listBackups().length})</summary>
        <div class="stack" style="margin-top:8px;">
          ${renderBackupsHtml()}
        </div>
      </details>
      <div class="flex-row" style="justify-content:space-between;flex-wrap:wrap;">
        <button class="btn btn-amber btn-sm" type="button" data-action="open-ai-import">Agregar tareas desde IA</button>
        <div class="flex-row" style="flex-wrap:wrap;">
          <button class="btn btn-sm" type="button" id="btn-preview-import">Vista previa</button>
          <button class="btn btn-primary btn-sm" type="button" id="btn-confirm-import">Aplicar importación</button>
        </div>
      </div>
    </div>
  `, 'import', { returnTo: null });
}

function openRestoreBackupModal(index) {
  const backups = listBackups();
  const backup = backups[Number(index)];
  if (!backup) {
    showToast('La copia automática ya no está disponible.');
    return;
  }
  const tasksCount = (backup.state?.tasks || []).length;
  const notesCount = (backup.state?.ramQueue || []).length;
  openModal('Restaurar copia automática', `
    <div class="stack">
      <p class="carryover-hint">Se reemplazará el estado actual por la copia guardada el <strong>${esc(formatBackupTime(backup.savedAt))}</strong> (${tasksCount} tareas, ${notesCount} notas).</p>
      <div class="flex-row" style="justify-content:flex-end;flex-wrap:wrap;">
        <button class="btn" type="button" data-action="close-modal">Cancelar</button>
        <button class="btn btn-terra" type="button" data-action="confirm-restore-backup" data-index="${Number(index)}">Sí, restaurar copia</button>
      </div>
    </div>
  `, 'restore-backup', { returnTo: null });
}

function openAiPromptModal() {
  const prompt = buildAiPromptTemplate(ui.activeDate);
  openModal('Prompt JSON para IA', `
    <div class="stack">
      <textarea id="ai-prompt-box" class="textarea" rows="12" readonly>${prompt}</textarea>
      <div class="flex-row" style="justify-content:flex-end;">
        <button class="btn btn-primary btn-sm" type="button" id="btn-copy-prompt">Copiar Prompt</button>
      </div>
    </div>
  `, 'ai-prompt', { returnTo: null });
}

function exportJsonBackup() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bujo-zen-respaldo-${getTodayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Respaldo JSON exportado.');
}

async function toggleTaskWithDelay(taskId, { returnTo = null } = {}) {
  const current = (state.tasks || []).find((t) => t.id === taskId);
  if (!current) return;
  const recurringAdvance = current.recurring && current.status !== 'done';
  const nextStatus = current.status === 'done' ? 'pending' : 'done';
  let stamp = null;
  if (nextStatus === 'done' && !recurringAdvance) {
    stamp = Date.now();
    ui.completedAt[taskId] = stamp;
  } else {
    delete ui.completedAt[taskId];
  }
  const nextState = toggleTaskDone(state, taskId);
  await commit(nextState);
  if (recurringAdvance) {
    if (returnTo) reopenModalTarget(returnTo);
    const moved = (nextState.tasks || []).find((t) => t.id === taskId);
    showToast(`Tarea recurrente movida al ${moved?.date || 'día siguiente'}.`);
    return;
  }
  if (nextStatus === 'done') {
    openCompletionModal(taskId, returnTo);
    window.setTimeout(() => {
      const latest = (state.tasks || []).find((t) => t.id === taskId);
      if (latest?.status === 'done' && ui.completedAt[taskId] === stamp) render();
    }, DONE_HIDE_DELAY_MS + 40);
  } else if (returnTo) {
    reopenModalTarget(returnTo);
  }
}

function trapModalFocus(e) {
  const overlay = document.getElementById('modal-overlay');
  if (!overlay || overlay.classList.contains('hidden')) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    closeModal();
    return;
  }
  if (e.key !== 'Tab') return;
  const items = Array.from(overlay.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
    .filter((el) => !el.disabled && el.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function bindEvents() {
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
  });
  document.addEventListener('keydown', trapModalFocus);

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.view = btn.dataset.view;
      render();
    });
  });

  const quickMenu = document.getElementById('quick-fab-menu');
  const quickToggle = document.getElementById('quick-fab-toggle');
  const setQuickMenu = (open) => {
    quickMenu.classList.toggle('hidden', !open);
    quickToggle.setAttribute('aria-expanded', String(open));
  };
  quickToggle.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = quickMenu.classList.contains('hidden');
    setQuickMenu(open);
    if (open) quickMenu.querySelector('button')?.focus();
  });
  document.getElementById('ram-fab').addEventListener('click', () => {
    setQuickMenu(false);
    openRamModal();
  });
  document.getElementById('quick-add-task').addEventListener('click', () => {
    setQuickMenu(false);
    openDayCreateModal(ui.activeDate, null);
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.quick-fab-wrap')) setQuickMenu(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !quickMenu.classList.contains('hidden')) {
      setQuickMenu(false);
      quickToggle.focus();
    }
  });
  document.getElementById('btn-quick-capture').addEventListener('click', openQuickCaptureModal);
  document.getElementById('btn-import-json').addEventListener('click', openImportModal);
  document.getElementById('btn-export-json').addEventListener('click', exportJsonBackup);
  document.getElementById('btn-quick-print').addEventListener('click', () => {
    const mode = ui.view === 'calendar' ? (ui.calendarMode === 'month' ? 'monthly' : 'weekly') : 'daily';
    triggerPrint(state, mode, ui.calendarAnchor || ui.activeDate);
  });

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;

    if (action === 'close-modal') closeModal();
    else if (action === 'mobile-tab') { ui.mobileBoardTab = el.dataset.tab; render(); }
    else if (action === 'floating-category') {
      ui.floatingCategory = el.dataset.category || 'all';
      ui.floatingPage = 0;
      render();
    } else if (action === 'floating-page') {
      ui.floatingPage = Number(el.dataset.page) || 0;
      render();
    } else if (action === 'toggle-done-drawer') {
      if (el.dataset.scope === 'floating') ui.showDoneFloating = !ui.showDoneFloating;
      else ui.showDoneDay = !ui.showDoneDay;
      render();
    } else if (action === 'toggle-task') await toggleTaskWithDelay(el.dataset.id, { returnTo: null });
    else if (action === 'task-segment-plus') {
      const id = el.dataset.id;
      const before = (state.tasks || []).find((t) => t.id === id);
      const nextState = incrementTaskSegment(state, id);
      await commit(nextState);
      const after = (nextState.tasks || []).find((t) => t.id === id);
      if (before && before.status !== 'done' && after?.status === 'done') {
        openCompletionModal(id, modalReturn);
      }
    } else if (action === 'delete-task') {
      openDeleteTaskModal(el.dataset.id, null);
    } else if (action === 'confirm-delete-task') {
      const id = el.dataset.id;
      const beforeCount = (state.tasks || []).length;
      const nextState = deleteTask(state, id);
      const removed = beforeCount - (nextState.tasks || []).length;
      await commit(nextState);
      closeModal();
      showToast(removed > 1 ? `Tarea eliminada junto con su cascada (${removed} en total).` : 'Tarea eliminada.');
    } else if (action === 'move-to-today') {
      await commit(moveTaskToDate(state, el.dataset.id, ui.activeDate));
      showToast('Tarea movida a Hoy.');
    } else if (action === 'move-to-floating') {
      await commit(moveTaskToDate(state, el.dataset.id, null));
      showToast('Tarea devuelta a Flotantes.');
    } else if (action === 'move-to-date') {
      await commit(moveTaskToDate(state, el.dataset.id, el.dataset.date));
      openDayModal(el.dataset.date);
    } else if (action === 'toggle-task-modal') {
      await toggleTaskWithDelay(el.dataset.id, { returnTo: { kind: 'day', date: el.dataset.date } });
    } else if (action === 'delete-task-modal') {
      openDeleteTaskModal(el.dataset.id, { kind: 'day', date: el.dataset.date });
    } else if (action === 'open-day-create') {
      openDayCreateModal(el.dataset.date);
    } else if (action === 'et-reopen-today') {
      await commit(updateTask(state, el.dataset.id, { status: 'pending', date: getTodayISO(), startTime: '' }));
      closeModal();
      showToast('Tarea reabierta para Hoy.');
    } else if (action === 'et-finish-recurring') {
      await commit(finishRecurringTask(state, el.dataset.id, getTodayISO()));
      closeModal();
      showToast('Tarea recurrente finalizada definitivamente.');
    } else if (action === 'undo-complete-task') {
      const id = el.dataset.id;
      delete ui.completedAt[id];
      await commit(updateTask(state, id, { status: 'pending' }));
      closeModal();
      showToast('Tarea reabierta como pendiente.');
    } else if (action === 'subtask-move') {
      const row = el.closest('.subtask-item');
      const list = row?.parentElement;
      const dir = Number(el.dataset.dir);
      if (!row || !list) return;
      const sibling = dir < 0 ? row.previousElementSibling : row.nextElementSibling;
      if (!sibling || !sibling.classList.contains('subtask-item')) return;
      if (dir < 0) list.insertBefore(row, sibling);
      else list.insertBefore(sibling, row);
      const rows = Array.from(list.querySelectorAll('.subtask-item'));
      rows.forEach((item, idx) => {
        const up = item.querySelector('[data-action="subtask-move"][data-dir="-1"]');
        const down = item.querySelector('[data-action="subtask-move"][data-dir="1"]');
        if (up) up.disabled = idx === 0;
        if (down) down.disabled = idx === rows.length - 1;
      });
    } else if (action === 'edit-subtask') {
      const form = document.getElementById('edit-task-form');
      if (!form) {
        openEditTaskModal(el.dataset.id, modalReturn);
        return;
      }
      pendingOpenSubtask = { childId: el.dataset.id, parentId: form.dataset.id };
      form.requestSubmit();
      if (pendingOpenSubtask) pendingOpenSubtask = null;
    } else if (action === 'apply-task-ai-json') {
      const form = document.getElementById('edit-task-form');
      const taskId = form?.dataset.id;
      const raw = document.getElementById('et-ai-json')?.value || '';
      const feedback = document.getElementById('et-ai-feedback');
      if (!taskId) return;
      const result = applyTaskJsonUnit(state, taskId, raw);
      if (!result.ok) {
        const message = result.error || 'No se pudo aplicar el JSON.';
        if (feedback) feedback.textContent = message;
        showToast(message);
        return;
      }
      await commit(result.state);
      const nextReturn = modalReturn;
      openEditTaskModal(taskId, nextReturn);
      showToast(`Tarea actualizada desde IA · ${result.summary.createdSubtasks} subtareas nuevas · ${result.summary.updatedSubtasks} actualizadas.`);
    } else if (action === 'time-log-remove') {
      const row = el.closest('.time-log-item');
      if (row) {
        row.dataset.removed = '1';
        row.classList.add('hidden');
      }
    } else if (action === 'set-pom-done') {
      const val = Number(el.dataset.value);
      await commit(updateTask(state, el.dataset.id, { pomsDone: val }));
    } else if (action === 'bind-pom') {
      await commit({ ...state, pomodoro: bindPomodoroTask(state.pomodoro, el.dataset.id) });
      showToast('Tarea vinculada al Pomodoro.');
    } else if (action === 'pom-toggle') {
      const nextPom = state.pomodoro.running
        ? pausePomodoro(state.pomodoro)
        : startPomodoro(state.pomodoro);
      lastPomNotify = false;
      await commit({ ...state, pomodoro: nextPom });
    } else if (action === 'pom-adjust') {
      const delta = Number(el.dataset.delta);
      await commit({ ...state, pomodoro: adjustPomodoroMinutes(state.pomodoro, delta) });
    } else if (action === 'pom-reset') {
      await commit({ ...state, pomodoro: resetPomodoro(state.pomodoro) });
    } else if (action === 'pom-stop-ask') {
      openPomodoroStopModal();
    } else if (action === 'pom-stop-confirm') {
      const taskId = state.pomodoro.taskId;
      const result = stopPomodoroEarly(state.pomodoro, new Date());
      let nextState = { ...state, pomodoro: result.pomodoro };
      let logged = false;
      if (result.log && taskId && (state.tasks || []).some((t) => t.id === taskId)) {
        nextState = addTaskTimeLog(nextState, taskId, result.log);
        logged = true;
      }
      lastPomNotify = false;
      await commit(nextState);
      closeModal();
      if (logged) showToast(`Pomodoro detenido: ${result.elapsedMinutes} min guardados como tiempo real.`);
      else if (result.elapsedMinutes > 0) showToast(`Pomodoro detenido (${result.elapsedMinutes} min).`);
      else showToast('Pomodoro detenido y reiniciado.');
    } else if (action === 'pom-preset') {
      await commit({ ...state, pomodoro: setPomodoroDuration(state.pomodoro, Number(el.dataset.min)) });
    } else if (action === 'pom-custom') {
      const val = window.prompt('Minutos para el Pomodoro (1 - 180):', String(state.pomodoro.modeMinutes || 25));
      if (val) await commit({ ...state, pomodoro: setPomodoroDuration(state.pomodoro, Number(val)) });
    } else if (action === 'restore-backup') {
      openRestoreBackupModal(Number(el.dataset.index));
    } else if (action === 'confirm-restore-backup') {
      const restored = restoreBackup(Number(el.dataset.index));
      if (!restored) {
        showToast('No se pudo restaurar esa copia.');
        return;
      }
      await commit(restored);
      closeModal();
      showToast('Copia automática restaurada.');
    } else if (action === 'ram-open') {
      openNoteModal(el.dataset.id);
    } else if (action === 'ram-to-task-form') {
      openNoteToTaskModal(el.dataset.id);
    } else if (action === 'ram-discard') {
      await commit(discardRamItem(state, el.dataset.id));
      if (activeModal === 'note' || activeModal === 'ram') closeModal();
      showToast('Nota descartada.');
    } else if (action === 'carryover-apply') {
      const ids = Array.from(document.querySelectorAll('input[name="carryover-select"]:checked'))
        .map((input) => input.value);
      if (!ids.length) {
        showToast('Selecciona al menos una tarea o déjalas flotantes.');
        return;
      }
      const result = scheduleCarryoverToday(state, getTodayISO(), ids);
      await commit(result.state);
      closeModal();
      const parts = [];
      if (result.scheduledTodayIds.length) parts.push(`${result.scheduledTodayIds.length} programada(s) hoy`);
      if (result.rescheduled.length) parts.push(`${result.rescheduled.length} reubicada(s) en próximos días`);
      if (result.leftFloatingIds.length) parts.push(`${result.leftFloatingIds.length} sin hueco (flotante)`);
      showToast(parts.join(' · ') || 'Sin cambios.');
    } else if (action === 'et-quick-date') {
      const dateInput = document.getElementById('et-date');
      if (dateInput) dateInput.value = el.dataset.date || '';
      document.querySelectorAll('[data-action="et-quick-date"]').forEach((btn) => {
        const active = btn === el;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    } else if (action === 'et-duration') {
      const durInput = document.getElementById('et-dur');
      if (durInput) durInput.value = el.dataset.min;
      document.querySelectorAll('[data-action="et-duration"]').forEach((btn) => {
        const active = btn === el;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
    } else if (action === 'open-day-modal') {
      openDayModal(el.dataset.date);
    } else if (action === 'edit-task') {
      openEditTaskModal(el.dataset.id, el.dataset.date ? { kind: 'day', date: el.dataset.date } : null);
    } else if (action === 'analytics-range') {
      ui.analyticsRange = el.dataset.range || 'week';
      render();
    } else if (action === 'analytics-period-prev') {
      const base = ui.analyticsPeriodAnchor || getTodayISO();
      ui.analyticsPeriodAnchor = shiftPeriodAnchor(base, ui.analyticsRange, -1);
      render();
    } else if (action === 'analytics-period-next') {
      const base = ui.analyticsPeriodAnchor || getTodayISO();
      ui.analyticsPeriodAnchor = shiftPeriodAnchor(base, ui.analyticsRange, 1);
      render();
    } else if (action === 'analytics-period-today') {
      ui.analyticsPeriodAnchor = null;
      render();
    } else if (action === 'history-clear') {
      ui.historySearch = '';
      ui.historyCategory = 'all';
      ui.historyFrom = '';
      ui.historyTo = '';
      render();
    } else if (action === 'analytics-drill') {
      ui.analyticsCategory = el.dataset.category || '';
      ui.analyticsSubcategory = el.dataset.subcategory || '';
      render();
    } else if (action === 'cal-mode') {
      ui.calendarMode = el.dataset.mode;
      render();
    } else if (action === 'cal-today') {
      ui.calendarAnchor = getTodayISO();
      render();
    } else if (action === 'cal-nav') {
      ui.calendarAnchor = shiftCalendarAnchor(ui.calendarAnchor, ui.calendarMode, Number(el.dataset.dir));
      render();
    } else if (action === 'open-ai-prompt') {
      openAiPromptModal();
    } else if (action === 'open-ai-import') {
      openAiImportModal();
    } else if (action === 'print-mode') {
      triggerPrint(state, el.dataset.mode, ui.calendarAnchor || ui.activeDate, {
        orientation: el.dataset.orientation
      });
    } else if (el.id === 'btn-copy-prompt') {
      const box = document.getElementById('ai-prompt-box');
      if (box) {
        await navigator.clipboard?.writeText(box.value);
        showToast('Prompt copiado al portapapeles.');
      }
    }
  });

  document.addEventListener('click', async (e) => {
    if (e.target.id === 'btn-copy-prompt' || e.target.id === 'btn-copy-task-ai-prompt') {
      const box = document.getElementById(e.target.id === 'btn-copy-task-ai-prompt' ? 'et-ai-prompt' : 'ai-prompt-box');
      if (box) {
        try {
          await navigator.clipboard.writeText(box.value);
          showToast('Prompt copiado al portapapeles.');
        } catch (_) {
          box.select();
          showToast('Selecciona y copia el texto.');
        }
      }
    }
    if (e.target.id === 'btn-ai-preview' || e.target.id === 'btn-ai-apply') {
      const raw = document.getElementById('ai-import-textarea')?.value || '';
      const res = parseAiImportInput(raw);
      const preview = document.getElementById('ai-import-preview');
      if (!res.ok) {
        if (preview) preview.textContent = res.errors.join(' ') || 'Sin elementos válidos.';
        return;
      }
      const merged = mergePayloads(state, res.payload);
      if (preview) {
        preview.textContent = `Respuesta válida: ${res.payload.tasks.length} tareas y ${res.payload.ramQueue.length} notas. Se añadirán ${merged.summary.addedTasks} tareas nuevas y ${merged.summary.addedRam} notas; se omitirán ${merged.summary.skippedTasks} duplicadas. Tus tareas actuales se conservan.`;
      }
      if (e.target.id === 'btn-ai-apply') {
        await commit(merged.nextState);
        closeModal();
        showToast(`IA: +${merged.summary.addedTasks} tareas nuevas, ${merged.summary.skippedTasks} omitidas por duplicado.`);
      }
      return;
    }
    if (e.target.id === 'btn-sync-cancel') {
      document.getElementById('import-sync-warning')?.classList.add('hidden');
      return;
    }
    if (e.target.id === 'btn-preview-import' || e.target.id === 'btn-confirm-import' || e.target.id === 'btn-sync-confirm') {
      const raw = document.getElementById('import-textarea')?.value || '';
      const res = validateAndNormalizePayload(raw);
      const preview = document.getElementById('import-preview');
      const warning = document.getElementById('import-sync-warning');
      const mode = document.querySelector('input[name="import-mode"]:checked')?.value || 'sync';
      if (!res.ok) {
        if (preview) preview.textContent = res.errors.join(' ') || 'Sin elementos válidos.';
        warning?.classList.add('hidden');
        return;
      }
      if (mode === 'merge' && e.target.id !== 'btn-sync-confirm') {
        if (preview) {
          preview.textContent = `Válido: ${res.payload.tasks.length} tareas y ${res.payload.ramQueue.length} notas listas para fusionar.`;
        }
        warning?.classList.add('hidden');
        if (e.target.id === 'btn-confirm-import') {
          const merged = mergePayloads(state, res.payload);
          await commit(merged.nextState);
          closeModal();
          showToast(`Importación: +${merged.summary.addedTasks} tareas, ${merged.summary.skippedTasks} omitidas por duplicado.`);
        }
        return;
      }
      const plan = planSyncPayload(state, res.payload);
      const summaryText = `Archivo: ${res.payload.tasks.length} tareas y ${res.payload.ramQueue.length} notas. Sincronizar añadirá ${plan.tasks.added}, actualizará ${plan.tasks.updated} y eliminará ${plan.tasks.removed} tareas locales; notas: +${plan.ram.added}, ~${plan.ram.updated}, −${plan.ram.removed}.`;
      if (preview) preview.textContent = summaryText;
      if (e.target.id === 'btn-preview-import') {
        warning?.classList.add('hidden');
        return;
      }
      if (e.target.id === 'btn-confirm-import') {
        if (!warning) return;
        const removedTasksHtml = plan.removedTaskTitles.length
          ? `<div class="sync-removed-title">Tareas locales que se eliminarán:</div><ul class="sync-removed-list">${plan.removedTaskTitles.slice(0, 12).map((title) => `<li>${esc(title)}</li>`).join('')}${plan.removedTaskTitles.length > 12 ? `<li>… y ${plan.removedTaskTitles.length - 12} más</li>` : ''}</ul>`
          : '';
        const removedNotesHtml = plan.removedNotePreviews.length
          ? `<div class="sync-removed-title">Notas locales que se eliminarán:</div><ul class="sync-removed-list">${plan.removedNotePreviews.slice(0, 6).map((text) => `<li>${esc(text)}</li>`).join('')}${plan.removedNotePreviews.length > 6 ? `<li>… y ${plan.removedNotePreviews.length - 6} más</li>` : ''}</ul>`
          : '';
        warning.innerHTML = `
          <div class="delete-warning"><strong>Sincronización:</strong> se reemplazarán las tareas, notas y ajustes diarios locales por los del archivo.</div>
          <div class="sync-summary tabular">Tareas: +${plan.tasks.added} nuevas · ~${plan.tasks.updated} actualizadas · −${plan.tasks.removed} eliminadas. Notas: +${plan.ram.added} · ~${plan.ram.updated} · −${plan.ram.removed}.</div>
          ${removedTasksHtml}
          ${removedNotesHtml}
          <div class="flex-row" style="justify-content:flex-end;flex-wrap:wrap;">
            <button class="btn btn-sm" type="button" id="btn-sync-cancel">Cancelar</button>
            <button class="btn btn-terra btn-sm" type="button" id="btn-sync-confirm">Sí, sincronizar</button>
          </div>`;
        warning.classList.remove('hidden');
        return;
      }
      if (e.target.id === 'btn-sync-confirm') {
        const synced = syncStateWithPayload(state, res.payload);
        await commit(synced);
        closeModal();
        showToast(`Sincronización completada: +${plan.tasks.added} tareas, −${plan.tasks.removed} eliminadas, ${res.payload.ramQueue.length} notas.`);
      }
    }
  });

  document.addEventListener('change', async (e) => {
    if (e.target.matches('input[type="radio"][data-chip-level]')) {
      const container = e.target.closest('[data-taxonomy-chips]');
      syncTaxonomyChips(container, e.target.dataset.chipLevel);
      return;
    }
    if (e.target.dataset.action === 'toggle-flex') {
      await commit(toggleFlexibleWindow(state, e.target.dataset.date));
    }
    if ((e.target.id === 'import-file' || e.target.id === 'ai-import-file' || e.target.id === 'et-ai-file') && e.target.files?.[0]) {
      const text = await e.target.files[0].text();
      const targetId = e.target.id === 'ai-import-file'
        ? 'ai-import-textarea'
        : e.target.id === 'et-ai-file'
          ? 'et-ai-json'
          : 'import-textarea';
      const ta = document.getElementById(targetId);
      if (ta) ta.value = text;
      document.getElementById('import-sync-warning')?.classList.add('hidden');
      if (e.target.id === 'ai-import-file') {
        const preview = document.getElementById('ai-import-preview');
        if (preview) preview.textContent = '';
      }
      if (e.target.id === 'et-ai-file') {
        const feedback = document.getElementById('et-ai-feedback');
        if (feedback) feedback.textContent = '';
      }
    }
    if (e.target.name === 'import-mode') {
      document.getElementById('import-sync-warning')?.classList.add('hidden');
    }
    if (e.target.id === 'history-category' || e.target.id === 'history-from' || e.target.id === 'history-to') {
      if (e.target.id === 'history-category') ui.historyCategory = e.target.value || 'all';
      if (e.target.id === 'history-from') ui.historyFrom = e.target.value || '';
      if (e.target.id === 'history-to') ui.historyTo = e.target.value || '';
      render();
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'import-textarea') {
      document.getElementById('import-sync-warning')?.classList.add('hidden');
    }
    if (e.target.id === 'ai-import-textarea') {
      const preview = document.getElementById('ai-import-preview');
      if (preview) preview.textContent = '';
    }
    if (e.target.id === 'history-search') {
      ui.historySearch = e.target.value;
      render();
      const el = document.getElementById('history-search');
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }
    if (e.target.id === 'floating-search') {
      ui.floatingSearch = e.target.value;
      ui.floatingPage = 0;
      render();
      const el = document.getElementById('floating-search');
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }
  });

  document.addEventListener('submit', async (e) => {
    if (e.target.id === 'ram-form') {
      e.preventDefault();
      const input = document.getElementById('ram-input');
      if (!input || !input.value.trim()) return;
      await commit(addRamItem(state, input.value));
      openRamModal();
    }
    if (e.target.id === 'capture-form') {
      e.preventDefault();
      const text = document.getElementById('capture-text').value;
      const isFloating = document.getElementById('capture-floating').checked;
      const dateVal = document.getElementById('capture-date').value || null;
      const taxonomy = readTaxonomyChips(e.target, 'capture');
      const energy = document.getElementById('capture-energy').value;
      const res = createBatchTasks(state, text, {
        date: isFloating ? null : dateVal,
        ...taxonomy,
        energy
      });
      if (res.count > 0) {
        await commit(res.state);
        closeModal();
        showToast(`${res.count} tarea(s) agregada(s).`);
      }
    }
    if (e.target.id === 'day-task-form') {
      e.preventDefault();
      const dateISO = e.target.dataset.date;
      const taxonomy = readTaxonomyChips(e.target, 'day');
      const segTotal = Math.max(0, Math.min(999, Math.floor(Number(document.getElementById('dt-seg-total')?.value || 0))));
      const res = createTask(state, {
        title: document.getElementById('dt-title').value,
        date: dateISO,
        startTime: document.getElementById('dt-time').value,
        durationMin: Number(document.getElementById('dt-dur').value || 30),
        segmentsTotal: segTotal,
        segmentsDone: 0,
        segmentUnit: document.getElementById('dt-seg-unit')?.value || '',
        ...taxonomy,
        energy: document.getElementById('dt-energy').value,
        retroactive: document.getElementById('dt-retro').checked,
        recurring: Boolean(document.getElementById('dt-recurring')?.checked)
      });
      if (res.task) {
        await commit(res.state);
        closeModal();
        showToast('Tarea agregada.');
      }
    }
    if (e.target.id === 'edit-task-form') {
      e.preventDefault();
      const pendingChild = pendingOpenSubtask;
      pendingOpenSubtask = null;
      const taskId = e.target.dataset.id;
      const prevTask = (state.tasks || []).find((t) => t.id === taskId);
      const taxonomy = readTaxonomyChips(e.target, 'edit');
      const dateVal = document.getElementById('et-date').value || null;
      const energy = e.target.querySelector('input[name="et-energy"]:checked')?.value || 'media';
      const segTotal = Math.max(0, Math.min(999, Math.floor(Number(document.getElementById('et-seg-total')?.value || 0))));
      const segDoneRaw = Math.max(0, Math.floor(Number(document.getElementById('et-seg-done')?.value || 0)));
      const segDone = segTotal > 0 ? Math.min(segTotal, segDoneRaw) : 0;
      let status = document.getElementById('et-status')?.value || 'pending';
      if (segTotal > 0 && segDone >= segTotal && status === 'pending') status = 'done';
      let recurring = Boolean(document.getElementById('et-recurring')?.checked);
      if (status === 'done') recurring = false;

      const removedLogIds = new Set(
        Array.from(e.target.querySelectorAll('.time-log-item[data-removed="1"]')).map((row) => row.dataset.logId)
      );
      const timeLogs = (prevTask?.timeLogs || []).filter((log) => !removedLogIds.has(log.id));
      const logStart = document.getElementById('et-log-start')?.value || '';
      const logEnd = document.getElementById('et-log-end')?.value || '';
      if (logStart || logEnd) {
        // shortcut: los registros manuales asumen el mismo día (Hasta > Desde), agregar fecha/fin si se necesitan turnos nocturnos.
        const startMin = parseHM(logStart);
        const endMin = parseHM(logEnd);
        if (startMin === null || endMin === null) {
          showToast('Completa las horas Desde y Hasta del registro de tiempo.');
          return;
        }
        if (endMin <= startMin) {
          showToast('La hora Hasta debe ser posterior a la hora Desde.');
          return;
        }
        timeLogs.push({
          startTime: logStart,
          endTime: logEnd,
          note: document.getElementById('et-log-note')?.value || '',
          kind: document.getElementById('et-log-kind')?.value || 'activity'
        });
      }

      let nextState = updateTask(state, taskId, {
        title: document.getElementById('et-title').value,
        date: dateVal,
        startTime: document.getElementById('et-time').value,
        durationMin: Number(document.getElementById('et-dur').value || 30),
        energy,
        notes: document.getElementById('et-notes').value,
        segmentsTotal: segTotal,
        segmentsDone: segDone,
        segmentUnit: document.getElementById('et-seg-unit')?.value || '',
        status,
        recurring,
        timeLogs,
        ...taxonomy
      });

      let renamedSubtasks = 0;
      const subtaskRows = Array.from(e.target.querySelectorAll('.subtask-item[data-subtask-id]'));
      subtaskRows.forEach((row, idx) => {
        const childId = row.dataset.subtaskId;
        const existing = (nextState.tasks || []).find((t) => t.id === childId);
        if (!existing) return;
        const nextTitle = row.querySelector('.subtask-title-input')?.value.trim() || existing.title;
        if (nextTitle !== existing.title || (Number(existing.order) || 0) !== idx) {
          nextState = updateTask(nextState, childId, { title: nextTitle, order: idx });
          if (nextTitle !== existing.title) renamedSubtasks += 1;
        }
      });

      let createdSubtasks = 0;
      const newSubtasksText = document.getElementById('et-new-subtasks')?.value || '';
      if (newSubtasksText.trim()) {
        const batch = createSubtaskBatch(nextState, taskId, newSubtasksText);
        nextState = batch.state;
        createdSubtasks = batch.count;
      }
      await commit(nextState);
      const after = (nextState.tasks || []).find((t) => t.id === taskId);
      if (prevTask && prevTask.status !== 'done' && after?.status === 'done') {
        openCompletionModal(taskId, modalReturn);
      } else if (pendingChild) {
        openEditTaskModal(pendingChild.childId, { kind: 'edit', taskId: pendingChild.parentId, return: modalReturn });
      } else {
        closeModal();
      }
      const extras = [];
      if (createdSubtasks) extras.push(`+${createdSubtasks} subtarea(s)`);
      if (renamedSubtasks) extras.push(`${renamedSubtasks} renombrada(s)`);
      showToast(extras.length ? `Tarea actualizada · ${extras.join(' · ')}.` : 'Tarea actualizada.');
    }
    if (e.target.id === 'derive-task-form') {
      e.preventDefault();
      const titleInput = document.getElementById('derive-title');
      const title = titleInput?.value.trim() || '';
      if (!title) {
        showToast('Escribe un título para la tarea derivada.');
        titleInput?.focus();
        return;
      }
      const relation = e.target.querySelector('input[name="derive-relation"]:checked')?.value || 'next';
      const isFloating = document.getElementById('derive-floating').checked;
      const res = createDerivedTask(state, e.target.dataset.sourceId, {
        title,
        relation,
        durationMin: Number(document.getElementById('derive-dur').value || 30),
        date: isFloating ? null : ui.activeDate
      });
      if (res.task) {
        await commit(res.state);
        closeModal();
        showToast(isFloating ? 'Tarea derivada creada como flotante.' : 'Tarea derivada creada para Hoy.');
      }
    }
    if (e.target.id === 'note-task-form') {
      e.preventDefault();
      const noteId = e.target.dataset.noteId;
      const titleInput = document.getElementById('note-task-title');
      const title = titleInput?.value.trim() || '';
      if (!title) {
        titleInput?.focus();
        return;
      }
      const dest = e.target.querySelector('input[name="note-task-dest"]:checked')?.value || 'floating';
      const nextState = promoteRamToTask(state, noteId, dest === 'today' ? ui.activeDate : null, { title });
      if (nextState !== state) {
        await commit(nextState);
        closeModal();
        showToast(dest === 'today' ? 'Nota convertida en tarea para Hoy.' : 'Nota convertida en tarea flotante.');
      }
    }
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('SW no registrado:', err);
    });
  }
}

async function init() {
  state = await loadState();
  const todayISO = getTodayISO();
  liveToday = todayISO;
  const rolled = rollRecurringTasks(state, todayISO);
  if (rolled !== state) {
    state = rolled;
    await saveState(state);
  }
  const overdue = findOverdueTasks(state, todayISO);
  if (overdue.length) {
    state = carryOverdueToFloating(state, todayISO);
    await saveState(state);
  }
  bindEvents();
  render();
  if (overdue.length) openCarryoverModal(overdue);
  const shortcutAction = new URLSearchParams(window.location.search).get('action');
  if (shortcutAction === 'new-task' || shortcutAction === 'quick-note') {
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    if (shortcutAction === 'new-task') openDayCreateModal(ui.activeDate, null);
    else openRamModal();
  }
  registerServiceWorker();

  startLiveClock((now) => {
    const clockEl = document.getElementById('live-clock');
    if (clockEl) clockEl.textContent = formatTimeHMS(now);

    const currentToday = getTodayISO(now);
    if (currentToday !== liveToday) {
      liveToday = currentToday;
      ui.activeDate = currentToday;
      const rolled = rollRecurringTasks(state, currentToday);
      const overdue = findOverdueTasks(rolled, currentToday);
      const nextState = overdue.length ? carryOverdueToFloating(rolled, currentToday) : rolled;
      if (nextState !== state) commit(nextState);
      else render();
      if (overdue.length) openCarryoverModal(overdue);
    }

    if (state?.pomodoro?.running) {
      const snap = getPomodoroSnapshot(state.pomodoro, now);
      const disp = document.getElementById('pom-display');
      const eta = document.getElementById('pom-eta');
      if (disp) disp.textContent = snap.display;
      if (eta) eta.textContent = snap.eta;

      if (snap.remainingSeconds <= 0 && !lastPomNotify) {
        lastPomNotify = true;
        let nextState = {
          ...state,
          pomodoro: resetPomodoro(state.pomodoro)
        };
        if (state.pomodoro.taskId) {
          nextState = incrementPomodoroDone(nextState, state.pomodoro.taskId, 1);
        }
        commit(nextState);
        showToast('Pomodoro completado.');
      }
    }
  });

  window.addEventListener('offline', () => {
    const b = document.getElementById('status-banner');
    if (b) { b.textContent = 'Modo sin conexión activo. Todo se guarda localmente.'; b.classList.remove('hidden'); }
  });
  window.addEventListener('online', () => {
    const b = document.getElementById('status-banner');
    if (b) b.classList.add('hidden');
  });
}

init();
