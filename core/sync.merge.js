/**
 * Fusión inteligente por ID o huella semántica (incluye jerarquía de taxonomía)
 * para evitar duplicados al importar JSON, con normalización de respaldos heredados.
 */
import { normalizeTask, normalizeRamItem } from './schema.validator.js';
import { resolveTaxonomy, normalizeKey } from '../features/taxonomy.catalog.js';

export function taskFingerprint(t) {
  const tax = resolveTaxonomy(t || {});
  const title = normalizeKey(t?.title || '');
  const date = t?.date || 'floating';
  const startTime = t?.startTime || 'none';
  const category = normalizeKey(tax.categoryLabel || tax.category || '');
  const subcategory = normalizeKey(tax.subcategoryLabel || tax.subcategory || '');
  const type = normalizeKey(tax.typeLabel || tax.type || '');
  return `${date}|${startTime}|${title}|${category}|${subcategory}|${type}`;
}

export function ramFingerprint(r) {
  return (r.text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function normalizeIncomingTasks(payload) {
  const byId = new Map();
  for (const raw of payload?.tasks || []) {
    const norm = normalizeTask(raw);
    if (!norm) continue;
    byId.delete(norm.id);
    byId.set(norm.id, norm);
  }
  return Array.from(byId.values());
}

function normalizeIncomingRam(payload) {
  const byId = new Map();
  for (const raw of payload?.ramQueue || []) {
    const norm = normalizeRamItem(raw);
    if (!norm) continue;
    byId.delete(norm.id);
    byId.set(norm.id, norm);
  }
  return Array.from(byId.values());
}

export function planSyncPayload(currentState, incomingPayload) {
  const currentTasks = currentState?.tasks || [];
  const incomingTasks = normalizeIncomingTasks(incomingPayload);
  const currentTaskIds = new Set(currentTasks.map((t) => t.id));
  const incomingTaskIds = new Set(incomingTasks.map((t) => t.id));
  const removedTasks = currentTasks.filter((t) => !incomingTaskIds.has(t.id));

  const currentRam = currentState?.ramQueue || [];
  const incomingRam = normalizeIncomingRam(incomingPayload);
  const currentRamIds = new Set(currentRam.map((r) => r.id));
  const incomingRamIds = new Set(incomingRam.map((r) => r.id));
  const removedRam = currentRam.filter((r) => !incomingRamIds.has(r.id));

  return {
    tasks: {
      total: incomingTasks.length,
      added: incomingTasks.filter((t) => !currentTaskIds.has(t.id)).length,
      updated: incomingTasks.filter((t) => currentTaskIds.has(t.id)).length,
      removed: removedTasks.length
    },
    ram: {
      total: incomingRam.length,
      added: incomingRam.filter((r) => !currentRamIds.has(r.id)).length,
      updated: incomingRam.filter((r) => currentRamIds.has(r.id)).length,
      removed: removedRam.length
    },
    removedTaskTitles: removedTasks.map((t) => t.title),
    removedNotePreviews: removedRam.map((r) => String(r.text || '').slice(0, 80))
  };
}

export function syncStateWithPayload(currentState, incomingPayload) {
  const tasks = normalizeIncomingTasks(incomingPayload);
  const ramQueue = normalizeIncomingRam(incomingPayload);
  const dailySettings = incomingPayload?.dailySettings && typeof incomingPayload.dailySettings === 'object'
    ? { ...incomingPayload.dailySettings }
    : {};
  const nextState = {
    ...currentState,
    tasks,
    ramQueue,
    dailySettings,
    meta: {
      ...(currentState?.meta || {}),
      ...(incomingPayload?.meta || {}),
      updatedAt: new Date().toISOString()
    }
  };
  const taskIds = new Set(tasks.map((t) => t.id));
  if (nextState.pomodoro?.taskId && !taskIds.has(nextState.pomodoro.taskId)) {
    nextState.pomodoro = { ...nextState.pomodoro, taskId: null };
  }
  return nextState;
}

export function mergePayloads(currentState, incomingPayload) {
  const existingTasks = (currentState.tasks || []).map((t) => normalizeTask(t) || t);
  const byId = new Map(existingTasks.map((t, i) => [t.id, i]));
  const byFp = new Map(existingTasks.map((t, i) => [taskFingerprint(t), i]));

  let addedTasks = 0;
  let updatedTasks = 0;
  let skippedTasks = 0;

  for (const rawIncoming of incomingPayload?.tasks || []) {
    const incoming = normalizeTask(rawIncoming) || rawIncoming;
    const fp = taskFingerprint(incoming);
    if (byId.has(incoming.id)) {
      const idx = byId.get(incoming.id);
      const prev = existingTasks[idx];
      if ((incoming.updatedAt || '') > (prev.updatedAt || '')) {
        existingTasks[idx] = { ...prev, ...incoming };
        byFp.set(taskFingerprint(existingTasks[idx]), idx);
        updatedTasks++;
      } else {
        skippedTasks++;
      }
      continue;
    }
    if (byFp.has(fp)) {
      skippedTasks++;
      continue;
    }
    const newIndex = existingTasks.length;
    existingTasks.push(incoming);
    byId.set(incoming.id, newIndex);
    byFp.set(fp, newIndex);
    addedTasks++;
  }

  const existingRam = [...(currentState.ramQueue || [])];
  const ramFps = new Set(existingRam.map(ramFingerprint));
  let addedRam = 0;
  for (const item of incomingPayload.ramQueue || []) {
    const fp = ramFingerprint(item);
    if (!ramFps.has(fp)) {
      existingRam.push(item);
      ramFps.add(fp);
      addedRam++;
    }
  }

  const dailySettings = {
    ...(currentState.dailySettings || {}),
    ...(incomingPayload?.dailySettings || {})
  };

  return {
    nextState: {
      ...currentState,
      tasks: existingTasks,
      ramQueue: existingRam,
      dailySettings
    },
    summary: { addedTasks, updatedTasks, skippedTasks, addedRam }
  };
}
