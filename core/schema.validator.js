/**
 * Valida y normaliza JSON de respaldo o generado por IA (futuros, flotantes,
 * retroactivos, shortLabel y jerarquía Categoría -> Subcategoría -> Tipo).
 */
import { normalizeTaxonomy, buildShortLabel } from '../features/taxonomy.catalog.js';

const VALID_ENERGY = new Set(['alta', 'media', 'baja']);
const VALID_STATUS = new Set(['pending', 'done', 'cancelled']);

export function makeId(prefix = 't') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeDate(val) {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return null;
}

export function normalizeTime(val) {
  if (!val || typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (/^\d{1,2}:\d{2}$/.test(trimmed)) {
    const [h, m] = trimmed.split(':').map(Number);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  return '';
}

export function normalizeTimeLog(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const startTime = normalizeTime(raw.startTime || raw.start || raw.desde);
  const endTime = normalizeTime(raw.endTime || raw.end || raw.hasta);
  if (!startTime || !endTime) return null;
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  const minutes = (eh * 60 + em) - (sh * 60 + sm);
  if (minutes <= 0) return null;
  const kindRaw = String(raw.kind || raw.tipo || '').toLowerCase().trim();
  const isInterruption = kindRaw === 'interruption' || kindRaw === 'interrupcion' || Boolean(raw.interruption);
  return {
    id: String(raw.id || makeId('log')),
    startTime,
    endTime,
    minutes,
    note: String(raw.note || raw.nota || '').trim().slice(0, 200),
    kind: isInterruption ? 'interruption' : 'activity'
  };
}

export function normalizeRecurringLogEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const date = normalizeDate(raw.date || raw.fecha);
  if (!date) return null;
  const minutes = Math.max(0, Math.min(1440, Math.round(Number(raw.minutes ?? raw.minutos ?? 0) || 0)));
  return {
    id: String(raw.id || makeId('rec')),
    date,
    minutes
  };
}

export function normalizeTask(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title || raw.titulo || '').trim();
  if (!title) return null;

  const date = normalizeDate(raw.date || raw.fecha);
  const startTime = normalizeTime(raw.startTime || raw.hora || raw.inicio);
  const durationMin = Math.max(5, Math.min(720, Number(raw.durationMin || raw.duracion || raw.duration || 30) || 30));
  const taxonomy = normalizeTaxonomy(raw);
  const energyRaw = String(raw.energy || raw.energia || 'media').toLowerCase().trim();
  const energy = VALID_ENERGY.has(energyRaw) ? energyRaw : 'media';
  const statusRaw = String(raw.status || raw.estado || (raw.completed ? 'done' : 'pending')).toLowerCase().trim();
  const status = VALID_STATUS.has(statusRaw) ? statusRaw : 'pending';
  const providedShortLabel = String(raw.shortLabel || raw.etiquetaCorta || '').trim();
  const shortLabel = (providedShortLabel || buildShortLabel({ ...taxonomy, title })).slice(0, 24);
  const pomsPlanned = Math.max(1, Math.min(12, Number(raw.pomsPlanned || raw.pomodorosEstimados || Math.ceil(durationMin / 25)) || 1));
  const pomsDone = Math.max(0, Math.min(20, Number(raw.pomsDone || raw.pomodorosReales || 0) || 0));
  const segmentsTotal = Math.max(0, Math.min(999, Math.floor(Number(raw.segmentsTotal ?? raw.totalSegments ?? raw.segmentosTotales ?? 0) || 0)));
  const rawSegmentsDone = Math.max(0, Math.floor(Number(raw.segmentsDone ?? raw.completedSegments ?? raw.segmentosCompletados ?? 0) || 0));
  const segmentsDone = segmentsTotal > 0 ? Math.min(segmentsTotal, rawSegmentsDone) : 0;
  const segmentUnit = String(raw.segmentUnit ?? raw.unit ?? raw.unidadSegmento ?? '').trim().slice(0, 24);
  const parentIdRaw = raw.parentId ?? raw.parentTaskId ?? null;
  const parentId = parentIdRaw ? String(parentIdRaw) : null;
  const relationRaw = String(raw.relation || raw.relacion || '').toLowerCase().trim();
  const relation = relationRaw === 'subtask' || relationRaw === 'next' ? relationRaw : null;
  const order = Math.max(0, Math.floor(Number(raw.order ?? raw.orden ?? 0) || 0));
  const recurring = Boolean(raw.recurring ?? raw.repite ?? raw.recurrente ?? false);
  const rawLogs = Array.isArray(raw.timeLogs) ? raw.timeLogs : (Array.isArray(raw.registrosTiempo) ? raw.registrosTiempo : []);
  const timeLogs = rawLogs.map(normalizeTimeLog).filter(Boolean);
  const rawRecurringLog = Array.isArray(raw.recurringLog) ? raw.recurringLog : [];
  const recurringLog = rawRecurringLog.map(normalizeRecurringLogEntry).filter(Boolean);

  return {
    id: String(raw.id || makeId('t')),
    title,
    shortLabel,
    date, // null => tarea flotante (backlog)
    startTime,
    durationMin,
    category: taxonomy.category,
    subcategory: taxonomy.subcategory,
    type: taxonomy.type,
    customLabel: taxonomy.customLabel,
    energy,
    status,
    retroactive: Boolean(raw.retroactive || raw.retroactiva || false),
    pomsPlanned,
    pomsDone,
    segmentsTotal,
    segmentsDone,
    segmentUnit,
    parentId,
    relation,
    order,
    recurring,
    recurringLog,
    timeLogs,
    notes: String(raw.notes || raw.notas || '').trim(),
    createdAt: raw.createdAt || new Date().toISOString(),
    updatedAt: raw.updatedAt || new Date().toISOString()
  };
}

