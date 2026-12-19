export type DocumentFormat = 'pdf' | 'epub' | 'mobi' | 'azw' | 'azw3' | 'djvu';

export interface NormalizedBox {
  nx: number;
  ny: number;
  nw: number;
  nh: number;
}

export interface RawTextItem {
  str: string;
  nx: number;
  ny: number;
  nw: number;
  nh: number;
  hasEOL?: boolean;
}

export interface SentenceSegment {
  id: string;
  pageNumber: number;
  indexInPage: number;
  globalIndex: number;
  text: string;
  boxes: NormalizedBox[];
}

export interface ParagraphBlock {
  isHeading: boolean;
  startIndexInPage: number;
  endIndexInPage: number;
}

export interface ExtractedPage {
  pageNumber: number;
  width: number;
  height: number;
  fullText: string;
  sentences: SentenceSegment[];
  chapterTitle?: string;
  paragraphs?: ParagraphBlock[];
}

export interface LoadedPdfDocument {
  id: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  numPages: number;
  pages: ExtractedPage[];
  totalSentences: number;
  totalWords: number;
  format?: DocumentFormat;
}

export interface SearchMatch {
  id: string;
  pageNumber: number;
  sentenceIndexInPage: number;
  globalSentenceIndex: number;
  snippet: string;
  matchStart: number;
  matchLength: number;
}

export type ReaderViewMode = 'pdf' | 'transcript';

export type PlaybackStatus = 'idle' | 'playing' | 'paused';
