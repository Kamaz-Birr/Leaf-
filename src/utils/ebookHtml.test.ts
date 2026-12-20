import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildEbookDocument,
  detectFormatFromNameAndHeader,
  extractBlocksFromHtml,
  isFixedLayoutFormat,
} from './ebookHtml.ts';

test('detectFormatFromNameAndHeader sniffs PDF, DjVu, MOBI/AZW/AZW3, and EPUB', () => {
  const pdfHeader = new TextEncoder().encode('%PDF-1.7\n');
  assert.equal(detectFormatFromNameAndHeader('book.bin', pdfHeader), 'pdf');

  const djvuHeader = new TextEncoder().encode('AT&TFORM\x00\x00\x00\x00DJVM');
  assert.equal(detectFormatFromNameAndHeader('scan.djv', djvuHeader), 'djvu');

  const mobiHeader = new Uint8Array(80);
  mobiHeader.set(new TextEncoder().encode('BOOKMOBI'), 60);
  assert.equal(detectFormatFromNameAndHeader('novel.mobi', mobiHeader), 'mobi');
  assert.equal(detectFormatFromNameAndHeader('novel.azw', mobiHeader), 'azw');
  assert.equal(detectFormatFromNameAndHeader('novel.azw3', mobiHeader), 'azw3');

  const zipHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);
  assert.equal(detectFormatFromNameAndHeader('story.epub', zipHeader), 'epub');

  assert.equal(detectFormatFromNameAndHeader('notes.txt', new Uint8Array(8)), null);
});

test('extractBlocksFromHtml strips scripts/styles and preserves headings and paragraphs', () => {
  const html = `
    <html>
      <head><style>body { color: red; }</style></head>
      <body>
        <script>alert('bad')</script>
        <h1>Chapter One</h1>
        <p>First sentence here. Second sentence follows!</p>
        <p>A &amp; B are quoted &quot;clearly&quot;.</p>
      </body>
    </html>
  `;
  const blocks = extractBlocksFromHtml(html);
  assert.deepEqual(blocks, [
    { text: 'Chapter One', isHeading: true },
    { text: 'First sentence here. Second sentence follows!', isHeading: false },
    { text: 'A & B are quoted "clearly".', isHeading: false },
  ]);
});

test('buildEbookDocument numbers chapters, paragraphs, and global sentences accurately', () => {
  const doc = buildEbookDocument(
    [
      {
        title: 'Intro',
        blocks: [
          { text: 'Chapter One', isHeading: true },
          { text: 'One short sentence. Another sentence.', isHeading: false },
        ],
      },
      {
        blocks: [
          { text: 'Chapter Two', isHeading: true },
          { text: 'Final thought here.', isHeading: false },
        ],
      },
    ],
    {
      id: 'ebook-1',
      title: 'Test Book',
      fileName: 'test.epub',
      fileSizeBytes: 1234,
      format: 'epub',
    }
  );

  assert.equal(doc.numPages, 2);
  assert.equal(doc.totalSentences, 5);
  assert.equal(doc.format, 'epub');
  assert.equal(doc.pages[0].chapterTitle, 'Intro');
  assert.equal(doc.pages[1].chapterTitle, 'Chapter Two');
  assert.deepEqual(
    doc.pages[0].paragraphs,
    [
      { isHeading: true, startIndexInPage: 0, endIndexInPage: 1 },
      { isHeading: false, startIndexInPage: 1, endIndexInPage: 3 },
    ]
  );
  assert.equal(doc.pages[1].sentences[0].globalIndex, 3);
  assert.equal(doc.pages[1].sentences[1].globalIndex, 4);
  assert.equal(isFixedLayoutFormat('pdf'), true);
  assert.equal(isFixedLayoutFormat('djvu'), true);
  assert.equal(isFixedLayoutFormat('epub'), false);
  assert.equal(isFixedLayoutFormat('azw3'), false);
});

test('buildEbookDocument splits oversized heading blocks instead of creating one huge sentence', () => {
  const longBody =
    'When night fell the storyteller began her tale. '.repeat(60).trim();
  const doc = buildEbookDocument(
    [
      {
        title: 'Nights 21 to 40',
        blocks: [
          { text: 'Nights 21 to 40', isHeading: true },
          { text: longBody, isHeading: true },
        ],
      },
    ],
    {
      id: 'ebook-long-heading',
      title: 'Tales',
      fileName: 'tales.epub',
      fileSizeBytes: 5000,
      format: 'epub',
    }
  );
  assert.equal(doc.numPages, 1);
  assert.ok(doc.pages[0].sentences.length > 10);
  assert.equal(doc.pages[0].sentences[0].text, 'Nights 21 to 40');
  for (const s of doc.pages[0].sentences) {
    assert.ok(s.text.length <= 1200);
  }
});

test('extractBlocksFromHtml rejoins mid-sentence <p> and <br> wraps while keeping headings and true paragraphs separate', () => {
  const html = `
    <html>
      <body>
        <h2>The Hunchback's Tale</h2>
        <p>...man with a liking for pleasure and entertainment. He used to go out with his wife from time to time to see the sights. One</p>
        <p>afternoon, the two of them went early and came back home towards evening. On their way home, they found a hunchback whose</p>
        <p>strange appearance would raise a laugh even from a man who had been cheated in a bargain and which would dispel the grief.</p>
        <p>He invited the poor fel-<br/>low to supper in<br/>Baghdad.</p>
      </body>
    </html>
  `;
  const blocks = extractBlocksFromHtml(html);
  assert.equal(blocks.length, 3);
  assert.deepEqual(blocks[0], { text: "The Hunchback's Tale", isHeading: true });
  assert.equal(
    blocks[1].text,
    '...man with a liking for pleasure and entertainment. He used to go out with his wife from time to time to see the sights. One afternoon, the two of them went early and came back home towards evening. On their way home, they found a hunchback whose strange appearance would raise a laugh even from a man who had been cheated in a bargain and which would dispel the grief.'
  );
  assert.equal(blocks[2].text, 'He invited the poor fellow to supper in Baghdad.');

  const doc = buildEbookDocument([{ blocks }], {
    id: 'hunchback-test',
    title: 'Tales',
    fileName: 'tales.epub',
    fileSizeBytes: 1000,
    format: 'epub',
  });
  assert.ok(
    doc.pages[0].sentences.some((s) =>
      s.text.includes('One afternoon, the two of them went early and came back home towards evening.')
    )
  );
  assert.ok(
    doc.pages[0].sentences.some((s) =>
      s.text.includes('hunchback whose strange appearance would raise a laugh')
    )
  );
});

