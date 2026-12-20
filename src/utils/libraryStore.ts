import { DEFAULT_EDITORIAL_VOICE_ID } from '../config/voices.ts';
import {
  HIGHLIGHT_COLORS,
  type AppSettings,
  type HighlightColorPreset,
  type LibraryBook,
  type LibraryCategory,
} from '../types/library.ts';
import type { DocumentFormat } from '../types/pdf.ts';
import { normalizeTitleForLookup, parseBookFilename } from './filenameParser.ts';
import { isTauriApp } from './runtime.ts';
import { SAMPLE_DOCUMENTS, type SampleDocumentSpec } from './samplePdf.ts';
import {
  deleteNativeCoverCache,
  loadNativeCoverCache,
  saveNativeCoverCache,
} from './tauriBridge.ts';

export const SETTINGS_STORAGE_KEY = 'leaf.settings.v1';
export const FOLDERS_STORAGE_KEY = 'leaf.folders.v1';
export const BOOKS_STORAGE_KEY = 'leaf.books.v1';
export const RECENT_STORAGE_KEY = 'leaf.recent.v1';
export const MAX_RECENT_BOOKS = 50;

export const DEFAULT_SETTINGS: AppSettings = {
  darkMode: false,
  defaultVoiceURI: DEFAULT_EDITORIAL_VOICE_ID,
  textSizePx: 17,
  defaultZoom: 1.15,
  highlightColor: 'amber',
  defaultRate: 1.0,
  defaultAutoScroll: true,
};

export function getHighlightPreset(id: AppSettings['highlightColor']): HighlightColorPreset {
  return HIGHLIGHT_COLORS.find((c) => c.id === id) ?? HIGHLIGHT_COLORS[0];
}

export function sanitizeImageUrl(raw: string | undefined | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (trimmed.startsWith('blob:')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject invalid URLs
  }
  return undefined;
}

