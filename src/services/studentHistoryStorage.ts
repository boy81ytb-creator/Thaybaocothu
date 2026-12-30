import type { StudentHistoryEntry } from '../types/exam';

const DB_NAME = 'tb_ct_student_history_db';
const DB_VERSION = 1;
const STORE_NAME = 'attempts';
const MAX_ENTRIES = 40;
const FALLBACK_META_KEY = 'tb_ct_student_history_meta_v1';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function saveMetaFallback(entries: StudentHistoryEntry[]): void {
  try {
    // Store lightweight copy without giant base64 images so localStorage stays well under quota
    const stripped = entries.slice(0, 12).map((entry) => ({
      ...entry,
      examSnapshot: {
        ...entry.examSnapshot,
        part1: entry.examSnapshot.part1.map((q) => ({
          ...q,
          images: undefined,
          options: q.options.map((o) => ({ ...o, images: undefined })),
        })),
        part2: entry.examSnapshot.part2.map((q) => ({
          ...q,
          images: undefined,
          statements: q.statements.map((s) => ({ ...s, images: undefined })),
        })),
        part3: entry.examSnapshot.part3.map((q) => ({
          ...q,
          images: undefined,
        })),
      },
    }));
    localStorage.setItem(FALLBACK_META_KEY, JSON.stringify(stripped));
  } catch {
    // Ignore storage quota errors
  }
}

function loadMetaFallback(): StudentHistoryEntry[] {
  try {
    const raw = localStorage.getItem(FALLBACK_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudentHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function sortNewestFirst(list: StudentHistoryEntry[]): StudentHistoryEntry[] {
  return [...list].sort(
    (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
  );
}

export async function loadStudentHistoryEntries(): Promise<StudentHistoryEntry[]> {
  const db = await openDb();
  if (!db) {
    return sortNewestFirst(loadMetaFallback());
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = Array.isArray(req.result) ? (req.result as StudentHistoryEntry[]) : [];
        db.close();
        if (rows.length > 0) {
          resolve(sortNewestFirst(rows));
        } else {
          resolve(sortNewestFirst(loadMetaFallback()));
        }
      };
      req.onerror = () => {
        db.close();
        resolve(sortNewestFirst(loadMetaFallback()));
      };
    } catch {
      db.close();
      resolve(sortNewestFirst(loadMetaFallback()));
    }
  });
}

export async function saveStudentHistoryEntry(entry: StudentHistoryEntry): Promise<void> {
  const db = await openDb();
  if (!db) {
    const existing = loadMetaFallback().filter((e) => e.id !== entry.id);
    saveMetaFallback(sortNewestFirst([entry, ...existing]).slice(0, MAX_ENTRIES));
    return;
  }

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry);

      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const all = sortNewestFirst(
          Array.isArray(allReq.result) ? (allReq.result as StudentHistoryEntry[]) : []
        );
        // Prune oldest entries beyond MAX_ENTRIES to keep browser storage compact
        for (let i = MAX_ENTRIES; i < all.length; i += 1) {
          store.delete(all[i].id);
        }
        saveMetaFallback(all.slice(0, MAX_ENTRIES));
      };

      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function updateStudentHistorySyncStatus(
  id: string,
  syncStatus: 'saving' | 'synced' | 'failed'
): Promise<void> {
  // Always update fallback metadata too
  const meta = loadMetaFallback();
  if (meta.some((e) => e.id === id)) {
    saveMetaFallback(meta.map((e) => (e.id === id ? { ...e, syncStatus } : e)));
  }

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as StudentHistoryEntry | undefined;
        if (existing) {
          store.put({ ...existing, syncStatus });
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function deleteStudentHistoryEntry(id: string): Promise<void> {
  const meta = loadMetaFallback().filter((e) => e.id !== id);
  saveMetaFallback(meta);

  const db = await openDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
