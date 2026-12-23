/**
 * Vista Hoy: 3 columnas en PC / tabs en móvil.
 * 1) Tareas Flotantes + Cola de RAM
 * 2) Plan del Día por bloques + Pomodoro Inteligente
 * 3) Análisis y Ritmo (mini heatmap, barras por categoría/energía, Ventana Flexible)
 */
import { formatDateLongEs, addMinutesToHM } from '../core/clock.service.js';
import { getCategories, getFloatingTasks, getTasksForDate } from '../features/tasks.service.js';
import { getDaySettings, getWipStatus } from '../features/timeblock.planner.js';
import { getPomodoroSnapshot, POMODORO_PRESETS } from '../features/pomodoro.engine.js';
import { buildHeatmapData, buildCategoryBreakdown, buildEnergyBreakdown } from '../features/analytics.heatmap.js';
import { resolveTaxonomy } from '../features/taxonomy.catalog.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderTaxonomyBadges(task) {
  const tax = resolveTaxonomy(task);
  return [
    `<span class="badge badge-accent">${esc(tax.categoryLabel)}</span>`,
    tax.subcategoryLabel ? `<span class="badge badge-sub">${esc(tax.subcategoryLabel)}</span>` : '',
    tax.typeLabel ? `<span class="badge badge-type">${esc(tax.typeLabel)}</span>` : ''
  ].filter(Boolean).join('');
}

function renderEditButton(task) {
  return `<button class="icon-btn" type="button" data-action="edit-task" data-id="${esc(task.id)}" title="Editar tarea">
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
  </button>`;
}

function renderPomDots(task) {
  const count = Math.max(task.pomsPlanned || 1, task.pomsDone || 0, 3);
  let dots = '';
  for (let i = 1; i <= count; i++) {
    const filled = i <= (task.pomsDone || 0);
    dots += `<button type="button" class="pom-dot ${filled ? 'filled' : ''}" data-action="set-pom-done" data-id="${esc(task.id)}" data-value="${filled && i === task.pomsDone ? i - 1 : i}" title="Pomodoros reales"></button>`;
  }
  return `<span class="pom-dots">${dots}</span>`;
}