export function stripHtmlToPlainText(input: string | undefined | null): string {
  if (!input || typeof input !== 'string') return '';
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function cleanBookTitleForSearch(title: string): string {
  const parsed = parseBookFilename(title);
  return normalizeTitleForLookup(parsed.title)
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildBookIdFromPath(filePath: string): string {
  return `path:${filePath.toLowerCase()}`;
}

export function buildBookIdFromFile(fileName: string, sizeBytes: number): string {
  return `file:${fileName.toLowerCase()}:${sizeBytes}`;
}

export function normalizeSentenceAnchor(text: string | undefined | null): string | undefined {
  if (!text || typeof text !== 'string') return undefined;
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return undefined;
  return clean.slice(0, 160);
}

/**
 * Resolves the best matching sentence index and page number for Resume,
 * anchoring on the last spoken sentence text when sentence counts shift.
 */
export function resolveResumeSentence(
  sentences: Array<{ globalIndex: number; pageNumber: number; text: string }>,
  lastSentenceIndex?: number,
  lastSentenceText?: string
): { sentenceIndex: number; pageNumber: number } {
  if (sentences.length === 0) {
    return { sentenceIndex: 0, pageNumber: 1 };
  }

  const clampedIdx =
    typeof lastSentenceIndex === 'number' && Number.isFinite(lastSentenceIndex)
      ? Math.max(0, Math.min(Math.floor(lastSentenceIndex), sentences.length - 1))
      : 0;

  const anchor = normalizeSentenceAnchor(lastSentenceText)?.toLowerCase();
  if (anchor) {
    const atIndex = sentences[clampedIdx];
    const atIndexNorm = atIndex.text.replace(/\s+/g, ' ').trim().toLowerCase();
    if (atIndexNorm === anchor || atIndexNorm.includes(anchor) || anchor.includes(atIndexNorm)) {
      return { sentenceIndex: atIndex.globalIndex, pageNumber: atIndex.pageNumber };
    }

    const snippet = anchor.slice(0, 80);
    // Exact match anywhere first, then substring match if segmentation merged/split a sentence.
    let bestSub: { sentenceIndex: number; pageNumber: number } | null = null;
    for (const s of sentences) {
      const norm = s.text.replace(/\s+/g, ' ').trim().toLowerCase();
      if (norm === anchor) {
        return { sentenceIndex: s.globalIndex, pageNumber: s.pageNumber };
      }
      if (!bestSub && snippet.length >= 12 && (norm.includes(snippet) || (norm.length >= 12 && anchor.includes(norm)))) {
        bestSub = { sentenceIndex: s.globalIndex, pageNumber: s.pageNumber };
      }
    }
    if (bestSub) {
      return bestSub;
    }
  }

  const fallback = sentences[clampedIdx];
  return { sentenceIndex: fallback.globalIndex, pageNumber: fallback.pageNumber };
}

export function formatMatchesCategory(
  book: Pick<LibraryBook, 'format' | 'favourite'>,
  category: LibraryCategory
): boolean {
  switch (category) {
    case 'all':
      return true;
    case 'pdf':
      return book.format === 'pdf';
    case 'epub':
      return book.format === 'epub';
    case 'mobi':
      return book.format === 'mobi';
    case 'azw':
      return book.format === 'azw' || book.format === 'azw3';
    case 'djvu':
      return book.format === 'djvu';
    case 'favourites':
      return book.favourite;
    default:
      return true;
  }
}

export function filterLibraryBooks(
  books: LibraryBook[],
  category: LibraryCategory,
  query: string
): LibraryBook[] {
  const normalized = query.trim().toLowerCase();
  const matched: LibraryBook[] = [];
  for (let i = 0; i < books.length; i++) {
    const book = books[i];
    if (!formatMatchesCategory(book, category)) continue;
    if (normalized) {
      const hit =
        book.title.toLowerCase().includes(normalized) ||
        (book.author ? book.author.toLowerCase().includes(normalized) : false) ||
        (book.authors ? book.authors.some((a) => a.toLowerCase().includes(normalized)) : false) ||
        (book.publisher ? book.publisher.toLowerCase().includes(normalized) : false) ||
        (book.year ? book.year.toLowerCase().includes(normalized) : false) ||
        book.fileName.toLowerCase().includes(normalized) ||
        book.format.toLowerCase().includes(normalized);
      if (!hit) continue;
    }
    matched.push(book);
  }
  return matched.sort((a, b) => a.title.localeCompare(b.title));
}

export function countBooksByCategory(
  books: LibraryBook[]
): Record<LibraryCategory, number> {
  const counts: Record<LibraryCategory, number> = {
    all: books.length,
    pdf: 0,
    epub: 0,
    mobi: 0,
    azw: 0,
    djvu: 0,
    favourites: 0,
  };
  for (const book of books) {
    if (book.format === 'pdf') counts.pdf += 1;
    else if (book.format === 'epub') counts.epub += 1;
    else if (book.format === 'mobi') counts.mobi += 1;
    else if (book.format === 'azw' || book.format === 'azw3') counts.azw += 1;
    else if (book.format === 'djvu') counts.djvu += 1;
    if (book.favourite) counts.favourites += 1;
  }
  return counts;
}

export function upsertRecentBookId(
  current: string[],
  bookId: string,
  max = MAX_RECENT_BOOKS
): string[] {
  const next = [bookId, ...current.filter((id) => id !== bookId)];
  return next.slice(0, max);
}

export function formatFileSizeShort(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function sampleSpecToLibraryBook(spec: SampleDocumentSpec, index: number): LibraryBook {
  const totalSentences = spec.pages.reduce(
    (sum, p) =>
      sum +
      p.paragraphs.reduce(
        (pSum, para) => pSum + Math.max(1, para.split(/(?<=[.!?])\s+/).length),
        0
      ) +
      1,
    0
  );
  return {
    id: `sample:${spec.id}`,
    sampleId: spec.id,
    title: spec.title,
    author: spec.author,
    fileName: spec.fileName,
    format: 'pdf',
    fileSizeBytes: spec.pages.length * 14500,
    source: 'sample',
    synopsis: spec.summary,
    favourite: false,
    markedAsRead: false,
    hasStartedReading: false,
    totalPages: spec.pages.length,
    totalSentences,
    addedAt: 1700000000000 + index,
  };
}

export function mergeSampleBooks(existing: LibraryBook[]): LibraryBook[] {
  const byId = new Map(existing.map((b) => [b.id, b]));
  for (let i = 0; i < SAMPLE_DOCUMENTS.length; i++) {
    const sample = sampleSpecToLibraryBook(SAMPLE_DOCUMENTS[i], i);
    if (!byId.has(sample.id)) {
      byId.set(sample.id, sample);
    }
  }
  return Array.from(byId.values());
}

export function loadSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      darkMode: Boolean(parsed.darkMode),
      defaultVoiceURI:
        typeof parsed.defaultVoiceURI === 'string' && parsed.defaultVoiceURI.trim()
          ? parsed.defaultVoiceURI
          : DEFAULT_SETTINGS.defaultVoiceURI,
      textSizePx:
        typeof parsed.textSizePx === 'number' && parsed.textSizePx >= 13 && parsed.textSizePx <= 28
          ? parsed.textSizePx
          : DEFAULT_SETTINGS.textSizePx,
      defaultZoom:
        typeof parsed.defaultZoom === 'number' && parsed.defaultZoom >= 0.6 && parsed.defaultZoom <= 2.0
          ? Number(parsed.defaultZoom.toFixed(2))
          : DEFAULT_SETTINGS.defaultZoom,
      highlightColor: HIGHLIGHT_COLORS.some((c) => c.id === parsed.highlightColor)
        ? (parsed.highlightColor as AppSettings['highlightColor'])
        : DEFAULT_SETTINGS.highlightColor,
      defaultRate:
        typeof parsed.defaultRate === 'number' && parsed.defaultRate >= 0.5 && parsed.defaultRate <= 2.5
          ? parsed.defaultRate
          : DEFAULT_SETTINGS.defaultRate,
      defaultAutoScroll:
        typeof parsed.defaultAutoScroll === 'boolean'
          ? parsed.defaultAutoScroll
          : DEFAULT_SETTINGS.defaultAutoScroll,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors
  }
}

export function loadWatchedFolders(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FOLDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((f): f is string => typeof f === 'string' && f.trim().length > 0);
  } catch {
    return [];
  }
}

