import type { PDFDocumentProxy } from 'pdfjs-dist';
import type DjVuDocument from 'djvujs-dist/library/src/DjVuDocument.js';
import type {
  DocumentFormat,
  ExtractedPage,
  LoadedPdfDocument,
  RawTextItem,
} from '../types/pdf';
import {
  buildEbookDocument,
  detectFormatFromNameAndHeader,
  extractBlocksFromHtml,
  stripDocumentExtension,
  type StructuredBlock,
} from './ebookHtml';
import { extractEpubCoverDataUrl } from './coverExtractor';
import { loadPdfFromBytes } from './pdfEngine';
import { buildPageSentences, countWords } from './textSegmentation';

export interface LoadedDocumentResult {
  document: LoadedPdfDocument;
  format: DocumentFormat;
  pdfProxy: PDFDocumentProxy | null;
  djvuDoc: DjVuDocument | null;
  author?: string;
  coverDataUrl?: string;
}

async function tryExtractEmbeddedCover(
  loader: () => Promise<string | undefined> | string | undefined
): Promise<string | undefined> {
  try {
    const raw = await loader();
    if (!raw || typeof raw !== 'string') return undefined;
    if (raw.startsWith('data:image/')) return raw;
    if (raw.startsWith('blob:')) {
      const res = await fetch(raw);
      const blob = await res.blob();
      return await new Promise<string | undefined>((resolve) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(typeof reader.result === 'string' ? reader.result : undefined);
        reader.onerror = () => resolve(undefined);
        reader.readAsDataURL(blob);
      });
    }
    return undefined;
  } catch {
    return undefined;
  }
}

async function loadEpubDocument(
  file: File,
  meta: { id: string; title: string; fileName: string; fileSizeBytes: number },
  skipCover = false
): Promise<{ document: LoadedPdfDocument; author?: string; coverDataUrl?: string }> {
  const { initEpubFile } = await import('@lingo-reader/epub-parser');
  // Absolute virtual dir avoids path-browserify calling process.cwd() on relative "./images".
  const epub = await initEpubFile(file, '/images');
  try {
    const metadata = epub.getMetadata();
    const author = Array.isArray(metadata?.creator)
      ? metadata.creator
          .map((c) => (typeof c === 'string' ? c : c?.contributor))
          .filter(Boolean)
          .join(', ')
      : undefined;
    const coverDataUrl = skipCover ? undefined : await extractEpubCoverDataUrl(file);
    const spine = epub.getSpine();
    const chapters: Array<{ title?: string; blocks: StructuredBlock[] }> = [];

    for (const item of spine) {
      const chapter = await epub.loadChapter(item.id);
      if (!chapter?.html) continue;
      const blocks = extractBlocksFromHtml(chapter.html);
      if (blocks.length > 0) {
        chapters.push({ blocks });
      }
    }

    if (chapters.length === 0) {
      throw new Error(
        'No readable text found in this EPUB. If the book has DRM protection, please use a DRM-free copy.'
      );
    }

    return {
      document: buildEbookDocument(chapters, {
        ...meta,
        title: metadata?.title?.trim() || meta.title,
        format: 'epub',
      }),
      author: author?.trim() || undefined,
      coverDataUrl,
    };
  } finally {
    epub.destroy();
  }
}

async function extractMobiChapters(
  parser: {
    getMetadata(): { title?: string; author?: string[] };
    getSpine(): Array<{ id: string }>;
    loadChapter(id: string): { html: string } | undefined;
    getCoverImage?: () => string | undefined;
    destroy(): void;
  },
  meta: { id: string; title: string; fileName: string; fileSizeBytes: number },
  format: 'mobi' | 'azw' | 'azw3',
  skipCover = false
): Promise<{ document: LoadedPdfDocument; author?: string; coverDataUrl?: string }> {
  try {
    const metadata = parser.getMetadata();
    const author = Array.isArray(metadata?.author)
      ? metadata.author.filter(Boolean).join(', ')
      : undefined;
    const coverDataUrl = skipCover
      ? undefined
      : await tryExtractEmbeddedCover(() => parser.getCoverImage?.());
    const spine = parser.getSpine();
    const chapters: Array<{ title?: string; blocks: StructuredBlock[] }> = [];

    for (const item of spine) {
      const chapter = parser.loadChapter(item.id);
      if (!chapter?.html) continue;
      const blocks = extractBlocksFromHtml(chapter.html);
      if (blocks.length > 0) {
        chapters.push({ blocks });
      }
    }

    if (chapters.length === 0) {
      throw new Error(
        'No readable text found. DRM-protected Kindle files cannot be opened directly.'
      );
    }

    return {
      document: buildEbookDocument(chapters, {
        ...meta,
        title: metadata?.title?.trim() || meta.title,
        format,
      }),
      author: author?.trim() || undefined,
      coverDataUrl,
    };
  } finally {
    parser.destroy();
  }
}

