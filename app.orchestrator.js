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
 *   print.export.js: programación diaria, Pomodoro, RAM e impresión Carta.
 * - ui/: vistas (board, calendario, analítica con drill-down, hojas imprimibles),
 *   selectores en cascada (taxonomy.selectors.js) y estilos Minimalista-Zen.
 * - sw.js: caché offline de todos los módulos; manifest.webmanifest: PWA.
 * - Bus de eventos, delegación de acciones, inicialización local-first sin datos
 *   precargados, error boundary de render y registro de Service Worker.
 */
import { startLiveClock, formatTimeHMS, getTodayISO, addDaysISO } from './core/clock.service.js';
import { loadState, saveState } from './core/storage.indexeddb.js';
import { validateAndNormalizePayload } from './core/schema.validator.js';
import { mergePayloads } from './core/sync.merge.js';
import {
  createTask,
  createBatchTasks,
  toggleTaskDone,
  deleteTask,
  moveTaskToDate,
  incrementPomodoroDone,
  updateTask,
  getCategories,
  getTasksForDate,
  getFloatingTasks
} from './features/tasks.service.js';
import { toggleFlexibleWindow, getDaySettings } from './features/timeblock.planner.js';
import {
  getPomodoroSnapshot,
  setPomodoroDuration,
  startPomodoro,
  pausePomodoro,
  adjustPomodoroMinutes,
  resetPomodoro,
  bindPomodoroTask
} from './features/pomodoro.engine.js';
import {
  addRamItem,
  discardRamItem,
  promoteRamToFloating,
  promoteRamToTask
} from './features/ram-queue.service.js';
import {
  findOverdueTasks,
  carryOverdueToFloating,
  scheduleCarryoverToday
} from './features/carryover.planner.js';
import { buildAiPromptTemplate } from './features/prompt-generator.service.js';
import { triggerPrint } from './features/print.export.js';
import { renderBoardView, DONE_HIDE_DELAY_MS } from './ui/views.board.js';
import { renderCalendarView, shiftCalendarAnchor } from './ui/views.calendar.js';
import { renderAnalyticsView } from './ui/views.analytics.js';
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
  analyticsSubcategory: ''
};

let state = null;
let lastPomNotify = false;
let activeModal = null;
let lastFocusedBeforeModal = null;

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
}

