export const DEFAULT_PREBUFFER_AHEAD = 4;

/**
 * Returns the ordered list of upcoming sentence indices to prebuffer ahead of
 * `currentIndex`, bounded by `totalSentences` and `lookaheadCount`.
 */
export function planPrebufferIndices(
  currentIndex: number,
  totalSentences: number,
  lookaheadCount = DEFAULT_PREBUFFER_AHEAD
): number[] {
  if (totalSentences <= 0 || lookaheadCount <= 0) return [];
  const start = Math.max(0, Math.floor(currentIndex) + 1);
  const end = Math.min(totalSentences, start + Math.floor(lookaheadCount));
  const indices: number[] = [];
  for (let i = start; i < end; i++) {
    indices.push(i);
  }
  return indices;
}

/**
 * Uses 1 background worker for local GPU models (Orpheus) so synthesis finishes
 * fastest without fighting for VRAM, and 2 workers for cloud TTS voices.
 */
export function getPrefetchConcurrency(isLocalGpuVoice: boolean): number {
  return isLocalGpuVoice ? 1 : 2;
}

/**
 * Builds the set of cache keys for the active sentence and its lookahead window
 * so LRU cache eviction never drops clips that are playing or queued next.
 */
export function buildProtectedClipKeys(
  sentences: Array<{ text: string }>,
  currentIndex: number,
  voiceURI: string,
  lookaheadCount = DEFAULT_PREBUFFER_AHEAD
): Set<string> {
  const keys = new Set<string>();
  if (sentences.length === 0) return keys;
  const start = Math.max(0, Math.floor(currentIndex));
  const end = Math.min(sentences.length, start + 1 + Math.max(0, Math.floor(lookaheadCount)));
  for (let i = start; i < end; i++) {
    keys.add(`${voiceURI}::${sentences[i].text}`);
  }
  return keys;
}
