import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type DjVuDocument from 'djvujs-dist/library/src/DjVuDocument.js';
import { AudioDock } from './components/AudioDock';
import { BookDetailModal } from './components/BookDetailModal';
import { DjVuPageCanvas } from './components/DjVuPageCanvas';
import { LibraryView } from './components/LibraryView';
import { PdfPageCanvas } from './components/PdfPageCanvas';
import { ReaderSidebar } from './components/ReaderSidebar';
import { RecentView } from './components/RecentView';
import { SettingsView } from './components/SettingsView';
import { TopBar } from './components/TopBar';
import { TranscriptView } from './components/TranscriptView';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import { useSpeechReader } from './hooks/useSpeechReader';
import type {
  AppSettings,
  AppTab,
  LibraryBook,
  LibraryCategory,
} from './types/library';
import type {
  LoadedPdfDocument,
  ReaderViewMode,
  SearchMatch,
  SentenceSegment,
} from './types/pdf';
import {
  extractEmbeddedCoverDataUrl,
  shouldAutoExtractCover,
  yieldForBackgroundWork,
} from './utils/coverExtractor';
import { loadAnyDocumentFile } from './utils/documentLoader';
import {
  formatDisplayLabel,
  isFixedLayoutFormat,
  SUPPORTED_FILE_ACCEPT,
} from './utils/ebookHtml';
import { parseBookFilename } from './utils/filenameParser';
import {
  buildBookIdFromFile,
  buildBookIdFromPath,
  compactBooksForPersistence,
  countBooksByCategory,
  deleteStoredCover,
  deleteStoredDirHandle,
  filterLibraryBooks,
  getHighlightPreset,
  getStoredCoverKeySet,
  getStoredFile,
  loadAllStoredDirHandles,
  loadLibraryBooks,
  loadRecentBookIds,
  loadSettings,
  loadWatchedFolders,
  normalizeScannedFormat,
  normalizeSentenceAnchor,
  resolveResumeSentence,
  saveLibraryBooks,
  saveRecentBookIds,
  saveSettings,
  saveStoredCover,
  saveStoredDirHandle,
  saveStoredFile,
  saveWatchedFolders,
  upsertRecentBookId,
  validateCachedLibraryBooks,
} from './utils/libraryStore';
import { isTauriApp } from './utils/runtime';
import { buildSamplePdfBytes, SAMPLE_DOCUMENTS } from './utils/samplePdf';
import {
  loadNativeLibraryCache,
  pickNativeLibraryFolder,
  readNativeLibraryFile,
  saveNativeLibraryCache,
  scanNativeLibraryFolders,
} from './utils/tauriBridge';

const SUPPORTED_EXT_RE = /\.(pdf|epub|mobi|azw3?|djvu?)$/i;

function bytesToFile(bytes: Uint8Array, fileName: string, type?: string): File {
  // Avoid duplicating multi-megabyte buffers when backed by a standard ArrayBuffer.
  const part: BlobPart =
    bytes.buffer instanceof ArrayBuffer
      ? (bytes as Uint8Array<ArrayBuffer>)
      : bytes.slice();
  return new File([part], fileName, type ? { type } : undefined);
}

