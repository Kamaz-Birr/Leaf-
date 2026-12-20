import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_TTS_SEGMENT_CHARS,
  buildPageSentences,
  countWords,
  estimateSentenceDurationMs,
  findWordRangeAtChar,
  formatDurationCompact,
  mergeLineBoxes,
  searchExtractedPages,
  splitSentenceRanges,
} from './textSegmentation';

test('splitSentenceRanges splits on periods only while respecting abbreviations and decimals', () => {
  const input =
    'Dr. Vance measured 3.14 seconds of latency. Meanwhile, e.g. in Fig. 2, reading clarity improved! Does it pause? Yes.';
  const ranges = splitSentenceRanges(input);
  assert.equal(ranges.length, 2);
  assert.equal(ranges[0].text, 'Dr. Vance measured 3.14 seconds of latency.');
  assert.equal(
    ranges[1].text,
    'Meanwhile, e.g. in Fig. 2, reading clarity improved! Does it pause? Yes.'
  );
});

test('buildPageSentences orders items and merges line bounding boxes', () => {
  const items = [
    { str: 'Second line.', nx: 0.1, ny: 0.2, nw: 0.2, nh: 0.02 },
    { str: 'sentence.', nx: 0.3, ny: 0.1, nw: 0.15, nh: 0.02 },
    { str: 'First', nx: 0.1, ny: 0.1, nw: 0.18, nh: 0.02 },
  ];
  const { fullText, sentences } = buildPageSentences(items, 1, 0);
  assert.equal(fullText, 'First sentence.\n\nSecond line.');
  assert.equal(sentences.length, 2);
  assert.equal(sentences[0].text, 'First sentence.');
  assert.equal(sentences[0].boxes.length, 1);
  assert.ok(sentences[0].boxes[0].nw > 0.3);
  assert.equal(sentences[1].text, 'Second line.');
  assert.equal(sentences[1].globalIndex, 1);
});

test('buildPageSentences separates headings by font size and slices shared-line boxes', () => {
  const items = [
    { str: 'Chapter One', nx: 0.1, ny: 0.1, nw: 0.3, nh: 0.03 },
    { str: '', nx: 0.4, ny: 0.1, nw: 0, nh: 0.03, hasEOL: true },
    { str: 'First ends. Second starts', nx: 0.1, ny: 0.14, nw: 0.5, nh: 0.02 },
  ];
  const { sentences } = buildPageSentences(items, 1, 0);
  assert.equal(sentences.length, 3);
  assert.equal(sentences[0].text, 'Chapter One');
  assert.equal(sentences[1].text, 'First ends.');
  assert.equal(sentences[2].text, 'Second starts');
  // First sentence box should end before second sentence starts
  assert.ok(sentences[1].boxes[0].nw < 0.25);
  assert.ok(sentences[2].boxes[0].nx > 0.25);
});

test('mergeLineBoxes combines adjacent spans on the same baseline', () => {
  const merged = mergeLineBoxes([
    { nx: 0.1, ny: 0.2, nw: 0.1, nh: 0.02 },
    { nx: 0.21, ny: 0.202, nw: 0.12, nh: 0.02 },
    { nx: 0.1, ny: 0.25, nw: 0.2, nh: 0.02 },
  ]);
  assert.equal(merged.length, 2);
  assert.ok(Math.abs(merged[0].nw - 0.23) < 0.001);
});

test('searchExtractedPages returns snippets and indices across pages', () => {
  const pages = [
    {
      pageNumber: 1,
      width: 612,
      height: 792,
      fullText: 'Typography shapes clarity.',
      sentences: [
        {
          id: 'p1-s0',
          pageNumber: 1,
          indexInPage: 0,
          globalIndex: 0,
          text: 'Typography shapes clarity.',
          boxes: [],
        },
      ],
    },
    {
      pageNumber: 2,
      width: 612,
      height: 792,
      fullText: 'Spoken cadence matters. Good typography endures.',
      sentences: [
        {
          id: 'p2-s0',
          pageNumber: 2,
          indexInPage: 0,
          globalIndex: 1,
          text: 'Spoken cadence matters.',
          boxes: [],
        },
        {
          id: 'p2-s1',
          pageNumber: 2,
          indexInPage: 1,
          globalIndex: 2,
          text: 'Good typography endures.',
          boxes: [],
        },
      ],
    },
  ];

  const hits = searchExtractedPages(pages, 'typography');
  assert.equal(hits.length, 2);
  assert.equal(hits[0].pageNumber, 1);
  assert.equal(hits[1].pageNumber, 2);
  assert.equal(hits[1].globalSentenceIndex, 2);
});

test('findWordRangeAtChar identifies current spoken word', () => {
  const text = 'Calm interfaces improve comprehension.';
  const range = findWordRangeAtChar(text, 6);
  assert.deepEqual(range, { start: 5, end: 15 });
  assert.equal(text.slice(range.start, range.end), 'interfaces');
});

test('word count and duration helpers compute stable values', () => {
  assert.equal(countWords('One two three four.'), 4);
  assert.ok(
    estimateSentenceDurationMs('One two three four.', 2.0) <
      estimateSentenceDurationMs('One two three four.', 1.0)
  );
  assert.equal(formatDurationCompact(125), '2:05');
});

test('splitSentenceRanges handles EPUB footnotes, missing spaces, and ambiguous no.', () => {
  const input =
    'The vizier said no. He sat beside Night No. 21 in silence.12 The morning broke."Tell me more," whispered the king.Then dawn arrived.';
  const ranges = splitSentenceRanges(input);
  assert.deepEqual(
    ranges.map((r) => r.text),
    [
      'The vizier said no.',
      'He sat beside Night No. 21 in silence.12',
      'The morning broke."',
      'Tell me more," whispered the king.',
      'Then dawn arrived.',
    ]
  );
});

test('splitSentenceRanges splits oversized run-on sentences cleanly below TTS limits', () => {
  const clause =
    'and the merchant journeyed across the quiet desert toward the harbour of glass and cedar; ';
  const huge = clause.repeat(40).trim();
  assert.ok(huge.length > 3000);
  const ranges = splitSentenceRanges(huge);
  assert.ok(ranges.length >= 3);
  for (const r of ranges) {
    assert.ok(r.text.length > 0 && r.text.length <= MAX_TTS_SEGMENT_CHARS);
  }
});

test('splitSentenceRanges and buildPageSentences do not break mid-sentence across carriage returns or PDF gaps', () => {
  const input =
    'He used to go out with his wife to see the sights. One\n\nafternoon, the two of them went early. On their way home, they found a hunchback whose\n\nstrange appearance would raise a laugh.';
  const ranges = splitSentenceRanges(input);
  assert.deepEqual(
    ranges.map((r) => r.text),
    [
      'He used to go out with his wife to see the sights.',
      'One afternoon, the two of them went early.',
      'On their way home, they found a hunchback whose strange appearance would raise a laugh.',
    ]
  );

  const pdfItems = [
    { str: 'One', nx: 0.1, ny: 0.1, nw: 0.2, nh: 0.02 },
    { str: 'afternoon, they walked.', nx: 0.1, ny: 0.14, nw: 0.4, nh: 0.02 },
  ];
  const built = buildPageSentences(pdfItems, 1, 0);
  assert.equal(built.sentences.length, 1);
  assert.equal(built.sentences[0].text, 'One afternoon, they walked.');
});

