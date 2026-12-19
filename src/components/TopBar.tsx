import { Upload } from 'lucide-react';
import type { ReaderViewMode } from '../types/pdf';

interface TopBarProps {
  hasDocument: boolean;
  supportsPageView?: boolean;
  viewMode: ReaderViewMode;
  onSelectViewMode: (mode: ReaderViewMode) => void;
  onGoLibrary: () => void;
  onOpenShortcuts: () => void;
  onTriggerUpload: () => void;
}

export function TopBar({
  hasDocument,
  supportsPageView = true,
  viewMode,
  onSelectViewMode,
  onGoLibrary,
  onOpenShortcuts,
  onTriggerUpload,
}: TopBarProps) {
  return (
    <header className="h-14 shrink-0 bg-white border-b border-[#E5E7EB] px-4 sm:px-6 flex items-center justify-between gap-8">
      {/* Zone 1: Single text element wordmark */}
      <button
        type="button"
        onClick={onGoLibrary}
        className="text-lg font-bold tracking-tight text-[#111827] hover:text-[#2563EB] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] rounded"
      >
        Leaf
      </button>

      {/* Zone 2: Concise single-line navigation links */}
      <nav
        aria-label="Primary"
        className="hidden md:flex items-center gap-6 text-sm font-medium text-[#4B5563]"
      >
        <button
          type="button"
          onClick={onGoLibrary}
          className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#111827] hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] rounded ${
            !hasDocument ? 'text-[#111827] underline' : ''
          }`}
        >
          Library
        </button>
        <button
          type="button"
          disabled={!hasDocument || !supportsPageView}
          onClick={() => onSelectViewMode('pdf')}
          title={
            hasDocument && !supportsPageView
              ? 'Page View is available for PDF and DjVu files'
              : undefined
          }
          className={`whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] rounded ${
            !hasDocument || !supportsPageView
              ? 'text-[#9CA3AF] cursor-not-allowed'
              : viewMode === 'pdf'
                ? 'text-[#2563EB] underline underline-offset-4'
                : 'hover:text-[#111827] hover:underline underline-offset-4'
          }`}
        >
          Page View
        </button>
        <button
          type="button"
          disabled={!hasDocument}
          onClick={() => onSelectViewMode('transcript')}
          className={`whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] rounded ${
            !hasDocument
              ? 'text-[#9CA3AF] cursor-not-allowed'
              : viewMode === 'transcript'
                ? 'text-[#2563EB] underline underline-offset-4'
                : 'hover:text-[#111827] hover:underline underline-offset-4'
          }`}
        >
          Transcript
        </button>
        <button
          type="button"
          onClick={onOpenShortcuts}
          className="whitespace-nowrap shrink-0 transition-colors hover:text-[#111827] hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] rounded"
        >
          Shortcuts
        </button>
      </nav>

      {/* Zone 3: 1 primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onTriggerUpload}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#111827] hover:bg-[#1F2937] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
        >
          <Upload className="w-4 h-4" aria-hidden="true" />
          <span>Open File</span>
        </button>
      </div>
    </header>
  );
}