export function saveWatchedFolders(folders: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    const unique = Array.from(new Set(folders.map((f) => f.trim()).filter(Boolean)));
    window.localStorage.setItem(FOLDERS_STORAGE_KEY, JSON.stringify(unique));
  } catch {
    // Ignore storage errors
  }
}

export function loadLibraryBooks(): LibraryBook[] {
  if (typeof window === 'undefined') return mergeSampleBooks([]);
  try {
    const raw = window.localStorage.getItem(BOOKS_STORAGE_KEY);
    if (!raw) return mergeSampleBooks([]);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return mergeSampleBooks([]);
    const valid = parsed
      .filter(
        (b): b is LibraryBook =>
          b &&
          typeof b === 'object' &&
          typeof b.id === 'string' &&
          typeof b.title === 'string' &&
          typeof b.fileName === 'string' &&
          typeof b.format === 'string'
      )
      .map((book) => {
        if (book.source === 'sample') return book;
        // Backfill parsed metadata from filename for books imported before the naming parser existed.
        const needsBackfill =
          book.title.includes('_') ||
          book.title.includes(' - ') ||
          /\([^()]+\)\s*$/.test(book.title) ||
          (!book.authors && !book.publisher && !book.year);
        if (!needsBackfill) return book;
        const parsedName = parseBookFilename(book.fileName);
        return {
          ...book,
          title: parsedName.title,
          authors:
            book.authors && book.authors.length > 0
              ? book.authors
              : parsedName.authors.length > 0
                ? parsedName.authors
                : undefined,
          author: book.author || parsedName.author,
          publisher: book.publisher || parsedName.publisher,
          year: book.year || parsedName.year,
        };
      });
    return mergeSampleBooks(valid);
  } catch {
    return mergeSampleBooks([]);
  }
}

