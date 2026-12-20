import type {
  DocumentFormat,
  ExtractedPage,
  LoadedPdfDocument,
  ParagraphBlock,
  SentenceSegment,
} from '../types/pdf.ts';
import {
  MAX_TTS_SEGMENT_CHARS,
  countWords,
  splitSentenceRanges,
} from './textSegmentation.ts';

export interface StructuredBlock {
  text: string;
  isHeading: boolean;
}

export const SUPPORTED_FILE_EXTENSIONS = [
  '.pdf',
  '.epub',
  '.mobi',
  '.azw',
  '.azw3',
  '.djvu',
  '.djv',
] as const;

export const SUPPORTED_FILE_ACCEPT =
  '.pdf,.epub,.mobi,.azw,.azw3,.djvu,.djv,application/pdf,application/epub+zip,image/vnd.djvu';

export function isFixedLayoutFormat(format?: DocumentFormat): boolean {
  return !format || format === 'pdf' || format === 'djvu';
}

export function formatDisplayLabel(format?: DocumentFormat): string {
  switch (format) {
    case 'epub':
      return 'EPUB';
    case 'mobi':
      return 'MOBI';
    case 'azw':
      return 'AZW';
    case 'azw3':
      return 'AZW3';
    case 'djvu':
      return 'DjVu';
    default:
      return 'PDF';
  }
}

export function stripDocumentExtension(fileName: string): string {
  return fileName.replace(/\.(pdf|epub|mobi|azw3?|djvu?)$/i, '').trim() || fileName;
}

export function detectFormatFromNameAndHeader(
  fileName: string,
  header: Uint8Array
): DocumentFormat | null {
  const lower = fileName.toLowerCase();

  // Magic-byte sniffing first for reliability
  if (
    header.length >= 5 &&
    header[0] === 0x25 && // %
    header[1] === 0x50 && // P
    header[2] === 0x44 && // D
    header[3] === 0x46 && // F
    header[4] === 0x2d // -
  ) {
    return 'pdf';
  }

  if (header.length >= 4) {
    const first4 = String.fromCharCode(
      header[0],
      header[1],
      header[2],
      header[3]
    );
    if (first4 === 'AT&T' || first4 === 'FORM') {
      return 'djvu';
    }
  }

  if (header.length >= 68) {
    const palmType = String.fromCharCode(...header.slice(60, 68));
    if (palmType === 'BOOKMOBI' || palmType === 'TEXtREAd') {
      if (lower.endsWith('.azw3')) return 'azw3';
      if (lower.endsWith('.azw')) return 'azw';
      return 'mobi';
    }
  }

  if (
    header.length >= 4 &&
    header[0] === 0x50 &&
    header[1] === 0x4b &&
    header[2] === 0x03 &&
    header[3] === 0x04 &&
    lower.endsWith('.epub')
  ) {
    return 'epub';
  }

  // Extension fallback
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.epub')) return 'epub';
  if (lower.endsWith('.azw3')) return 'azw3';
  if (lower.endsWith('.azw')) return 'azw';
  if (lower.endsWith('.mobi')) return 'mobi';
  if (lower.endsWith('.djvu') || lower.endsWith('.djv')) return 'djvu';

  return null;
}

const SKIP_TAGS = new Set([
  'script',
  'style',
  'head',
  'noscript',
  'svg',
  'math',
  'nav',
]);

const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

const BLOCK_TAGS = new Set([
  'p',
  'div',
  'li',
  'blockquote',
  'pre',
  'section',
  'article',
  'header',
  'footer',
  'tr',
  'dt',
  'dd',
  'figcaption',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
]);

function normalizeWhitespace(value: string): string {
  return value
    .replace(/[\u00ad\u200b\ufeff]/g, '')
    .replace(/[\u00a0]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeBasicEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) =>
      String.fromCodePoint(parseInt(dec, 10))
    );
}

const CONTINUATION_STOPWORDS = new Set([
  'a', 'an', 'the', 'in', 'on', 'at', 'to', 'of', 'for', 'with', 'by', 'from',
  'and', 'or', 'but', 'nor', 'that', 'which', 'who', 'whom', 'whose', 'into',
  'onto', 'upon', 'over', 'under', 'through', 'between', 'among', 'his', 'her',
  'their', 'its', 'our', 'your', 'my', 'was', 'were', 'is', 'are', 'be', 'been',
  'had', 'has', 'have',
]);

const CONTINUATION_ABBREVIATIONS = /\b(?:dr|mr|mrs|ms|prof|sr|jr|st|fig|eq|no|vol|pp|vs)\.$/i;