export function renderBoardView(state, ui) {
  const activeDate = ui.activeDate;
  const mobileTab = ui.mobileBoardTab || 'plan';
  const categories = getCategories(state);
  const wip = getWipStatus(state);
  const floating = getFloatingTasks(state, {
    search: ui.floatingSearch || '',
    category: ui.floatingCategory || 'all'
  });
  const dayTasks = getTasksForDate(state, activeDate);
  const daySettings = getDaySettings(state, activeDate);
  const pom = getPomodoroSnapshot(state.pomodoro);
  const activePomTask = state.tasks.find((t) => t.id === pom.taskId);

  const heatmap = buildHeatmapData(state, 65);
  const catStats = buildCategoryBreakdown(state).slice(0, 5);
  const energyStats = buildEnergyBreakdown(state);
  const maxCat = Math.max(1, ...catStats.map((c) => c.total));

  const floatingHtml = floating.length
    ? floating.map((t) => `
      <div class="task-item ${t.status === 'done' ? 'done' : ''}">
        <button class="task-check ${t.status === 'done' ? 'checked' : ''}" type="button" data-action="toggle-task" data-id="${esc(t.id)}" aria-label="Marcar completada">
          ${t.status === 'done' ? '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
        </button>
        <div>
          <div class="task-title">${esc(t.title)}</div>
          <div class="task-meta">
            ${renderTaxonomyBadges(t)}
            <span>${t.durationMin}m</span>
            <span>Energía: ${esc(t.energy)}</span>
          </div>
        </div>
        <div class="task-actions">
          ${renderEditButton(t)}
          <button class="icon-btn" type="button" data-action="move-to-today" data-id="${esc(t.id)}" title="Mover a Hoy">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
          </button>
          <button class="icon-btn" type="button" data-action="delete-task" data-id="${esc(t.id)}" title="Eliminar">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
      </div>`).join('')
    : `<div class="empty-state">Sin tareas flotantes. Usa "Capturar" para agregar tareas o lotes.</div>`;

  const ramHtml = (state.ramQueue || []).length
    ? state.ramQueue.map((r) => `
      <div class="ram-item">
        <span>${esc(r.text)}</span>
        <div class="task-actions">
          <button class="btn btn-sm btn-ghost" type="button" data-action="ram-promote" data-id="${esc(r.id)}" title="Pasar a flotante">Flotar</button>
          <button class="icon-btn" type="button" data-action="ram-discard" data-id="${esc(r.id)}" title="Descartar">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>`).join('')
    : `<div style="font-size:12px;color:var(--ink-muted);margin-top:6px;">Cola vacía. Anota interrupciones aquí sin perder el foco.</div>`;

  const dayTasksHtml = dayTasks.length
    ? dayTasks.map((t) => {
        const end = t.startTime ? addMinutesToHM(t.startTime, t.durationMin) : '';
        return `
        <div class="task-item ${t.status === 'done' ? 'done' : ''}">
          <button class="task-check ${t.status === 'done' ? 'checked' : ''}" type="button" data-action="toggle-task" data-id="${esc(t.id)}" aria-label="Marcar completada">
            ${t.status === 'done' ? '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>' : ''}
          </button>
          <div>
            <div class="task-title">${esc(t.title)}</div>
            <div class="task-meta">
              ${t.startTime ? `<span class="badge badge-accent tabular">${esc(t.startTime)}–${esc(end)}</span>` : '<span class="badge">Sin hora</span>'}
              <span>${t.durationMin}m</span>
              ${renderTaxonomyBadges(t)}
              ${t.retroactive ? '<span class="badge badge-amber">Retroactiva</span>' : ''}
              ${renderPomDots(t)}
            </div>
          </div>
          <div class="task-actions">
            ${renderEditButton(t)}
            <button class="icon-btn" type="button" data-action="bind-pom" data-id="${esc(t.id)}" title="Enfocar en Pomodoro">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="13" r="8"/><polyline points="12 9 12 13 14.5 14.5"/><line x1="9" y1="2" x2="15" y2="2"/></svg>
            </button>
            <button class="icon-btn" type="button" data-action="move-to-floating" data-id="${esc(t.id)}" title="Devolver a flotantes">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
            </button>
            <button class="icon-btn" type="button" data-action="delete-task" data-id="${esc(t.id)}" title="Eliminar">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
            </button>
          </div>
        </div>`;
      }).join('')
    : `<div class="empty-state">No hay bloques programados para hoy. Agrega uno arriba o mueve una tarea flotante.</div>`;

  return `
    <div class="mobile-board-tabs" role="tablist">
      <button class="btn btn-sm ${mobileTab === 'backlog' ? 'btn-primary' : ''}" data-action="mobile-tab" data-tab="backlog" type="button">Flotantes & RAM</button>
      <button class="btn btn-sm ${mobileTab === 'plan' ? 'btn-primary' : ''}" data-action="mobile-tab" data-tab="plan" type="button">Plan del Día</button>
      <button class="btn btn-sm ${mobileTab === 'rhythm' ? 'btn-primary' : ''}" data-action="mobile-tab" data-tab="rhythm" type="button">Ritmo</button>
    </div>

    <div class="board-grid">
      <!-- Columna izquierda: Flotantes + Cola de RAM -->
      <div class="board-col ${mobileTab === 'backlog' ? 'mobile-active' : ''}">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Tareas Flotantes</h2>
            <span class="badge ${wip.over ? 'badge-terra' : 'badge-amber'} tabular">WIP ${wip.count}/${wip.limit}</span>
          </div>
          <div class="flex-row" style="margin-bottom:8px;">
            <input id="floating-search" class="input" type="search" placeholder="Buscar flotante..." value="${esc(ui.floatingSearch || '')}" />
            <select id="floating-category" class="select" style="max-width:120px;">
              <option value="all" ${(ui.floatingCategory || 'all') === 'all' ? 'selected' : ''}>Todas</option>
              ${categories.map((c) => `<option value="${esc(c)}" ${ui.floatingCategory === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
          </div>
          <div class="task-list">${floatingHtml}</div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Cola de RAM</h2>
            <span class="badge tabular">${(state.ramQueue || []).length}</span>
          </div>
          <form id="ram-form" class="flex-row">
            <input id="ram-input" class="input" type="text" placeholder="Interrupción rápida..." autocomplete="off" />
            <button class="btn btn-amber btn-sm" type="submit">Guardar</button>
          </form>
          <div class="ram-list">${ramHtml}</div>
        </div>
      </div>

      <!-- Columna central: Plan del Día + Pomodoro Inteligente -->
      <div class="board-col ${mobileTab === 'plan' ? 'mobile-active' : ''}">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Plan del Día</h2>
              <div style="font-size:12px;color:var(--ink-muted);text-transform:capitalize;">${esc(formatDateLongEs(activeDate))}</div>
            </div>
            <button class="btn btn-primary btn-sm" type="button" data-action="open-day-modal" data-date="${esc(activeDate)}">+ Bloque</button>
          </div>

          <div class="pomodoro-box">
            <div class="pomodoro-top">
              <div id="pom-display" class="pomodoro-time tabular">${esc(pom.display)}</div>
              <div class="pomodoro-eta tabular">Fin ~ <strong id="pom-eta">${esc(pom.eta)}</strong></div>
            </div>
            <div style="font-size:12px;color:var(--ink-muted);margin-top:2px;">
              ${activePomTask ? `Enfoque: <strong>${esc(activePomTask.title)}</strong>` : 'Sin tarea vinculada (usa el ícono de reloj en cualquier bloque)'}
            </div>
            <div class="pomodoro-controls">
              <button class="btn btn-primary btn-sm" type="button" data-action="pom-toggle">${pom.running ? 'Pausar' : 'Iniciar'}</button>
              <button class="btn btn-sm" type="button" data-action="pom-adjust" data-delta="-5">-5m</button>
              <button class="btn btn-sm" type="button" data-action="pom-adjust" data-delta="5">+5m</button>
              <button class="btn btn-sm btn-ghost" type="button" data-action="pom-reset">Reiniciar</button>
            </div>
            <div class="pomodoro-presets">
              ${POMODORO_PRESETS.map((m) => `<button class="btn btn-sm ${pom.modeMinutes === m ? 'btn-amber' : ''}" type="button" data-action="pom-preset" data-min="${m}">${m}m</button>`).join('')}
              <button class="btn btn-sm" type="button" data-action="pom-custom">Custom</button>
            </div>
          </div>

          <div class="task-list">${dayTasksHtml}</div>
        </div>
      </div>

      <!-- Columna derecha: Análisis y Ritmo -->
      <div class="board-col ${mobileTab === 'rhythm' ? 'mobile-active' : ''}">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Análisis y Ritmo</h2>
            <span class="badge ${daySettings.flexibleWindow ? 'badge-amber' : 'badge-accent'}">${daySettings.flexibleWindow ? 'Flexible' : 'Estándar'}</span>
          </div>
          <label class="flex-row" style="cursor:pointer;font-size:12.5px;margin-bottom:12px;">
            <input type="checkbox" data-action="toggle-flex" data-date="${esc(activeDate)}" ${daySettings.flexibleWindow ? 'checked' : ''} />
            <span>Modo Ventana Flexible para hoy</span>
          </label>
          <div style="font-size:11.5px;color:var(--ink-muted);margin-bottom:6px;">Actividad reciente (Heatmap)</div>
          <div class="heatmap-grid">
            ${heatmap.map((c) => `<div class="hm-cell lvl-${c.level}" title="${esc(c.iso)}: ${c.value} pts"></div>`).join('')}
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Por Categoría</h2>
          </div>
          ${catStats.length ? catStats.map((c) => `
            <div class="bar-row">
              <div class="bar-label"><span>${esc(c.category)}</span><span class="tabular">${c.done}/${c.total}</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((c.total / maxCat) * 100)}%"></div></div>
            </div>`).join('') : '<div style="font-size:12px;color:var(--ink-muted);">Sin datos aún.</div>'}
        </div>

        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Por Energía</h2>
          </div>
          ${energyStats.map((e) => `
            <div class="bar-row">
              <div class="bar-label"><span>${esc(e.label)}</span><span class="tabular">${e.done}/${e.total}</span></div>
              <div class="bar-track"><div class="bar-fill" style="width:${e.total ? Math.round((e.done / e.total) * 100) : 0}%;background:${e.energy === 'alta' ? 'var(--accent)' : e.energy === 'media' ? 'var(--amber)' : 'var(--terra)'};"></div></div>
            </div>`).join('')}
        </div>
      </div>
    </div>
  `;
}
