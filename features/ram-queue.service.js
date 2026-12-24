/**
 * Bandeja rápida "Cola de RAM" para interrupciones: convertir a flotante o descartar.
 */
import { makeId } from '../core/schema.validator.js';
import { createTask } from './tasks.service.js';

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

export function promoteRamToTask(state, ramId, date = null) {
  const item = (state.ramQueue || []).find((r) => r.id === ramId);
  if (!item) return state;
  const next = createTask(state, {
    title: item.text,
    date: date || null,
    category: 'General',
    energy: 'media',
    durationMin: 25
  }).state;
  return discardRamItem(next, ramId);
}

export function promoteRamToFloating(state, ramId) {
  return promoteRamToTask(state, ramId, null);
}
