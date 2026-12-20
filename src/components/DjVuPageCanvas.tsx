import { useEffect, useRef, useState } from 'react';
import type DjVuDocument from 'djvujs-dist/library/src/DjVuDocument.js';
import type { ExtractedPage, PlaybackStatus } from '../types/pdf';

interface DjVuPageCanvasProps {
  djvuDoc: DjVuDocument;
  page: ExtractedPage;
  scale: number;
  activeGlobalSentenceIndex: number;
  playbackStatus: PlaybackStatus;
  autoScroll: boolean;
  onSelectSentence: (globalIndex: number) => void;
}

export function DjVuPageCanvas({
  djvuDoc,
  page,
  scale,
  activeGlobalSentenceIndex,
  playbackStatus,
  autoScroll,
  onSelectSentence,
}: DjVuPageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeOverlayRef = useRef<HTMLButtonElement | null>(null);
  const [rendering, setRendering] = useState(false);

  // Normalize display width around standard reading page width (612pt * scale)
  const displayWidth = Math.round(612 * scale);
  const aspectRatio =
    page.width > 0 ? page.height / page.width : 792 / 612;
  const displayHeight = Math.round(displayWidth * aspectRatio);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    setRendering(true);
    djvuDoc
      .getPage(page.pageNumber)
      .then((djvuPage) => {
        if (cancelled) return;
        const imageData = djvuPage.getImageData(true);
        if (cancelled) return;
        canvas.width = imageData.width;
        canvas.height = imageData.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.putImageData(imageData, 0, 0);
        }
      })
      .catch(() => {
        // Ignore transient decode cancellations
      })
      .finally(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [djvuDoc, page.pageNumber]);

  useEffect(() => {
    if (!autoScroll || playbackStatus !== 'playing') return;
    if (activeOverlayRef.current) {
      activeOverlayRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeGlobalSentenceIndex, autoScroll, playbackStatus]);

  return (
    <div className="flex-1 overflow-auto bg-[#EFEFF1] dark:bg-[#0F1115] p-4 sm:p-8 flex justify-center items-start">
      <div
        className="relative bg-white border border-[#E5E7EB] dark:border-[#272A32] shadow-[0_2px_12px_rgba(17,24,39,0.06)] rounded-xs shrink-0 mx-auto"
        style={{ width: `${displayWidth}px`, height: `${displayHeight}px` }}
      >
        <canvas
          ref={canvasRef}
          className="block w-full h-full"
          aria-label={`DjVu page ${page.pageNumber}`}
        />

        {rendering && (
          <div className="absolute inset-0 bg-white/75 flex items-center justify-center text-xs font-medium text-[#6B7280]">
            Rendering DjVu page {page.pageNumber}...
          </div>
        )}

        <div className="absolute inset-0">
          {page.sentences.map((sentence) => {
            const isActive =
              sentence.globalIndex === activeGlobalSentenceIndex;
            const isPlaying = isActive && playbackStatus === 'playing';
            const boxes =
              sentence.boxes.length > 0 ? sentence.boxes : [];

            return boxes.map((box, boxIdx) => (
              <button
                key={`${sentence.id}-b${boxIdx}`}
                ref={isActive && boxIdx === 0 ? activeOverlayRef : undefined}
                type="button"
                aria-label={`Read sentence: ${sentence.text.slice(0, 80)}`}
                onClick={() => onSelectSentence(sentence.globalIndex)}
                className={`absolute rounded-[2px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                  isPlaying
                    ? 'leaf-overlay-playing'
                    : isActive
                      ? 'bg-[#DBEAFE]/45 ring-1 ring-[#3B82F6]/50'
                      : 'hover:bg-[#2563EB]/10'
                }`}
                style={{
                  left: `${box.nx * 100}%`,
                  top: `${box.ny * 100}%`,
                  width: `${Math.max(1, box.nw * 100)}%`,
                  height: `${Math.max(1, box.nh * 100)}%`,
                }}
              />
            ));
          })}
        </div>
      </div>
    </div>
  );
}
