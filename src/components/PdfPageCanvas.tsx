import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { ExtractedPage, PlaybackStatus } from '../types/pdf';
import { renderPdfPageToCanvas } from '../utils/pdfEngine';

interface PdfPageCanvasProps {
  proxy: PDFDocumentProxy;
  page: ExtractedPage;
  scale: number;
  activeGlobalSentenceIndex: number;
  playbackStatus: PlaybackStatus;
  autoScroll: boolean;
  onSelectSentence: (globalIndex: number) => void;
}

export function PdfPageCanvas({
  proxy,
  page,
  scale,
  activeGlobalSentenceIndex,
  playbackStatus,
  autoScroll,
  onSelectSentence,
}: PdfPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeBoxRef = useRef<HTMLButtonElement | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>({
    width: Math.floor(page.width * scale),
    height: Math.floor(page.height * scale),
  });
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const abortSignal = { cancelled: false };
    setRenderError(null);

    renderPdfPageToCanvas(proxy, page.pageNumber, canvas, scale, abortSignal)
      .then((dims) => {
        if (!abortSignal.cancelled && dims.width > 0) {
          setCanvasSize(dims);
        }
      })
      .catch(() => {
        if (!abortSignal.cancelled) {
          setRenderError('Could not render this PDF page.');
        }
      });

    return () => {
      abortSignal.cancelled = true;
    };
  }, [proxy, page.pageNumber, scale]);

  useEffect(() => {
    if (!autoScroll || playbackStatus !== 'playing') return;
    if (activeBoxRef.current) {
      activeBoxRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
        inline: 'nearest',
      });
    }
  }, [activeGlobalSentenceIndex, autoScroll, playbackStatus, page.pageNumber]);

  return (
    <div className="flex-1 overflow-auto bg-[#EFEFF1] dark:bg-[#0F1115] px-3 sm:px-8 py-5 sm:py-6">
      <div
        className="relative mx-auto bg-white border border-[#D1D5DB] dark:border-[#272A32] shadow-sm shrink-0"
        style={{
          width: `${canvasSize.width}px`,
          height: `${canvasSize.height}px`,
        }}
      >
        <canvas
          ref={canvasRef}
          data-testid="pdf-page-canvas"
          aria-label={`PDF page ${page.pageNumber}`}
          className="block"
        />

        {renderError && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/90 text-sm text-[#991B1B] p-6 text-center">
            {renderError}
          </div>
        )}

        {/* Interactive Sentence Bounding-Box Overlay */}
        <div
          className="absolute inset-0 pointer-events-none"
          aria-label={`Interactive text for page ${page.pageNumber}`}
        >
          {page.sentences.map((sentence) => {
            const isActive = sentence.globalIndex === activeGlobalSentenceIndex;
            const isPlaying = isActive && playbackStatus === 'playing';
            const preview =
              sentence.text.length > 72
                ? sentence.text.slice(0, 72) + '...'
                : sentence.text;

            return sentence.boxes.map((box, boxIdx) => {
              const left = box.nx * canvasSize.width;
              const top = box.ny * canvasSize.height;
              const width = Math.max(8, box.nw * canvasSize.width);
              const height = Math.max(10, box.nh * canvasSize.height);

              return (
                <button
                  key={`${sentence.id}-b${boxIdx}`}
                  ref={isActive && boxIdx === 0 ? activeBoxRef : undefined}
                  type="button"
                  onClick={() => onSelectSentence(sentence.globalIndex)}
                  aria-label={`Read sentence: ${preview}`}
                  data-sentence-active={isActive ? 'true' : 'false'}
                  style={{
                    left: `${left}px`,
                    top: `${top}px`,
                    width: `${width}px`,
                    height: `${height}px`,
                  }}
                  className={`absolute pointer-events-auto rounded-[2px] transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                    isPlaying
                      ? 'leaf-overlay-playing'
                      : isActive
                        ? 'bg-[#2563EB]/16 ring-1 ring-[#2563EB]/35'
                        : 'hover:bg-[#2563EB]/10'
                  }`}
                />
              );
            });
          })}
        </div>
      </div>
    </div>
  );
}
