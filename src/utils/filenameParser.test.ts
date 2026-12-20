import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeTitleForLookup, parseBookFilename } from './filenameParser.ts';

test('parseBookFilename handles full format: book, multiple authors, publisher, year', () => {
  const parsed = parseBookFilename(
    'Design_ Everyday Things - Don Norman, J. R. Smith-Jones (Basic Books, 2013).epub'
  );
  assert.equal(parsed.title, 'Design: Everyday Things');
  assert.deepEqual(parsed.authors, ['Don Norman', 'J. R. Smith-Jones']);
  assert.equal(parsed.author, 'Don Norman, J. R. Smith-Jones');
  assert.equal(parsed.publisher, 'Basic Books');
  assert.equal(parsed.year, '2013');
});

test('parseBookFilename handles book name only and replaces underscores with colons', () => {
  const parsed = parseBookFilename('Dune_ Messiah.azw3');
  assert.equal(parsed.title, 'Dune: Messiah');
  assert.deepEqual(parsed.authors, []);
  assert.equal(parsed.author, undefined);
  assert.equal(parsed.publisher, undefined);
  assert.equal(parsed.year, undefined);
});

test('parseBookFilename preserves hyphens without surrounding spaces', () => {
  const parsed = parseBookFilename('Catch-22 - Joseph Heller, Jean-Luc Doe (Simon & Schuster, 1961).pdf');
  assert.equal(parsed.title, 'Catch-22');
  assert.deepEqual(parsed.authors, ['Joseph Heller', 'Jean-Luc Doe']);
  assert.equal(parsed.publisher, 'Simon & Schuster');
  assert.equal(parsed.year, '1961');
});

test('parseBookFilename handles book name and year only', () => {
  const parsed = parseBookFilename('The Hobbit (1937).mobi');
  assert.equal(parsed.title, 'The Hobbit');
  assert.equal(parsed.author, undefined);
  assert.equal(parsed.publisher, undefined);
  assert.equal(parsed.year, '1937');
});

test('parseBookFilename handles book name, authors, and publisher without year', () => {
  const parsed = parseBookFilename('Clean Code - Robert C. Martin (Prentice Hall).pdf');
  assert.equal(parsed.title, 'Clean Code');
  assert.deepEqual(parsed.authors, ['Robert C. Martin']);
  assert.equal(parsed.publisher, 'Prentice Hall');
  assert.equal(parsed.year, undefined);
});

test('parseBookFilename handles book name, publisher, and year without author', () => {
  const parsed = parseBookFilename('Unix_ A History (O\'Reilly Media, Inc., 2019).djvu');
  assert.equal(parsed.title, 'Unix: A History');
  assert.equal(parsed.author, undefined);
  assert.equal(parsed.publisher, "O'Reilly Media, Inc.");
  assert.equal(parsed.year, '2019');
});

test('parseBookFilename handles book name and publisher only', () => {
  const parsed = parseBookFilename('Meditations (Penguin Classics).epub');
  assert.equal(parsed.title, 'Meditations');
  assert.equal(parsed.author, undefined);
  assert.equal(parsed.publisher, 'Penguin Classics');
  assert.equal(parsed.year, undefined);
});

test('parseBookFilename handles hyphen inside trailing publisher parentheses', () => {
  const parsed = parseBookFilename('Physics Notes (Addison - Wesley, 2005).djv');
  assert.equal(parsed.title, 'Physics Notes');
  assert.equal(parsed.author, undefined);
  assert.equal(parsed.publisher, 'Addison - Wesley');
  assert.equal(parsed.year, '2005');
});

test('normalizeTitleForLookup strips colons and underscores cleanly for web search', () => {
  assert.equal(normalizeTitleForLookup('Dune: Messiah_ Deluxe'), 'Dune Messiah Deluxe');
});