export function compactBooksForPersistence(books: LibraryBook[]): LibraryBook[] {
  let needsCompact = false;
  for (let i = 0; i < books.length; i++) {
    const c = books[i].coverUrl;
    if (c && c.startsWith('data:') && c.length > 4000) {
      needsCompact = true;
      break;
    }
  }
  if (!needsCompact) return books;
  return books.map((book) =>
    book.coverUrl && book.coverUrl.startsWith('data:') && book.coverUrl.length > 4000
      ? { ...book, coverUrl: undefined, hasStoredCover: true }
      : book
  );
}

export function validateCachedLibraryBooks(raw: unknown): LibraryBook[] {
  if (!Array.isArray(raw)) return mergeSampleBooks([]);
  const valid = raw.filter(
    (b): b is LibraryBook =>
      Boolean(b) &&
      typeof b === 'object' &&
      typeof (b as LibraryBook).id === 'string' &&
      typeof (b as LibraryBook).title === 'string' &&
      typeof (b as LibraryBook).fileName === 'string' &&
      typeof (b as LibraryBook).format === 'string'
  );
  return mergeSampleBooks(valid);
}

export function saveLibraryBooks(books: LibraryBook[]): void {
  if (typeof window === 'undefined') return;
  try {
    // Never persist huge base64 data URLs inside localStorage; those belong on disk / IndexedDB.
    const payload = compactBooksForPersistence(books);
    window.localStorage.setItem(BOOKS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

export function loadRecentBookIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string').slice(0, MAX_RECENT_BOOKS);
  } catch {
    return [];
  }
}

export function saveRecentBookIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      RECENT_STORAGE_KEY,
      JSON.stringify(ids.slice(0, MAX_RECENT_BOOKS))
    );
  } catch {
    // Ignore storage errors
  }
}

export function normalizeScannedFormat(raw: string): DocumentFormat | null {
  const lower = raw.toLowerCase().replace(/^\./, '');
  if (lower === 'pdf') return 'pdf';
  if (lower === 'epub') return 'epub';
  if (lower === 'mobi') return 'mobi';
  if (lower === 'azw') return 'azw';
  if (lower === 'azw3') return 'azw3';
  if (lower === 'djvu' || lower === 'djv') return 'djvu';
  return null;
}

// ---------------------------------------------------------------------------
// IndexedDB storage for custom cover images, uploaded file blobs & directory handles
// ---------------------------------------------------------------------------

const IDB_NAME = 'leaf-library-db';
const IDB_VERSION = 1;
const STORE_COVERS = 'covers';
const STORE_FILES = 'files';
const STORE_HANDLES = 'dirHandles';

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

function openLeafDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_COVERS)) {
          db.createObjectStore(STORE_COVERS);
        }
        if (!db.objectStoreNames.contains(STORE_FILES)) {
          db.createObjectStore(STORE_FILES);
        }
        if (!db.objectStoreNames.contains(STORE_HANDLES)) {
          db.createObjectStore(STORE_HANDLES);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          cachedDbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });
  return cachedDbPromise;
}

async function idbPut<T>(storeName: string, key: string, value: T): Promise<void> {
  const db = await openLeafDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openLeafDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openLeafDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbGetAllEntries<T>(
  storeName: string
): Promise<Array<{ key: string; value: T }>> {
  const db = await openLeafDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const entries: Array<{ key: string; value: T }> = [];
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) {
          resolve(entries);
          return;
        }
        entries.push({ key: String(cursor.key), value: cursor.value as T });
        cursor.continue();
      };
      cursorReq.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

