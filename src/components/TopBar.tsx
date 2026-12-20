import { Upload } from 'lucide-react';
import type { AppTab } from '../types/library';

interface TopBarProps {
  activeTab: AppTab;
  hasOpenBook: boolean;
  onSelectTab: (tab: AppTab) => void;
  onTriggerUpload: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string }> = [
  { id: 'library', label: 'Library' },
  { id: 'recent', label: 'Recent' },
  { id: 'settings', label: 'Settings' },
];

export function TopBar({
  activeTab,
  hasOpenBook,
  onSelectTab,
  onTriggerUpload,
}: TopBarProps) {
  return (
    <header className="h-14 shrink-0 bg-white dark:bg-[#17191E] border-b border-[#E5E7EB] dark:border-[#272A32] px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
      {/* Zone 1: Brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('library')}
        className="text-lg font-bold tracking-tight text-[#111827] dark:text-[#F9FAFB] hover:text-[#2563EB] dark:hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] rounded"
      >
        Leaf
      </button>

      {/* Zone 2: Single-line navigation tabs */}
      <nav
        aria-label="Primary"
        className="flex items-center gap-4 sm:gap-7 text-sm font-medium text-[#4B5563] dark:text-[#9CA3AF]"
      >
        {NAV_ITEMS.map((item) => {
          const isCurrent = !hasOpenBook && activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isCurrent ? 'page' : undefined}
              className={`relative whitespace-nowrap shrink-0 py-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] rounded ${
                isCurrent
                  ? 'text-[#111827] dark:text-[#F9FAFB] font-semibold after:absolute after:left-0 after:right-0 after:-bottom-[15px] after:h-[2px] after:bg-[#2563EB] after:rounded-full'
                  : 'hover:text-[#111827] dark:hover:text-[#F3F4F6]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onTriggerUpload}
          className="inline-flex items-center gap-2 px-3 sm:px-4 py-2 text-sm font-medium text-white bg-[#111827] dark:bg-[#2563EB] hover:bg-[#1F2937] dark:hover:bg-[#1D4ED8] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
        >
          <Upload className="w-4 h-4" aria-hidden="true" />
          <span className="hidden sm:inline">Open File</span>
          <span className="sm:hidden">Open</span>
        </button>
      </div>
    </header>
  );
}