export function normalizeRamItem(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return null;
    return { id: makeId('r'), text, createdAt: new Date().toISOString() };
  }
  const text = String(raw.text || raw.texto || raw.title || '').trim();
  if (!text) return null;
  return {
    id: String(raw.id || makeId('r')),
    text,
    createdAt: raw.createdAt || new Date().toISOString()
  };
}

export function validateAndNormalizePayload(input) {
  const errors = [];
  let parsed = input;

  if (typeof input === 'string') {
    try {
      parsed = JSON.parse(input);
    } catch (e) {
      return { ok: false, errors: ['El texto no es un JSON válido.'], payload: null };
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, errors: ['La raíz del JSON debe ser un objeto o un arreglo de tareas.'], payload: null };
  }

  let rawTasks = [];
  let rawRam = [];
  let dailySettings = {};

  if (Array.isArray(parsed)) {
    rawTasks = parsed;
  } else {
    if (Array.isArray(parsed.tasks)) rawTasks = parsed.tasks;
    if (Array.isArray(parsed.tareas)) rawTasks = rawTasks.concat(parsed.tareas);
    if (Array.isArray(parsed.floating)) {
      rawTasks = rawTasks.concat(parsed.floating.map((t) => ({ ...t, date: null })));
    }
    if (Array.isArray(parsed.flotantes)) {
      rawTasks = rawTasks.concat(parsed.flotantes.map((t) => ({ ...t, date: null })));
    }
    if (Array.isArray(parsed.ramQueue)) rawRam = parsed.ramQueue;
    if (parsed.dailySettings && typeof parsed.dailySettings === 'object') {
      dailySettings = parsed.dailySettings;
    }
  }

  const tasks = [];
  rawTasks.forEach((item, idx) => {
    const norm = normalizeTask(item);
    if (norm) tasks.push(norm);
    else errors.push(`Tarea #${idx + 1} ignorada por faltar título.`);
  });

  const ramQueue = [];
  rawRam.forEach((item) => {
    const norm = normalizeRamItem(item);
    if (norm) ramQueue.push(norm);
  });

  return {
    ok: tasks.length > 0 || ramQueue.length > 0 || Object.keys(dailySettings).length > 0,
    errors,
    payload: { tasks, ramQueue, dailySettings }
  };
}
