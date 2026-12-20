import type {
  ExtractedPage,
  NormalizedBox,
  RawTextItem,
  SearchMatch,
  SentenceSegment,
} from '../types/pdf';

const ABBREVIATIONS = new Set([
  'dr.',
  'mr.',
  'mrs.',
  'ms.',
  'prof.',
  'sr.',
  'jr.',
  'st.',
  'fig.',
  'eq.',
  'no.',
  'vol.',
  'pp.',
  'vs.',
  'etc.',
  'e.g.',
  'i.e.',
  'al.',
  'inc.',
  'ltd.',
  'u.s.',
  'u.k.',
]);

interface MappedItemSpan {
  item: RawTextItem;
  charStart: number;
  charEnd: number;
}

/**
 * Sorts PDF text items into natural top-to-bottom, left-to-right reading order.
 */
export function sortTextItemsReadingOrder(items: RawTextItem[]): RawTextItem[] {
  const nonEmpty = items.filter((it) => it.str.trim().length > 0);
  if (nonEmpty.length === 0) return [];

  // Group into lines using vertical tolerance
  const sortedByY = [...nonEmpty].sort((a, b) => a.ny - b.ny || a.nx - b.nx);
  const lines: RawTextItem[][] = [];

  for (const item of sortedByY) {
    const lastLine = lines[lines.length - 1];
    if (!lastLine) {
      lines.push([item]);
      continue;
    }
    const avgY =
      lastLine.reduce((sum, entry) => sum + entry.ny, 0) / lastLine.length;
    const lineHeight = Math.max(
      0.008,
      lastLine.reduce((max, entry) => Math.max(max, entry.nh), 0)
    );
    if (Math.abs(item.ny - avgY) <= lineHeight * 0.55) {
      lastLine.push(item);
    } else {
      lines.push([item]);
    }
  }

  const ordered: RawTextItem[] = [];
  for (const line of lines) {
    line.sort((a, b) => a.nx - b.nx);
    for (const item of line) {
      ordered.push(item);
    }
  }
  return ordered;
}

/**
 * Merges bounding boxes on the same visual line into clean horizontal bands.
 */
export function mergeLineBoxes(boxes: NormalizedBox[]): NormalizedBox[] {
  if (boxes.length === 0) return [];
  const sorted = [...boxes].sort((a, b) => a.ny - b.ny || a.nx - b.nx);
  const merged: NormalizedBox[] = [];

  for (const box of sorted) {
    if (box.nw <= 0 || box.nh <= 0) continue;
    const prev = merged[merged.length - 1];
    if (!prev) {
      merged.push({ ...box });
      continue;
    }

    const sameLine =
      Math.abs(box.ny - prev.ny) <= Math.max(prev.nh, box.nh) * 0.5;
    const horizontalGap = box.nx - (prev.nx + prev.nw);

    if (sameLine && horizontalGap <= 0.04) {
      const minX = Math.min(prev.nx, box.nx);
      const minY = Math.min(prev.ny, box.ny);
      const maxX = Math.max(prev.nx + prev.nw, box.nx + box.nw);
      const maxY = Math.max(prev.ny + prev.nh, box.ny + box.nh);
      prev.nx = minX;
      prev.ny = minY;
      prev.nw = maxX - minX;
      prev.nh = maxY - minY;
    } else {
      merged.push({ ...box });
    }
  }

  return merged;
}

/** Maximum characters allowed in a single sentence segment (safely below 2000-char TTS API limits). */
export const MAX_TTS_SEGMENT_CHARS = 1200;

