/**
 * Importación/actualización asistida por IA de una sola unidad de tarea
 * (con subtareas anidadas) y prompt contextual para reorganizar una tarea.
 */
import { makeId, normalizeTask } from '../core/schema.validator.js';
import { formatTaxonomyForPrompt } from './taxonomy.catalog.js';

const ROOT_FIELDS = [
  'title', 'shortLabel', 'startTime', 'durationMin', 'category', 'subcategory', 'type',
  'customLabel', 'energy', 'notes', 'segmentsTotal', 'segmentUnit', 'pomsPlanned', 'recurring'
];

function pickDefined(source, fields) {
  const out = {};
  for (const key of fields) {
    if (source && source[key] !== undefined) out[key] = source[key];
  }
  for (const alias of ['titulo', 'notas', 'duracion', 'energia', 'hora', 'inicio', 'fecha']) {
    if (source && source[alias] !== undefined && out[alias] === undefined) out[alias] = source[alias];
  }
  return out;
}

function parseRawObject(rawInput) {
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch (_) {
      return { ok: false, error: 'El texto no es un JSON válido.' };
    }
  }
  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return { ok: false, error: 'El JSON está vacío.' };
    parsed = parsed[0];
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'El JSON debe ser un objeto de tarea.' };
  }
  const root = parsed.task ?? parsed.tarea ?? parsed;
  if (!root || typeof root !== 'object' || Array.isArray(root)) {
    return { ok: false, error: 'La unidad JSON debe contener un objeto "task".' };
  }
  return { ok: true, root };
}

function getChildren(state, parentId) {
  return (state?.tasks || [])
    .filter((t) => t.parentId === parentId && t.relation === 'subtask')
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
}

function serializeTaskForAi(state, task) {
  return {
    id: task.id,
    title: task.title,
    startTime: task.startTime || '',
    durationMin: task.durationMin,
    energy: task.energy,
    category: task.category,
    subcategory: task.subcategory,
    type: task.type,
    customLabel: task.customLabel,
    notes: task.notes || '',
    segmentsTotal: task.segmentsTotal || 0,
    segmentsDone: task.segmentsDone || 0,
    segmentUnit: task.segmentUnit || '',
    pomsPlanned: task.pomsPlanned,
    pomsDone: task.pomsDone || 0,
    recurring: Boolean(task.recurring),
    subtasks: getChildren(state, task.id).map((child) => serializeTaskForAi(state, child))
  };
}

export function buildTaskAiPrompt(task, state) {
  const snapshot = serializeTaskForAi(state, task);
  return `Actúa como asistente de planificación para Bujo Zen. Reorganiza o detalla esta tarea y devuelve EXCLUSIVAMENTE un objeto JSON válido con esta forma:

{
  "task": {
    "id": "${snapshot.id}",
    "title": "Título claro de la tarea",
    "startTime": "09:00",
    "durationMin": 45,
    "energy": "alta",
    "category": "Planeación",
    "subcategory": "YouTube",
    "type": "Guion",
    "customLabel": null,
    "notes": "Notas y contexto útil",
    "segmentsTotal": 0,
    "segmentUnit": "",
    "pomsPlanned": 2,
    "recurring": false,
    "subtasks": [
      {
        "id": "id-solo-si-existe",
        "title": "Subtarea hija",
        "startTime": "",
        "durationMin": 30,
        "energy": "media",
        "notes": "",
        "subtasks": []
      }
    ]
  }
}

Reglas:
- Devuelve una sola unidad de tarea con sus subtareas anidadas (puedes anidar hasta 3 niveles).
- Conserva el campo "id" de la tarea y de las subtareas existentes que mantengas; omite "id" en subtareas nuevas.
- No inventes progreso: fecha, estado, pomodoros realizados, segmentos completados, tiempo registrado e historial se conservan aparte.
- Puedes reorganizar, renombrar y añadir subtareas; define hasta dónde quieras detallar.
- "energy" solo puede ser "alta", "media" o "baja".
- "segmentsTotal" y "segmentUnit" sirven para tareas extensibles (ej. 32 capítulos).
- "recurring": true solo para hábitos diarios.
- Si falta un dato, usa "" o null según corresponda.

Catálogo base de taxonomía (Categoría -> Subcategoría -> Tipo):
${formatTaxonomyForPrompt()}

Tarea actual:
${JSON.stringify({ task: snapshot }, null, 2)}`;
}

