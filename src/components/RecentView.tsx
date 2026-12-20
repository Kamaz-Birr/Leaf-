import { Clock, Trash2 } from 'lucide-react';
import type { LibraryBook } from '../types/library';
import { BookTile } from './BookTile';

interface RecentViewProps {
  books: LibraryBook[];
  onOpenDetails: (book: LibraryBook) => void;
  onRead: (book: LibraryBook) => void;
  onStartOver: (book: LibraryBook) => void;
  onClearRecent: () => void;
}

export function RecentView({
  books,
  onOpenDetails,
  onRead,
  onStartOver,
  onClearRecent,
}: RecentViewProps) {
  return (
    <main className="flex-1 overflow-y-auto bg-[#F7F7F8] dark:bg-[#0F1115] px-5 sm:px-8 py-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F9FAFB]">
              Recent
            </h1>
            <p className="mt-1 text-sm text-[#6B7280] dark:text-[#9CA3AF]">
              {books.length === 0
                ? 'Your last 50 opened books will appear here.'
                : `Showing ${books.length} recently opened ${books.length === 1 ? 'book' : 'books'} (up to 50).`}
            </p>
          </div>

          {books.length > 0 && (
            <button
              type="button"
              onClick={onClearRecent}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#DC2626] dark:text-[#FCA5A5] bg-white dark:bg-[#17191E] border border-[#FECACA] dark:border-[#7F1D1D] hover:bg-[#FEF2F2] dark:hover:bg-[#3B1517] rounded-lg transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear Recent</span>
            </button>
          )}
        </div>

        {books.length === 0 ? (
          <div className="py-20 flex flex-col items-center justify-center text-center bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] rounded-2xl px-6">
            <div className="w-12 h-12 rounded-full bg-[#F3F4F6] dark:bg-[#23262F] flex items-center justify-center text-[#6B7280] dark:text-[#9CA3AF] mb-4">
              <Clock className="w-5 h-5" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
              No recent books yet
            </h2>
            <p className="mt-1 text-sm text-[#6B7280] dark:text-[#9CA3AF] max-w-sm">
              Open a book from your Library to start reading and keep track of your place.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-5 gap-y-7">
            {books.map((book) => (
              <BookTile
                key={book.id}
                book={book}
                onOpenDetails={onOpenDetails}
                onRead={onRead}
                onStartOver={onStartOver}
              />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
