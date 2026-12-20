import {
  ChevronLeft,
  ChevronRight,
  PanelLeft,
  Play,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ReaderViewMode } from '../types/pdf';

interface WorkspaceToolbarProps {
  title: string;
  currentPage: number;
  numPages: number;
  scale: number;
  viewMode: ReaderViewMode;
  supportsPageView?: boolean;
  formatLabel?: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetZoom: () => void;
  onChangeViewMode: (mode: ReaderViewMode) => void;
  onReadCurrentPage: () => void;
}

export function WorkspaceToolbar({
  title,
  currentPage,
  numPages,
  scale,
  viewMode,
  supportsPageView = true,
  formatLabel,
  sidebarOpen,
  onToggleSidebar,
  onPrevPage,
  onNextPage,
  onZoomOut,
  onZoomIn,
  onResetZoom,
  onChangeViewMode,
  onReadCurrentPage,
}: WorkspaceToolbarProps) {
  const zoomPercent = Math.round(scale * 100);
  const unitLabel = supportsPageView ? 'Page' : 'Chapter';

  return (
    <div className="h-12 shrink-0 bg-white dark:bg-[#17191E] border-b border-[#E5E7EB] dark:border-[#272A32] px-3 sm:px-4 flex items-center justify-between gap-3">
      {/* Left: Sidebar toggle + Document title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          aria-expanded={sidebarOpen}
          className="p-2 text-[#4B5563] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F9FAFB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F] rounded-lg transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
        >
          <PanelLeft className="w-4 h-4" aria-hidden="true" />
        </button>

        <span
          className="hidden sm:inline text-sm font-medium text-[#111827] dark:text-[#F3F4F6] truncate sm:max-w-[240px]"
          title={title}
        >
          {title}
        </span>
        {formatLabel && (
          <span className="hidden lg:inline text-[11px] font-mono text-[#6B7280] dark:text-[#9CA3AF] shrink-0">
            {formatLabel}
          </span>
        )}
      </div>

      {/* Center: Page controls + Page/Text mode switch */}
      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrevPage}
            disabled={currentPage <= 1}
            aria-label={`Previous ${unitLabel.toLowerCase()}`}
            className="p-1.5 text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F] disabled:text-[#D1D5DB] dark:disabled:text-[#4B5563] disabled:hover:bg-transparent rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="text-xs font-mono text-[#374151] dark:text-[#D1D5DB] tabular-nums whitespace-nowrap px-1">
            {unitLabel} {currentPage} of {numPages}
          </span>
          <button
            type="button"
            onClick={onNextPage}
            disabled={currentPage >= numPages}
            aria-label={`Next ${unitLabel.toLowerCase()}`}
            className="p-1.5 text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F] disabled:text-[#D1D5DB] dark:disabled:text-[#4B5563] disabled:hover:bg-transparent rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Page / Reflowed Text switch for fixed-layout documents (PDF, DjVu) */}
        {supportsPageView && (
          <div className="flex items-center p-0.5 bg-[#F3F4F6] dark:bg-[#23262F] rounded-md text-xs">
            <button
              type="button"
              onClick={() => onChangeViewMode('pdf')}
              className={`px-2.5 py-1 rounded font-medium whitespace-nowrap transition-colors ${
                viewMode === 'pdf'
                  ? 'bg-white dark:bg-[#323643] text-[#111827] dark:text-[#F9FAFB] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
              }`}
            >
              Page
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('transcript')}
              className={`px-2.5 py-1 rounded font-medium whitespace-nowrap transition-colors ${
                viewMode === 'transcript'
                  ? 'bg-white dark:bg-[#323643] text-[#111827] dark:text-[#F9FAFB] shadow-xs'
                  : 'text-[#6B7280] dark:text-[#9CA3AF] hover:text-[#111827] dark:hover:text-[#F3F4F6]'
              }`}
            >
              Text
            </button>
          </div>
        )}
      </div>

      {/* Right: Zoom & Read Page */}
      <div className="flex items-center gap-2 shrink-0">
        {viewMode === 'pdf' && (
          <div className="hidden sm:flex items-center gap-1 border-r border-[#E5E7EB] dark:border-[#272A32] pr-2">
            <button
              type="button"
              onClick={onZoomOut}
              disabled={scale <= 0.6}
              aria-label="Zoom out"
              className="p-1.5 text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F] disabled:text-[#D1D5DB] dark:disabled:text-[#4B5563] rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
            >
              <ZoomOut className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onResetZoom}
              aria-label="Reset zoom to 100%"
              className="text-xs font-mono text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F] px-2 py-1 rounded tabular-nums whitespace-nowrap"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={onZoomIn}
              disabled={scale >= 2.0}
              aria-label="Zoom in"
              className="p-1.5 text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F3F4F6] dark:hover:bg-[#23262F] disabled:text-[#D1D5DB] dark:disabled:text-[#4B5563] rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
            >
              <ZoomIn className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onReadCurrentPage}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2563EB] dark:text-[#93C5FD] bg-[#EFF6FF] dark:bg-[#1E3A8A]/35 hover:bg-[#DBEAFE] dark:hover:bg-[#1E3A8A]/55 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Read {unitLabel}</span>
          <span className="sm:hidden">Read</span>
        </button>
      </div>
    </div>
  );
}
