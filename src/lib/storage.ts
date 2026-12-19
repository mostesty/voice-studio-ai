import type { AppSettings, AudioRecord, CacheStats } from '../types/tts';

const DB_NAME = 'resonance_audio_db';
const DB_VERSION = 1;
const STORE_NAME = 'clips';
const SETTINGS_KEY = 'resonance_settings';
const THEME_KEY = 'resonance_theme';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  backendPreference: 'auto',
  dtypePreference: 'auto',
  defaultVoiceId: 'af_heart',
  defaultSpeed: 1.0,
  autoSaveHistory: true,
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const themeOverride = localStorage.getItem(THEME_KEY) as AppSettings['theme'] | null;
    if (!raw) {
      return {
        ...DEFAULT_SETTINGS,
        theme: themeOverride || DEFAULT_SETTINGS.theme,
      };
    }
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      theme: parsed.theme || themeOverride || DEFAULT_SETTINGS.theme,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem(THEME_KEY, settings.theme);
  } catch {
    // Ignore storage quota errors
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open local audio database.'));
  });
}

export async function saveAudioRecord(record: AudioRecord): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to save audio clip.'));
    };
  });
}

export async function listAudioRecords(): Promise<AudioRecord[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result as AudioRecord[]).sort((a, b) => b.createdAt - a.createdAt);
        db.close();
        resolve(records);
      };
      req.onerror = () => {
        db.close();
        reject(req.error || new Error('Failed to load audio history.'));
      };
    });
  } catch {
    return [];
  }
}

export async function deleteAudioRecord(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to delete audio clip.'));
    };
  });
}

export async function clearAllAudioRecords(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Failed to clear audio history.'));
    };
  });
}

const KNOWN_MODEL_CACHES = ['transformers-cache', 'kokoro-voices'];

export async function inspectModelCache(): Promise<CacheStats> {
  if (typeof caches === 'undefined') {
    return {
      totalBytes: 0,
      modelBytes: 0,
      voiceBytes: 0,
      entryCount: 0,
      supported: false,
    };
  }

  try {
    let modelBytes = 0;
    let voiceBytes = 0;
    let entryCount = 0;

    for (const cacheName of KNOWN_MODEL_CACHES) {
      const exists = await caches.has(cacheName);
      if (!exists) continue;
      const cache = await caches.open(cacheName);
      const keys = await cache.keys();
      entryCount += keys.length;

      for (const req of keys) {
        const res = await cache.match(req);
        if (!res) continue;
        const contentLen = res.headers.get('content-length');
        let bytes = contentLen ? parseInt(contentLen, 10) : 0;
        if (!Number.isFinite(bytes) || bytes <= 0) {
          try {
            const clone = res.clone();
            const buf = await clone.arrayBuffer();
            bytes = buf.byteLength;
          } catch {
            bytes = 0;
          }
        }
        if (cacheName === 'kokoro-voices') {
          voiceBytes += bytes;
        } else {
          modelBytes += bytes;
        }
      }
    }

    return {
      totalBytes: modelBytes + voiceBytes,
      modelBytes,
      voiceBytes,
      entryCount,
      supported: true,
    };
  } catch {
    return {
      totalBytes: 0,
      modelBytes: 0,
      voiceBytes: 0,
      entryCount: 0,
      supported: false,
    };
  }
}

export async function clearModelCache(): Promise<void> {
  if (typeof caches === 'undefined') return;
  for (const cacheName of KNOWN_MODEL_CACHES) {
    try {
      await caches.delete(cacheName);
    } catch {
      // Ignore individual cache delete errors
    }
  }
}
