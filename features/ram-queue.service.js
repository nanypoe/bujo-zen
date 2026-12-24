/**
 * Notas rápidas (antes "Cola de RAM"): bandeja de captura para convertir a tarea o descartar.
 */
import { makeId } from '../core/schema.validator.js';
import { createTask } from './tasks.service.js';

export function getNotePreview(text, maxLength = 90) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const sentenceMatch = clean.match(/^.*?[.!?](?=\s|$)/);
  let preview = sentenceMatch ? sentenceMatch[0].trim() : clean;
  if (preview.length > maxLength) {
    preview = `${preview.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
  }
  return preview;
}

export function addRamItem(state, text) {
  const clean = String(text || '').trim();
  if (!clean) return state;
  const item = {
    id: makeId('r'),
    text: clean,
    createdAt: new Date().toISOString()
  };
  return {
    ...state,
    ramQueue: [item, ...(state.ramQueue || [])]
  };
}

export function discardRamItem(state, ramId) {
  return {
    ...state,
    ramQueue: (state.ramQueue || []).filter((r) => r.id !== ramId)
  };
}

export function promoteRamToTask(state, ramId, date = null, overrides = {}) {
  const item = (state.ramQueue || []).find((r) => r.id === ramId);
  if (!item) return state;
  const title = String(overrides.title || item.text || '').trim().slice(0, 240);
  if (!title) return state;
  const notes = overrides.notes !== undefined ? String(overrides.notes) : item.text;
  const next = createTask(state, {
    title,
    date: date || null,
    category: overrides.category || 'General',
    energy: overrides.energy || 'media',
    durationMin: overrides.durationMin || 25,
    notes
  }).state;
  return discardRamItem(next, ramId);
}

export function promoteRamToFloating(state, ramId, overrides = {}) {
  return promoteRamToTask(state, ramId, null, overrides);
}