/**
 * Rejoins consecutive body blocks that were split mid-sentence by hard line wraps
 * (<br>, PDF-to-EPUB <p> tags per line, or Unicode line separators).
 */
export function mergeContinuationBlocks(blocks: StructuredBlock[]): StructuredBlock[] {
  const merged: StructuredBlock[] = [];

  for (const raw of blocks) {
    const clean = normalizeWhitespace(raw.text);
    if (!clean) continue;

    const prev = merged[merged.length - 1];
    if (!prev || prev.isHeading || raw.isHeading) {
      merged.push({ text: clean, isHeading: raw.isHeading });
      continue;
    }

    const prevText = prev.text;
    const endsWithTerminal = /[.!?:;…]["'”’)\]]*$/.test(prevText);
    const endsWithWordHyphen = /[A-Za-z]-$/.test(prevText) && !/\s-$/.test(prevText);
    const endsWithCommaOrDash = /[,;—–-]$/.test(prevText);
    const startsWithLowerOrPunct = /^[a-z,;)\]]/.test(clean);
    const startsWithLetterOrQuote = /^[A-Za-z“‘"'(]/.test(clean);

    let shouldMerge = false;
    if (endsWithWordHyphen && /^[a-z]/.test(clean)) {
      prev.text = `${prevText.slice(0, -1)}${clean}`;
      continue;
    }

    if (endsWithCommaOrDash && startsWithLetterOrQuote) {
      shouldMerge = true;
    } else if (!endsWithTerminal && startsWithLowerOrPunct) {
      shouldMerge = true;
    } else if (CONTINUATION_ABBREVIATIONS.test(prevText) && /^[A-Za-z0-9]/.test(clean)) {
      shouldMerge = true;
    } else if (!endsWithTerminal && prevText.length >= 25 && /^[A-Z]/.test(clean)) {
      const lastWord = prevText.match(/([A-Za-z]+)$/)?.[1]?.toLowerCase();
      if (lastWord && CONTINUATION_STOPWORDS.has(lastWord)) {
        shouldMerge = true;
      }
    }

    if (shouldMerge) {
      prev.text = `${prevText} ${clean}`;
    } else {
      merged.push({ text: clean, isHeading: false });
    }
  }

  return merged;
}

/**
 * Safely extracts ordered plain-text paragraphs and headings from chapter HTML/XHTML.
 * Never injects raw HTML into the live DOM.
 */
export function extractBlocksFromHtml(html: string): StructuredBlock[] {
  if (!html || !html.trim()) return [];

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const blocks: StructuredBlock[] = [];

    const hasBlockChild = (el: Element): boolean => {
      for (const child of Array.from(el.children)) {
        const tag = child.tagName.toLowerCase();
        if (BLOCK_TAGS.has(tag) || hasBlockChild(child)) {
          return true;
        }
      }
      return false;
    };

    const collectText = (node: Node): string => {
      if (node.nodeType === 3) {
        return (node.textContent ?? '').replace(/[\u000b\u000c\u0085\u2028\u2029]/g, '\n');
      }
      if (node.nodeType !== 1) return '';
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (SKIP_TAGS.has(tag)) return '';
      if (tag === 'br') return '\n';
      if (tag === 'td' || tag === 'th') {
        let cell = '';
        for (const child of Array.from(el.childNodes)) {
          cell += collectText(child);
        }
        return `${cell} `;
      }
      // Drop pure inline footnote marker superscripts so they don't glue onto periods.
      if (tag === 'sup') {
        const supText = (el.textContent ?? '').trim();
        if (/^[\[\]()\d*†‡¶,\s-]+$/.test(supText) && /\d|[*†‡¶]/.test(supText)) {
          const parentTag = el.parentElement?.tagName.toLowerCase();
          if (parentTag === 'a' || el.querySelector('a')) {
            return ' ';
          }
        }
      }
      let acc = '';
      for (const child of Array.from(el.childNodes)) {
        acc += collectText(child);
      }
      return acc;
    };

    const walk = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      if (SKIP_TAGS.has(tag)) return;

      if (HEADING_TAGS.has(tag)) {
        const raw = collectText(el);
        const lines = raw
          .split(/\n+/)
          .map((line) => normalizeWhitespace(line))
          .filter(Boolean);
        for (const text of lines) {
          // Some converted EPUBs accidentally wrap full paragraphs/chapters inside h1-h6.
          blocks.push({ text, isHeading: text.length <= 160 && lines.length === 1 });
        }
        return;
      }

      if (BLOCK_TAGS.has(tag) && !hasBlockChild(el)) {
        const raw = collectText(el);
        for (const line of raw.split(/\n+/)) {
          const clean = normalizeWhitespace(line);
          if (clean) {
            blocks.push({ text: clean, isHeading: false });
          }
        }
        return;
      }

      // Mixed inline text directly inside a container alongside block children
      let inlineBuffer = '';
      const flushInline = () => {
        const clean = normalizeWhitespace(inlineBuffer);
        if (clean) {
          blocks.push({ text: clean, isHeading: false });
        }
        inlineBuffer = '';
      };

      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType === 3) {
          inlineBuffer += child.textContent ?? '';
        } else if (child.nodeType === 1) {
          const childEl = child as Element;
          const childTag = childEl.tagName.toLowerCase();
          if (SKIP_TAGS.has(childTag)) continue;
          if (BLOCK_TAGS.has(childTag) || hasBlockChild(childEl)) {
            flushInline();
            walk(childEl);
          } else if (childTag === 'br') {
            flushInline();
          } else {
            inlineBuffer += collectText(childEl);
          }
        }
      }
      flushInline();
    };

    if (doc.body) {
      walk(doc.body);
    }

    return mergeContinuationBlocks(blocks);
  }

  // Pure-Node fallback (used in unit tests without DOMParser)
  const stripped = html
    .replace(/<(script|style|head|noscript|svg|math|nav)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n');

  const blocks: StructuredBlock[] = [];
  const tokenRe =
    /<(h[1-6]|p|div|li|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(stripped)) !== null) {
    const tag = match[1].toLowerCase();
    const inner = decodeBasicEntities(match[2].replace(/<[^>]+>/g, ' '));
    for (const part of inner.split(/\n+/)) {
      const clean = normalizeWhitespace(part);
      if (clean) {
        blocks.push({
          text: clean,
          isHeading: HEADING_TAGS.has(tag) && clean.length <= 160,
        });
      }
    }
  }

  if (blocks.length === 0) {
    const fallback = normalizeWhitespace(
      decodeBasicEntities(stripped.replace(/<[^>]+>/g, ' '))
    );
    if (fallback) {
      blocks.push({ text: fallback, isHeading: false });
    }
  }
  return mergeContinuationBlocks(blocks);
}

