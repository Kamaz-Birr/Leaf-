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
    <div className="h-12 shrink-0 bg-white border-b border-[#E5E7EB] px-3 sm:px-4 flex items-center justify-between gap-3">
      {/* Left: Sidebar toggle + Document title */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          aria-expanded={sidebarOpen}
          className="p-2 text-[#4B5563] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-lg transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
        >
          <PanelLeft className="w-4 h-4" aria-hidden="true" />
        </button>

        <span
          className="hidden sm:inline text-sm font-medium text-[#111827] truncate sm:max-w-[240px]"
          title={title}
        >
          {title}
        </span>
        {formatLabel && (
          <span className="hidden lg:inline text-[11px] font-mono text-[#6B7280] shrink-0">
            {formatLabel}
          </span>
        )}
      </div>

      {/* Center: Page controls + Mobile mode switch */}
      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onPrevPage}
            disabled={currentPage <= 1}
            aria-label={`Previous ${unitLabel.toLowerCase()}`}
            className="p-1.5 text-[#374151] hover:bg-[#F3F4F6] disabled:text-[#D1D5DB] disabled:hover:bg-transparent rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="text-xs font-mono text-[#374151] tabular-nums whitespace-nowrap px-1">
            {unitLabel} {currentPage} of {numPages}
          </span>
          <button
            type="button"
            onClick={onNextPage}
            disabled={currentPage >= numPages}
            aria-label={`Next ${unitLabel.toLowerCase()}`}
            className="p-1.5 text-[#374151] hover:bg-[#F3F4F6] disabled:text-[#D1D5DB] disabled:hover:bg-transparent rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Mobile view mode switch */}
        {supportsPageView && (
          <div className="flex md:hidden items-center p-0.5 bg-[#F3F4F6] rounded-md text-xs">
            <button
              type="button"
              onClick={() => onChangeViewMode('pdf')}
              className={`px-2 py-1 rounded font-medium whitespace-nowrap ${
                viewMode === 'pdf'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280]'
              }`}
            >
              Page
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('transcript')}
              className={`px-2 py-1 rounded font-medium whitespace-nowrap ${
                viewMode === 'transcript'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280]'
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
          <div className="hidden sm:flex items-center gap-1 border-r border-[#E5E7EB] pr-2">
            <button
              type="button"
              onClick={onZoomOut}
              disabled={scale <= 0.6}
              aria-label="Zoom out"
              className="p-1.5 text-[#374151] hover:bg-[#F3F4F6] disabled:text-[#D1D5DB] rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
            >
              <ZoomOut className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onResetZoom}
              aria-label="Reset zoom to 100%"
              className="text-xs font-mono text-[#374151] hover:bg-[#F3F4F6] px-2 py-1 rounded tabular-nums whitespace-nowrap"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={onZoomIn}
              disabled={scale >= 2.0}
              aria-label="Zoom in"
              className="p-1.5 text-[#374151] hover:bg-[#F3F4F6] disabled:text-[#D1D5DB] rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB]"
            >
              <ZoomIn className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onReadCurrentPage}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Read {unitLabel}</span>
          <span className="sm:hidden">Read</span>
        </button>
      </div>
    </div>
  );
}