function splitOversizedRange(
  text: string,
  rangeStart: number,
  rangeEnd: number,
  maxChars: number
): Array<{ start: number; end: number; text: string }> {
  const result: Array<{ start: number; end: number; text: string }> = [];
  let cursor = rangeStart;

  while (cursor < rangeEnd && /\s/.test(text[cursor])) cursor++;

  while (cursor < rangeEnd) {
    if (rangeEnd - cursor <= maxChars) {
      const trimmed = text.slice(cursor, rangeEnd).trim();
      if (trimmed.length > 0) {
        result.push({ start: cursor, end: rangeEnd, text: trimmed });
      }
      break;
    }

    const windowEnd = cursor + maxChars;
    const minBreak = cursor + Math.floor(maxChars * 0.45);
    const slice = text.slice(cursor, windowEnd);

    // Prefer clause delimiters (semicolon, colon, em/en dash), then commas, then whitespace.
    let splitOffset = -1;
    const patterns = [
      /[;:\u2014\u2013]\s+/g,
      /,\s+/g,
      /\s+/g,
    ];
    for (const re of patterns) {
      let best = -1;
      let match: RegExpExecArray | null;
      while ((match = re.exec(slice)) !== null) {
        const candidateEnd = match.index + match[0].trimEnd().length;
        if (cursor + candidateEnd >= minBreak) {
          best = candidateEnd;
        }
      }
      if (best !== -1) {
        splitOffset = best;
        break;
      }
    }

    const cutAt = splitOffset !== -1 ? cursor + splitOffset : windowEnd;
    const trimmed = text.slice(cursor, cutAt).replace(/\s*\n+\s*/g, ' ').trim();
    if (trimmed.length > 0) {
      result.push({ start: cursor, end: cutAt, text: trimmed });
    }
    cursor = cutAt;
    while (cursor < rangeEnd && /\s/.test(text[cursor])) cursor++;
  }

  return result;
}

/**
 * Splits text into sentence character ranges [start, end) on full stops (periods) only,
 * preserving abbreviations, decimals, ellipses, attached footnote markers, missing spaces
 * after periods in EPUBs, and oversized passages exceeding TTS API limits.
 */