export function buildEbookDocument(
  chapters: Array<{ title?: string; blocks: StructuredBlock[] }>,
  meta: {
    id: string;
    title: string;
    fileName: string;
    fileSizeBytes: number;
    format: DocumentFormat;
  }
): LoadedPdfDocument {
  const pages: ExtractedPage[] = [];
  let globalIndex = 0;
  let totalWords = 0;

  for (const chapter of chapters) {
    const validBlocks = mergeContinuationBlocks(
      chapter.blocks.filter((b) => b.text.trim().length > 0)
    );
    if (validBlocks.length === 0) continue;

    const pageNumber = pages.length + 1;
    const sentences: SentenceSegment[] = [];
    const paragraphs: ParagraphBlock[] = [];
    const textParts: string[] = [];

    for (const block of validBlocks) {
      const clean = block.text.trim();
      const ranges =
        block.isHeading && clean.length <= MAX_TTS_SEGMENT_CHARS
          ? [{ start: 0, end: clean.length }]
          : splitSentenceRanges(clean);
      const startIndexInPage = sentences.length;

      for (const range of ranges) {
        const sentenceText = clean.slice(range.start, range.end).trim();
        if (!sentenceText) continue;
        sentences.push({
          id: `p${pageNumber}-s${sentences.length}`,
          pageNumber,
          indexInPage: sentences.length,
          globalIndex,
          text: sentenceText,
          boxes: [],
        });
        globalIndex += 1;
        totalWords += countWords(sentenceText);
      }

      if (sentences.length > startIndexInPage) {
        paragraphs.push({
          isHeading: block.isHeading,
          startIndexInPage,
          endIndexInPage: sentences.length,
        });
        textParts.push(clean);
      }
    }

    if (sentences.length === 0) continue;

    const derivedHeading =
      chapter.title?.trim() ||
      (validBlocks[0]?.isHeading ? validBlocks[0].text.slice(0, 120) : undefined);

    pages.push({
      pageNumber,
      width: 612,
      height: 792,
      fullText: textParts.join('\n\n'),
      sentences,
      chapterTitle: derivedHeading,
      paragraphs,
    });
  }

  return {
    id: meta.id,
    title: meta.title,
    fileName: meta.fileName,
    fileSizeBytes: meta.fileSizeBytes,
    numPages: pages.length,
    pages,
    totalSentences: globalIndex,
    totalWords,
    format: meta.format,
  };
}
