import { memo, useEffect, useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import type {
  ExtractedPage,
  PlaybackStatus,
  SentenceSegment,
} from '../types/pdf';

interface TranscriptViewProps {
  pages: ExtractedPage[];
  currentPageNumber: number;
  activeGlobalSentenceIndex: number;
  activeWordRange: { start: number; end: number } | null;
  playbackStatus: PlaybackStatus;
  autoScroll: boolean;
  resumeScrollNonce?: number;
  unitLabel?: string;
  onSelectSentence: (globalIndex: number) => void;
  onReadPage: (pageNumber: number) => void;
  onSelectPage?: (pageNumber: number) => void;
}

interface SentenceButtonProps {
  sentence: SentenceSegment;
  isHeading: boolean;
  isActive: boolean;
  isPlaying: boolean;
  wordRange: { start: number; end: number } | null;
  activeRef?: React.RefObject<HTMLSpanElement | null>;
  onSelectSentence: (globalIndex: number) => void;
}

const SentenceButton = memo(function SentenceButton({
  sentence,
  isHeading,
  isActive,
  isPlaying,
  wordRange,
  activeRef,
  onSelectSentence,
}: SentenceButtonProps) {
  return (
    <span
      ref={isActive ? activeRef : undefined}
      role="button"
      tabIndex={0}
      onClick={() => onSelectSentence(sentence.globalIndex)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectSentence(sentence.globalIndex);
        }
      }}
      data-sentence-active={isActive ? 'true' : 'false'}
      className={`inline cursor-pointer rounded-sm box-decoration-clone px-0.5 py-px transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
        isHeading
          ? 'font-semibold text-[#111827] dark:text-[#F9FAFB] text-[1.22em] leading-snug'
          : ''
      } ${
        isPlaying
          ? 'leaf-sentence-playing'
          : isActive
            ? 'leaf-sentence-active'
            : 'hover:bg-[#F3F4F6] dark:hover:bg-[#23262F]'
      }`}
    >
      {wordRange ? (
        <>
          {sentence.text.slice(0, wordRange.start)}
          <mark className="leaf-word-mark font-semibold rounded-sm px-0.5">
            {sentence.text.slice(wordRange.start, wordRange.end)}
          </mark>
          {sentence.text.slice(wordRange.end)}
        </>
      ) : (
        sentence.text
      )}
    </span>
  );
});

