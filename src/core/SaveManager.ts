import type { SavePayload } from '../types/game';

const DB_NAME = 'squishy-factory-2d-db';
const STORE_NAME = 'saves';
const SAVE_KEY = 'primary_world_v1';
const FALLBACK_KEY = 'squishy_factory_2d_fallback_v1';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IDB open failed'));
  });
}

export async function saveGameState(payload: SavePayload): Promise<boolean> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(payload, SAVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IDB write failed'));
    });
    db.close();
    return true;
  } catch {
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }
}

export async function loadGameState(): Promise<SavePayload | null> {
  try {
    const db = await openDB();
    const data = await new Promise<SavePayload | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(SAVE_KEY);
      req.onsuccess = () => resolve((req.result as SavePayload | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('IDB read failed'));
    });
    db.close();
    if (data) return data;
  } catch {
    // Fallback below
  }

  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SavePayload;
  } catch {
    return null;
  }
}

export async function clearGameState(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(SAVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(FALLBACK_KEY);
  } catch {
    // ignore
  }
}