function buildMergedTaskRaw(existingTask, raw, rootTask, order, isNew) {
  const rawTitle = raw.title ?? raw.titulo;
  const merged = {
    id: isNew ? (raw.id ? String(raw.id) : makeId('t')) : existingTask.id,
    title: rawTitle !== undefined ? rawTitle : existingTask.title,
    startTime: raw.startTime ?? raw.hora ?? raw.inicio ?? (isNew ? '' : existingTask.startTime),
    durationMin: raw.durationMin ?? raw.duracion ?? (isNew ? rootTask.durationMin : existingTask.durationMin),
    energy: raw.energy ?? raw.energia ?? (isNew ? rootTask.energy : existingTask.energy),
    category: raw.category ?? raw.categoria ?? rootTask.category,
    subcategory: raw.subcategory ?? raw.subcategoria ?? rootTask.subcategory,
    type: raw.type ?? raw.tipo ?? rootTask.type,
    customLabel: raw.customLabel ?? raw.personalizadoLabel ?? rootTask.customLabel,
    notes: raw.notes ?? raw.notas ?? '',
    segmentsTotal: raw.segmentsTotal ?? (isNew ? 0 : existingTask.segmentsTotal),
    segmentsDone: isNew ? (raw.segmentsDone ?? 0) : existingTask.segmentsDone,
    segmentUnit: raw.segmentUnit ?? (isNew ? '' : existingTask.segmentUnit),
    pomsPlanned: raw.pomsPlanned ?? (isNew ? 1 : existingTask.pomsPlanned),
    pomsDone: isNew ? (raw.pomsDone ?? 0) : existingTask.pomsDone,
    recurring: raw.recurring !== undefined ? Boolean(raw.recurring) : (isNew ? false : existingTask.recurring),
    recurringLog: isNew ? (raw.recurringLog ?? []) : existingTask.recurringLog,
    timeLogs: isNew ? (raw.timeLogs ?? []) : existingTask.timeLogs,
    date: isNew ? (raw.date ?? null) : existingTask.date,
    status: isNew ? (raw.status || 'pending') : existingTask.status,
    parentId: rootTask.parentId,
    relation: rootTask.relation,
    order,
    createdAt: isNew ? undefined : existingTask.createdAt,
    updatedAt: new Date().toISOString()
  };
  if (isNew) {
    delete merged.createdAt;
  }
  return merged;
}

function upsertSubtree(nextState, parentTask, rawSubtasks, rootTaxonomyTask, counters) {
  if (!Array.isArray(rawSubtasks)) return nextState;
  const existingChildren = getChildren(nextState, parentTask.id);
  const byId = new Map(existingChildren.map((t) => [t.id, t]));
  const used = new Set();
  let state = nextState;

  rawSubtasks.forEach((rawChild, index) => {
    if (!rawChild || typeof rawChild !== 'object') return;
    const rawTitle = String(rawChild.title ?? rawChild.titulo ?? '').trim();
    let existing = rawChild.id ? byId.get(String(rawChild.id)) : null;
    if (!existing && rawTitle) {
      existing = existingChildren.find((c) => !used.has(c.id) && c.title.trim().toLowerCase() === rawTitle.toLowerCase()) || null;
    }
    const isNew = !existing;
    if (existing) {
      used.add(existing.id);
      const rawForMerge = {
        ...rawChild,
        title: rawTitle || existing.title,
        category: rawChild.category ?? rawChild.categoria ?? rootTaxonomyTask.category,
        subcategory: rawChild.subcategory ?? rawChild.subcategoria ?? rootTaxonomyTask.subcategory,
        type: rawChild.type ?? rawChild.tipo ?? rootTaxonomyTask.type,
        customLabel: rawChild.customLabel ?? rootTaxonomyTask.customLabel
      };
      const mergedRaw = buildMergedTaskRaw(existing, rawForMerge, {
        parentId: parentTask.id,
        relation: 'subtask',
        durationMin: parentTask.durationMin,
        energy: parentTask.energy,
        category: rootTaxonomyTask.category,
        subcategory: rootTaxonomyTask.subcategory,
        type: rootTaxonomyTask.type,
        customLabel: rootTaxonomyTask.customLabel
      }, index, false);
      const normalized = normalizeTask(mergedRaw);
      if (!normalized) return;
      state = { ...state, tasks: state.tasks.map((t) => (t.id === existing.id ? normalized : t)) };
      counters.updatedSubtasks += 1;
      counters.totalSubtasks += 1;
      if (Array.isArray(rawChild.subtasks)) {
        state = upsertSubtree(state, normalized, rawChild.subtasks, rootTaxonomyTask, counters);
      }
    } else {
      if (!rawTitle) return;
      let newId = rawChild.id ? String(rawChild.id) : makeId('t');
      while ((state.tasks || []).some((t) => t.id === newId)) newId = makeId('t');
      const mergedRaw = buildMergedTaskRaw(
        null,
        { ...rawChild, title: rawTitle },
        {
          parentId: parentTask.id,
          relation: 'subtask',
          durationMin: parentTask.durationMin,
          energy: parentTask.energy,
          category: rootTaxonomyTask.category,
          subcategory: rootTaxonomyTask.subcategory,
          type: rootTaxonomyTask.type,
          customLabel: rootTaxonomyTask.customLabel
        },
        index,
        true
      );
      mergedRaw.id = newId;
      const normalized = normalizeTask(mergedRaw);
      if (!normalized) return;
      state = { ...state, tasks: [...state.tasks, normalized] };
      counters.createdSubtasks += 1;
      counters.totalSubtasks += 1;
      if (Array.isArray(rawChild.subtasks)) {
        state = upsertSubtree(state, normalized, rawChild.subtasks, rootTaxonomyTask, counters);
      }
    }
  });

  return state;
}

