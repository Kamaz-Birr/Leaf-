import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { LoadedPdfDocument, SearchMatch } from '../types/pdf';
import { isFixedLayoutFormat } from '../utils/ebookHtml';
import { searchExtractedPages } from '../utils/textSegmentation';

interface ReaderSidebarProps {
  document: LoadedPdfDocument;
  currentPageNumber: number;
  isOpen: boolean;
  onCloseMobile: () => void;
  onSelectPage: (pageNumber: number) => void;
  onSelectSearchMatch: (match: SearchMatch) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
}

export function ReaderSidebar({
  document,
  currentPageNumber,
  isOpen,
  onCloseMobile,
  onSelectPage,
  onSelectSearchMatch,
  searchInputRef,
}: ReaderSidebarProps) {
  const [activeTab, setActiveTab] = useState<'pages' | 'search'>('pages');
  const [query, setQuery] = useState('');

  const unitLabel = isFixedLayoutFormat(document.format) ? 'Page' : 'Chapter';
  const unitsLabel = isFixedLayoutFormat(document.format) ? 'Pages' : 'Chapters';

  const matches = useMemo(
    () => searchExtractedPages(document.pages, query),
    [document.pages, query]
  );

  if (!isOpen) return null;

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="fixed inset-x-0 top-14 bottom-0 bg-black/30 z-30 md:hidden"
        aria-hidden="true"
        onClick={onCloseMobile}
      />

      <aside
        aria-label="Document navigation"
        className="fixed md:static top-14 bottom-0 left-0 md:top-auto md:bottom-auto z-40 w-[272px] shrink-0 bg-white border-r border-[#E5E7EB] flex flex-col"
      >
        {/* Tab Bar */}
        <div className="p-3 border-b border-[#E5E7EB] flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Sidebar sections"
            className="flex items-center gap-1 p-1 bg-[#F3F4F6] rounded-lg flex-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'pages'}
              onClick={() => setActiveTab('pages')}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'pages'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              {unitsLabel}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'search'}
              onClick={() => setActiveTab('search')}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === 'search'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#6B7280] hover:text-[#111827]'
              }`}
            >
              Search
            </button>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="md:hidden p-1.5 text-[#6B7280] hover:text-[#111827] rounded-md"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === 'pages' ? (
          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {document.pages.map((page) => {
              const isCurrent = page.pageNumber === currentPageNumber;
              const previewText =
                page.chapterTitle ||
                page.sentences[0]?.text ||
                `No text on this ${unitLabel.toLowerCase()}`;

              return (
                <button
                  key={page.pageNumber}
                  type="button"
                  onClick={() => {
                    onSelectPage(page.pageNumber);
                    onCloseMobile();
                  }}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`w-full text-left p-3 rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                    isCurrent
                      ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]'
                      : 'bg-white border-transparent hover:bg-[#F9FAFB] hover:border-[#E5E7EB] text-[#111827]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold tabular-nums mb-1">
                    <span>
                      {unitLabel} {page.pageNumber}
                    </span>
                    <span className="font-normal text-[#6B7280]">
                      {page.sentences.length} sentences
                    </span>
                  </div>
                  <p className="text-xs text-[#4B5563] line-clamp-2 leading-relaxed">
                    {previewText}
                  </p>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="p-3 border-b border-[#F3F4F6] space-y-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find in document..."
                  aria-label="Search document"
                  className="w-full pl-8 pr-8 py-2 text-xs bg-[#F9FAFB] border border-[#E5E7EB] rounded-lg text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#2563EB] focus:bg-white"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#111827] p-0.5"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              {query.trim() && (
                <div className="text-[11px] text-[#6B7280] tabular-nums">
                  {matches.length === 0
                    ? 'No matches found'
                    : `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {!query.trim() ? (
                <p className="text-xs text-[#6B7280] px-1 py-4">
                  Type a word or phrase to search across all {document.numPages}{' '}
                  {unitsLabel.toLowerCase()}.
                </p>
              ) : (
                matches.map((match) => {
                  const before = match.snippet.slice(0, match.matchStart);
                  const hit = match.snippet.slice(
                    match.matchStart,
                    match.matchStart + match.matchLength
                  );
                  const after = match.snippet.slice(
                    match.matchStart + match.matchLength
                  );

                  return (
                    <button
                      key={match.id}
                      type="button"
                      onClick={() => {
                        onSelectSearchMatch(match);
                        onCloseMobile();
                      }}
                      className="w-full text-left p-2.5 rounded-lg border border-transparent hover:bg-[#F9FAFB] hover:border-[#E5E7EB] transition-colors space-y-1 focus-visible:outline-2 focus-visible:outline-[#2563EB]"
                    >
                      <div className="text-[11px] font-mono font-medium text-[#2563EB] tabular-nums">
                        {unitLabel} {match.pageNumber}
                      </div>
                      <p className="text-xs text-[#374151] leading-relaxed">
                        {before}
                        <mark className="bg-[#FEF08A] text-[#111827] rounded px-0.5">
                          {hit}
                        </mark>
                        {after}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