export function splitSentenceRanges(
  text: string,
  maxChars = MAX_TTS_SEGMENT_CHARS
): Array<{ start: number; end: number; text: string }> {
  const ranges: Array<{ start: number; end: number; text: string }> = [];
  const len = text.length;
  let sentenceStart = 0;

  const pushRange = (start: number, end: number) => {
    const trimmed = text.slice(start, end).replace(/\s*\n+\s*/g, ' ').trim();
    if (trimmed.length === 0) return;
    if (trimmed.length > maxChars) {
      ranges.push(...splitOversizedRange(text, start, end, maxChars));
    } else {
      ranges.push({ start, end, text: trimmed });
    }
  };

  while (sentenceStart < len && /\s/.test(text[sentenceStart])) {
    sentenceStart++;
  }

  for (let i = sentenceStart; i < len; i++) {
    const ch = text[i];

    // Hard paragraph break (double newline), unless it clearly wraps mid-sentence
    if (ch === '\n' && text[i + 1] === '\n') {
      let nextPos = i + 2;
      while (nextPos < len && /\s/.test(text[nextPos])) {
        nextPos++;
      }
      const prevTrimmed = text.slice(sentenceStart, i).trimEnd();
      const nextChar = text[nextPos] ?? '';
      const continuesMidSentence =
        prevTrimmed.length > 0 &&
        nextChar.length > 0 &&
        !/[.!?:;…]["'”’)\]]*$/.test(prevTrimmed) &&
        (/^[a-z,;)\]]/.test(nextChar) || /[,;—–-]$/.test(prevTrimmed));
      if (continuesMidSentence) {
        i = nextPos - 1;
        continue;
      }
      pushRange(sentenceStart, i);
      i = nextPos - 1;
      sentenceStart = nextPos;
      continue;
    }

    if (ch === '.') {
      // Skip decimal numbers like 3.14
      if (
        i > 0 &&
        i + 1 < len &&
        /\d/.test(text[i - 1]) &&
        /\d/.test(text[i + 1])
      ) {
        continue;
      }

      // Skip ellipsis like ...
      if (text[i + 1] === '.' || text[i - 1] === '.') {
        if (text[i + 1] === '.') continue;
      }

      // Check abbreviation before period
      const prefixSlice = text.slice(Math.max(0, i - 12), i + 1).toLowerCase();
      const wordMatch = prefixSlice.match(/([a-z.]+)$/);
      const matchedWord = wordMatch?.[1];
      if (matchedWord && ABBREVIATIONS.has(matchedWord)) {
        // Only treat "no." as abbreviation when followed by a number (e.g. "No. 42").
        if (matchedWord === 'no.') {
          const afterDot = text.slice(i + 1, i + 8);
          if (/^\s*\d/.test(afterDot)) continue;
        } else {
          continue;
        }
      }

      // Consume closing quotes / parentheses / brackets immediately after period
      let endIdx = i + 1;
      let consumedClosing = false;
      while (endIdx < len && /["'”’)\]]/.test(text[endIdx])) {
        consumedClosing = true;
        endIdx++;
      }

      // Check for attached footnote marker after period (e.g. "king.1 Next" or "died.† The")
      let footnoteEnd = endIdx;
      const tail = text.slice(endIdx, endIdx + 12);
      const fnMatch = tail.match(/^(?:[†‡*¶]{1,2}|\d{1,3})(?=\s+[A-Z“‘"(]|\s*$)/);
      if (fnMatch) {
        footnoteEnd = endIdx + fnMatch[0].length;
      }

      const nextChar = text[footnoteEnd];
      let isBoundary = footnoteEnd >= len || /\s/.test(nextChar);

      // Handle missing spaces after periods common in converted EPUBs (e.g. `ended."He` or `laughed.“Tell`)
      if (!isBoundary && nextChar) {
        const startsNewSentence = /[A-Z“‘"(]/.test(nextChar);
        if (startsNewSentence && consumedClosing) {
          isBoundary = true;
        } else if (startsNewSentence) {
          const prevWord = text.slice(Math.max(0, i - 20), i).match(/([A-Za-z]+)$/)?.[1] ?? '';
          if (prevWord.length >= 2) {
            isBoundary = true;
          }
        }
      }

      if (isBoundary) {
        pushRange(sentenceStart, footnoteEnd);
        let nextStart = footnoteEnd;
        while (nextStart < len && /\s/.test(text[nextStart])) {
          nextStart++;
        }
        sentenceStart = nextStart;
        i = Math.max(i, nextStart - 1);
      }
    }
  }

  if (sentenceStart < len) {
    pushRange(sentenceStart, len);
  }

  return ranges;
}

/**
 * Builds clean page text and sentence segments with merged normalized bounding boxes.
 */
export function buildPageSentences(
  items: RawTextItem[],
  pageNumber: number,
  startingGlobalIndex: number
): { fullText: string; sentences: SentenceSegment[] } {
  const ordered = sortTextItemsReadingOrder(items);
  const mapped: MappedItemSpan[] = [];
  let buffer = '';

  for (let idx = 0; idx < ordered.length; idx++) {
    const item = ordered[idx];
    const textPart = item.str.replace(/\s+/g, ' ').trim();
    if (!textPart) {
      if (item.hasEOL && buffer.length > 0 && !buffer.endsWith('\n')) {
        buffer += '\n';
      }
      continue;
    }

    const prev = idx > 0 ? ordered[idx - 1] : null;
    if (buffer.length > 0 && prev) {
      const sameLine =
        Math.abs(item.ny - prev.ny) <= Math.max(item.nh, prev.nh) * 0.55;
      const lineGap = item.ny - (prev.ny + prev.nh);
      const fontSizeChanged = Math.abs(item.nh - prev.nh) > 0.0025;
      const paragraphGap = lineGap > Math.min(item.nh, prev.nh) * 0.42;

      const bufTrimmed = buffer.trimEnd();
      const continuesMidSentence =
        !fontSizeChanged &&
        bufTrimmed.length > 0 &&
        !/[.!?:;…]["'”’)\]]*$/.test(bufTrimmed) &&
        (/^[a-z,;)\]]/.test(textPart) || /[,;—–-]$/.test(bufTrimmed));

      if (!sameLine && (fontSizeChanged || (paragraphGap && !continuesMidSentence))) {
        buffer += '\n\n';
      } else if (!buffer.endsWith('\n') && !buffer.endsWith(' ')) {
        // Rejoin hyphenated line wraps cleanly
        if (buffer.endsWith('-') && !sameLine) {
          buffer = buffer.slice(0, -1);
        } else {
          buffer += ' ';
        }
      }
    }

    const charStart = buffer.length;
    buffer += textPart;
    const charEnd = buffer.length;
    mapped.push({ item, charStart, charEnd });
  }

  const fullText = buffer.replace(/\n{3,}/g, '\n\n').trim();
  const ranges = splitSentenceRanges(fullText);

  const sentences: SentenceSegment[] = ranges.map((range, idx) => {
    const overlappingBoxes: NormalizedBox[] = [];

    for (const m of mapped) {
      if (m.charEnd <= range.start || m.charStart >= range.end) {
        continue;
      }
      const spanLen = Math.max(1, m.charEnd - m.charStart);
      const overlapStart = Math.max(m.charStart, range.start);
      const overlapEnd = Math.min(m.charEnd, range.end);

      const fracStart = (overlapStart - m.charStart) / spanLen;
      const fracEnd = (overlapEnd - m.charStart) / spanLen;

      overlappingBoxes.push({
        nx: m.item.nx + m.item.nw * fracStart,
        ny: m.item.ny,
        nw: m.item.nw * Math.max(0.02, fracEnd - fracStart),
        nh: m.item.nh,
      });
    }

    return {
      id: `p${pageNumber}-s${idx}`,
      pageNumber,
      indexInPage: idx,
      globalIndex: startingGlobalIndex + idx,
      text: range.text.replace(/\s*\n\s*/g, ' ').trim(),
      boxes: mergeLineBoxes(overlappingBoxes),
    };
  });

  return { fullText, sentences };
}

/**
 * Searches extracted pages for a query string and returns contextual snippets.
 */
export function searchExtractedPages(
  pages: ExtractedPage[],
  query: string
): SearchMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const matches: SearchMatch[] = [];
  for (const page of pages) {
    for (const sentence of page.sentences) {
      const lower = sentence.text.toLowerCase();
      let fromIndex = 0;
      let hitCountInSentence = 0;

      while (fromIndex < lower.length) {
        const foundIdx = lower.indexOf(needle, fromIndex);
        if (foundIdx === -1) break;

        const contextStart = Math.max(0, foundIdx - 32);
        const contextEnd = Math.min(
          sentence.text.length,
          foundIdx + needle.length + 48
        );
        const prefix = contextStart > 0 ? '...' : '';
        const suffix = contextEnd < sentence.text.length ? '...' : '';
        const snippet =
          prefix + sentence.text.slice(contextStart, contextEnd) + suffix;

        matches.push({
          id: `${sentence.id}-m${hitCountInSentence}`,
          pageNumber: page.pageNumber,
          sentenceIndexInPage: sentence.indexInPage,
          globalSentenceIndex: sentence.globalIndex,
          snippet,
          matchStart: foundIdx - contextStart + prefix.length,
          matchLength: needle.length,
        });

        hitCountInSentence++;
        fromIndex = foundIdx + needle.length;
      }
    }
  }

  return matches;
}

/**
 * Finds the active word boundaries [start, end) at a given character offset inside a sentence.
 */
export function findWordRangeAtChar(
  sentenceText: string,
  charIndex: number
): { start: number; end: number } | null {
  if (!sentenceText || charIndex < 0 || charIndex >= sentenceText.length) {
    return null;
  }

  let start = charIndex;
  while (start > 0 && !/\s/.test(sentenceText[start - 1])) {
    start--;
  }

  let end = charIndex;
  while (end < sentenceText.length && !/\s/.test(sentenceText[end])) {
    end++;
  }

  if (start === end) return null;
  return { start, end };
}

/**
 * Counts words across sentences and estimates reading time in milliseconds.
 */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function estimateSentenceDurationMs(text: string, rate: number): number {
  const words = Math.max(1, countWords(text));
  const safeRate = Math.max(0.5, Math.min(3.0, rate));
  // Average conversational speech ~155 wpm -> ~387ms per word, plus pause buffer
  const ms = (words * 385) / safeRate + 320;
  return Math.max(900, Math.round(ms));
}

export function formatDurationCompact(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