async function collectFilesFromDirHandle(
  handle: FileSystemDirectoryHandle,
  folderName: string,
  depth = 0
): Promise<Array<{ file: File; folderName: string }>> {
  if (depth > 5) return [];
  const results: Array<{ file: File; folderName: string }> = [];
  const entries = (
    handle as unknown as {
      values: () => AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle>;
    }
  ).values();

  for await (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (entry.kind === 'directory') {
      const sub = await collectFilesFromDirHandle(
        entry as FileSystemDirectoryHandle,
        folderName,
        depth + 1
      );
      results.push(...sub);
    } else if (entry.kind === 'file' && SUPPORTED_EXT_RE.test(entry.name)) {
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        results.push({ file, folderName });
      } catch {
        // Skip unreadable entry
      }
    }
  }
  return results;
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTab, setActiveTab] = useState<AppTab>('library');
  const [selectedCategory, setSelectedCategory] = useState<LibraryCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [watchedFolders, setWatchedFolders] = useState<string[]>(() =>
    loadWatchedFolders()
  );
  const [books, setBooks] = useState<LibraryBook[]>(() => loadLibraryBooks());
  const [recentIds, setRecentIds] = useState<string[]>(() => loadRecentBookIds());
  const [selectedDetailBookId, setSelectedDetailBookId] = useState<string | null>(null);
  const [isScanningFolders, setIsScanningFolders] = useState<boolean>(false);

  // Active reader state
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<LoadedPdfDocument | null>(null);
  const [pdfProxy, setPdfProxy] = useState<PDFDocumentProxy | null>(null);
  const [djvuDoc, setDjvuDoc] = useState<DjVuDocument | null>(null);
  const [currentPageNumber, setCurrentPageNumber] = useState<number>(1);
  const [initialSentenceIndex, setInitialSentenceIndex] = useState<number>(0);
  const [resumeScrollNonce, setResumeScrollNonce] = useState<number>(0);
  const [viewMode, setViewMode] = useState<ReaderViewMode>('pdf');
  const [scale, setScale] = useState<number>(() => {
    const initial = loadSettings().defaultZoom;
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return Number(
        Math.max(0.5, Math.min(1.0, (window.innerWidth - 32) / 612)).toFixed(2)
      );
    }
    return initial;
  });
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [autoScroll, setAutoScroll] = useState<boolean>(
    () => loadSettings().defaultAutoScroll
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [coversHydrated, setCoversHydrated] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const proxyRef = useRef<PDFDocumentProxy | null>(null);
  const activeBookIdRef = useRef<string | null>(null);
  activeBookIdRef.current = activeBookId;
  const booksRef = useRef<LibraryBook[]>(books);
  booksRef.current = books;
  const watchedFoldersRef = useRef<string[]>(watchedFolders);
  watchedFoldersRef.current = watchedFolders;
  const activeTabRef = useRef<AppTab>(activeTab);
  activeTabRef.current = activeTab;
  const isReadingRef = useRef<boolean>(false);
  isReadingRef.current = Boolean(pdfDoc);
  const attemptedCoverIdsRef = useRef<Set<string>>(new Set());
  const isExtractingCoversRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const diskCacheHydratedRef = useRef<boolean>(!isTauriApp());
  const recentIdsRef = useRef<string[]>(recentIds);
  recentIdsRef.current = recentIds;

  // Apply Dark Mode class & highlight / text-size CSS variables
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', settings.darkMode);
    const preset = getHighlightPreset(settings.highlightColor);
    root.style.setProperty('--leaf-highlight-playing-bg', preset.playingBg);
    root.style.setProperty('--leaf-highlight-playing-ring', preset.playingRing);
    root.style.setProperty('--leaf-highlight-active-bg', preset.activeBg);
    root.style.setProperty('--leaf-highlight-active-ring', preset.activeRing);
    root.style.setProperty('--leaf-highlight-word-bg', preset.wordBg);
    root.style.setProperty('--leaf-overlay-playing-bg', preset.overlayPlayingBg);
    root.style.setProperty('--leaf-overlay-playing-ring', preset.overlayPlayingRing);
    root.style.setProperty('--leaf-reader-font-size', `${settings.textSizePx}px`);
    if (!settings.darkMode) {
      root.style.setProperty('--leaf-highlight-playing-text', preset.playingText);
      root.style.setProperty('--leaf-highlight-active-text', preset.activeText);
      root.style.setProperty('--leaf-highlight-word-text', preset.wordText);
    } else {
      root.style.removeProperty('--leaf-highlight-playing-text');
      root.style.removeProperty('--leaf-highlight-active-text');
      root.style.removeProperty('--leaf-highlight-word-text');
    }
    saveSettings(settings);
  }, [settings]);

  // Persist watched folders, library books, and recent IDs
  useEffect(() => {
    saveWatchedFolders(watchedFolders);
  }, [watchedFolders]);

  // Debounce library persistence so spoken sentence progress and cover batches never block the UI thread.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveLibraryBooks(books);
      if (isTauriApp() && diskCacheHydratedRef.current) {
        void saveNativeLibraryCache({
          books: compactBooksForPersistence(books),
          watchedFolders: watchedFoldersRef.current,
          recentIds: recentIdsRef.current,
          savedAt: Date.now(),
        });
      }
    }, 1200);
    return () => {
      window.clearTimeout(timer);
    };
  }, [books]);

  useEffect(() => {
    const flush = () => {
      saveLibraryBooks(booksRef.current);
      if (isTauriApp() && diskCacheHydratedRef.current) {
        void saveNativeLibraryCache({
          books: compactBooksForPersistence(booksRef.current),
          watchedFolders: watchedFoldersRef.current,
          recentIds: recentIdsRef.current,
          savedAt: Date.now(),
        });
      }
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  useEffect(() => {
    saveRecentBookIds(recentIds);
  }, [recentIds]);

  // On desktop launch, hydrate instantly from <data_dir>/cache/library_index.json (bypasses localStorage caps).
  // Then verify stored cover keys without loading megabytes of base64 images into React state.
  useEffect(() => {
    isMountedRef.current = true;
    let cancelled = false;

    const hydrate = async () => {
      if (isTauriApp()) {
        const disk = await loadNativeLibraryCache();
        if (!cancelled && disk) {
          if (Array.isArray(disk.books) && disk.books.length > 0) {
            const loadedBooks = validateCachedLibraryBooks(disk.books);
            setBooks(loadedBooks);
            booksRef.current = loadedBooks;
          }
          if (Array.isArray(disk.watchedFolders) && disk.watchedFolders.length > 0) {
            setWatchedFolders(disk.watchedFolders);
            watchedFoldersRef.current = disk.watchedFolders;
          }
          if (Array.isArray(disk.recentIds)) {
            setRecentIds(disk.recentIds);
            recentIdsRef.current = disk.recentIds;
          }
        }
        diskCacheHydratedRef.current = true;
        if (!cancelled) setCoversHydrated(true);
        return;
      }

      const storedKeys = await getStoredCoverKeySet();
      if (cancelled) return;
      setBooks((prev) => {
        let changed = false;
        const next = prev.map((book) => {
          const exists = storedKeys.has(book.id);
          if (exists && !book.hasStoredCover) {
            changed = true;
            return { ...book, hasStoredCover: true };
          }
          if (!exists && book.hasStoredCover && !book.coverUrl) {
            changed = true;
            return { ...book, hasStoredCover: false };
          }
          return book;
        });
        return changed ? next : prev;
      });
      if (!cancelled) setCoversHydrated(true);
    };

    void hydrate();
    return () => {
      cancelled = true;
      isMountedRef.current = false;
    };
  }, []);

  // Calm, batched background extraction of embedded default covers.
  // Pauses immediately while reading or away from the Library tab so UI stays silky smooth.
  const isReading = Boolean(pdfDoc);
  useEffect(() => {
    if (!coversHydrated || isReading || activeTab !== 'library' || isExtractingCoversRef.current) {
      return;
    }

    const pickNextCandidate = (): LibraryBook | undefined => {
      let mobiCandidate: LibraryBook | undefined;
      let pdfCandidate: LibraryBook | undefined;
      for (const b of booksRef.current) {
        if (
          (b.source !== 'folder' && b.source !== 'upload') ||
          b.coverUrl ||
          b.hasStoredCover ||
          !shouldAutoExtractCover(b.format, b.fileSizeBytes) ||
          attemptedCoverIdsRef.current.has(b.id)
        ) {
          continue;
        }
        // Prioritize fast EPUB ZIP cover peeks before heavier Kindle/PDF parsing.
        if (b.format === 'epub') return b;
        if (b.format === 'pdf') {
          if (!pdfCandidate) pdfCandidate = b;
        } else if (!mobiCandidate) {
          mobiCandidate = b;
        }
      }
      return mobiCandidate ?? pdfCandidate;
    };

    if (!pickNextCandidate()) return;

    isExtractingCoversRef.current = true;
    const pendingCoverIds = new Set<string>();
    const flushUpdates = () => {
      if (pendingCoverIds.size === 0 || !isMountedRef.current) return;
      const batch = new Set(pendingCoverIds);
      pendingCoverIds.clear();
      setBooks((prev) => {
        let changed = false;
        const next = prev.map((b) => {
          if (batch.has(b.id) && !b.hasStoredCover) {
            changed = true;
            return { ...b, hasStoredCover: true };
          }
          return b;
        });
        return changed ? next : prev;
      });
    };

    void (async () => {
      try {
        while (
          isMountedRef.current &&
          !isReadingRef.current &&
          activeTabRef.current === 'library'
        ) {
          const next = pickNextCandidate();
          if (!next) break;
          attemptedCoverIdsRef.current.add(next.id);

          try {
            let file: File | null = null;
            if (next.filePath && isTauriApp()) {
              const bytes = await readNativeLibraryFile(
                next.filePath,
                watchedFoldersRef.current
              );
              file = bytesToFile(bytes, next.fileName);
            } else {
              const blob = await getStoredFile(next.id);
              if (blob) {
                file = new File([blob], next.fileName, { type: blob.type });
              }
            }
            if (!file || !isMountedRef.current || isReadingRef.current) continue;

            const coverDataUrl = await extractEmbeddedCoverDataUrl(
              file,
              next.format
            );
            if (!coverDataUrl || !isMountedRef.current) continue;

            await saveStoredCover(next.id, coverDataUrl);
            pendingCoverIds.add(next.id);
            if (pendingCoverIds.size >= 6) {
              flushUpdates();
            }
          } catch {
            // Skip unreadable or coverless books silently
          }

          await yieldForBackgroundWork(150);
        }
        flushUpdates();
      } finally {
        isExtractingCoversRef.current = false;
      }
    })();
  }, [activeTab, books, coversHydrated, isReading, watchedFolders]);

  const allSentences = useMemo<SentenceSegment[]>(() => {
    if (!pdfDoc) return [];
    return pdfDoc.pages.flatMap((page) => page.sentences);
  }, [pdfDoc]);

  const supportsPageView = isFixedLayoutFormat(pdfDoc?.format);
  const unitLabel = supportsPageView ? 'Page' : 'Chapter';
  const formatLabel = pdfDoc ? formatDisplayLabel(pdfDoc.format) : undefined;

  const updateBookProgress = useCallback(
    (
      bookId: string,
      pageNumber: number,
      sentenceIndex: number,
      lastSentenceText?: string,
      totalSentences?: number,
      totalPages?: number
    ) => {
      setBooks((prev) => {
        const next = prev.map((b) =>
          b.id === bookId
            ? {
                ...b,
                hasStartedReading: true,
                lastOpenedAt: Date.now(),
                lastPageNumber: pageNumber,
                lastSentenceIndex: sentenceIndex,
                lastSentenceText:
                  lastSentenceText !== undefined
                    ? normalizeSentenceAnchor(lastSentenceText)
                    : b.lastSentenceText,
                totalSentences: totalSentences ?? b.totalSentences,
                totalPages: totalPages ?? b.totalPages,
              }
            : b
        );
        booksRef.current = next;
        return next;
      });
    },
    []
  );

  const flushLibraryNow = useCallback(() => {
    saveLibraryBooks(booksRef.current);
    if (isTauriApp() && diskCacheHydratedRef.current) {
      void saveNativeLibraryCache({
        books: compactBooksForPersistence(booksRef.current),
        watchedFolders: watchedFoldersRef.current,
        recentIds: recentIdsRef.current,
        savedAt: Date.now(),
      });
    }
  }, []);

  const handleSentenceChange = useCallback(
    (sentence: SentenceSegment) => {
      setCurrentPageNumber(sentence.pageNumber);
      const bookId = activeBookIdRef.current;
      if (bookId) {
        updateBookProgress(
          bookId,
          sentence.pageNumber,
          sentence.globalIndex,
          sentence.text
        );
      }
    },
    [updateBookProgress]
  );

  const speech = useSpeechReader({
    sentences: allSentences,
    initialSentenceIndex,
    defaultVoiceURI: settings.defaultVoiceURI,
    defaultRate: settings.defaultRate,
    onSentenceChange: handleSentenceChange,
    onPause: flushLibraryNow,
  });

  const activeSentence = allSentences[speech.activeIndex] ?? null;
  const activePage =
    pdfDoc?.pages.find((p) => p.pageNumber === currentPageNumber) ??
    pdfDoc?.pages[0] ??
    null;

  const handleUpdateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => ({ ...prev, ...patch }));
      if (patch.defaultZoom !== undefined) setScale(patch.defaultZoom);
      if (patch.defaultRate !== undefined) speech.setRate(patch.defaultRate);
      if (patch.defaultVoiceURI !== undefined) speech.setVoice(patch.defaultVoiceURI);
      if (patch.defaultAutoScroll !== undefined) setAutoScroll(patch.defaultAutoScroll);
    },
    [speech]
  );

  const closeCurrentProxy = useCallback(() => {
    if (proxyRef.current) {
      try {
        void proxyRef.current.cleanup();
      } catch {
        // Ignore cleanup errors
      }
      proxyRef.current = null;
    }
  }, []);

  const recordRecent = useCallback((bookId: string) => {
    setRecentIds((prev) => upsertRecentBookId(prev, bookId));
  }, []);

  // Merge scanned native folder files into library
  const mergeNativeScannedEntries = useCallback(
    (
      entries: Array<{
        path: string;
        fileName: string;
        extension: string;
        sizeBytes: number;
        folderRoot: string;
      }>
    ) => {
      setBooks((prev) => {
        const byId = new Map(prev.map((b) => [b.id, b]));
        for (const entry of entries) {
          const format = normalizeScannedFormat(entry.extension);
          if (!format) continue;
          const id = buildBookIdFromPath(entry.path);
          if (byId.has(id)) continue;
          const parsed = parseBookFilename(entry.fileName);
          byId.set(id, {
            id,
            title: parsed.title,
            author: parsed.author,
            authors: parsed.authors.length > 0 ? parsed.authors : undefined,
            publisher: parsed.publisher,
            year: parsed.year,
            fileName: entry.fileName,
            format,
            fileSizeBytes: entry.sizeBytes,
            source: 'folder',
            filePath: entry.path,
            folderName: entry.folderRoot,
            favourite: false,
            markedAsRead: false,
            hasStartedReading: false,
            addedAt: Date.now(),
          });
        }
        return Array.from(byId.values());
      });
    },
    []
  );

  // Import browser File objects into library + IndexedDB in responsive batches
  const importBrowserFiles = useCallback(
    async (items: Array<{ file: File; folderName?: string }>) => {
      const existingIds = new Set(booksRef.current.map((b) => b.id));
      let pendingBatch: LibraryBook[] = [];
      let flushThreshold = 24;

      const flushBatch = () => {
        if (pendingBatch.length === 0) return;
        const chunk = pendingBatch;
        pendingBatch = [];
        flushThreshold = 40;
        setBooks((prev) => {
          const byId = new Map(prev.map((b) => [b.id, b]));
          let added = false;
          for (const book of chunk) {
            if (!byId.has(book.id)) {
              byId.set(book.id, book);
              added = true;
            }
          }
          if (!added) return prev;
          const next = Array.from(byId.values());
          booksRef.current = next;
          return next;
        });
      };

      for (const { file, folderName } of items) {
        const extMatch = file.name.match(/\.(pdf|epub|mobi|azw3?|djvu?)$/i);
        const format = extMatch ? normalizeScannedFormat(extMatch[1]) : null;
        if (!format) continue;
        const id = buildBookIdFromFile(file.name, file.size);
        if (existingIds.has(id)) continue;
        existingIds.add(id);

        await saveStoredFile(id, file);
        const parsed = parseBookFilename(file.name);
        pendingBatch.push({
          id,
          title: parsed.title,
          author: parsed.author,
          authors: parsed.authors.length > 0 ? parsed.authors : undefined,
          publisher: parsed.publisher,
          year: parsed.year,
          fileName: file.name,
          format,
          fileSizeBytes: file.size,
          source: folderName ? 'folder' : 'upload',
          folderName,
          favourite: false,
          markedAsRead: false,
          hasStartedReading: false,
          addedAt: Date.now(),
        });

        if (pendingBatch.length >= flushThreshold) {
          flushBatch();
          await yieldForBackgroundWork(0);
        }
      }
      flushBatch();
    },
    []
  );

  const scanAllFolders = useCallback(
    async (folderList: string[]) => {
      setIsScanningFolders(true);
      try {
        if (isTauriApp()) {
          if (folderList.length === 0) return;
          const entries = await scanNativeLibraryFolders(folderList);
          mergeNativeScannedEntries(entries);
        } else {
          const handles = await loadAllStoredDirHandles();
          const collected: Array<{ file: File; folderName: string }> = [];
          for (const { key, value } of handles) {
            if (!folderList.includes(key)) continue;
            try {
              const perm = await (
                value as unknown as {
                  queryPermission?: (opts: { mode: string }) => Promise<string>;
                }
              ).queryPermission?.({ mode: 'read' });
              if (perm && perm !== 'granted') continue;
              const files = await collectFilesFromDirHandle(value, key);
              collected.push(...files);
            } catch {
              // Skip revoked folder handles
            }
          }
          if (collected.length > 0) {
            await importBrowserFiles(collected);
          }
        }
      } catch {
        setErrorMessage('Could not scan one or more library folders.');
      } finally {
        setIsScanningFolders(false);
      }
    },
    [importBrowserFiles, mergeNativeScannedEntries]
  );

  // Scan remembered library folders on initial launch
  useEffect(() => {
    if (watchedFolders.length > 0) {
      void scanAllFolders(watchedFolders);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAddFolder = useCallback(async () => {
    setErrorMessage(null);
    if (isTauriApp()) {
      try {
        const picked = await pickNativeLibraryFolder();
        if (!picked) return;
        const nextFolders = watchedFolders.includes(picked)
          ? watchedFolders
          : [...watchedFolders, picked];
        setWatchedFolders(nextFolders);
        await scanAllFolders(nextFolders);
      } catch {
        setErrorMessage('Could not open the folder picker.');
      }
      return;
    }

    // Browser File System Access API when available (Chrome / Edge)
    const dirPicker = (
      window as unknown as {
        showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    if (typeof dirPicker === 'function') {
      try {
        const handle = await dirPicker();
        await saveStoredDirHandle(handle.name, handle);
        const nextFolders = watchedFolders.includes(handle.name)
          ? watchedFolders
          : [...watchedFolders, handle.name];
        setWatchedFolders(nextFolders);
        setIsScanningFolders(true);
        const files = await collectFilesFromDirHandle(handle, handle.name);
        await importBrowserFiles(files);
        setIsScanningFolders(false);
        return;
      } catch (err) {
        // User cancelled
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Otherwise fall through to <input webkitdirectory>
      }
    }

    folderInputRef.current?.click();
  }, [importBrowserFiles, scanAllFolders, watchedFolders]);

  const handleRemoveFolder = useCallback(
    (folder: string) => {
      setWatchedFolders((prev) => prev.filter((f) => f !== folder));
      if (!isTauriApp()) {
        void deleteStoredDirHandle(folder);
      }
      setBooks((prev) =>
        prev.filter((b) => !(b.source === 'folder' && b.folderName === folder))
      );
    },
    []
  );

  const openDocumentFile = useCallback(
    async (
      file: File,
      existingBookId: string | null,
      startMode: 'resume' | 'restart'
    ) => {
      setIsLoading(true);
      setErrorMessage(null);
      speech.stop();

      try {
        closeCurrentProxy();
        setPdfProxy(null);
        setDjvuDoc(null);

        const bookId = existingBookId ?? buildBookIdFromFile(file.name, file.size);
        const existingBook = booksRef.current.find((b) => b.id === bookId);
        const loaded = await loadAnyDocumentFile(file, {
          skipCover: Boolean(existingBook?.coverUrl || existingBook?.hasStoredCover),
        });
        if (loaded.pdfProxy) {
          proxyRef.current = loaded.pdfProxy;
          setPdfProxy(loaded.pdfProxy);
        }
        if (loaded.djvuDoc) {
          setDjvuDoc(loaded.djvuDoc);
        }

        if (!existingBookId) {
          await saveStoredFile(bookId, file);
        }

        if (loaded.coverDataUrl && !existingBook?.coverUrl && !existingBook?.hasStoredCover) {
          await saveStoredCover(bookId, loaded.coverDataUrl);
        }

        const flatSentences = loaded.document.pages.flatMap((p) => p.sentences);
        const resolved =
          startMode === 'resume' && existingBook?.hasStartedReading
            ? resolveResumeSentence(
                flatSentences,
                existingBook.lastSentenceIndex,
                existingBook.lastSentenceText
              )
            : {
                sentenceIndex: 0,
                pageNumber: flatSentences[0]?.pageNumber ?? 1,
              };

        const targetSentenceIdx = resolved.sentenceIndex;
        const targetPage = resolved.pageNumber;
        const targetSentenceText = normalizeSentenceAnchor(
          flatSentences[targetSentenceIdx]?.text
        );

        setInitialSentenceIndex(targetSentenceIdx);
        setPdfDoc(loaded.document);
        setActiveBookId(bookId);
        setCurrentPageNumber(targetPage);
        setViewMode(isFixedLayoutFormat(loaded.format) ? 'pdf' : 'transcript');
        if (startMode === 'resume' && targetSentenceIdx > 0) {
          setResumeScrollNonce((n) => n + 1);
        }
        recordRecent(bookId);

        const parsedFile = parseBookFilename(file.name);
        setBooks((prev) => {
          const idx = prev.findIndex((b) => b.id === bookId);
          const now = Date.now();
          const next =
            idx === -1
              ? [
                  ...prev,
                  {
                    id: bookId,
                    title: parsedFile.title || loaded.document.title,
                    author: parsedFile.author || loaded.author,
                    authors:
                      parsedFile.authors.length > 0 ? parsedFile.authors : undefined,
                    publisher: parsedFile.publisher,
                    year: parsedFile.year,
                    fileName: file.name,
                    format: loaded.format,
                    fileSizeBytes: file.size,
                    source: 'upload' as const,
                    coverUrl: loaded.coverDataUrl,
                    hasStoredCover: Boolean(loaded.coverDataUrl),
                    favourite: false,
                    markedAsRead: false,
                    hasStartedReading: true,
                    lastOpenedAt: now,
                    lastPageNumber: targetPage,
                    lastSentenceIndex: targetSentenceIdx,
                    lastSentenceText: targetSentenceText,
                    totalPages: loaded.document.numPages,
                    totalSentences: loaded.document.totalSentences,
                    addedAt: now,
                  },
                ]
              : prev.map((b) =>
                  b.id === bookId
                    ? {
                        ...b,
                        author: b.author || parsedFile.author || loaded.author,
                        authors:
                          b.authors && b.authors.length > 0
                            ? b.authors
                            : parsedFile.authors.length > 0
                              ? parsedFile.authors
                              : undefined,
                        publisher: b.publisher || parsedFile.publisher,
                        year: b.year || parsedFile.year,
                        coverUrl: b.coverUrl || loaded.coverDataUrl,
                        hasStoredCover:
                          b.hasStoredCover || Boolean(loaded.coverDataUrl),
                        hasStartedReading: true,
                        lastOpenedAt: now,
                        lastPageNumber: targetPage,
                        lastSentenceIndex: targetSentenceIdx,
                        lastSentenceText: targetSentenceText,
                        totalPages: loaded.document.numPages,
                        totalSentences: loaded.document.totalSentences,
                      }
                    : b
                );
          booksRef.current = next;
          saveLibraryBooks(next);
          return next;
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Could not open this document. Please check that it is a valid, DRM-free file.';
        setErrorMessage(message);
      } finally {
        setIsLoading(false);
      }
    },
    [closeCurrentProxy, recordRecent, speech]
  );

  const handleOpenBook = useCallback(
    async (book: LibraryBook, startMode: 'resume' | 'restart') => {
      setErrorMessage(null);

      // Built-in sample books
      if (book.source === 'sample' && book.sampleId) {
        const spec = SAMPLE_DOCUMENTS.find((s) => s.id === book.sampleId);
        if (!spec) return;
        const bytes = buildSamplePdfBytes(spec);
        const file = new File([bytes.slice()], spec.fileName, {
          type: 'application/pdf',
        });
        await openDocumentFile(file, book.id, startMode);
        return;
      }

      // Tauri watched folder books
      if (book.filePath && isTauriApp()) {
        try {
          setIsLoading(true);
          const bytes = await readNativeLibraryFile(book.filePath, watchedFolders);
          const file = bytesToFile(bytes, book.fileName);
          await openDocumentFile(file, book.id, startMode);
        } catch (err) {
          setIsLoading(false);
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Could not read that file from your folder.'
          );
        }
        return;
      }

      // Browser IndexedDB-stored files
      const blob = await getStoredFile(book.id);
      if (blob) {
        const file = new File([blob], book.fileName, { type: blob.type });
        await openDocumentFile(file, book.id, startMode);
        return;
      }

      setErrorMessage(
        'This file is no longer cached in the browser. Click Open File to select it again.'
      );
    },
    [openDocumentFile, watchedFolders]
  );

  const handleSelectFile = useCallback(
    async (file: File) => {
      await openDocumentFile(file, null, 'resume');
    },
    [openDocumentFile]
  );

  // Stable callbacks so React.memo(BookTile) avoids re-rendering unaffected tiles
  const handleOpenBookDetails = useCallback((book: LibraryBook) => {
    setSelectedDetailBookId(book.id);
  }, []);

  const handleResumeBook = useCallback(
    (book: LibraryBook) => {
      void handleOpenBook(book, 'resume');
    },
    [handleOpenBook]
  );

  const handleRestartBook = useCallback(
    (book: LibraryBook) => {
      void handleOpenBook(book, 'restart');
    },
    [handleOpenBook]
  );

  // Close active book and return to chosen top-level tab without overwriting Resume with a browsed page
  const handleSelectTab = useCallback(
    (tab: AppTab) => {
      flushLibraryNow();
      speech.stop();
      closeCurrentProxy();
      setActiveBookId(null);
      setPdfDoc(null);
      setPdfProxy(null);
      setDjvuDoc(null);
      setErrorMessage(null);
      setActiveTab(tab);
    },
    [closeCurrentProxy, flushLibraryNow, speech]
  );

  // Keyboard shortcuts while reading
  useEffect(() => {
    if (!pdfDoc) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        speech.togglePlayPause();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        speech.nextSentence();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        speech.prevSentence();
      } else if (e.key === 'PageDown') {
        e.preventDefault();
        setCurrentPageNumber((p) => Math.min(pdfDoc.numPages, p + 1));
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        setCurrentPageNumber((p) => Math.max(1, p - 1));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pdfDoc, speech]);

  // Keep mobile layout responsive
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setSidebarOpen(false);
        const fitScale = Number(
          Math.max(0.5, Math.min(1.0, (window.innerWidth - 32) / 612)).toFixed(2)
        );
        setScale(fitScale);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    return () => {
      closeCurrentProxy();
    };
  }, [closeCurrentProxy]);

  const handleReadPage = useCallback(
    (pageNumber: number) => {
      if (!pdfDoc) return;
      const page = pdfDoc.pages.find((p) => p.pageNumber === pageNumber);
      const firstSentence = page?.sentences[0];
      setCurrentPageNumber(pageNumber);
      if (firstSentence) {
        speech.playFrom(firstSentence.globalIndex);
      }
    },
    [pdfDoc, speech]
  );

  const handleSelectSearchMatch = useCallback(
    (match: SearchMatch) => {
      setCurrentPageNumber(match.pageNumber);
      speech.selectSentence(match.globalSentenceIndex);
    },
    [speech]
  );

  const handleToggleRead = useCallback((bookId: string) => {
    setBooks((prev) =>
      prev.map((b) =>
        b.id === bookId ? { ...b, markedAsRead: !b.markedAsRead } : b
      )
    );
  }, []);

  const handleToggleFavourite = useCallback((bookId: string) => {
    setBooks((prev) =>
      prev.map((b) => (b.id === bookId ? { ...b, favourite: !b.favourite } : b))
    );
  }, []);

  const handleUpdateCover = useCallback(
    (bookId: string, coverUrl: string | undefined, isCustomDataUrl: boolean) => {
      if (!coverUrl) {
        void deleteStoredCover(bookId);
      } else if (isCustomDataUrl) {
        void saveStoredCover(bookId, coverUrl);
      } else {
        void deleteStoredCover(bookId);
      }
      setBooks((prev) =>
        prev.map((b) =>
          b.id === bookId
            ? {
                ...b,
                coverUrl,
                hasStoredCover: Boolean(coverUrl && isCustomDataUrl),
              }
            : b
        )
      );
    },
    []
  );

  const handleUpdateMetadata = useCallback(
    (
      bookId: string,
      patch: {
        synopsis?: string;
        author?: string;
        publisher?: string;
        year?: string;
        coverUrl?: string;
        isCustomDataUrl?: boolean;
      }
    ) => {
      if (patch.coverUrl && !patch.isCustomDataUrl) {
        void deleteStoredCover(bookId);
      }
      setBooks((prev) =>
        prev.map((b) =>
          b.id === bookId
            ? {
                ...b,
                synopsis: patch.synopsis ?? b.synopsis,
                author: patch.author ?? b.author,
                publisher: patch.publisher ?? b.publisher,
                year: patch.year ?? b.year,
                coverUrl: patch.coverUrl ?? b.coverUrl,
                hasStoredCover: patch.coverUrl
                  ? Boolean(patch.isCustomDataUrl)
                  : b.hasStoredCover,
              }
            : b
        )
      );
    },
    []
  );

  const deferredSearchQuery = useDeferredValue(searchQuery);
  const filteredBooks = useMemo(
    () => filterLibraryBooks(books, selectedCategory, deferredSearchQuery),
    [books, selectedCategory, deferredSearchQuery]
  );

  const categoryCounts = useMemo(() => countBooksByCategory(books), [books]);

  const recentBooks = useMemo(() => {
    const byId = new Map(books.map((b) => [b.id, b]));
    return recentIds
      .map((id) => byId.get(id))
      .filter((b): b is LibraryBook => Boolean(b));
  }, [books, recentIds]);

  const selectedDetailBook = useMemo(
    () =>
      selectedDetailBookId
        ? books.find((b) => b.id === selectedDetailBookId) ?? null
        : null,
    [books, selectedDetailBookId]
  );

  const hasOpenBook = Boolean(pdfDoc && activePage);

  return (
    <div className="h-screen w-full flex flex-col bg-[#F7F7F8] dark:bg-[#0F1115] text-[#111827] dark:text-[#F3F4F6] overflow-hidden">
      {/* Hidden file picker for single ebook import */}
      <input
        ref={fileInputRef}
        type="file"
        accept={SUPPORTED_FILE_ACCEPT}
        className="hidden"
        aria-label="Open ebook file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleSelectFile(file);
          e.currentTarget.value = '';
        }}
      />

      {/* Hidden directory picker fallback for browser folder import */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="hidden"
        aria-label="Choose ebook folder"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) {
            const firstRel = (files[0] as File & { webkitRelativePath?: string })
              .webkitRelativePath;
            const folderName = firstRel?.split('/')[0] || 'Imported Folder';
            setWatchedFolders((prev) =>
              prev.includes(folderName) ? prev : [...prev, folderName]
            );
            void importBrowserFiles(files.map((file) => ({ file, folderName })));
          }
          e.currentTarget.value = '';
        }}
      />

      <TopBar
        activeTab={activeTab}
        hasOpenBook={hasOpenBook}
        onSelectTab={handleSelectTab}
        onTriggerUpload={() => fileInputRef.current?.click()}
      />

      {hasOpenBook && pdfDoc && activePage ? (
        <div className="flex-1 flex flex-col min-h-0">
          <WorkspaceToolbar
            title={pdfDoc.title}
            currentPage={currentPageNumber}
            numPages={pdfDoc.numPages}
            scale={scale}
            viewMode={viewMode}
            supportsPageView={supportsPageView}
            formatLabel={formatLabel}
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((open) => !open)}
            onPrevPage={() =>
              setCurrentPageNumber((p) => Math.max(1, p - 1))
            }
            onNextPage={() =>
              setCurrentPageNumber((p) => Math.min(pdfDoc.numPages, p + 1))
            }
            onZoomOut={() =>
              setScale((s) => Math.max(0.6, Number((s - 0.15).toFixed(2))))
            }
            onZoomIn={() =>
              setScale((s) => Math.min(2.0, Number((s + 0.15).toFixed(2))))
            }
            onResetZoom={() => setScale(1.0)}
            onChangeViewMode={setViewMode}
            onReadCurrentPage={() => handleReadPage(currentPageNumber)}
          />

          <div className="flex-1 flex min-h-0 relative">
            <ReaderSidebar
              document={pdfDoc}
              currentPageNumber={currentPageNumber}
              isOpen={sidebarOpen}
              onCloseMobile={() => {
                if (window.innerWidth < 768) {
                  setSidebarOpen(false);
                }
              }}
              onSelectPage={(pageNum) => setCurrentPageNumber(pageNum)}
              onSelectSearchMatch={handleSelectSearchMatch}
              searchInputRef={searchInputRef}
            />

            <main className="flex-1 flex flex-col min-w-0 min-h-0">
              {viewMode === 'pdf' && pdfProxy ? (
                <PdfPageCanvas
                  proxy={pdfProxy}
                  page={activePage}
                  scale={scale}
                  activeGlobalSentenceIndex={speech.activeIndex}
                  playbackStatus={speech.status}
                  autoScroll={autoScroll}
                  onSelectSentence={(idx) => speech.playFrom(idx)}
                />
              ) : viewMode === 'pdf' && djvuDoc ? (
                <DjVuPageCanvas
                  djvuDoc={djvuDoc}
                  page={activePage}
                  scale={scale}
                  activeGlobalSentenceIndex={speech.activeIndex}
                  playbackStatus={speech.status}
                  autoScroll={autoScroll}
                  onSelectSentence={(idx) => speech.playFrom(idx)}
                />
              ) : (
                <TranscriptView
                  pages={pdfDoc.pages}
                  currentPageNumber={currentPageNumber}
                  activeGlobalSentenceIndex={speech.activeIndex}
                  activeWordRange={speech.activeWordRange}
                  playbackStatus={speech.status}
                  autoScroll={autoScroll}
                  resumeScrollNonce={resumeScrollNonce}
                  unitLabel={unitLabel}
                  onSelectSentence={speech.playFrom}
                  onReadPage={handleReadPage}
                  onSelectPage={setCurrentPageNumber}
                />
              )}
            </main>
          </div>

          <AudioDock
            status={speech.status}
            isBuffering={speech.isBuffering}
            audioError={speech.audioError}
            onDismissError={speech.clearError}
            activeSentence={activeSentence}
            activeIndex={speech.activeIndex}
            totalSentences={allSentences.length}
            rate={speech.rate}
            voices={speech.voices}
            selectedVoiceURI={speech.selectedVoiceURI}
            orpheusAvailable={speech.orpheusStatus.available}
            autoScroll={autoScroll}
            onTogglePlayPause={speech.togglePlayPause}
            onStop={speech.stop}
            onPrevSentence={speech.prevSentence}
            onNextSentence={speech.nextSentence}
            onChangeRate={speech.setRate}
            onChangeVoice={speech.setVoice}
            onToggleAutoScroll={() => setAutoScroll((v) => !v)}
          />
        </div>
      ) : activeTab === 'recent' ? (
        <RecentView
          books={recentBooks}
          onOpenDetails={handleOpenBookDetails}
          onRead={handleResumeBook}
          onStartOver={handleRestartBook}
          onClearRecent={() => setRecentIds([])}
        />
      ) : activeTab === 'settings' ? (
        <SettingsView
          settings={settings}
          voices={speech.voices}
          orpheusAvailable={speech.orpheusStatus.available}
          watchedFolders={watchedFolders}
          isScanningFolders={isScanningFolders}
          onUpdateSettings={handleUpdateSettings}
          onAddFolder={() => void handleAddFolder()}
          onRemoveFolder={handleRemoveFolder}
          onRescanFolders={() => void scanAllFolders(watchedFolders)}
        />
      ) : (
        <LibraryView
          books={filteredBooks}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          counts={categoryCounts}
          watchedFolders={watchedFolders}
          isScanningFolders={isScanningFolders}
          isLoadingBook={isLoading}
          errorMessage={errorMessage}
          onDismissError={() => setErrorMessage(null)}
          onAddFolder={() => void handleAddFolder()}
          onRemoveFolder={handleRemoveFolder}
          onRescanFolders={() => void scanAllFolders(watchedFolders)}
          onTriggerUpload={() => fileInputRef.current?.click()}
          onDropFile={(file) => void handleSelectFile(file)}
          onOpenDetails={handleOpenBookDetails}
          onRead={handleResumeBook}
          onStartOver={handleRestartBook}
        />
      )}

      <BookDetailModal
        book={selectedDetailBook}
        onClose={() => setSelectedDetailBookId(null)}
        onRead={handleResumeBook}
        onStartOver={handleRestartBook}
        onToggleRead={handleToggleRead}
        onToggleFavourite={handleToggleFavourite}
        onUpdateCover={handleUpdateCover}
        onUpdateMetadata={handleUpdateMetadata}
      />
    </div>
  );
}
