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
import { startLiveClock, formatTimeHMS, getTodayISO } from './core/clock.service.js';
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
import { addRamItem, discardRamItem, promoteRamToFloating } from './features/ram-queue.service.js';
import { buildAiPromptTemplate } from './features/prompt-generator.service.js';
import { triggerPrint } from './features/print.export.js';
import { renderBoardView } from './ui/views.board.js';
import { renderCalendarView, shiftCalendarAnchor } from './ui/views.calendar.js';
import { renderAnalyticsView } from './ui/views.analytics.js';
import { renderPrintHubView } from './ui/views.print-sheets.js';
import {
  renderTaxonomyFields,
  syncTaxonomyFields,
  readTaxonomyFields
} from './ui/taxonomy.selectors.js';

const ui = {
  view: 'today',
  activeDate: getTodayISO(),
  calendarMode: 'week',
  calendarAnchor: getTodayISO(),
  mobileBoardTab: 'plan',
  floatingSearch: '',
  floatingCategory: 'all',
  analyticsCategory: '',
  analyticsSubcategory: ''
};

let state = null;
let lastPomNotify = false;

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

function openModal(title, bodyHtml) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  document.getElementById('modal-overlay').classList.remove('hidden');
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}

function render() {
  const main = document.getElementById('main-content');
  if (!main || !state) return;

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === ui.view);
  });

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
        ${renderTaxonomyFields('capture', {}, { categories: cats })}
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
        ${renderTaxonomyFields('day', {}, { categories: cats })}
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
  const cats = getCategories(state);
  const energies = [['media', 'Media'], ['alta', 'Alta'], ['baja', 'Baja']];
  openModal('Editar tarea', `
    <form id="edit-task-form" data-id="${esc(task.id)}" class="stack">
      <div class="form-field">
        <label for="et-title">Título</label>
        <input id="et-title" class="input" type="text" required value="${esc(task.title)}" />
      </div>
      <div class="form-grid">
        <div class="form-field">
          <label for="et-date">Fecha (vacío = flotante)</label>
          <input id="et-date" class="input" type="date" value="${esc(task.date || '')}" />
        </div>
        <div class="form-field">
          <label for="et-time">Hora inicio</label>
          <input id="et-time" class="input" type="time" value="${esc(task.startTime || '')}" />
        </div>
        <div class="form-field">
          <label for="et-dur">Duración (min)</label>
          <input id="et-dur" class="input" type="number" min="5" max="720" value="${Number(task.durationMin) || 30}" />
        </div>
        <div class="form-field">
          <label for="et-energy">Energía</label>
          <select id="et-energy" class="select">
            ${energies.map(([value, label]) => `<option value="${value}" ${task.energy === value ? 'selected' : ''}>${label}</option>`).join('')}
          </select>
        </div>
        ${renderTaxonomyFields('edit', task, { categories: cats })}
        <div class="form-field full">
          <label for="et-notes">Notas</label>
          <textarea id="et-notes" class="textarea" rows="2">${esc(task.notes || '')}</textarea>
        </div>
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

function bindEvents() {
  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target.id === 'modal-overlay') closeModal();
  });

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.view = btn.dataset.view;
      render();
    });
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
    else if (action === 'toggle-task') await commit(toggleTaskDone(state, el.dataset.id));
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
      await commit(toggleTaskDone(state, el.dataset.id));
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
    } else if (action === 'ram-promote') {
      await commit(promoteRamToFloating(state, el.dataset.id));
      showToast('Convertida en tarea flotante.');
    } else if (action === 'ram-discard') {
      await commit(discardRamItem(state, el.dataset.id));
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
    if (e.target.matches('select[data-taxonomy-level]')) {
      const container = e.target.closest('[data-taxonomy-fields]');
      syncTaxonomyFields(container, e.target.dataset.taxonomyLevel);
      return;
    }
    if (e.target.dataset.action === 'toggle-flex') {
      await commit(toggleFlexibleWindow(state, e.target.dataset.date));
    }
    if (e.target.id === 'floating-category') {
      ui.floatingCategory = e.target.value;
      render();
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
    }
    if (e.target.id === 'capture-form') {
      e.preventDefault();
      const text = document.getElementById('capture-text').value;
      const isFloating = document.getElementById('capture-floating').checked;
      const dateVal = document.getElementById('capture-date').value || null;
      const taxonomy = readTaxonomyFields(document.getElementById('capture-form'), 'capture');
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
      const taxonomy = readTaxonomyFields(e.target, 'day');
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
      const taxonomy = readTaxonomyFields(e.target, 'edit');
      const dateVal = document.getElementById('et-date').value || null;
      const nextState = updateTask(state, taskId, {
        title: document.getElementById('et-title').value,
        date: dateVal,
        startTime: document.getElementById('et-time').value,
        durationMin: Number(document.getElementById('et-dur').value || 30),
        energy: document.getElementById('et-energy').value,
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
  bindEvents();
  render();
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
