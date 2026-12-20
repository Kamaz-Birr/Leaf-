import { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FolderPlus,
  Loader2,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import type { LibraryBook, LibraryCategory } from '../types/library';
import { BookTile } from './BookTile';
import { LibrarySidebar } from './LibrarySidebar';

interface LibraryViewProps {
  books: LibraryBook[];
  selectedCategory: LibraryCategory;
  onSelectCategory: (category: LibraryCategory) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  counts: Record<LibraryCategory, number>;
  watchedFolders: string[];
  isScanningFolders: boolean;
  isLoadingBook: boolean;
  errorMessage: string | null;
  onDismissError: () => void;
  onAddFolder: () => void;
  onRemoveFolder: (folder: string) => void;
  onRescanFolders: () => void;
  onTriggerUpload: () => void;
  onDropFile: (file: File) => void;
  onOpenDetails: (book: LibraryBook) => void;
  onRead: (book: LibraryBook) => void;
  onStartOver: (book: LibraryBook) => void;
}

const CATEGORY_LABELS: Record<LibraryCategory, string> = {
  all: 'All Books',
  pdf: 'PDF',
  epub: 'EPUB',
  mobi: 'MOBI',
  azw: 'AZW & AZW3',
  djvu: 'DjVu',
  favourites: 'Favourites',
};

export function LibraryView({
  books,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  counts,
  watchedFolders,
  isScanningFolders,
  isLoadingBook,
  errorMessage,
  onDismissError,
  onAddFolder,
  onRemoveFolder,
  onRescanFolders,
  onTriggerUpload,
  onDropFile,
  onOpenDetails,
  onRead,
  onStartOver,
}: LibraryViewProps) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  return (
    <div
      className={`flex-1 flex min-h-0 relative transition-colors ${
        isDragging ? 'bg-[#EFF6FF] dark:bg-[#1E3A8A]/20' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onDropFile(file);
      }}
    >
      <LibrarySidebar
        selectedCategory={selectedCategory}
        onSelectCategory={onSelectCategory}
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
        counts={counts}
        watchedFolders={watchedFolders}
        isScanningFolders={isScanningFolders}
        onAddFolder={onAddFolder}
        onRemoveFolder={onRemoveFolder}
        onRescanFolders={onRescanFolders}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <main className="flex-1 overflow-y-auto bg-[#F7F7F8] dark:bg-[#0F1115] px-5 sm:px-8 py-7">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Header row */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Open library filters"
                className="md:hidden p-2 bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] rounded-lg text-[#374151] dark:text-[#D1D5DB]"
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight text-[#111827] dark:text-[#F9FAFB] truncate">
                  {CATEGORY_LABELS[selectedCategory]}
                </h1>
                <p className="mt-0.5 text-sm text-[#6B7280] dark:text-[#9CA3AF] tabular-nums">
                  {books.length} {books.length === 1 ? 'book' : 'books'}
                  {searchQuery.trim() ? ` matching “${searchQuery.trim()}”` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onAddFolder}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#374151] dark:text-[#D1D5DB] bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] hover:bg-[#F9FAFB] dark:hover:bg-[#23262F] rounded-lg transition-colors whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Folder</span>
              </button>
            </div>
          </div>

          {/* Error banner */}
          {errorMessage && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#FEF2F2] dark:bg-[#3B1517] border border-[#FECACA] dark:border-[#7F1D1D] text-sm text-[#991B1B] dark:text-[#FCA5A5]"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                aria-label="Dismiss error"
                className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Opening book feedback */}
          {isLoadingBook && (
            <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#EFF6FF] dark:bg-[#1E3A8A]/25 border border-[#BFDBFE] dark:border-[#3B82F6]/35 text-xs font-medium text-[#1D4ED8] dark:text-[#93C5FD]">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              <span>Opening book...</span>
            </div>
          )}

          {/* Apple Books style cover grid */}
          {books.length === 0 ? (
            <div className="py-20 flex flex-col items-center justify-center text-center bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] rounded-2xl px-6">
              <div className="w-12 h-12 rounded-full bg-[#F3F4F6] dark:bg-[#23262F] flex items-center justify-center text-[#6B7280] dark:text-[#9CA3AF] mb-4">
                <BookOpen className="w-5 h-5" aria-hidden="true" />
              </div>
              <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                {searchQuery.trim()
                  ? 'No matching books'
                  : selectedCategory === 'favourites'
                    ? 'No favourites yet'
                    : `No ${CATEGORY_LABELS[selectedCategory]} books yet`}
              </h2>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-[#9CA3AF] max-w-sm">
                {searchQuery.trim()
                  ? 'Try clearing your search or choosing a different category.'
                  : selectedCategory === 'favourites'
                    ? 'Click any book cover and choose Favourite to keep it close.'
                    : 'Add a watched folder or open a PDF, EPUB, MOBI, AZW, AZW3, or DjVu file.'}
              </p>
              {!searchQuery.trim() && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={onAddFolder}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#1D4ED8] rounded-lg transition-colors"
                  >
                    <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Folder</span>
                  </button>
                  <button
                    type="button"
                    onClick={onTriggerUpload}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#111827] dark:text-[#F3F4F6] bg-[#F3F4F6] dark:bg-[#23262F] hover:bg-[#E5E7EB] dark:hover:bg-[#2E323E] rounded-lg transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open File</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-5 gap-y-8">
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

      {/* Drop overlay indicator */}
      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#2563EB]/10 border-4 border-dashed border-[#2563EB]">
          <div className="px-6 py-4 rounded-xl bg-white dark:bg-[#17191E] shadow-lg text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
            Drop ebook to add to Leaf Library
          </div>
        </div>
      )}
    </div>
  );
}
