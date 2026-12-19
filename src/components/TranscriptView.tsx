import { useEffect, useRef } from 'react';
import { Play } from 'lucide-react';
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
  unitLabel?: string;
  onSelectSentence: (globalIndex: number) => void;
  onReadPage: (pageNumber: number) => void;
}

export function TranscriptView({
  pages,
  currentPageNumber,
  activeGlobalSentenceIndex,
  activeWordRange,
  playbackStatus,
  autoScroll,
  unitLabel = 'Page',
  onSelectSentence,
  onReadPage,
}: TranscriptViewProps) {
  const activeSentenceRef = useRef<HTMLButtonElement | null>(null);
  const pageSectionRefs = useRef<Record<number, HTMLElement | null>>({});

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
    const target = pageSectionRefs.current[currentPageNumber];
    if (target && playbackStatus !== 'playing') {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [currentPageNumber, playbackStatus]);

  const renderSentenceButton = (sentence: SentenceSegment, isHeading = false) => {
    const isActive = sentence.globalIndex === activeGlobalSentenceIndex;
    const isPlaying = isActive && playbackStatus === 'playing';
    const wordRange = isPlaying ? activeWordRange : null;

    return (
      <button
        key={sentence.id}
        ref={isActive ? activeSentenceRef : undefined}
        type="button"
        onClick={() => onSelectSentence(sentence.globalIndex)}
        data-sentence-active={isActive ? 'true' : 'false'}
        className={`inline text-left rounded px-1 -mx-0.5 mr-1.5 py-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
          isHeading ? 'font-semibold text-[#111827] text-xl leading-snug' : ''
        } ${
          isPlaying
            ? 'bg-[#FEF08A]/65 text-[#111827]'
            : isActive
              ? 'bg-[#EFF6FF] text-[#1E3A8A] ring-1 ring-[#BFDBFE]'
              : 'hover:bg-[#F3F4F6]'
        }`}
      >
        {wordRange ? (
          <>
            <span>{sentence.text.slice(0, wordRange.start)}</span>
            <mark className="bg-[#2563EB]/20 text-[#1E3A8A] font-semibold rounded px-0.5">
              {sentence.text.slice(wordRange.start, wordRange.end)}
            </mark>
            <span>{sentence.text.slice(wordRange.end)}</span>
          </>
        ) : (
          sentence.text
        )}
      </button>
    );
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#F7F7F8] px-4 sm:px-8 py-8">
      <div className="max-w-3xl mx-auto space-y-8">
        {pages.map((page) => (
          <section
            key={page.pageNumber}
            ref={(el) => {
              pageSectionRefs.current[page.pageNumber] = el;
            }}
            aria-labelledby={`transcript-page-${page.pageNumber}`}
            className="bg-white border border-[#E5E7EB] rounded-xl p-6 sm:p-10 space-y-5"
          >
            <div className="flex items-center justify-between gap-4 pb-3 border-b border-[#F3F4F6]">
              <h2
                id={`transcript-page-${page.pageNumber}`}
                className="text-xs font-semibold text-[#6B7280] font-mono tabular-nums truncate"
              >
                {unitLabel} {page.pageNumber}
                {page.chapterTitle ? ` · ${page.chapterTitle}` : ''} ·{' '}
                {page.sentences.length} sentences
              </h2>

              <button
                type="button"
                onClick={() => onReadPage(page.pageNumber)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2563EB] rounded px-2 py-1"
              >
                <Play className="w-3 h-3" aria-hidden="true" />
                <span>
                  Read {unitLabel} {page.pageNumber}
                </span>
              </button>
            </div>

            {page.sentences.length === 0 ? (
              <p className="text-sm text-[#6B7280] italic">
                No selectable or embedded text detected on this {unitLabel.toLowerCase()}.
              </p>
            ) : page.paragraphs && page.paragraphs.length > 0 ? (
              <div
                className="text-[17px] leading-[1.8] text-[#1F2937] space-y-4"
                style={{ fontFamily: 'var(--font-serif)' }}
              >
                {page.paragraphs.map((block, bIdx) => {
                  const blockSentences = page.sentences.slice(
                    block.startIndexInPage,
                    block.endIndexInPage
                  );
                  return (
                    <div
                      key={`${page.pageNumber}-block-${bIdx}`}
                      className={block.isHeading ? 'pt-2 pb-0.5' : undefined}
                    >
                      {blockSentences.map((sentence) =>
                        renderSentenceButton(sentence, block.isHeading)
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                className="text-[17px] leading-[1.8] text-[#1F2937] space-y-1"
                style={{ fontFamily: 'var(--font-serif)' }}
              >
                {page.sentences.map((sentence) => renderSentenceButton(sentence))}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