const MAX_COVER_MEMORY_ENTRIES = 320;
const coverMemoryCache = new Map<string, string>();
const coverInFlight = new Map<string, Promise<string | null>>();

export function getCachedCoverSync(bookId: string): string | undefined {
  const hit = coverMemoryCache.get(bookId);
  if (!hit) return undefined;
  coverMemoryCache.delete(bookId);
  coverMemoryCache.set(bookId, hit);
  return hit;
}

export function setCoverInCache(bookId: string, dataUrl: string): void {
  if (coverMemoryCache.has(bookId)) {
    coverMemoryCache.delete(bookId);
  }
  coverMemoryCache.set(bookId, dataUrl);
  if (coverMemoryCache.size > MAX_COVER_MEMORY_ENTRIES) {
    const oldest = coverMemoryCache.keys().next().value;
    if (oldest) coverMemoryCache.delete(oldest);
  }
}

export function evictCoverFromCache(bookId: string): void {
  coverMemoryCache.delete(bookId);
}

export async function loadStoredCoverCached(bookId: string): Promise<string | null> {
  const cached = getCachedCoverSync(bookId);
  if (cached) return cached;
  const existing = coverInFlight.get(bookId);
  if (existing) return existing;
  const promise = (async () => {
    if (isTauriApp()) {
      const diskCover = await loadNativeCoverCache(bookId);
      if (diskCover) {
        setCoverInCache(bookId, diskCover);
        return diskCover;
      }
    }
    const idbCover = await idbGet<string>(STORE_COVERS, bookId);
    if (idbCover) {
      setCoverInCache(bookId, idbCover);
      // Warm disk cache lazily when migrating from older IndexedDB-only desktop builds
      if (isTauriApp()) {
        void saveNativeCoverCache(bookId, idbCover);
      }
    }
    return idbCover;
  })().finally(() => {
    coverInFlight.delete(bookId);
  });
  coverInFlight.set(bookId, promise);
  return promise;
}

export const saveStoredCover = (bookId: string, dataUrl: string) => {
  setCoverInCache(bookId, dataUrl);
  if (isTauriApp()) {
    return saveNativeCoverCache(bookId, dataUrl);
  }
  return idbPut(STORE_COVERS, bookId, dataUrl);
};

export const getStoredCover = (bookId: string) =>
  isTauriApp() ? loadNativeCoverCache(bookId) : idbGet<string>(STORE_COVERS, bookId);

export const deleteStoredCover = (bookId: string) => {
  evictCoverFromCache(bookId);
  if (isTauriApp()) {
    void deleteNativeCoverCache(bookId);
  }
  return idbDelete(STORE_COVERS, bookId);
};

export const loadAllStoredCovers = () =>
  idbGetAllEntries<string>(STORE_COVERS);

export async function getStoredCoverKeySet(): Promise<Set<string>> {
  const db = await openLeafDb();
  if (!db) return new Set();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_COVERS, 'readonly');
      const req = tx.objectStore(STORE_COVERS).getAllKeys();
      req.onsuccess = () => {
        resolve(new Set((req.result as IDBValidKey[]).map(String)));
      };
      req.onerror = () => resolve(new Set());
    } catch {
      resolve(new Set());
    }
  });
}

export const saveStoredFile = (bookId: string, file: Blob) =>
  idbPut(STORE_FILES, bookId, file);

export const getStoredFile = (bookId: string) =>
  idbGet<Blob>(STORE_FILES, bookId);

export const saveStoredDirHandle = (
  name: string,
  handle: FileSystemDirectoryHandle
) => idbPut(STORE_HANDLES, name, handle);

export const loadAllStoredDirHandles = () =>
  idbGetAllEntries<FileSystemDirectoryHandle>(STORE_HANDLES);

export const deleteStoredDirHandle = (name: string) =>
  idbDelete(STORE_HANDLES, name);

/** Resizes an uploaded image file to a compact cover JPEG data URL (~max 480x720). */
export function resizeImageFileToDataUrl(file: File, maxWidth = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
