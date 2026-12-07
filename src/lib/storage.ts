import type {
  BookContentRecord,
  BookRecord,
  BookmarkEntry,
  ReaderSettings,
  ReadingLineMark,
} from '../types/book';

const DB_NAME = 'folio-reader-library-v1';
const DB_VERSION = 1;
const BOOKS_STORE = 'books';
const FILES_STORE = 'bookFiles';
const SETTINGS_KEY = 'folio-reader-settings-v3';
const SAMPLE_SEEDED_KEY = 'folio-reader-sample-seeded-v1';

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  darkMode: false,
  theme: 'paper',
  fontFamily: 'serif',
  fontSize: 21,
  lineHeight: 1.68,
  pageTurnSound: true,
  spreadMode: 'auto',
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BOOKS_STORE)) {
        const store = db.createObjectStore(BOOKS_STORE, { keyPath: 'id' });
        store.createIndex('lastOpenedAt', 'lastOpenedAt', { unique: false });
        store.createIndex('addedAt', 'addedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(FILES_STORE)) {
        db.createObjectStore(FILES_STORE, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB library'));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export async function listBooks(): Promise<BookRecord[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(BOOKS_STORE, 'readonly');
    const store = tx.objectStore(BOOKS_STORE);
    const items = await requestToPromise<BookRecord[]>(store.getAll());
    return items.sort((a, b) => {
      const aTime = a.lastOpenedAt ?? a.addedAt;
      const bTime = b.lastOpenedAt ?? b.addedAt;
      return bTime - aTime;
    });
  } finally {
    db.close();
  }
}

export async function getBook(id: string): Promise<BookRecord | undefined> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(BOOKS_STORE, 'readonly');
    const store = tx.objectStore(BOOKS_STORE);
    return await requestToPromise<BookRecord | undefined>(store.get(id));
  } finally {
    db.close();
  }
}

export async function getBookContent(
  id: string,
): Promise<BookContentRecord | undefined> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(FILES_STORE, 'readonly');
    const store = tx.objectStore(FILES_STORE);
    return await requestToPromise<BookContentRecord | undefined>(store.get(id));
  } finally {
    db.close();
  }
}

export async function saveBook(
  book: BookRecord,
  content: BookContentRecord,
): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([BOOKS_STORE, FILES_STORE], 'readwrite');
    tx.objectStore(BOOKS_STORE).put(book);
    tx.objectStore(FILES_STORE).put(content);
    await transactionDone(tx);
  } finally {
    db.close();
  }
}

export async function updateBookRecord(
  id: string,
  updater: (existing: BookRecord) => BookRecord,
): Promise<BookRecord | undefined> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(BOOKS_STORE, 'readwrite');
    const store = tx.objectStore(BOOKS_STORE);
    const existing = await requestToPromise<BookRecord | undefined>(store.get(id));
    if (!existing) {
      return undefined;
    }
    const updated = updater(existing);
    store.put(updated);
    await transactionDone(tx);
    return updated;
  } finally {
    db.close();
  }
}

export async function saveReadingProgress(
  id: string,
  currentPage: number,
  totalPages: number,
  progressRatio?: number,
): Promise<BookRecord | undefined> {
  const safeTotal = Math.max(1, totalPages);
  const clampedPage = Math.max(0, Math.min(currentPage, safeTotal - 1));
  const computedRatio =
    progressRatio !== undefined
      ? Math.max(0, Math.min(1, progressRatio))
      : safeTotal <= 1
        ? 1
        : clampedPage / (safeTotal - 1);

  return updateBookRecord(id, (existing) => ({
    ...existing,
    currentPage: clampedPage,
    totalPages: safeTotal,
    progressRatio: computedRatio,
    lastOpenedAt: Date.now(),
  }));
}

export async function toggleBookmark(
  id: string,
  pageIndex: number,
  label: string,
  excerpt?: string,
): Promise<BookRecord | undefined> {
  return updateBookRecord(id, (existing) => {
    const exists = existing.bookmarks.some((b) => b.pageIndex === pageIndex);
    let nextBookmarks: BookmarkEntry[];
    if (exists) {
      nextBookmarks = existing.bookmarks.filter((b) => b.pageIndex !== pageIndex);
    } else {
      nextBookmarks = [
        ...existing.bookmarks,
        {
          id: `${pageIndex}-${Date.now()}`,
          pageIndex,
          label,
          excerpt,
          createdAt: Date.now(),
        },
      ].sort((a, b) => a.pageIndex - b.pageIndex);
    }
    return {
      ...existing,
      bookmarks: nextBookmarks,
    };
  });
}

export async function saveLineMark(
  id: string,
  lineMark: ReadingLineMark | null,
): Promise<BookRecord | undefined> {
  return updateBookRecord(id, (existing) => {
    if (!lineMark) {
      const { lineMark: _removed, ...rest } = existing;
      return rest;
    }
    return {
      ...existing,
      lineMark,
    };
  });
}

export async function deleteBook(id: string): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction([BOOKS_STORE, FILES_STORE], 'readwrite');
    tx.objectStore(BOOKS_STORE).delete(id);
    tx.objectStore(FILES_STORE).delete(id);
    await transactionDone(tx);
  } finally {
    db.close();
  }
}

export function loadReaderSettings(): ReaderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_READER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ReaderSettings>;
    return { ...DEFAULT_READER_SETTINGS, ...parsed };
  } catch {
    return DEFAULT_READER_SETTINGS;
  }
}

export function saveReaderSettings(settings: ReaderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors for settings
  }
}

export function hasSeededSample(): boolean {
  try {
    return localStorage.getItem(SAMPLE_SEEDED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markSampleSeeded(): void {
  try {
    localStorage.setItem(SAMPLE_SEEDED_KEY, '1');
  } catch {
    // Ignore
  }
}
