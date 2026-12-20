import { memo } from 'react';
import { Check, Play, RotateCcw, Star } from 'lucide-react';
import type { LibraryBook } from '../types/library';
import { formatDisplayLabel } from '../utils/ebookHtml';
import { BookCover } from './BookCover';

interface BookTileProps {
  book: LibraryBook;
  onOpenDetails: (book: LibraryBook) => void;
  onRead: (book: LibraryBook) => void;
  onStartOver: (book: LibraryBook) => void;
}

export const BookTile = memo(function BookTile({
  book,
  onOpenDetails,
  onRead,
  onStartOver,
}: BookTileProps) {
  const formatLabel = formatDisplayLabel(book.format);
  const progressPct =
    book.hasStartedReading &&
    book.totalSentences &&
    book.totalSentences > 0 &&
    typeof book.lastSentenceIndex === 'number'
      ? Math.min(100, Math.round(((book.lastSentenceIndex + 1) / book.totalSentences) * 100))
      : 0;

  return (
    <article
      data-book-id={book.id}
      data-marked-read={book.markedAsRead ? 'true' : 'false'}
      className={`group flex flex-col transition-opacity duration-200 [content-visibility:auto] [contain-intrinsic-size:auto_340px] ${
        book.markedAsRead ? 'opacity-55' : 'opacity-100'
      }`}
    >
      {/* Book cover container */}
      <div
        className={`relative aspect-[2/3] w-full rounded-lg overflow-hidden bg-[#E5E7EB] dark:bg-[#1E2128] shadow-[0_6px_18px_rgba(15,23,42,0.14)] dark:shadow-[0_10px_24px_rgba(0,0,0,0.45)] ring-1 ring-black/5 dark:ring-white/10 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:shadow-[0_14px_28px_rgba(15,23,42,0.2)] ${
          book.markedAsRead ? 'grayscale-[85%]' : ''
        }`}
      >
        {/* Upper clickable area opens the book detail pop-up */}
        <button
          type="button"
          onClick={() => onOpenDetails(book)}
          aria-label={`View details for ${book.title}`}
          className="absolute inset-0 w-full h-full text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563EB]"
        >
          <BookCover book={book} />
        </button>

        {/* Subtle status indicators in top corners */}
        <div className="pointer-events-none absolute top-2 right-2 flex items-center gap-1.5 z-10">
          {book.favourite && (
            <span
              aria-label="Favourite"
              className="w-6 h-6 rounded-full bg-black/70 flex items-center justify-center text-[#FACC15]"
            >
              <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            </span>
          )}
          {book.markedAsRead && (
            <span
              aria-label="Marked as read"
              className="w-6 h-6 rounded-full bg-black/75 flex items-center justify-center text-white"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          )}
        </div>

        {/* Reading progress hairline at bottom edge when started */}
        {book.hasStartedReading && !book.markedAsRead && progressPct > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-black/35 z-10"
          >
            <div
              className="h-full bg-[#3B82F6]"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        {/* Hover / focus bottom action bar */}
        <div className="absolute inset-x-0 bottom-0 z-20 p-2 pt-8 bg-gradient-to-t from-black/80 via-black/45 to-transparent opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-150">
          {book.hasStartedReading ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRead(book);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md shadow-xs transition-colors whitespace-nowrap"
              >
                <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                <span>Resume</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartOver(book);
                }}
                aria-label={`Start over ${book.title}`}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-semibold text-[#111827] bg-white/95 hover:bg-white rounded-md shadow-xs transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Start Over</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRead(book);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-md shadow-xs transition-colors whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>Read</span>
            </button>
          )}
        </div>
      </div>

      {/* Caption below tile */}
      <button
        type="button"
        onClick={() => onOpenDetails(book)}
        className="mt-2.5 text-left focus-visible:outline-2 focus-visible:outline-[#2563EB] rounded"
      >
        <h3 className="text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6] leading-snug line-clamp-2 group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors">
          {book.title}
        </h3>
        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
          <span className="truncate">{book.author || formatLabel}</span>
          {book.author && (
            <span className="font-mono text-[10px] shrink-0 opacity-80">
              {formatLabel}
            </span>
          )}
        </div>
      </button>
    </article>
  );
});
