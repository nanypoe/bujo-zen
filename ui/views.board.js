/**
 * Vista Hoy: 3 columnas en PC / tabs en móvil.
 * 1) Tareas Flotantes paginadas por categoría
 * 2) Plan del Día por bloques + Pomodoro Inteligente
 * 3) Análisis y Ritmo (mini heatmap, barras por categoría/energía, Ventana Flexible)
 */
import { formatDateLongEs, addMinutesToHM } from '../core/clock.service.js';
import {
  getFloatingTasks,
  getTasksForDate,
  getSubtasks,
  splitFloatingTasks,
  getTaskTimeSummary
} from '../features/tasks.service.js';
import { getDaySettings, getWipStatus } from '../features/timeblock.planner.js';
import { getPomodoroSnapshot, POMODORO_PRESETS } from '../features/pomodoro.engine.js';
import { buildHeatmapData, buildCategoryBreakdown, buildEnergyBreakdown } from '../features/analytics.heatmap.js';
import { resolveTaxonomy } from '../features/taxonomy.catalog.js';

export const DONE_HIDE_DELAY_MS = 2600;
export const FLOATING_PAGE_SIZE = 5;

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

function formatMinutesShort(mins) {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  if (total < 60) return `${total}m`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function renderProgressBadges(task) {
  const total = Number(task.segmentsTotal) || 0;
  const done = Number(task.segmentsDone) || 0;
  const timeSummary = getTaskTimeSummary(task);
  const timeLabel = [
    timeSummary.focusMinutes ? formatMinutesShort(timeSummary.focusMinutes) : '',
    timeSummary.interruptionMinutes ? `${formatMinutesShort(timeSummary.interruptionMinutes)} interrup.` : ''
  ].filter(Boolean).join(' · ');
  return [
    total > 0 ? `<span class="badge badge-accent tabular">${done}/${total} ${esc(task.segmentUnit || 'segmentos')}</span>` : '',
    (task.pomsDone || 0) > 0 ? `<span class="badge tabular">${task.pomsDone}/${task.pomsPlanned || 1} pom</span>` : '',
    task.recurring ? '<span class="badge badge-amber">↻ Cada día</span>' : '',
    timeLabel ? `<span class="badge tabular" title="Tiempo real registrado sin Pomodoro">⏱ ${esc(timeLabel)}</span>` : ''
  ].filter(Boolean).join('');
}

function renderTaskRelations(task, parent, subtasks) {
  const parts = [];
  if (parent) {
    const prefix = task.relation === 'next' ? 'Siguiente de' : 'Subtarea de';
    parts.push(`<span class="badge badge-sub task-parent-badge" title="${esc(parent.title)}">${prefix} ${esc(parent.title)}</span>`);
  }
  if (subtasks.length) {
    const done = subtasks.filter((t) => t.status === 'done').length;
    parts.push(`<span class="badge badge-amber tabular">${done}/${subtasks.length} subtareas</span>`);
  }
  return parts.join('');
}

function renderProgressBar(done, total, ariaLabel) {
  const safeTotal = Number(total) || 0;
  if (safeTotal <= 0) return '';
  const safeDone = Math.max(0, Math.min(safeTotal, Number(done) || 0));
  const pct = Math.round((safeDone / safeTotal) * 100);
  return `<span class="task-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${safeTotal}" aria-valuenow="${safeDone}" aria-label="${esc(ariaLabel)}"><span class="task-progress-fill" style="width:${pct}%"></span></span>`;
}

function renderSegmentProgress(task) {
  const total = Number(task.segmentsTotal) || 0;
  if (total <= 0) return '';
  const done = Number(task.segmentsDone) || 0;
  const unit = task.segmentUnit || 'segmentos';
  return renderProgressBar(done, total, `Progreso: ${done} de ${total} ${unit}`);
}

function renderSubtaskProgress(subtasks) {
  if (!subtasks.length) return '';
  const done = subtasks.filter((t) => t.status === 'done').length;
  return renderProgressBar(done, subtasks.length, `Subtareas: ${done} de ${subtasks.length}`);
}

function renderSegmentPlus(task) {
  const total = Number(task.segmentsTotal) || 0;
  if (total <= 0 || task.status === 'done') return '';
  const done = Number(task.segmentsDone) || 0;
  const unit = task.segmentUnit || 'segmentos';
  return `<button class="icon-btn icon-btn-accent segment-btn" type="button" data-action="task-segment-plus" data-id="${esc(task.id)}" title="Sumar 1 ${esc(unit)}" aria-label="Sumar 1 ${esc(unit)} a ${esc(task.title)} (${done}/${total})">+1</button>`;
}

function renderPomDots(task) {
  const count = Math.max(task.pomsPlanned || 1, task.pomsDone || 0, 3);
  let dots = '';
  for (let i = 1; i <= count; i++) {
    const filled = i <= (task.pomsDone || 0);
    dots += `<button type="button" class="pom-dot ${filled ? 'filled' : ''}" data-action="set-pom-done" data-id="${esc(task.id)}" data-value="${filled && i === task.pomsDone ? i - 1 : i}" title="Pomodoros reales" aria-label="Pomodoro ${i} de ${count}"></button>`;
  }
  return `<span class="pom-dots">${dots}</span>`;
}

function renderTaskCard(task, variant, state) {
  const isDone = task.status === 'done';
  const checkLabel = isDone ? 'Marcar como pendiente' : 'Marcar como completada';
  const checkIcon = isDone
    ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>'
    : '';
  const parent = task.parentId ? (state?.tasks || []).find((t) => t.id === task.parentId) : null;
  const subtasks = state ? getSubtasks(state, task.id) : [];
  const progressBar = renderSegmentProgress(task) || renderSubtaskProgress(subtasks);
  const relationBadges = renderTaskRelations(task, parent, subtasks);
  const segmentPlus = renderSegmentPlus(task);

  let meta = '';
  let actions = '';
  if (variant === 'floating') {
    meta = `
      ${renderTaxonomyBadges(task)}
      ${renderProgressBadges(task)}
      ${relationBadges}
      <span>${task.durationMin}m</span>
      <span>Energía: ${esc(task.energy)}</span>
    `;
    actions = `
      ${segmentPlus}
      <button class="icon-btn icon-btn-accent" type="button" data-action="move-to-today" data-id="${esc(task.id)}" title="Mover a Hoy" aria-label="Mover ${esc(task.title)} a Hoy">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
      </button>
      <button class="icon-btn icon-btn-terra" type="button" data-action="delete-task" data-id="${esc(task.id)}" title="Eliminar" aria-label="Eliminar ${esc(task.title)}">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
      </button>
    `;
  } else {
    const end = task.startTime ? addMinutesToHM(task.startTime, task.durationMin) : '';
    meta = `
      ${task.startTime ? `<span class="badge badge-accent tabular">${esc(task.startTime)}–${esc(end)}</span>` : '<span class="badge">Sin hora</span>'}
      <span>${task.durationMin}m</span>
      ${renderProgressBadges(task)}
      ${relationBadges}
      ${renderTaxonomyBadges(task)}
      ${task.retroactive ? '<span class="badge badge-amber">Retroactiva</span>' : ''}
    `;
    actions = `
      ${segmentPlus}
      ${renderPomDots(task)}
      <button class="icon-btn icon-btn-accent" type="button" data-action="bind-pom" data-id="${esc(task.id)}" title="Enfocar en Pomodoro" aria-label="Enfocar ${esc(task.title)} en Pomodoro">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="13" r="8"/><polyline points="12 9 12 13 14.5 14.5"/><line x1="9" y1="2" x2="15" y2="2"/></svg>
      </button>
      <button class="icon-btn icon-btn-amber" type="button" data-action="move-to-floating" data-id="${esc(task.id)}" title="Devolver a flotantes" aria-label="Devolver ${esc(task.title)} a flotantes">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
      </button>
      <button class="icon-btn icon-btn-terra" type="button" data-action="delete-task" data-id="${esc(task.id)}" title="Eliminar" aria-label="Eliminar ${esc(task.title)}">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
      </button>
    `;
  }

  return `
    <div class="task-item ${isDone ? 'done' : ''}">
      <button class="task-check ${isDone ? 'checked' : ''}" type="button" data-action="toggle-task" data-id="${esc(task.id)}" aria-label="${checkLabel}">
        ${checkIcon}
      </button>
      <button class="task-content" type="button" data-action="edit-task" data-id="${esc(task.id)}" aria-label="Editar tarea ${esc(task.title)}">
        <span class="task-title">${esc(task.title)}</span>
        <span class="task-meta">${meta}</span>
        ${progressBar}
      </button>
      <div class="task-actions">${actions}</div>
    </div>
  `;
}

function partitionDone(tasks, ui, now) {
  const active = [];
  const doneHidden = [];
  for (const t of tasks) {
    if (t.status === 'done') {
      const completedAt = ui.completedAt?.[t.id];
      if (completedAt && now - completedAt < DONE_HIDE_DELAY_MS) active.push(t);
      else doneHidden.push(t);
    } else {
      active.push(t);
    }
  }
  return { active, doneHidden };
}

function renderDoneDrawer(doneTasks, scope, open, variant, state) {
  if (!doneTasks.length) return '';
  return `
    <div class="done-drawer">
      <button class="done-toggle" type="button" data-action="toggle-done-drawer" data-scope="${scope}" aria-expanded="${open}">
        <span>${open ? 'Ocultar' : 'Ver'} completadas</span>
        <span class="badge tabular">${doneTasks.length}</span>
      </button>
      ${open ? `<div class="task-list done-list">${doneTasks.map((t) => renderTaskCard(t, variant, state)).join('')}</div>` : ''}
    </div>
  `;
}

function renderPager(page, totalPages, totalItems) {
  if (totalPages <= 1) return '';
  const from = page * FLOATING_PAGE_SIZE + 1;
  const to = Math.min(totalItems, (page + 1) * FLOATING_PAGE_SIZE);
  return `
    <div class="pager">
      <button class="btn btn-sm" type="button" data-action="floating-page" data-page="${page - 1}" ${page <= 0 ? 'disabled' : ''} aria-label="Página anterior">‹ Anterior</button>
      <span class="pager-info tabular">${from}–${to} de ${totalItems} · ${page + 1}/${totalPages}</span>
      <button class="btn btn-sm" type="button" data-action="floating-page" data-page="${page + 1}" ${page >= totalPages - 1 ? 'disabled' : ''} aria-label="Página siguiente">Siguiente ›</button>
    </div>
  `;
}

function renderFloatingSubtasksTree(state, subtasks, searchActive) {
  if (!subtasks.length) return '';
  const byId = new Map((state.tasks || []).map((t) => [t.id, t]));
  const groups = new Map();
  for (const task of subtasks) {
    let root = task;
    const seen = new Set();
    while (root?.parentId && byId.has(root.parentId) && !seen.has(root.id)) {
      seen.add(root.id);
      root = byId.get(root.parentId);
    }
    let depth = 0;
    let parentId = task.parentId;
    const path = new Set([task.id]);
    while (parentId && byId.has(parentId) && parentId !== root.id && !path.has(parentId)) {
      depth += 1;
      path.add(parentId);
      parentId = byId.get(parentId).parentId;
    }
    if (parentId === root.id) depth += 1;
    const chain = [];
    let cursor = task;
    const seenOrder = new Set();
    while (cursor && cursor.id !== root.id && byId.has(cursor.id) && !seenOrder.has(cursor.id)) {
      seenOrder.add(cursor.id);
      chain.unshift(Number(cursor.order) || 0);
      cursor = cursor.parentId ? byId.get(cursor.parentId) : null;
    }
    const rootId = root?.id || task.id;
    if (!groups.has(rootId)) groups.set(rootId, { root: root || task, items: [] });
    groups.get(rootId).items.push({ task, depth: Math.max(1, Math.min(depth, 4)), chain });
  }
  for (const { items } of groups.values()) {
    items.sort((a, b) => {
      for (let i = 0; i < Math.min(a.chain.length, b.chain.length); i++) {
        if (a.chain[i] !== b.chain[i]) return a.chain[i] - b.chain[i];
      }
      return a.chain.length - b.chain.length || (a.task.createdAt || '').localeCompare(b.task.createdAt || '');
    });
  }

  const moveIcon = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>';
  const trashIcon = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>';

  const groupsHtml = Array.from(groups.values()).map(({ root, items }) => `
    <details class="subtask-tree-group" ${searchActive ? 'open' : ''}>
      <summary>
        <span class="subtask-tree-root">${esc(root.title)}</span>
        <span class="badge tabular">${items.length}</span>
      </summary>
      <div class="subtask-tree-list">
        ${items.map(({ task, depth }) => `
          <div class="subtask-tree-row depth-${depth}">
            <button class="subtask-tree-open" type="button" data-action="edit-task" data-id="${esc(task.id)}" aria-label="Editar subtarea ${esc(task.title)}">
              <span class="subtask-tree-branch" aria-hidden="true">↳</span>
              <span class="subtask-tree-title">${esc(task.title)}</span>
              <span class="subtask-tree-meta tabular">${task.durationMin}m</span>
            </button>
            <div class="task-actions">
              <button class="icon-btn icon-btn-accent" type="button" data-action="move-to-today" data-id="${esc(task.id)}" title="Mover a Hoy" aria-label="Mover subtarea ${esc(task.title)} a Hoy">${moveIcon}</button>
              <button class="icon-btn icon-btn-terra" type="button" data-action="delete-task" data-id="${esc(task.id)}" title="Eliminar subtarea" aria-label="Eliminar subtarea ${esc(task.title)}">${trashIcon}</button>
            </div>
          </div>`).join('')}
      </div>
    </details>`).join('');

  return `
    <div class="floating-subtasks-section">
      <div class="floating-subtasks-head">
        <h3 class="card-title">Subtareas flotantes</h3>
        <span class="badge tabular">${subtasks.length}</span>
      </div>
      <p class="subtasks-hint">Agrupadas por tarea principal. Ábrelas para editarlas, moverlas a Hoy o eliminarlas.</p>
      ${groupsHtml}
    </div>`;
}

export function renderBoardView(state, ui) {
  const activeDate = ui.activeDate;
  const mobileTab = ui.mobileBoardTab || 'plan';
  const now = Date.now();
  const wip = getWipStatus(state);

  const allFloatingBase = getFloatingTasks(state, { category: 'all' });
  const { root: floatingRootAllBase, subtasks: floatingSubtaskAllBase } = splitFloatingTasks(state, allFloatingBase);
  const floatingBase = floatingRootAllBase.filter((t) => t.status !== 'done');
  const floatingSubtaskBase = floatingSubtaskAllBase.filter((t) => t.status !== 'done');
  const categoryCounts = new Map();
  for (const t of floatingBase) {
    const label = resolveTaxonomy(t).categoryLabel;
    categoryCounts.set(label, (categoryCounts.get(label) || 0) + 1);
  }
  let activeCategory = ui.floatingCategory || 'all';
  if (activeCategory !== 'all' && !categoryCounts.has(activeCategory)) activeCategory = 'all';
  ui.floatingCategory = activeCategory;

  const allFloating = getFloatingTasks(state, {
    search: ui.floatingSearch || '',
    category: activeCategory
  });
  const { root: floatingRootFiltered, subtasks: floatingSubtaskFiltered } = splitFloatingTasks(state, allFloating);
  const { active: activeFloatingRaw, doneHidden: doneFloating } = partitionDone(floatingRootFiltered, ui, now);
  const floatingSubtasks = floatingSubtaskFiltered.filter((t) => t.status !== 'done');
  const sortedFloating = [...activeFloatingRaw].sort((a, b) => {
    const catA = resolveTaxonomy(a).categoryLabel;
    const catB = resolveTaxonomy(b).categoryLabel;
    return catA.localeCompare(catB, 'es') || (a.createdAt || '').localeCompare(b.createdAt || '');
  });

  const totalItems = sortedFloating.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / FLOATING_PAGE_SIZE));
  const page = Math.min(Math.max(0, Number(ui.floatingPage) || 0), totalPages - 1);
  const pageTasks = sortedFloating.slice(page * FLOATING_PAGE_SIZE, (page + 1) * FLOATING_PAGE_SIZE);

  let floatingHtml = '';
  if (pageTasks.length) {
    let lastCategory = null;
    floatingHtml = pageTasks.map((t) => {
      const label = resolveTaxonomy(t).categoryLabel;
      const groupHead = activeCategory === 'all' && label !== lastCategory
        ? `<div class="task-group-label">${esc(label)}</div>`
        : '';
      lastCategory = label;
      return `${groupHead}${renderTaskCard(t, 'floating', state)}`;
    }).join('');
  } else if (floatingBase.length === 0) {
    floatingHtml = `<div class="empty-state">${floatingSubtasks.length ? 'Sin tareas principales flotantes. Revisa las subtareas agrupadas abajo.' : 'Sin tareas flotantes. Usa "Capturar" para agregar tareas o lotes.'}</div>`;
  } else {
    floatingHtml = `<div class="empty-state">Sin resultados para este filtro.</div>`;
  }

  const dayTasks = getTasksForDate(state, activeDate);
  const { active: activeDay, doneHidden: doneDay } = partitionDone(dayTasks, ui, now);
  const daySettings = getDaySettings(state, activeDate);
  const pom = getPomodoroSnapshot(state.pomodoro);
  const activePomTask = state.tasks.find((t) => t.id === pom.taskId);

  const heatmap = buildHeatmapData(state, 65);
  const catStats = buildCategoryBreakdown(state).slice(0, 5);
  const energyStats = buildEnergyBreakdown(state);
  const maxCat = Math.max(1, ...catStats.map((c) => c.total));

  const dayTasksHtml = activeDay.length
    ? activeDay.map((t) => renderTaskCard(t, 'day', state)).join('')
    : `<div class="empty-state">${doneDay.length ? 'Sin tareas pendientes para hoy.' : 'No hay bloques programados para hoy. Agrega uno arriba o mueve una tarea flotante.'}</div>`;

  const categoryChips = [
    `<button class="chip ${activeCategory === 'all' ? 'active' : ''}" type="button" data-action="floating-category" data-category="all" aria-pressed="${activeCategory === 'all'}">Todas <span class="chip-count">${floatingBase.length}</span></button>`,
    ...Array.from(categoryCounts.entries()).map(([label, count]) => `
      <button class="chip ${activeCategory === label ? 'active' : ''}" type="button" data-action="floating-category" data-category="${esc(label)}" aria-pressed="${activeCategory === label}">${esc(label)} <span class="chip-count">${count}</span></button>`)
  ].join('');

  return `
    <div class="mobile-board-tabs" role="tablist">
      <button class="btn btn-sm ${mobileTab === 'backlog' ? 'btn-primary' : ''}" data-action="mobile-tab" data-tab="backlog" type="button">Flotantes</button>
      <button class="btn btn-sm ${mobileTab === 'plan' ? 'btn-primary' : ''}" data-action="mobile-tab" data-tab="plan" type="button">Plan del Día</button>
      <button class="btn btn-sm ${mobileTab === 'rhythm' ? 'btn-primary' : ''}" data-action="mobile-tab" data-tab="rhythm" type="button">Ritmo</button>
    </div>

    <div class="board-grid">
      <!-- Columna izquierda: Flotantes paginadas por categoría -->
      <div class="board-col ${mobileTab === 'backlog' ? 'mobile-active' : ''}">
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Tareas Flotantes</h2>
            <span class="badge ${wip.over ? 'badge-terra' : 'badge-amber'} tabular" title="Tareas principales flotantes activas">Activas ${wip.count}/${wip.limit}</span>
          </div>
          <div class="floating-filters">
            <input id="floating-search" class="input" type="search" placeholder="Buscar flotante..." aria-label="Buscar tareas flotantes" value="${esc(ui.floatingSearch || '')}" />
            <div class="chip-row filter-chips" role="group" aria-label="Filtrar flotantes por categoría">
              ${categoryChips}
            </div>
          </div>
          <div class="task-list">${floatingHtml}</div>
          ${renderPager(page, totalPages, totalItems)}
          ${renderDoneDrawer(doneFloating, 'floating', Boolean(ui.showDoneFloating), 'floating', state)}
          ${renderFloatingSubtasksTree(state, floatingSubtasks, Boolean(ui.floatingSearch))}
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
            <div class="flex-row" style="justify-content:flex-end;flex-wrap:wrap;gap:6px;">
              ${doneDay.length
                ? `<button class="btn btn-sm ${ui.showDoneDay ? 'btn-amber' : ''}" type="button" data-action="toggle-done-drawer" data-scope="day" aria-pressed="${Boolean(ui.showDoneDay)}">${ui.showDoneDay ? 'Ocultar' : 'Ver'} completadas (${doneDay.length})</button>`
                : ''}
              <button class="btn btn-primary btn-sm" type="button" data-action="open-day-modal" data-date="${esc(activeDate)}">+ Bloque</button>
            </div>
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
              ${pom.running || pom.remainingSeconds < (Number(pom.modeMinutes) || 25) * 60
                ? '<button class="btn btn-terra btn-sm" type="button" data-action="pom-stop-ask">Detener</button>'
                : ''}
            </div>
            <div class="pomodoro-presets">
              ${POMODORO_PRESETS.map((m) => `<button class="btn btn-sm ${pom.modeMinutes === m ? 'btn-amber' : ''}" type="button" data-action="pom-preset" data-min="${m}">${m}m</button>`).join('')}
              <button class="btn btn-sm" type="button" data-action="pom-custom">Custom</button>
            </div>
          </div>

          <div class="task-list">${dayTasksHtml}</div>
          ${renderDoneDrawer(doneDay, 'day', Boolean(ui.showDoneDay), 'day', state)}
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
            ${heatmap.map((c) => `<div class="hm-cell lvl-${c.level}" title="${esc(c.title || `${c.iso}: ${c.value} pts`)}"></div>`).join('')}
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