function openModal(title, bodyHtml, type = '') {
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

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
  activeModal = null;
  if (lastFocusedBeforeModal?.isConnected) {
    lastFocusedBeforeModal.focus({ preventScroll: true });
  }
  lastFocusedBeforeModal = null;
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
  if (ramFab) {
    ramFab.setAttribute('aria-label', `Abrir notas rápidas (Cola de RAM), ${ramCount} ${ramCount === 1 ? 'nota' : 'notas'}`);
  }
  if (ramBadge) {
    ramBadge.textContent = String(ramCount);
    ramBadge.classList.toggle('hidden', ramCount === 0);
  }

  try {
    if (ui.view === 'today') main.innerHTML = renderBoardView(state, ui);
    else if (ui.view === 'calendar') main.innerHTML = renderCalendarView(state, ui);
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
        <span>${esc(r.text)}</span>
        <div class="task-actions">
          <button class="btn btn-sm btn-primary" type="button" data-action="ram-promote-today" data-id="${esc(r.id)}">A Hoy</button>
          <button class="btn btn-sm btn-amber" type="button" data-action="ram-promote" data-id="${esc(r.id)}">Flotante</button>
          <button class="icon-btn icon-btn-terra" type="button" data-action="ram-discard" data-id="${esc(r.id)}" title="Descartar nota" aria-label="Descartar nota">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>`).join('')
    : '<div class="empty-state">Sin notas todavía. Escribe una idea, pendiente, reflexión o apunte; después decides si se convierte en tarea.</div>';

  openModal(`Cola de RAM (${items.length})`, `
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
      <div class="ram-list">${listHtml}</div>
    </div>
  `, 'ram');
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
  `, 'carryover');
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
  `);
}

function openDayModal(dateISO) {
  const tasks = getTasksForDate(state, dateISO);
  const floating = getFloatingTasks(state, {});
  const settings = getDaySettings(state, dateISO);
  const cats = getCategories(state);

  openModal(`Programar ${dateISO}`, `
    <div class="stack">
      <label class="flex-row" style="cursor:pointer;">
        <input type="checkbox" data-action="toggle-flex" data-date="${dateISO}" ${settings.flexibleWindow ? 'checked' : ''} />
        <span>Ventana Flexible para este día</span>
      </label>

      <form id="day-task-form" data-date="${dateISO}" class="form-grid" style="border-top:1px solid var(--line);padding-top:10px;">
        <div class="form-field full">
          <label>Nueva tarea para ${dateISO}</label>
          <input id="dt-title" class="input" type="text" required placeholder="Título de la tarea..." />
        </div>
        <div class="form-field">
          <label>Hora inicio</label>
          <input id="dt-time" class="input" type="time" />
        </div>
        <div class="form-field">
          <label>Duración (min)</label>
          <input id="dt-dur" class="input" type="number" min="5" max="720" value="30" />
        </div>
        <div class="form-field">
          <label>Energía</label>
          <select id="dt-energy" class="select">
            <option value="media">Media</option>
            <option value="alta">Alta</option>
            <option value="baja">Baja</option>
          </select>
        </div>
        ${renderTaxonomyChips('day', {}, { categories: cats })}
        <div class="form-field full">
          <label class="flex-row"><input id="dt-retro" type="checkbox" /><span>Registrar como retroactiva</span></label>
        </div>
        <div class="form-field full">
          <button class="btn btn-primary btn-sm" type="submit">Agregar al día</button>
        </div>
      </form>

      ${floating.length ? `
        <div style="border-top:1px solid var(--line);padding-top:10px;">
          <div style="font-size:12px;font-weight:600;margin-bottom:6px;">Mover flotante a este día</div>
          <div class="stack">${floating.slice(0, 8).map((t) => `
            <div class="flex-row" style="justify-content:space-between;font-size:12.5px;">
              <span>${t.title}</span>
              <button class="btn btn-sm" type="button" data-action="move-to-date" data-id="${t.id}" data-date="${dateISO}">Mover</button>
            </div>`).join('')}
          </div>
        </div>` : ''}

      <div style="border-top:1px solid var(--line);padding-top:10px;">
        <div style="font-size:12px;font-weight:600;margin-bottom:6px;">Tareas en ${dateISO} (${tasks.length})</div>
        <div class="stack">
          ${tasks.length ? tasks.map((t) => `
            <div class="flex-row" style="justify-content:space-between;font-size:12.5px;">
              <label class="flex-row" style="cursor:pointer;">
                <input type="checkbox" data-action="toggle-task-modal" data-id="${t.id}" data-date="${dateISO}" ${t.status === 'done' ? 'checked' : ''} />
                <span style="${t.status === 'done' ? 'text-decoration:line-through;opacity:0.6;' : ''}">${t.startTime ? t.startTime + ' · ' : ''}${t.title}</span>
              </label>
              <button class="btn btn-sm btn-ghost" type="button" data-action="delete-task-modal" data-id="${t.id}" data-date="${dateISO}">Quitar</button>
            </div>`).join('') : '<div style="font-size:12px;color:var(--ink-muted);">Sin tareas.</div>'}
        </div>
      </div>
    </div>
  `);
}

function openEditTaskModal(taskId) {
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return;
  const today = getTodayISO();
  const tomorrow = addDaysISO(today, 1);
  const currentDate = task.date || '';
  const quickDate = currentDate === today ? today : (currentDate === tomorrow ? tomorrow : (currentDate ? '' : 'floating'));
  const energyOptions = [['alta', 'Alta'], ['media', 'Media'], ['baja', 'Baja']];
  const durationOptions = [15, 25, 30, 45, 60];
  const currentDuration = Number(task.durationMin) || 30;

  openModal('Editar tarea', `
    <form id="edit-task-form" data-id="${esc(task.id)}" class="stack edit-task-form">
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

      ${renderTaxonomyChips('edit', task)}

      <div class="form-field">
        <label for="et-notes">Notas</label>
        <textarea id="et-notes" class="textarea" rows="2">${esc(task.notes || '')}</textarea>
      </div>

      <div class="flex-row" style="justify-content:flex-end;">
        <button class="btn" type="button" data-action="close-modal">Cancelar</button>
        <button class="btn btn-primary" type="submit">Guardar cambios</button>
      </div>
    </form>
  `);
}

function openImportModal() {
  openModal('Importar JSON / Programación de IA', `
    <div class="stack">
      <div class="form-field">
        <label>Cargar archivo .json o pegar JSON directamente</label>
        <input id="import-file" class="input" type="file" accept=".json,application/json" />
      </div>
      <textarea id="import-textarea" class="textarea" rows="7" placeholder='{"tasks": [...], "floating": [...]}'></textarea>
      <div id="import-preview" style="font-size:12.5px;color:var(--ink-muted);"></div>
      <div class="flex-row" style="justify-content:space-between;">
        <button class="btn btn-amber btn-sm" type="button" data-action="open-ai-prompt">Ver Prompt IA</button>
        <div class="flex-row">
          <button class="btn btn-sm" type="button" id="btn-preview-import">Vista previa</button>
          <button class="btn btn-primary btn-sm" type="button" id="btn-confirm-import">Fusionar sin duplicados</button>
        </div>
      </div>
    </div>
  `);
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
  `);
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

