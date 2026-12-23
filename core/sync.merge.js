/**
 * Fusión inteligente por ID o huella semántica (incluye jerarquía de taxonomía)
 * para evitar duplicados al importar JSON, con normalización de respaldos heredados.
 */
import { normalizeTask } from './schema.validator.js';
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
