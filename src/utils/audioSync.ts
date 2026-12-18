export interface WordTimingSpan {
  start: number;
  end: number;
  weight: number;
}

/**
 * Builds weighted character spans for words in a sentence so audio progress
 * tracks longer words and punctuation pauses smoothly.
 */
export function buildWordTimingSpans(sentenceText: string): WordTimingSpan[] {
  const spans: WordTimingSpan[] = [];
  const regex = /\S+/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(sentenceText)) !== null) {
    const word = match[0];
    const start = match.index;
    const end = start + word.length;
    // Strip surrounding quotes/parens when estimating spoken weight
    const letters = word.replace(/[^a-zA-Z0-9]/g, '').length;
    let weight = Math.max(1.5, letters * 0.85 + 1.2);
    if (/[,;:]$/.test(word) || /[,;:]["'”’)\]]$/.test(word)) {
      weight += 2.6;
    } else if (/[.!?]$/.test(word) || /[.!?]["'”’)\]]$/.test(word)) {
      weight += 3.2;
    }
    spans.push({ start, end, weight });
  }

  return spans;
}

/**
 * Maps HTMLAudioElement playback progress to the active word [start, end) range.
 */
export function findWordRangeAtProgress(
  sentenceText: string,
  progressRatio: number
): { start: number; end: number } | null {
  const spans = buildWordTimingSpans(sentenceText);
  if (spans.length === 0) return null;

  const totalWeight = spans.reduce((sum, s) => sum + s.weight, 0);
  if (totalWeight <= 0) return null;

  const clamped = Math.max(0, Math.min(0.9999, progressRatio));
  const target = clamped * totalWeight;
  let cumulative = 0;

  for (const span of spans) {
    cumulative += span.weight;
    if (target < cumulative) {
      return { start: span.start, end: span.end };
    }
  }

  const last = spans[spans.length - 1];
  return { start: last.start, end: last.end };
}
