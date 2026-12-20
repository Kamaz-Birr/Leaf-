import { useEffect, useState } from 'react';
import type { LibraryBook } from '../types/library';
import { formatDisplayLabel } from '../utils/ebookHtml';
import {
  getCachedCoverSync,
  loadStoredCoverCached,
  sanitizeImageUrl,
} from '../utils/libraryStore';

const COVER_PALETTES = [
  'from-[#1E293B] via-[#283548] to-[#0F172A] text-[#F8FAFC]',
  'from-[#3F2E27] via-[#513B32] to-[#261B16] text-[#FDF8F4]',
  'from-[#1F3A3D] via-[#284C50] to-[#132628] text-[#F0FDFD]',
  'from-[#2D3047] via-[#3A3E5B] to-[#1B1D2E] text-[#F5F6FA]',
  'from-[#3B2F2F] via-[#53423D] to-[#241D1B] text-[#FAF5F0]',
  'from-[#263849] via-[#314A60] to-[#16232F] text-[#F1F5F9]',
  'from-[#2E3A2F] via-[#3C4D3E] to-[#1B231C] text-[#F2F7F2]',
];

function hashTitleToPalette(title: string): string {
  let hash = 5381;
  for (let i = 0; i < title.length; i++) {
    hash = ((hash << 5) + hash) ^ title.charCodeAt(i);
  }
  hash = Math.abs(hash ^ (title.length * 2654435761));
  return COVER_PALETTES[hash % COVER_PALETTES.length];
}

interface BookCoverProps {
  book: Pick<LibraryBook, 'title' | 'author' | 'format' | 'coverUrl'> & {
    id?: string;
    hasStoredCover?: boolean;
  };
  className?: string;
  compact?: boolean;
}

export function BookCover({ book, className = '', compact = false }: BookCoverProps) {
  const inlineSafeUrl = sanitizeImageUrl(book.coverUrl);
  const needsLazyLoad = Boolean(!inlineSafeUrl && book.hasStoredCover && book.id);
  const [lazyUrl, setLazyUrl] = useState<string | undefined>(() =>
    needsLazyLoad && book.id ? getCachedCoverSync(book.id) : undefined
  );
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [inlineSafeUrl, lazyUrl]);

  useEffect(() => {
    if (!needsLazyLoad || !book.id) {
      setLazyUrl(undefined);
      return;
    }
    const syncHit = getCachedCoverSync(book.id);
    if (syncHit) {
      setLazyUrl(syncHit);
      return;
    }
    let cancelled = false;
    void loadStoredCoverCached(book.id).then((loaded) => {
      if (!cancelled) {
        setLazyUrl(sanitizeImageUrl(loaded));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [needsLazyLoad, book.id]);

  const safeUrl = inlineSafeUrl ?? lazyUrl;
  const palette = hashTitleToPalette(book.title);
  const formatLabel = formatDisplayLabel(book.format);

  if (safeUrl && !imgFailed) {
    return (
      <div className={`relative w-full h-full overflow-hidden bg-[#E5E7EB] dark:bg-[#23262F] ${className}`}>
        <img
          src={safeUrl}
          alt={`Cover for ${book.title}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
        {/* Subtle book spine crease */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-[6px] bg-gradient-to-r from-black/22 via-white/10 to-transparent"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-gradient-to-br ${palette} flex flex-col justify-between ${
        compact ? 'p-2.5' : 'p-4 sm:p-5'
      } ${className}`}
    >
      {/* Subtle paper-binding spine edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/30 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-2.5 border border-white/15 rounded-[2px]"
      />

      <div className="relative z-10 flex items-center justify-between gap-2 pl-1">
        <span
          className={`font-mono uppercase tracking-[0.16em] opacity-75 ${
            compact ? 'text-[8px]' : 'text-[10px]'
          }`}
        >
          {formatLabel}
        </span>
      </div>

      <div className="relative z-10 pl-1 my-auto py-2">
        <div
          style={{ fontFamily: 'var(--font-serif)' }}
          className={`font-semibold leading-tight tracking-tight text-balance line-clamp-4 ${
            compact ? 'text-[11px]' : 'text-base sm:text-lg'
          }`}
        >
          {book.title}
        </div>
      </div>

      <div className="relative z-10 pl-1">
        <div
          className={`opacity-75 truncate ${
            compact ? 'text-[9px]' : 'text-[11px] font-medium'
          }`}
        >
          {book.author || 'Leaf Library'}
        </div>
      </div>
    </div>
  );
}
