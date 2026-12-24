/**
 * Copias de seguridad automáticas rotativas en localStorage (últimas N).
 * La más reciente se actualiza dentro de una ventana de 5 minutos para no
 * llenar el almacenamiento con estados casi idénticos.
 */
const KEY = 'bujo-zen-auto-backups-v1';
const MAX_BACKUPS = 4;
const COOLDOWN_MS = 5 * 60 * 1000;

function getStorage() {
  try {
    return globalThis.localStorage || null;
  } catch (_) {
    return null;
  }
}

export function listBackups() {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

export function saveRotatingBackup(state, timestamp = new Date().toISOString()) {
  const storage = getStorage();
  if (!storage || !state) return [];
  const snapshot = { savedAt: timestamp, state };
  const existing = listBackups();
  let next = [...existing];
  const latestMs = next[0]?.savedAt ? new Date(next[0].savedAt).getTime() : 0;
  const nowMs = new Date(timestamp).getTime();
  if (next.length && Number.isFinite(latestMs) && Number.isFinite(nowMs) && nowMs - latestMs < COOLDOWN_MS) {
    next[0] = snapshot;
  } else {
    next.unshift(snapshot);
    next = next.slice(0, MAX_BACKUPS);
  }
  try {
    storage.setItem(KEY, JSON.stringify(next));
  } catch (_) {
    try {
      storage.setItem(KEY, JSON.stringify(next.slice(0, 2)));
    } catch (_) {
      return existing;
    }
  }
  return next;
}

export function restoreBackup(index) {
  const backups = listBackups();
  return backups[Number(index)]?.state || null;
}

export function clearBackups() {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(KEY);
  } catch (_) {
    // ignore
  }
}