export function applyTaskJsonUnit(state, taskId, rawInput) {
  const existing = (state?.tasks || []).find((t) => t.id === taskId);
  if (!existing) return { ok: false, error: 'No se encontró la tarea a actualizar.', state };
  const parsed = parseRawObject(rawInput);
  if (!parsed.ok) return { ok: false, error: parsed.error, state };
  const rootRaw = parsed.root;
  const mergedRootRaw = {
    ...existing,
    ...pickDefined(rootRaw, ROOT_FIELDS),
    id: existing.id,
    date: existing.date,
    status: existing.status,
    parentId: existing.parentId,
    relation: existing.relation,
    order: existing.order,
    pomsDone: existing.pomsDone,
    segmentsDone: existing.segmentsDone,
    recurringLog: existing.recurringLog,
    timeLogs: existing.timeLogs,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString()
  };
  const normalizedRoot = normalizeTask(mergedRootRaw);
  if (!normalizedRoot) return { ok: false, error: 'La tarea resultante no tiene un título válido.', state };
  let nextState = {
    ...state,
    tasks: state.tasks.map((t) => (t.id === existing.id ? normalizedRoot : t))
  };
  const counters = { createdSubtasks: 0, updatedSubtasks: 0, totalSubtasks: 0 };
  if (Array.isArray(rootRaw.subtasks)) {
    nextState = upsertSubtree(nextState, normalizedRoot, rootRaw.subtasks, normalizedRoot, counters);
  }
  const updated = nextState.tasks.find((t) => t.id === taskId);
  return {
    ok: true,
    state: nextState,
    task: updated,
    summary: counters
  };
}

function flattenUnitNodes(rootRaw, parentId, relation, order, out) {
  const nodeRaw = pickDefined(rootRaw, ROOT_FIELDS);
  const id = makeId('t');
  const raw = {
    ...nodeRaw,
    id,
    title: rootRaw.title ?? rootRaw.titulo,
    date: rootRaw.date ?? rootRaw.fecha ?? null,
    status: rootRaw.status || 'pending',
    parentId,
    relation,
    order
  };
  if (parentId && !raw.category) {
    const parent = out.find((t) => t.id === parentId);
    if (parent) {
      raw.category = parent.category;
      raw.subcategory = parent.subcategory;
      raw.type = parent.type;
      raw.customLabel = parent.customLabel;
      raw.energy = raw.energy ?? parent.energy;
      raw.durationMin = raw.durationMin ?? parent.durationMin;
    }
  }
  const normalized = normalizeTask(raw);
  if (!normalized) return;
  out.push(normalized);
  const children = Array.isArray(rootRaw.subtasks) ? rootRaw.subtasks : [];
  children.forEach((child, index) => {
    if (child && typeof child === 'object') {
      flattenUnitNodes(child, normalized.id, 'subtask', index, out);
    }
  });
}

export function taskUnitToPayload(rawInput) {
  const parsed = parseRawObject(rawInput);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const root = parsed.root;
  const title = String(root.title ?? root.titulo ?? '').trim();
  if (!title) return { ok: false, error: 'La tarea JSON necesita un título.' };
  const tasks = [];
  flattenUnitNodes(root, null, null, 0, tasks);
  if (!tasks.length) return { ok: false, error: 'No se pudo interpretar la tarea JSON.' };
  return { ok: true, payload: { tasks, ramQueue: [], dailySettings: {} } };
}
