/**
 * CRUD de tareas, flotantes, lotes, categorías, energía y retroactivas,
 * integrado con la taxonomía jerárquica Categoría -> Subcategoría -> Tipo.
 */
import { makeId, normalizeTask } from '../core/schema.validator.js';
import {
  getCategoryNames,
  resolveTaxonomy,
  matchesTaxonomy
} from './taxonomy.catalog.js';

export const DEFAULT_CATEGORIES = getCategoryNames();

export function createTask(state, input) {
  const normalized = normalizeTask({ ...input, id: input.id || makeId('t') });
  if (!normalized) return { state, task: null };
  return {
    state: {
      ...state,
      tasks: [...state.tasks, normalized]
    },
    task: normalized
  };
}

export function createBatchTasks(state, linesText, defaults = {}) {
  const lines = String(linesText || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•\[\]\s]+/, '').trim())
    .filter(Boolean);

  if (!lines.length) return { state, count: 0 };

  const newTasks = [];
  for (const line of lines) {
    // Soporte rápido: "09:00 45m Revisar correo #Trabajo"
    let startTime = defaults.startTime || '';
    let durationMin = defaults.durationMin || 30;
    let category = defaults.category || 'General';
    let subcategory = defaults.subcategory ?? null;
    let type = defaults.type ?? null;
    let customLabel = defaults.customLabel ?? null;
    let title = line;

    const timeMatch = title.match(/\b(\d{1,2}:\d{2})\b/);
    if (timeMatch) {
      const [h, m] = timeMatch[1].split(':').map(Number);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        startTime = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        title = title.replace(timeMatch[0], '').trim();
      }
    }

    const durMatch = title.match(/\b(\d{1,3})\s*m(?:in)?\b/i);
    if (durMatch) {
      durationMin = Number(durMatch[1]);
      title = title.replace(durMatch[0], '').trim();
    }

    const catMatch = title.match(/#([\p{L}\p{N}_-]+)/u);
    if (catMatch) {
      category = catMatch[1];
      subcategory = null;
      type = null;
      customLabel = null;
      title = title.replace(catMatch[0], '').trim();
    }

    const task = normalizeTask({
      title: title || line,
      date: defaults.date ?? null,
      startTime,
      durationMin,
      category,
      subcategory,
      type,
      customLabel,
      energy: defaults.energy || 'media',
      retroactive: Boolean(defaults.retroactive)
    });
    if (task) newTasks.push(task);
  }

  return {
    state: {
      ...state,
      tasks: [...state.tasks, ...newTasks]
    },
    count: newTasks.length
  };
}

export function updateTask(state, taskId, patch) {
  const touchedTaxonomy = ['category', 'subcategory', 'type', 'customLabel']
    .some((key) => key in (patch || {}));

  const tasks = state.tasks.map((t) => {
    if (t.id !== taskId) return t;
    if (touchedTaxonomy) {
      const mergedRaw = { ...t, ...patch };
      if ('category' in patch && patch.category !== t.category && !('subcategory' in patch) && !('type' in patch)) {
        mergedRaw.subcategory = null;
        mergedRaw.type = null;
        mergedRaw.customLabel = null;
      } else if ('subcategory' in patch && patch.subcategory !== t.subcategory && !('type' in patch)) {
        mergedRaw.type = null;
        mergedRaw.customLabel = null;
      }
      const before = resolveTaxonomy(t);
      const after = resolveTaxonomy(mergedRaw);
      const taxonomyChanged = before.category !== after.category
        || before.subcategory !== after.subcategory
        || before.type !== after.type
        || before.customLabel !== after.customLabel;
      if (!('shortLabel' in patch) && taxonomyChanged) mergedRaw.shortLabel = '';
      const normalized = normalizeTask({ ...mergedRaw, id: t.id, createdAt: t.createdAt });
      if (normalized) {
        return { ...normalized, updatedAt: new Date().toISOString() };
      }
    }
    return {
      ...t,
      ...patch,
      updatedAt: new Date().toISOString()
    };
  });
  return { ...state, tasks };
}

export function toggleTaskDone(state, taskId) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return state;
  const nextStatus = task.status === 'done' ? 'pending' : 'done';
  return updateTask(state, taskId, { status: nextStatus });
}

