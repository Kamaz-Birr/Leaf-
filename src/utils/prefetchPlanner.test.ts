import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProtectedClipKeys,
  getPrefetchConcurrency,
  planPrebufferIndices,
} from './prefetchPlanner.ts';

test('planPrebufferIndices returns bounded lookahead indices after current sentence', () => {
  assert.deepEqual(planPrebufferIndices(2, 10, 4), [3, 4, 5, 6]);
  assert.deepEqual(planPrebufferIndices(8, 10, 4), [9]);
  assert.deepEqual(planPrebufferIndices(9, 10, 4), []);
  assert.deepEqual(planPrebufferIndices(0, 0, 4), []);
});

test('getPrefetchConcurrency keeps local GPU sequential and cloud voices gently parallel', () => {
  assert.equal(getPrefetchConcurrency(true), 1);
  assert.equal(getPrefetchConcurrency(false), 2);
});

test('buildProtectedClipKeys protects active clip and upcoming prebuffered clips', () => {
  const sentences = [
    { text: 'Zero.' },
    { text: 'One.' },
    { text: 'Two.' },
    { text: 'Three.' },
    { text: 'Four.' },
  ];
  const keys = buildProtectedClipKeys(sentences, 1, 'voiceA', 2);
  assert.deepEqual(Array.from(keys), [
    'voiceA::One.',
    'voiceA::Two.',
    'voiceA::Three.',
  ]);
});