async function loadKindleDocument(
  file: File,
  format: 'mobi' | 'azw' | 'azw3',
  meta: { id: string; title: string; fileName: string; fileSizeBytes: number },
  skipCover = false
): Promise<{ document: LoadedPdfDocument; author?: string; coverDataUrl?: string }> {
  const { initKf8File, initMobiFile } = await import('@lingo-reader/mobi-parser');

  // AZW3 is primarily KF8; MOBI/AZW are primarily PalmDOC/MOBI, with cross-fallback for dual-format books
  const tryKf8First = format === 'azw3';
  const attempts: Array<
    () => Promise<{ document: LoadedPdfDocument; author?: string; coverDataUrl?: string }>
  > = tryKf8First
    ? [
        async () => extractMobiChapters(await initKf8File(file, '/images'), meta, format, skipCover),
        async () => extractMobiChapters(await initMobiFile(file, '/images'), meta, format, skipCover),
      ]
    : [
        async () => extractMobiChapters(await initMobiFile(file, '/images'), meta, format, skipCover),
        async () => extractMobiChapters(await initKf8File(file, '/images'), meta, format, skipCover),
      ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (err) {
      lastErr = err;
    }
  }

  const hint =
    lastErr instanceof Error && /DRM/i.test(lastErr.message)
      ? lastErr.message
      : `Could not read this .${format} file. Make sure it is a DRM-free Kindle/MOBI ebook.`;
  throw new Error(hint);
}

async function loadDjVuDocument(
  bytes: Uint8Array,
  meta: { id: string; title: string; fileName: string; fileSizeBytes: number }
): Promise<{ document: LoadedPdfDocument; djvuDoc: DjVuDocument }> {
  const { default: DjVuDocumentClass } = await import(
    'djvujs-dist/library/src/DjVuDocument.js'
  );
  const buffer = bytes.slice().buffer;
  const djvuDoc = new DjVuDocumentClass(buffer);
  const numPages = djvuDoc.getPagesQuantity();
  if (!numPages || numPages <= 0) {
    throw new Error('This DjVu file appears to be empty.');
  }

  const pages: ExtractedPage[] = [];
  let globalIndex = 0;
  let totalWords = 0;

  for (let pageNumber = 1; pageNumber <= numPages; pageNumber++) {
    const page = await djvuDoc.getPage(pageNumber);
    const width = Math.max(1, page.getWidth());
    const height = Math.max(1, page.getHeight());
    const zones = page.getNormalizedTextZones();

    let rawItems: RawTextItem[] = [];
    if (zones && zones.length > 0) {
      rawItems = zones
        .filter((z) => z.text && z.text.trim().length > 0)
        .map((z) => ({
          str: z.text,
          nx: Math.max(0, Math.min(1, z.x / width)),
          ny: Math.max(0, Math.min(1, z.y / height)),
          nw: Math.max(0, Math.min(1, z.width / width)),
          nh: Math.max(0, Math.min(1, z.height / height)),
        }));
    }

    if (rawItems.length === 0) {
      const plainText = (page.getText() || '').replace(/\s+/g, ' ').trim();
      if (plainText) {
        rawItems = [
          {
            str: plainText,
            nx: 0.05,
            ny: 0.05,
            nw: 0.9,
            nh: 0.9,
          },
        ];
      }
    }

    const { fullText, sentences } = buildPageSentences(
      rawItems,
      pageNumber,
      globalIndex
    );
    globalIndex += sentences.length;
    totalWords += sentences.reduce((sum, s) => sum + countWords(s.text), 0);

    pages.push({
      pageNumber,
      width,
      height,
      fullText,
      sentences,
    });
  }

  return {
    document: {
      id: meta.id,
      title: meta.title,
      fileName: meta.fileName,
      fileSizeBytes: meta.fileSizeBytes,
      numPages,
      pages,
      totalSentences: globalIndex,
      totalWords,
      format: 'djvu',
    },
    djvuDoc,
  };
}

export async function loadAnyDocumentFile(
  file: File,
  options?: { skipCover?: boolean }
): Promise<LoadedDocumentResult> {
  const headerBuf = await file.slice(0, 128).arrayBuffer();
  const header = new Uint8Array(headerBuf);
  const format = detectFormatFromNameAndHeader(file.name, header);

  if (!format) {
    throw new Error(
      'Unsupported file format. Please choose a PDF, EPUB, MOBI, AZW, AZW3, or DjVu (.djvu / .djv) file.'
    );
  }

  const meta = {
    id: `file-${Date.now()}`,
    title: stripDocumentExtension(file.name),
    fileName: file.name,
    fileSizeBytes: file.size,
  };

  if (format === 'pdf') {
    const buffer = await file.arrayBuffer();
    const result = await loadPdfFromBytes(new Uint8Array(buffer), meta);
    return {
      document: { ...result.document, format: 'pdf' },
      format: 'pdf',
      pdfProxy: result.proxy,
      djvuDoc: null,
    };
  }

  if (format === 'epub') {
    const { document, author, coverDataUrl } = await loadEpubDocument(
      file,
      meta,
      Boolean(options?.skipCover)
    );
    return { document, format: 'epub', pdfProxy: null, djvuDoc: null, author, coverDataUrl };
  }

  if (format === 'mobi' || format === 'azw' || format === 'azw3') {
    const { document, author, coverDataUrl } = await loadKindleDocument(
      file,
      format,
      meta,
      Boolean(options?.skipCover)
    );
    return { document, format, pdfProxy: null, djvuDoc: null, author, coverDataUrl };
  }

  const buffer = await file.arrayBuffer();
  const { document, djvuDoc } = await loadDjVuDocument(
    new Uint8Array(buffer),
    meta
  );
  return { document, format: 'djvu', pdfProxy: null, djvuDoc };
}