export function deleteTask(state, taskId) {
  return {
    ...state,
    tasks: state.tasks.filter((t) => t.id !== taskId)
  };
}

export function moveTaskToDate(state, taskId, date, startTime = '') {
  return updateTask(state, taskId, { date: date || null, startTime: startTime || '' });
}

export function incrementPomodoroDone(state, taskId, delta = 1) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return state;
  const next = Math.max(0, Math.min(20, (task.pomsDone || 0) + delta));
  return updateTask(state, taskId, { pomsDone: next });
}

export function setTaskSegments(state, taskId, done) {
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return state;
  const total = Number(task.segmentsTotal) || 0;
  if (total <= 0) return state;
  const nextDone = Math.max(0, Math.min(total, Math.round(Number(done) || 0)));
  const wasComplete = (Number(task.segmentsDone) || 0) >= total && task.status === 'done';
  const patch = { segmentsDone: nextDone };
  if (nextDone >= total) patch.status = 'done';
  else if (wasComplete) patch.status = 'pending';
  return updateTask(state, taskId, patch);
}

export function incrementTaskSegment(state, taskId, delta = 1) {
  const task = (state.tasks || []).find((t) => t.id === taskId);
  if (!task) return state;
  if ((Number(task.segmentsTotal) || 0) <= 0) return state;
  return setTaskSegments(state, taskId, (Number(task.segmentsDone) || 0) + delta);
}

export function createDerivedTask(state, sourceTaskId, input = {}) {
  const source = (state.tasks || []).find((t) => t.id === sourceTaskId);
  if (!source) return { state, task: null };
  const title = String(input.title || '').trim();
  if (!title) return { state, task: null };
  const task = normalizeTask({
    title,
    date: input.date ?? null,
    startTime: input.startTime || '',
    durationMin: input.durationMin ?? source.durationMin ?? 30,
    category: source.category,
    subcategory: source.subcategory,
    type: source.type,
    customLabel: source.customLabel,
    energy: input.energy || source.energy || 'media',
    notes: input.notes || '',
    parentId: source.id,
    relation: input.relation === 'subtask' ? 'subtask' : 'next',
    segmentsTotal: input.segmentsTotal || 0,
    segmentsDone: input.segmentsDone || 0,
    segmentUnit: input.segmentUnit || ''
  });
  if (!task) return { state, task: null };
  return {
    state: { ...state, tasks: [...(state.tasks || []), task] },
    task
  };
}

export function getSubtasks(state, parentId) {
  return (state.tasks || []).filter((t) => t.parentId === parentId && t.relation === 'subtask');
}

export function getSubtaskSummary(state, parentId) {
  const tasks = getSubtasks(state, parentId);
  return {
    total: tasks.length,
    done: tasks.filter((t) => t.status === 'done').length,
    tasks
  };
}

export function createSubtaskBatch(state, parentId, linesText) {
  const lines = String(linesText || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\s]+/, '').trim())
    .filter(Boolean);
  let nextState = state;
  const tasks = [];
  for (const title of lines) {
    const res = createDerivedTask(nextState, parentId, { title, relation: 'subtask' });
    if (res.task) {
      nextState = res.state;
      tasks.push(res.task);
    }
  }
  return { state: nextState, tasks, count: tasks.length };
}

export function getCategories(state) {
  const set = new Set(DEFAULT_CATEGORIES);
  for (const t of state.tasks || []) {
    if (t.category) set.add(t.category);
    const resolved = resolveTaxonomy(t);
    if (resolved.categoryLabel) set.add(resolved.categoryLabel);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
}

export function getFloatingTasks(state, { search = '', category = 'all', subcategory, type } = {}) {
  return (state.tasks || []).filter((t) => {
    if (t.date !== null) return false;
    return matchesTaxonomy(t, { search, category, subcategory, type });
  });
}

export function getTasksForDate(state, dateISO) {
  return (state.tasks || [])
    .filter((t) => t.date === dateISO)
    .sort((a, b) => {
      if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
      if (a.startTime) return -1;
      if (b.startTime) return 1;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
}
