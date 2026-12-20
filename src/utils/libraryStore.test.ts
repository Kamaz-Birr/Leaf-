import assert from 'node:assert/strict';
import test from 'node:test';
import type { LibraryBook } from '../types/library.ts';
import {
  cleanBookTitleForSearch,
  compactBooksForPersistence,
  countBooksByCategory,
  filterLibraryBooks,
  MAX_RECENT_BOOKS,
  normalizeSentenceAnchor,
  resolveResumeSentence,
  sanitizeImageUrl,
  stripHtmlToPlainText,
  upsertRecentBookId,
  validateCachedLibraryBooks,
} from './libraryStore.ts';

function makeBook(overrides: Partial<LibraryBook> & Pick<LibraryBook, 'id' | 'title' | 'format'>): LibraryBook {
  return {
    fileName: `${overrides.title}.file`,
    fileSizeBytes: 1024,
    source: 'sample',
    favourite: false,
    markedAsRead: false,
    hasStartedReading: false,
    addedAt: 1,
    ...overrides,
  };
}

test('filterLibraryBooks groups AZW and AZW3 under azw and filters favourites', () => {
  const books: LibraryBook[] = [
    makeBook({ id: '1', title: 'Alpha Guide', format: 'pdf' }),
    makeBook({ id: '2', title: 'Beta Novel', format: 'epub', favourite: true }),
    makeBook({ id: '3', title: 'Gamma Story', format: 'azw' }),
    makeBook({ id: '4', title: 'Delta Chronicle', format: 'azw3', favourite: true }),
    makeBook({ id: '5', title: 'Epsilon Scan', format: 'djvu' }),
    makeBook({ id: '6', title: 'Zeta Reader', format: 'mobi' }),
  ];

  assert.equal(filterLibraryBooks(books, 'all', '').length, 6);
  assert.deepEqual(
    filterLibraryBooks(books, 'azw', '').map((b) => b.id),
    ['4', '3']
  );
  assert.deepEqual(
    filterLibraryBooks(books, 'favourites', '').map((b) => b.id),
    ['2', '4']
  );
  assert.deepEqual(
    filterLibraryBooks(books, 'djvu', '').map((b) => b.id),
    ['5']
  );
  assert.deepEqual(
    filterLibraryBooks(books, 'all', 'delta').map((b) => b.id),
    ['4']
  );

  const counts = countBooksByCategory(books);
  assert.equal(counts.all, 6);
  assert.equal(counts.pdf, 1);
  assert.equal(counts.epub, 1);
  assert.equal(counts.mobi, 1);
  assert.equal(counts.azw, 2);
  assert.equal(counts.djvu, 1);
  assert.equal(counts.favourites, 2);
});

test('upsertRecentBookId moves reopened book to front and caps at 50', () => {
  const seed = Array.from({ length: MAX_RECENT_BOOKS }, (_, i) => `b-${i}`);
  const updated = upsertRecentBookId(seed, 'b-42');
  assert.equal(updated.length, MAX_RECENT_BOOKS);
  assert.equal(updated[0], 'b-42');
  assert.equal(updated.filter((id) => id === 'b-42').length, 1);

  const added = upsertRecentBookId(updated, 'brand-new');
  assert.equal(added.length, MAX_RECENT_BOOKS);
  assert.equal(added[0], 'brand-new');
  assert.ok(!added.includes('b-49'));
});

test('sanitizeImageUrl rejects javascript: URLs and preserves https/data:image', () => {
  assert.equal(sanitizeImageUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeImageUrl('data:text/html,<script>'), undefined);
  assert.equal(
    sanitizeImageUrl('https://covers.openlibrary.org/b/id/123-L.jpg'),
    'https://covers.openlibrary.org/b/id/123-L.jpg'
  );
  assert.equal(
    sanitizeImageUrl('data:image/jpeg;base64,abc123'),
    'data:image/jpeg;base64,abc123'
  );
});