export function TranscriptView({
  pages,
  currentPageNumber,
  activeGlobalSentenceIndex,
  activeWordRange,
  playbackStatus,
  autoScroll,
  resumeScrollNonce = 0,
  unitLabel = 'Page',
  onSelectSentence,
  onReadPage,
  onSelectPage,
}: TranscriptViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeSentenceRef = useRef<HTMLSpanElement | null>(null);
  const prevPageRef = useRef<number>(currentPageNumber);

  // Render only the active chapter/page so long EPUBs stay smooth instead of mounting 10,000+ buttons.
  const activePage = useMemo(
    () => pages.find((p) => p.pageNumber === currentPageNumber) ?? pages[0] ?? null,
    [pages, currentPageNumber]
  );

  const lastResumeNonceRef = useRef<number>(0);

  useEffect(() => {
    if (!autoScroll || playbackStatus !== 'playing') return;
    if (activeSentenceRef.current) {
      activeSentenceRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeGlobalSentenceIndex, autoScroll, playbackStatus]);

  useEffect(() => {
    if (resumeScrollNonce <= 0 || resumeScrollNonce === lastResumeNonceRef.current) {
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      if (activeSentenceRef.current) {
        activeSentenceRef.current.scrollIntoView({
          behavior: 'auto',
          block: 'center',
        });
        lastResumeNonceRef.current = resumeScrollNonce;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [resumeScrollNonce, activeGlobalSentenceIndex, currentPageNumber]);

  useEffect(() => {
    if (prevPageRef.current !== currentPageNumber) {
      prevPageRef.current = currentPageNumber;
      if (playbackStatus !== 'playing') {
        scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      }
    }
  }, [currentPageNumber, playbackStatus]);

  if (!activePage) return null;

  const hasPrev = activePage.pageNumber > 1;
  const hasNext = activePage.pageNumber < pages.length;

  return (
    <div
      ref={scrollContainerRef}
      className="flex-1 overflow-y-auto bg-[#F7F7F8] dark:bg-[#0F1115] px-4 sm:px-8 py-8"
    >
      <div className="max-w-3xl mx-auto space-y-6">
        <section
          aria-labelledby={`transcript-page-${activePage.pageNumber}`}
          className="bg-white dark:bg-[#17191E] border border-[#E5E7EB] dark:border-[#272A32] rounded-xl p-6 sm:p-10 space-y-5"
        >
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#F3F4F6] dark:border-[#23262F]">
            <h2
              id={`transcript-page-${activePage.pageNumber}`}
              className="text-xs font-semibold text-[#6B7280] dark:text-[#9CA3AF] font-mono tabular-nums truncate"
            >
              {unitLabel} {activePage.pageNumber}
              {pages.length > 1 ? ` of ${pages.length}` : ''}
              {activePage.chapterTitle ? ` · ${activePage.chapterTitle}` : ''} ·{' '}
              {activePage.sentences.length} sentences
            </h2>

            <button
              type="button"
              onClick={() => onReadPage(activePage.pageNumber)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] dark:text-[#60A5FA] hover:text-[#1D4ED8] dark:hover:text-[#93C5FD] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2563EB] rounded px-2 py-1"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              <span>
                Read {unitLabel} {activePage.pageNumber}
              </span>
            </button>
          </div>

          {activePage.sentences.length === 0 ? (
            <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF] italic">
              No selectable or embedded text detected on this {unitLabel.toLowerCase()}.
            </p>
          ) : activePage.paragraphs && activePage.paragraphs.length > 0 ? (
            <div
              className="leading-[1.8] text-[#1F2937] dark:text-[#E5E7EB] space-y-4"
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: 'var(--leaf-reader-font-size, 17px)',
              }}
            >
              {activePage.paragraphs.map((block, bIdx) => {
                const blockSentences = activePage.sentences.slice(
                  block.startIndexInPage,
                  block.endIndexInPage
                );
                return (
                  <p
                    key={`${activePage.pageNumber}-block-${bIdx}`}
                    className={block.isHeading ? 'pt-2 pb-0.5' : undefined}
                  >
                    {blockSentences.map((sentence, sIdx) => {
                      const isActive = sentence.globalIndex === activeGlobalSentenceIndex;
                      const isPlaying = isActive && playbackStatus === 'playing';
                      return (
                        <span key={sentence.id}>
                          <SentenceButton
                            sentence={sentence}
                            isHeading={Boolean(block.isHeading)}
                            isActive={isActive}
                            isPlaying={isPlaying}
                            wordRange={isPlaying ? activeWordRange : null}
                            activeRef={activeSentenceRef}
                            onSelectSentence={onSelectSentence}
                          />
                          {sIdx < blockSentences.length - 1 ? ' ' : null}
                        </span>
                      );
                    })}
                  </p>
                );
              })}
            </div>
          ) : (
            <p
              className="leading-[1.8] text-[#1F2937] dark:text-[#E5E7EB]"
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: 'var(--leaf-reader-font-size, 17px)',
              }}
            >
              {activePage.sentences.map((sentence, sIdx) => {
                const isActive = sentence.globalIndex === activeGlobalSentenceIndex;
                const isPlaying = isActive && playbackStatus === 'playing';
                return (
                  <span key={sentence.id}>
                    <SentenceButton
                      sentence={sentence}
                      isHeading={false}
                      isActive={isActive}
                      isPlaying={isPlaying}
                      wordRange={isPlaying ? activeWordRange : null}
                      activeRef={activeSentenceRef}
                      onSelectSentence={onSelectSentence}
                    />
                    {sIdx < activePage.sentences.length - 1 ? ' ' : null}
                  </span>
                );
              })}
            </p>
          )}
        </section>

        {pages.length > 1 && onSelectPage && (
          <div className="flex items-center justify-between gap-4 pb-4">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={() => onSelectPage(activePage.pageNumber - 1)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E5E7EB] dark:border-[#272A32] bg-white dark:bg-[#17191E] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F9FAFB] dark:hover:bg-[#23262F] disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Previous {unitLabel}</span>
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={() => onSelectPage(activePage.pageNumber + 1)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#E5E7EB] dark:border-[#272A32] bg-white dark:bg-[#17191E] text-[#374151] dark:text-[#D1D5DB] hover:bg-[#F9FAFB] dark:hover:bg-[#23262F] disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <span>Next {unitLabel}</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
