import { stripDocumentExtension } from './ebookHtml.ts';

export interface ParsedBookFilename {
  /** Display title with underscores replaced by colons. */
  title: string;
  /** Individual author names preserving hyphens, periods, and spaces. */
  authors: string[];
  /** Comma-joined author display string, if any author was parsed. */
  author?: string;
  /** Optional publisher parsed from trailing parentheses. */
  publisher?: string;
  /** Optional publication year parsed from trailing parentheses. */
  year?: string;
}

/**
 * Parses Leaf's structured ebook filename convention:
 *   Book_ Name - Author One, Author Two (Publisher, 2024).epub
 *
 * Rules:
 * - Only the book title is required; it always comes first.
 * - "_" in the file name becomes ":" in the display title.
 * - " - " (space, hyphen, space) marks the beginning of the author section.
 *   Hyphens without surrounding spaces stay inside titles/author names.
 * - Multiple authors are separated by commas; each author may contain
 *   hyphens, periods, or spaces.
 * - Trailing parentheses "(...)" hold publisher and/or year:
 *     - digits only            -> year
 *     - no comma / non-digits  -> publisher
 *     - comma-separated        -> publisher, year (if last segment is digits)
 */
export function parseBookFilename(fileName: string): ParsedBookFilename {
  const withoutExt = stripDocumentExtension(fileName).trim();
  if (!withoutExt) {
    return { title: fileName.trim(), authors: [] };
  }

  let mainPart = withoutExt;
  let publisher: string | undefined;
  let year: string | undefined;

  // Extract trailing "(...)" metadata block first so commas/hyphens inside it
  // never interfere with title or author parsing.
  const parenMatch = withoutExt.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (parenMatch) {
    const beforeParen = parenMatch[1].trim();
    const inner = parenMatch[2].trim();

    if (beforeParen.length > 0 && inner.length > 0) {
      mainPart = beforeParen;

      if (/^\d+$/.test(inner)) {
        // Only figures -> year only
        year = inner;
      } else if (inner.includes(',')) {
        const parts = inner
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean);
        const last = parts[parts.length - 1];
        if (parts.length >= 2 && last && /^\d+$/.test(last)) {
          year = last;
          const pub = parts.slice(0, -1).join(', ').trim();
          publisher = pub || undefined;
        } else {
          publisher = inner;
        }
      } else {
        // No figures / no comma -> publisher name only
        publisher = inner;
      }
    }
  }

  // Exact " - " (space, hyphen, space) flags the beginning of author name(s).
  let rawTitle = mainPart;
  let authors: string[] = [];
  const authorSepIndex = mainPart.indexOf(' - ');
  if (authorSepIndex !== -1) {
    const candidateTitle = mainPart.slice(0, authorSepIndex).trim();
    const candidateAuthors = mainPart.slice(authorSepIndex + 3).trim();
    if (candidateTitle) {
      rawTitle = candidateTitle;
      if (candidateAuthors) {
        authors = candidateAuthors
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean);
      }
    }
  }

  // Replace "_" with ":" in the display title while preserving surrounding readability.
  const title = rawTitle.replace(/_/g, ':').replace(/\s+/g, ' ').trim();

  return {
    title: title || withoutExt.replace(/_/g, ':').trim(),
    authors,
    author: authors.length > 0 ? authors.join(', ') : undefined,
    publisher,
    year,
  };
}

/**
 * Formats optional author, publisher, and year into a clean search-ready title.
 */
export function normalizeTitleForLookup(title: string): string {
  return title
    .replace(/_/g, ' ')
    .replace(/:/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