test('stripHtmlToPlainText and cleanBookTitleForSearch normalize external metadata', () => {
  assert.equal(
    stripHtmlToPlainText('<p>Hello <b>world</b> &amp; friends.</p><p>Next line.</p>'),
    'Hello world & friends.\n\nNext line.'
  );
  assert.equal(
    cleanBookTitleForSearch('Dune_ Messiah - Frank Herbert (Chilton, 1965).epub'),
    'Dune Messiah'
  );
});

test('filterLibraryBooks matches individual authors, publisher, and year', () => {
  const books: LibraryBook[] = [
    makeBook({
      id: '1',
      title: 'Design: Everyday Things',
      author: 'Don Norman, J. R. Smith-Jones',
      authors: ['Don Norman', 'J. R. Smith-Jones'],
      publisher: 'Basic Books',
      year: '2013',
      format: 'epub',
    }),
  ];

  assert.equal(filterLibraryBooks(books, 'all', 'smith-jones').length, 1);
  assert.equal(filterLibraryBooks(books, 'all', 'basic books').length, 1);
  assert.equal(filterLibraryBooks(books, 'all', '2013').length, 1);
  assert.equal(filterLibraryBooks(books, 'all', '1999').length, 0);
});

test('resolveResumeSentence restores exact spoken sentence and derives its true page even after index shifts', () => {
  const sentences = [
    { globalIndex: 0, pageNumber: 1, text: 'Chapter One.' },
    { globalIndex: 1, pageNumber: 1, text: 'He went out with his wife to see the sights.' },
    {
      globalIndex: 2,
      pageNumber: 2,
      text: 'One afternoon, the two of them went early and came back home towards evening.',
    },
    { globalIndex: 3, pageNumber: 2, text: 'They found a hunchback.' },
  ];

  // Exact match
  assert.deepEqual(
    resolveResumeSentence(sentences, 2, normalizeSentenceAnchor(sentences[2].text)),
    { sentenceIndex: 2, pageNumber: 2 }
  );

  // Index shifted after paragraph merging/splitting, anchor substring matches
  assert.deepEqual(
    resolveResumeSentence(sentences, 0, 'afternoon, the two of them went early and came back home towards evening.'),
    { sentenceIndex: 2, pageNumber: 2 }
  );

  // No text anchor falls back to clamped index and its actual pageNumber
  assert.deepEqual(resolveResumeSentence(sentences, 3), {
    sentenceIndex: 3,
    pageNumber: 2,
  });
  assert.deepEqual(resolveResumeSentence(sentences, 999), {
    sentenceIndex: 3,
    pageNumber: 2,
  });
});

test('compactBooksForPersistence strips large inline data URLs and validateCachedLibraryBooks rejects malformed entries', () => {
  const hugeDataUrl = `data:image/jpeg;base64,${'A'.repeat(5000)}`;
  const bookWithHugeCover = makeBook({
    id: 'big-1',
    title: 'Big Cover',
    format: 'epub',
    coverUrl: hugeDataUrl,
  });
  const bookWithHttps = makeBook({
    id: 'web-1',
    title: 'Web Cover',
    format: 'pdf',
    coverUrl: 'https://covers.openlibrary.org/b/id/1-L.jpg',
  });

  const compacted = compactBooksForPersistence([bookWithHugeCover, bookWithHttps]);
  assert.equal(compacted[0].coverUrl, undefined);
  assert.equal(compacted[0].hasStoredCover, true);
  assert.equal(compacted[1].coverUrl, bookWithHttps.coverUrl);

  const validated = validateCachedLibraryBooks([
    null,
    { bad: true },
    { id: 'ok-1', title: 'Valid Book', fileName: 'valid.epub', format: 'epub', fileSizeBytes: 10, source: 'folder', favourite: false, markedAsRead: false, hasStartedReading: false, addedAt: 1 },
  ]);
  assert.ok(validated.some((b) => b.id === 'ok-1'));
  assert.ok(!validated.some((b) => (b as { bad?: boolean }).bad));
});


