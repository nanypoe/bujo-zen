/**
 * Historial de tareas completadas con búsqueda y filtros por fecha/categoría.
 */
import { getCategories, getCompletedHistory } from '../features/tasks.service.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderHistoryView(state, ui = {}) {
  const search = ui.historySearch || '';
  const category = ui.historyCategory || 'all';
  const from = ui.historyFrom || '';
  const to = ui.historyTo || '';
  const cats = getCategories(state);
  const items = getCompletedHistory(state, { search, category, from, to });
  const hasFilters = Boolean(search || category !== 'all' || from || to);

  const rows = items.length ? items.map((t) => `
    <button class="history-item" type="button" data-action="edit-task" data-id="${esc(t.id)}" aria-label="Editar tarea completada ${esc(t.title)}">
      <span class="history-main">
        <span class="task-title">${esc(t.title)}</span>
        <span class="task-meta">
          <span class="badge badge-accent">${esc(t.categoryLabel)}</span>
          ${t.subcategoryLabel ? `<span class="badge badge-sub">${esc(t.subcategoryLabel)}</span>` : ''}
          ${t.typeLabel ? `<span class="badge badge-type">${esc(t.typeLabel)}</span>` : ''}
          ${t.parentTitle ? `<span class="badge badge-amber task-parent-badge" title="${esc(t.parentTitle)}">↳ ${esc(t.parentTitle)}</span>` : ''}
          ${t.recurring ? '<span class="badge badge-amber">↻ Hábito</span>' : ''}
          ${(t.segmentsTotal || 0) > 0 ? `<span class="badge tabular">${t.segmentsDone}/${t.segmentsTotal} ${esc(t.segmentUnit || 'segmentos')}</span>` : ''}
          ${(t.pomsDone || 0) > 0 ? `<span class="badge tabular">${t.pomsDone}/${t.pomsPlanned || 1} pom</span>` : ''}
          ${t.notes ? `<span class="history-note">${esc(t.notes.slice(0, 80))}${t.notes.length > 80 ? '…' : ''}</span>` : ''}
        </span>
      </span>
      <span class="history-date tabular">${esc(t.completedDate || '')}</span>
    </button>`).join('') : `<div class="empty-state">${hasFilters ? 'No hay tareas completadas con esos filtros.' : 'Todavía no hay tareas completadas.'}</div>`;

  return `
    <div class="card history-card">
      <div class="card-header analytics-card-header">
        <div>
          <h2 class="card-title">Historial de tareas completadas</h2>
          <div class="analytics-subtitle">${items.length} ${items.length === 1 ? 'resultado' : 'resultados'} · toca una tarea para editarla o reabrirla</div>
        </div>
        ${hasFilters ? '<button class="btn btn-sm btn-ghost" type="button" data-action="history-clear">Limpiar filtros</button>' : ''}
      </div>

      <div class="history-filters">
        <div class="form-field history-search-field">
          <label for="history-search">Buscar</label>
          <input id="history-search" class="input" type="search" placeholder="Título, nota, categoría..." value="${esc(search)}" />
        </div>
        <div class="form-field">
          <label for="history-category">Categoría</label>
          <select id="history-category" class="select">
            <option value="all" ${category === 'all' ? 'selected' : ''}>Todas</option>
            ${cats.map((cat) => `<option value="${esc(cat)}" ${category === cat ? 'selected' : ''}>${esc(cat)}</option>`).join('')}
          </select>
        </div>
        <div class="form-field">
          <label for="history-from">Desde</label>
          <input id="history-from" class="input" type="date" value="${esc(from)}" />
        </div>
        <div class="form-field">
          <label for="history-to">Hasta</label>
          <input id="history-to" class="input" type="date" value="${esc(to)}" />
        </div>
      </div>

      <div class="history-list">${rows}</div>
    </div>`;
}
