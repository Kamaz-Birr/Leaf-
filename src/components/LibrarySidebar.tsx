import {
  BookOpen,
  FileText,
  FolderPlus,
  Library,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { LibraryCategory } from '../types/library';

interface LibrarySidebarProps {
  selectedCategory: LibraryCategory;
  onSelectCategory: (category: LibraryCategory) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  counts: Record<LibraryCategory, number>;
  watchedFolders: string[];
  isScanningFolders: boolean;
  onAddFolder: () => void;
  onRemoveFolder: (folder: string) => void;
  onRescanFolders: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const CATEGORIES: Array<{
  id: LibraryCategory;
  label: string;
  icon: typeof Library;
}> = [
  { id: 'all', label: 'All', icon: Library },
  { id: 'pdf', label: 'PDF', icon: FileText },
  { id: 'epub', label: 'EPUB', icon: BookOpen },
  { id: 'mobi', label: 'MOBI', icon: BookOpen },
  { id: 'azw', label: 'AZW', icon: BookOpen },
  { id: 'djvu', label: 'DjVu', icon: FileText },
  { id: 'favourites', label: 'Favourites', icon: Star },
];

function folderShortName(fullPath: string): string {
  const parts = fullPath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || fullPath;
}

export function LibrarySidebar({
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
  counts,
  watchedFolders,
  isScanningFolders,
  onAddFolder,
  onRemoveFolder,
  onRescanFolders,
  mobileOpen = false,
  onCloseMobile,
}: LibrarySidebarProps) {
  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-x-0 top-14 bottom-0 bg-black/35 z-30 md:hidden"
          aria-hidden="true"
          onClick={onCloseMobile}
        />
      )}

      <aside
        aria-label="Library categories"
        className={`${
          mobileOpen ? 'fixed top-14 bottom-0 left-0 z-40 flex' : 'hidden md:flex'
        } w-[256px] shrink-0 flex-col bg-white dark:bg-[#17191E] border-r border-[#E5E7EB] dark:border-[#272A32]`}
      >
        {/* Search bar */}
        <div className="p-3.5 border-b border-[#F3F4F6] dark:border-[#23262F]">
          <div className="flex items-center gap-2 md:hidden mb-2.5 justify-between">
            <span className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
              Library
            </span>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close library panel"
              className="p-1 text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F9FAFB]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search books..."
              aria-label="Search library books"
              className="w-full pl-8 pr-8 py-2 text-xs bg-[#F3F4F6] dark:bg-[#101217] border border-transparent focus:border-[#2563EB] rounded-lg text-[#111827] dark:text-[#F3F4F6] placeholder:text-[#6B7280] dark:placeholder:text-[#6B7280] focus:outline-none focus:bg-white dark:focus:bg-[#101217] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear library search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#111827] dark:hover:text-[#F9FAFB] p-0.5"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Category list */}
        <nav aria-label="Book formats" className="flex-1 overflow-y-auto p-2.5 space-y-0.5">
          {CATEGORIES.map(({ id, label, icon: Icon }) => {
            const isActive = selectedCategory === id;
            const count = counts[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onSelectCategory(id);
                  onCloseMobile?.();
                }}
                aria-current={isActive ? 'true' : undefined}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                  isActive
                    ? 'bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 text-[#1D4ED8] dark:text-[#93C5FD]'
                    : 'text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      id === 'favourites' && isActive
                        ? 'fill-current text-[#EAB308]'
                        : id === 'favourites'
                          ? 'text-[#EAB308]'
                          : isActive
                            ? 'text-[#2563EB] dark:text-[#60A5FA]'
                            : 'text-[#6B7280] dark:text-[#9CA3AF]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{label}</span>
                </span>
                <span className="text-xs font-mono tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                  {count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Watched Folders section */}
        <div className="p-3 border-t border-[#E5E7EB] dark:border-[#272A32] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#9CA3AF]">
              Folders
            </span>
            <div className="flex items-center gap-1">
              {watchedFolders.length > 0 && (
                <button
                  type="button"
                  onClick={onRescanFolders}
                  disabled={isScanningFolders}
                  title="Rescan folders"
                  aria-label="Rescan library folders"
                  className="p-1 text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F9FAFB] rounded transition-colors disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isScanningFolders ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              )}
              <button
                type="button"
                onClick={onAddFolder}
                title="Add folder"
                aria-label="Add library folder"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA] hover:bg-[#EFF6FF] dark:hover:bg-[#1E3A8A]/30 rounded transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {watchedFolders.length === 0 ? (
            <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] leading-relaxed">
              Add a folder to automatically load ebooks on launch.
            </p>
          ) : (
            <ul className="space-y-1 max-h-32 overflow-y-auto">
              {watchedFolders.map((folder) => (
                <li
                  key={folder}
                  className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-[#F7F7F8] dark:bg-[#101217] text-xs text-[#374151] dark:text-[#D1D5DB]"
                  title={folder}
                >
                  <span className="truncate">{folderShortName(folder)}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveFolder(folder)}
                    aria-label={`Remove folder ${folderShortName(folder)}`}
                    className="p-0.5 text-[#9CA3AF] hover:text-[#DC2626] opacity-70 group-hover:opacity-100 transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </>
  );
}
