import type { DocumentFormat } from './pdf.ts';

export type AppTab = 'library' | 'recent' | 'settings';

export type LibraryCategory =
  | 'all'
  | 'pdf'
  | 'epub'
  | 'mobi'
  | 'azw'
  | 'djvu'
  | 'favourites';

export type HighlightColorId = 'amber' | 'blue' | 'emerald' | 'rose' | 'violet';

export interface HighlightColorPreset {
  id: HighlightColorId;
  label: string;
  swatch: string;
  playingBg: string;
  playingRing: string;
  playingText: string;
  activeBg: string;
  activeRing: string;
  activeText: string;
  wordBg: string;
  wordText: string;
  overlayPlayingBg: string;
  overlayPlayingRing: string;
}

export const HIGHLIGHT_COLORS: HighlightColorPreset[] = [
  {
    id: 'amber',
    label: 'Amber',
    swatch: '#FACC15',
    playingBg: 'rgba(250, 204, 21, 0.36)',
    playingRing: 'rgba(202, 138, 4, 0.45)',
    playingText: '#111827',
    activeBg: 'rgba(254, 249, 195, 0.85)',
    activeRing: 'rgba(234, 179, 8, 0.4)',
    activeText: '#713F12',
    wordBg: 'rgba(217, 119, 6, 0.24)',
    wordText: '#78350F',
    overlayPlayingBg: 'rgba(250, 204, 21, 0.38)',
    overlayPlayingRing: 'rgba(202, 138, 4, 0.5)',
  },
  {
    id: 'blue',
    label: 'Blue',
    swatch: '#3B82F6',
    playingBg: 'rgba(59, 130, 246, 0.18)',
    playingRing: 'rgba(37, 99, 235, 0.38)',
    playingText: '#111827',
    activeBg: 'rgba(239, 246, 255, 0.95)',
    activeRing: 'rgba(147, 197, 253, 0.8)',
    activeText: '#1E3A8A',
    wordBg: 'rgba(37, 99, 235, 0.22)',
    wordText: '#1E3A8A',
    overlayPlayingBg: 'rgba(59, 130, 246, 0.26)',
    overlayPlayingRing: 'rgba(37, 99, 235, 0.5)',
  },
  {
    id: 'emerald',
    label: 'Green',
    swatch: '#10B981',
    playingBg: 'rgba(16, 185, 129, 0.2)',
    playingRing: 'rgba(5, 150, 105, 0.4)',
    playingText: '#111827',
    activeBg: 'rgba(236, 253, 245, 0.95)',
    activeRing: 'rgba(110, 231, 183, 0.8)',
    activeText: '#065F46',
    wordBg: 'rgba(5, 150, 105, 0.22)',
    wordText: '#064E3B',
    overlayPlayingBg: 'rgba(16, 185, 129, 0.28)',
    overlayPlayingRing: 'rgba(5, 150, 105, 0.5)',
  },
  {
    id: 'rose',
    label: 'Rose',
    swatch: '#F43F5E',
    playingBg: 'rgba(244, 63, 94, 0.16)',
    playingRing: 'rgba(225, 29, 72, 0.36)',
    playingText: '#111827',
    activeBg: 'rgba(255, 241, 242, 0.95)',
    activeRing: 'rgba(253, 164, 175, 0.85)',
    activeText: '#881337',
    wordBg: 'rgba(225, 29, 72, 0.2)',
    wordText: '#881337',
    overlayPlayingBg: 'rgba(244, 63, 94, 0.25)',
    overlayPlayingRing: 'rgba(225, 29, 72, 0.45)',
  },
  {
    id: 'violet',
    label: 'Violet',
    swatch: '#8B5CF6',
    playingBg: 'rgba(139, 92, 246, 0.18)',
    playingRing: 'rgba(124, 58, 237, 0.38)',
    playingText: '#111827',
    activeBg: 'rgba(245, 243, 255, 0.95)',
    activeRing: 'rgba(196, 181, 253, 0.85)',
    activeText: '#4C1D95',
    wordBg: 'rgba(124, 58, 237, 0.2)',
    wordText: '#4C1D95',
    overlayPlayingBg: 'rgba(139, 92, 246, 0.26)',
    overlayPlayingRing: 'rgba(124, 58, 237, 0.5)',
  },
];

export interface AppSettings {
  darkMode: boolean;
  defaultVoiceURI: string;
  textSizePx: number;
  defaultZoom: number;
  highlightColor: HighlightColorId;
  defaultRate: number;
  defaultAutoScroll: boolean;
}

export type BookSource = 'folder' | 'upload' | 'sample';

export interface LibraryBook {
  id: string;
  title: string;
  author?: string;
  authors?: string[];
  publisher?: string;
  year?: string;
  fileName: string;
  format: DocumentFormat;
  fileSizeBytes: number;
  source: BookSource;
  /** Local filesystem path (Tauri watched folders only). */
  filePath?: string;
  /** ID of the built-in sample document spec. */
  sampleId?: string;
  /** Folder label for browser folder imports. */
  folderName?: string;
  /** Remote cover URL (https) or small inline data URL (prefer IndexedDB key for large custom covers). */
  coverUrl?: string;
  /** Whether a custom cover blob/dataUrl is saved in IndexedDB under `cover:<id>`. */
  hasStoredCover?: boolean;
  synopsis?: string;
  favourite: boolean;
  markedAsRead: boolean;
  hasStartedReading: boolean;
  lastOpenedAt?: number;
  lastPageNumber?: number;
  lastSentenceIndex?: number;
  lastSentenceText?: string;
  totalSentences?: number;
  totalPages?: number;
  addedAt: number;
}

export interface BookMetadataCandidate {
  id: string;
  title: string;
  author?: string;
  publisher?: string;
  year?: string;
  synopsis?: string;
  coverUrl?: string;
  source: 'Open Library' | 'Google Books';
}
