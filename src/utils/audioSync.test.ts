import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWordTimingSpans,
  findWordRangeAtProgress,
} from './audioSync';
import {
  DEFAULT_EDITORIAL_VOICE_ID,
  DEFAULT_ORPHEUS_VOICE_ID,
  EDITORIAL_VOICES,
  ORPHEUS_VOICES,
  findEditorialVoice,
  findOrpheusVoice,
  isEditorialVoiceId,
  isOrpheusVoiceId,
} from '../config/voices';

test('buildWordTimingSpans assigns higher weight to longer words and punctuation pauses', () => {
  const spans = buildWordTimingSpans('Hi, extraordinary.');
  assert.equal(spans.length, 2);
  assert.ok(spans[1].weight > spans[0].weight);
});

test('findWordRangeAtProgress returns first and last words at extremes', () => {
  const sentence = 'Calm editorial narration reads effortlessly.';
  const startRange = findWordRangeAtProgress(sentence, 0.01);
  assert.ok(startRange);
  assert.equal(sentence.slice(startRange.start, startRange.end), 'Calm');

  const endRange = findWordRangeAtProgress(sentence, 0.98);
  assert.ok(endRange);
  assert.equal(sentence.slice(endRange.start, endRange.end), 'effortlessly.');
});

test('findWordRangeAtProgress handles empty strings and clamps out-of-range ratios', () => {
  assert.equal(findWordRangeAtProgress('   ', 0.5), null);
  const clamped = findWordRangeAtProgress('Hello world', 2.5);
  assert.ok(clamped);
  assert.equal('Hello world'.slice(clamped.start, clamped.end), 'world');
});

test('editorial and Orpheus voice presets resolve cleanly via allowlist helpers', () => {
  assert.ok(EDITORIAL_VOICES.length >= 4);
  assert.equal(isEditorialVoiceId(DEFAULT_EDITORIAL_VOICE_ID), true);
  assert.equal(isEditorialVoiceId('unknown-voice-id'), false);
  const british = findEditorialVoice('editorial-arthur');
  assert.ok(british);
  assert.equal(british.lang, 'en-GB');

  assert.equal(ORPHEUS_VOICES.length, 8);
  assert.equal(isOrpheusVoiceId(DEFAULT_ORPHEUS_VOICE_ID), true);
  assert.equal(isOrpheusVoiceId('orpheus::invalid'), false);
  assert.equal(findOrpheusVoice('leo')?.orpheusVoice, 'leo');
  assert.equal(findOrpheusVoice('orpheus::tara')?.name, 'Tara');
});
