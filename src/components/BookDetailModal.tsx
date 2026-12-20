import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ImagePlus,
  Loader2,
  Play,
  RotateCcw,
  Search,
  Star,
  Undo2,
  X,
} from 'lucide-react';
import type { BookMetadataCandidate, LibraryBook } from '../types/library';
import { searchBookMetadataOnline } from '../utils/bookMetadata';
import { formatDisplayLabel } from '../utils/ebookHtml';
import {
  formatFileSizeShort,
  resizeImageFileToDataUrl,
} from '../utils/libraryStore';
import { BookCover } from './BookCover';

interface BookDetailModalProps {
  book: LibraryBook | null;
  onClose: () => void;
  onRead: (book: LibraryBook) => void;
  onStartOver: (book: LibraryBook) => void;
  onToggleRead: (bookId: string) => void;
  onToggleFavourite: (bookId: string) => void;
  onUpdateCover: (bookId: string, coverUrl: string | undefined, isCustomDataUrl: boolean) => void;
  onUpdateMetadata: (
    bookId: string,
    patch: {
      synopsis?: string;
      author?: string;
      publisher?: string;
      year?: string;
      coverUrl?: string;
      isCustomDataUrl?: boolean;
    }
  ) => void;
}

export function BookDetailModal({
  book,
  onClose,
  onRead,
  onStartOver,
  onToggleRead,
  onToggleFavourite,
  onUpdateCover,
  onUpdateMetadata,
}: BookDetailModalProps) {
  const [coverPanelOpen, setCoverPanelOpen] = useState(false);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupAuthor, setLookupAuthor] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<BookMetadataCandidate[] | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!book) return;
    setCoverPanelOpen(false);
    setLookupQuery(book.title);
    setLookupAuthor(book.author ?? '');
    setLookupError(null);
    setCandidates(null);
  }, [book]);

  useEffect(() => {
    if (!book) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [book, onClose]);

  if (!book) return null;

  const formatLabel = formatDisplayLabel(book.format);
  const progressPct =
    book.hasStartedReading &&
    book.totalSentences &&
    book.totalSentences > 0 &&
    typeof book.lastSentenceIndex === 'number'
      ? Math.min(100, Math.round(((book.lastSentenceIndex + 1) / book.totalSentences) * 100))
      : 0;

  const handleRunWebSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = lookupQuery.trim();
    if (!q) return;
    setIsSearching(true);
    setLookupError(null);
    try {
      const results = await searchBookMetadataOnline(q, lookupAuthor.trim() || undefined, {
        publisher: book.publisher,
        year: book.year,
      });
      setCandidates(results);
      if (results.length === 0) {
        setLookupError('No matching books found. Try shortening the title or adding an author.');
      }
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : 'Unable to search the web right now.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleCustomCoverChange = async (file: File) => {
    setLookupError(null);
    try {
      const dataUrl = await resizeImageFileToDataUrl(file, 480);
      onUpdateCover(book.id, dataUrl, true);
      setCoverPanelOpen(false);
    } catch (err) {
      setLookupError(
        err instanceof Error ? err.message : 'Could not load that cover image.'
      );
    }
  };

  const handleApplyCandidate = (candidate: BookMetadataCandidate) => {
    onUpdateMetadata(book.id, {
      coverUrl: candidate.coverUrl ?? book.coverUrl,
      synopsis: candidate.synopsis ?? book.synopsis,
      author: book.author || candidate.author,
      publisher: book.publisher || candidate.publisher,
      year: book.year || candidate.year,
      isCustomDataUrl: false,
    });
    setCoverPanelOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="Upload custom book cover"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleCustomCoverChange(file);
            e.currentTarget.value = '';
          }}
        />

        {/* Top close button */}
        <div className="flex items-start justify-between gap-4 p-6 pb-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#6B7280] dark:text-[#9CA3AF]">
            <span>{formatLabel}</span>
            <span>·</span>
            <span>{formatFileSizeShort(book.fileSizeBytes)}</span>
            {book.publisher ? (
              <>
                <span>·</span>
                <span>{book.publisher}</span>
              </>
            ) : null}
            {book.year ? (
              <>
                <span>·</span>
                <span>{book.year}</span>
              </>
            ) : null}
            {book.totalPages ? (
              <>
                <span>·</span>
                <span>{book.totalPages} {book.format === 'pdf' || book.format === 'djvu' ? 'pages' : 'chapters'}</span>
              </>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close book details"
            className="p-1.5 -mr-1.5 -mt-1.5 text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F9FAFB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F] rounded-lg transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Main book details */}
        <div className="p-6 pt-4 flex flex-col sm:flex-row gap-6">
          {/* Cover preview */}
          <div className="w-40 sm:w-44 shrink-0 mx-auto sm:mx-0">
            <div
              className={`aspect-[2/3] w-full rounded-xl overflow-hidden shadow-lg ring-1 ring-black/10 dark:ring-white/10 ${
                book.markedAsRead ? 'grayscale-[80%] opacity-70' : ''
              }`}
            >
              <BookCover book={book} />
            </div>
            {book.hasStartedReading && !book.markedAsRead && progressPct > 0 && (
              <div className="mt-3 space-y-1">
                <div className="h-1.5 w-full bg-[#E5E7EB] dark:bg-[#272A32] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#2563EB] rounded-full"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <p className="text-[11px] font-mono text-[#6B7280] dark:text-[#9CA3AF] text-center tabular-nums">
                  {progressPct}% read
                </p>
              </div>
            )}
          </div>

          {/* Info & actions */}
          <div className="flex-1 min-w-0 flex flex-col">
            <h2
              id="book-detail-title"
              style={{ fontFamily: 'var(--font-serif)' }}
              className="text-2xl font-semibold text-[#111827] dark:text-[#F9FAFB] leading-tight"
            >
              {book.title}
            </h2>
            {book.author && (
              <p className="mt-1 text-sm font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                {book.author}
              </p>
            )}

            {/* Synopsis */}
            <div className="mt-4 flex-1">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#9CA3AF]">
                  Synopsis
                </h3>
                {!book.synopsis && !coverPanelOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoverPanelOpen(true);
                      void handleRunWebSearch();
                    }}
                    className="text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline"
                  >
                    Find online
                  </button>
                )}
              </div>
              {book.synopsis ? (
                <p className="text-sm leading-relaxed text-[#374151] dark:text-[#D1D5DB] whitespace-pre-line max-h-48 overflow-y-auto pr-1">
                  {book.synopsis}
                </p>
              ) : (
                <p className="text-sm italic text-[#6B7280] dark:text-[#9CA3AF]">
                  No synopsis loaded yet. Click &ldquo;Change Book Cover&rdquo; to search online for a cover and synopsis.
                </p>
              )}
            </div>

            {/* Primary action buttons */}
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {book.hasStartedReading ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRead(book);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Resume</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onStartOver(book);
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-[#111827] dark:text-[#F3F4F6] bg-[#F3F4F6] dark:bg-[#23262F] hover:bg-[#E5E7EB] dark:hover:bg-[#2E323E] rounded-lg transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    <span>Start Over</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRead(book);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Read</span>
                </button>
              )}
            </div>

            {/* Secondary actions */}
            <div className="mt-3 pt-3 border-t border-[#F3F4F6] dark:border-[#23262F] flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleRead(book.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  book.markedAsRead
                    ? 'bg-[#111827] dark:bg-[#F3F4F6] border-[#111827] dark:border-[#F3F4F6] text-white dark:text-[#111827]'
                    : 'bg-white dark:bg-transparent border-[#E5E7EB] dark:border-[#2F3340] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F9FAFB] dark:hover:bg-[#23262F]'
                }`}
              >
                {book.markedAsRead ? (
                  <>
                    <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Unmark</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Mark as Read</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onToggleFavourite(book.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  book.favourite
                    ? 'bg-[#FEFCE8] dark:bg-[#422006]/40 border-[#FDE047] dark:border-[#CA8A04]/60 text-[#854D0E] dark:text-[#FACC15]'
                    : 'bg-white dark:bg-transparent border-[#E5E7EB] dark:border-[#2F3340] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F9FAFB] dark:hover:bg-[#23262F]'
                }`}
              >
                <Star
                  className={`w-3.5 h-3.5 ${book.favourite ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                <span>{book.favourite ? 'Favourited' : 'Favourite'}</span>
              </button>

              <button
                type="button"
                onClick={() => setCoverPanelOpen((open) => !open)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  coverPanelOpen
                    ? 'bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 border-[#BFDBFE] dark:border-[#3B82F6]/45 text-[#1D4ED8] dark:text-[#93C5FD]'
                    : 'bg-white dark:bg-transparent border-[#E5E7EB] dark:border-[#2F3340] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F9FAFB] dark:hover:bg-[#23262F]'
                }`}
              >
                <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Change Book Cover</span>
              </button>
            </div>
          </div>
        </div>

        {/* Inline Cover & Synopsis Lookup Panel */}
        {coverPanelOpen && (
          <div className="px-6 pb-6">
            <div className="p-4 rounded-xl bg-[#F7F7F8] dark:bg-[#101217] border border-[#E5E7EB] dark:border-[#272A32] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Custom cover or web lookup
                </h4>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => coverInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#111827] dark:text-[#F3F4F6] bg-white dark:bg-[#1E2128] border border-[#D1D5DB] dark:border-[#2F3340] hover:bg-[#F9FAFB] dark:hover:bg-[#262A34] rounded-lg transition-colors"
                  >
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Upload Image</span>
                  </button>
                  {(book.coverUrl || book.hasStoredCover) && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateCover(book.id, undefined, false);
                        setCoverPanelOpen(false);
                      }}
                      className="text-xs text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#DC2626] px-2 py-1"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              <form onSubmit={handleRunWebSearch} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={lookupQuery}
                  onChange={(e) => setLookupQuery(e.target.value)}
                  placeholder="Book title"
                  aria-label="Search book title online"
                  className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#17191E] border border-[#D1D5DB] dark:border-[#2F3340] rounded-lg text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#2563EB]"
                />
                <input
                  type="text"
                  value={lookupAuthor}
                  onChange={(e) => setLookupAuthor(e.target.value)}
                  placeholder="Author (optional)"
                  aria-label="Search book author online"
                  className="sm:w-40 px-3 py-2 text-xs bg-white dark:bg-[#17191E] border border-[#D1D5DB] dark:border-[#2F3340] rounded-lg text-[#111827] dark:text-[#F3F4F6] focus:outline-none focus:border-[#2563EB]"
                />
                <button
                  type="submit"
                  disabled={isSearching}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-[#9CA3AF] rounded-lg transition-colors whitespace-nowrap"
                >
                  {isSearching ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Search Web</span>
                </button>
              </form>

              {lookupError && (
                <p className="text-xs text-[#B91C1C] dark:text-[#FCA5A5]">{lookupError}</p>
              )}

              {candidates && candidates.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
                  {candidates.map((cand) => (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => handleApplyCandidate(cand)}
                      className="flex items-start gap-3 p-2.5 text-left bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] hover:border-[#2563EB] rounded-lg transition-colors"
                    >
                      <div className="w-11 h-16 shrink-0 rounded overflow-hidden bg-[#E5E7EB] dark:bg-[#23262F]">
                        <BookCover
                          book={{
                            title: cand.title,
                            author: cand.author,
                            format: book.format,
                            coverUrl: cand.coverUrl,
                          }}
                          compact
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6] line-clamp-1">
                          {cand.title}
                        </div>
                        <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] truncate">
                          {[cand.author, cand.publisher, cand.year, cand.source]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                        {cand.synopsis && (
                          <p className="mt-1 text-[11px] text-[#4B5563] dark:text-[#9CA3AF] line-clamp-2 leading-snug">
                            {cand.synopsis}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
