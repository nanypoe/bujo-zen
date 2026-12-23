/**
 * Persistencia Local-First en IndexedDB con fallback seguro a localStorage.
 * Al cargar, Normaliza tareas heredadas (category plano) al esquema jerárquico.
 */
import { normalizeTask } from './schema.validator.js';

const DB_NAME = 'bujo-zen-db';
const DB_VERSION = 1;
const STORE_NAME = 'state';
const KEY_MAIN = 'bujo-zen-state-v1';
const FALLBACK_KEY = 'bujo-zen-fallback-v1';

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB no disponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Error abriendo IndexedDB'));
  });
}

export function createEmptyState() {
  return {
    meta: {
      version: 1,
      app: 'Bujo Zen',
      updatedAt: new Date().toISOString()
    },
    tasks: [],
    ramQueue: [],
    dailySettings: {}, // { [YYYY-MM-DD]: { flexibleWindow: boolean, notes: string } }
    pomodoro: {
      taskId: null,
      modeMinutes: 25,
      remainingSeconds: 25 * 60,
      running: false,
      endsAt: null
    },
    preferences: {
      wipLimit: 5,
      defaultPomodoro: 25
    }
  };
}

function normalizeLoadedState(data) {
  const merged = { ...createEmptyState(), ...data };
  merged.tasks = (merged.tasks || [])
    .map((task) => normalizeTask(task))
    .filter(Boolean);
  return merged;
}

export async function loadState() {
  try {
    const db = await openDB();
    const data = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(KEY_MAIN);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (data && typeof data === 'object') {
      return normalizeLoadedState(data);
    }
  } catch (_) {
    // Fallback a localStorage
  }

  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return normalizeLoadedState(parsed);
      }
    }
  } catch (_) {
    // Ignorar corrupción y arrancar limpio
  }

  return createEmptyState();
}

export async function saveState(state) {
  const payload = {
    ...state,
    meta: {
      ...(state.meta || {}),
      version: 1,
      app: 'Bujo Zen',
      updatedAt: new Date().toISOString()
    }
  };

  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(payload, KEY_MAIN);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return true;
  } catch (_) {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(payload));
      return true;
    } catch (err) {
      console.error('No se pudo persistir el estado:', err);
      return false;
    }
  }
}

export async function clearAllState() {
  const empty = createEmptyState();
  await saveState(empty);
  return empty;
}