async function toggleTaskWithDelay(taskId) {
  const current = (state.tasks || []).find((t) => t.id === taskId);
  const nextStatus = current?.status === 'done' ? 'pending' : 'done';
  let stamp = null;
  if (nextStatus === 'done') {
    stamp = Date.now();
    ui.completedAt[taskId] = stamp;
  } else {
    delete ui.completedAt[taskId];
  }
  await commit(toggleTaskDone(state, taskId));
  if (nextStatus === 'done') {
    window.setTimeout(() => {
      const latest = (state.tasks || []).find((t) => t.id === taskId);
      if (latest?.status === 'done' && ui.completedAt[taskId] === stamp) render();
    }, DONE_HIDE_DELAY_MS + 40);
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

  document.getElementById('ram-fab').addEventListener('click', openRamModal);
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
    } else if (action === 'toggle-task') await toggleTaskWithDelay(el.dataset.id);
    else if (action === 'delete-task') await commit(deleteTask(state, el.dataset.id));
    else if (action === 'move-to-today') {
      await commit(moveTaskToDate(state, el.dataset.id, ui.activeDate));
      showToast('Tarea movida a Hoy.');
    } else if (action === 'move-to-floating') {
      await commit(moveTaskToDate(state, el.dataset.id, null));
      showToast('Tarea devuelta a Flotantes.');
    } else if (action === 'move-to-date') {
      await commit(moveTaskToDate(state, el.dataset.id, el.dataset.date));
      openDayModal(el.dataset.date);
    } else if (action === 'toggle-task-modal') {
      await toggleTaskWithDelay(el.dataset.id);
      openDayModal(el.dataset.date);
    } else if (action === 'delete-task-modal') {
      await commit(deleteTask(state, el.dataset.id));
      openDayModal(el.dataset.date);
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
    } else if (action === 'pom-preset') {
      await commit({ ...state, pomodoro: setPomodoroDuration(state.pomodoro, Number(el.dataset.min)) });
    } else if (action === 'pom-custom') {
      const val = window.prompt('Minutos para el Pomodoro (1 - 180):', String(state.pomodoro.modeMinutes || 25));
      if (val) await commit({ ...state, pomodoro: setPomodoroDuration(state.pomodoro, Number(val)) });
    } else if (action === 'ram-promote-today') {
      await commit(promoteRamToTask(state, el.dataset.id, ui.activeDate));
      if (activeModal === 'ram') openRamModal();
      showToast('Nota movida a Hoy.');
    } else if (action === 'ram-promote') {
      await commit(promoteRamToFloating(state, el.dataset.id));
      if (activeModal === 'ram') openRamModal();
      showToast('Convertida en tarea flotante.');
    } else if (action === 'ram-discard') {
      await commit(discardRamItem(state, el.dataset.id));
      if (activeModal === 'ram') openRamModal();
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
      openEditTaskModal(el.dataset.id);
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
    if (e.target.id === 'btn-copy-prompt') {
      const box = document.getElementById('ai-prompt-box');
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
    if (e.target.id === 'btn-preview-import' || e.target.id === 'btn-confirm-import') {
      const raw = document.getElementById('import-textarea')?.value || '';
      const res = validateAndNormalizePayload(raw);
      const preview = document.getElementById('import-preview');
      if (!res.ok) {
        if (preview) preview.textContent = res.errors.join(' ') || 'Sin elementos válidos.';
        return;
      }
      if (e.target.id === 'btn-preview-import') {
        preview.textContent = `Válido: ${res.payload.tasks.length} tareas y ${res.payload.ramQueue.length} items de RAM listos para fusionar.`;
      } else {
        const merged = mergePayloads(state, res.payload);
        await commit(merged.nextState);
        closeModal();
        showToast(`Importación: +${merged.summary.addedTasks} tareas, ${merged.summary.skippedTasks} omitidas por duplicado.`);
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
    if (e.target.id === 'import-file' && e.target.files?.[0]) {
      const text = await e.target.files[0].text();
      const ta = document.getElementById('import-textarea');
      if (ta) ta.value = text;
    }
  });

  document.addEventListener('input', (e) => {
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
      const res = createTask(state, {
        title: document.getElementById('dt-title').value,
        date: dateISO,
        startTime: document.getElementById('dt-time').value,
        durationMin: Number(document.getElementById('dt-dur').value || 30),
        ...taxonomy,
        energy: document.getElementById('dt-energy').value,
        retroactive: document.getElementById('dt-retro').checked
      });
      if (res.task) {
        await commit(res.state);
        openDayModal(dateISO);
      }
    }
    if (e.target.id === 'edit-task-form') {
      e.preventDefault();
      const taskId = e.target.dataset.id;
      const taxonomy = readTaxonomyChips(e.target, 'edit');
      const dateVal = document.getElementById('et-date').value || null;
      const energy = e.target.querySelector('input[name="et-energy"]:checked')?.value || 'media';
      const nextState = updateTask(state, taskId, {
        title: document.getElementById('et-title').value,
        date: dateVal,
        startTime: document.getElementById('et-time').value,
        durationMin: Number(document.getElementById('et-dur').value || 30),
        energy,
        notes: document.getElementById('et-notes').value,
        ...taxonomy
      });
      await commit(nextState);
      closeModal();
      showToast('Tarea actualizada.');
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
  const overdue = findOverdueTasks(state, todayISO);
  if (overdue.length) {
    state = carryOverdueToFloating(state, todayISO);
    await saveState(state);
  }
  bindEvents();
  render();
  if (overdue.length) openCarryoverModal(overdue);
  registerServiceWorker();

  startLiveClock((now) => {
    const clockEl = document.getElementById('live-clock');
    if (clockEl) clockEl.textContent = formatTimeHMS(now);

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
