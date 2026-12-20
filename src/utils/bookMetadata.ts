import type { BookMetadataCandidate } from '../types/library.ts';
import {
  cleanBookTitleForSearch,
  sanitizeImageUrl,
  stripHtmlToPlainText,
} from './libraryStore.ts';
import { isTauriApp } from './runtime.ts';

export interface BookMetadataLookupOptions {
  author?: string;
  publisher?: string;
  year?: string;
}

export function scoreMetadataCandidate(
  candidate: BookMetadataCandidate,
  query: { title: string; author?: string; publisher?: string; year?: string }
): number {
  let score = 0;
  const qTitle = query.title.toLowerCase();
  const cTitle = candidate.title.toLowerCase();
  if (cTitle === qTitle) score += 10;
  else if (cTitle.includes(qTitle) || qTitle.includes(cTitle)) score += 5;

  if (query.author && candidate.author) {
    const firstAuthor = query.author.split(',')[0].trim().toLowerCase();
    const candAuthor = candidate.author.toLowerCase();
    if (firstAuthor && candAuthor.includes(firstAuthor)) score += 6;
    else {
      const surname = firstAuthor.split(/\s+/).pop();
      if (surname && surname.length >= 3 && candAuthor.includes(surname)) score += 4;
    }
  }

  if (query.year && candidate.year) {
    if (candidate.year.slice(0, 4) === query.year.slice(0, 4)) score += 5;
  }

  if (query.publisher && candidate.publisher) {
    const qPub = query.publisher.toLowerCase();
    const cPub = candidate.publisher.toLowerCase();
    if (cPub.includes(qPub) || qPub.includes(cPub)) score += 4;
  }

  if (candidate.coverUrl) score += 2;
  if (candidate.synopsis) score += 2;

  return score;
}

function pickPrimaryAuthor(rawAuthor?: string): string {
  if (!rawAuthor) return '';
  return rawAuthor.split(',')[0]?.trim() || '';
}

async function searchOpenLibraryDirect(
  title: string,
  opts: BookMetadataLookupOptions
): Promise<BookMetadataCandidate[]> {
  const params = new URLSearchParams({ title, limit: '5' });
  const primaryAuthor = pickPrimaryAuthor(opts.author);
  if (primaryAuthor) params.set('author', primaryAuthor);

  const res = await fetch(`https://openlibrary.org/search.json?${params.toString()}`);
  if (!res.ok) return [];
  const data = (await res.json()) as {
    docs?: Array<{
      key?: string;
      title?: string;
      author_name?: string[];
      publisher?: string[];
      first_publish_year?: number;
      cover_i?: number;
      first_sentence?: string[] | string;
    }>;
  };
  const docs = data.docs ?? [];

  const enriched = await Promise.all(
    docs.slice(0, 5).map(async (doc, idx): Promise<BookMetadataCandidate> => {
      let synopsis = '';
      if (doc.key) {
        try {
          const workRes = await fetch(`https://openlibrary.org${doc.key}.json`);
          if (workRes.ok) {
            const work = (await workRes.json()) as {
              description?: string | { value?: string };
            };
            if (typeof work.description === 'string') {
              synopsis = work.description;
            } else if (work.description && typeof work.description.value === 'string') {
              synopsis = work.description.value;
            }
          }
        } catch {
          // Leave synopsis empty if work endpoint fails
        }
      }
      if (!synopsis && doc.first_sentence) {
        synopsis = Array.isArray(doc.first_sentence)
          ? doc.first_sentence.join(' ')
          : doc.first_sentence;
      }

      const coverUrl =
        typeof doc.cover_i === 'number'
          ? sanitizeImageUrl(`https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`)
          : undefined;

      return {
        id: `ol-${doc.key ?? idx}`,
        title: doc.title?.trim() || title,
        author: doc.author_name?.[0],
        publisher: doc.publisher?.[0],
        year: doc.first_publish_year ? String(doc.first_publish_year) : undefined,
        synopsis: stripHtmlToPlainText(synopsis) || undefined,
        coverUrl,
        source: 'Open Library',
      };
    })
  );

  return enriched;
}

async function searchGoogleBooksDirect(
  title: string,
  opts: BookMetadataLookupOptions
): Promise<BookMetadataCandidate[]> {
  const qParts = [`intitle:${title}`];
  const primaryAuthor = pickPrimaryAuthor(opts.author);
  if (primaryAuthor) qParts.push(`inauthor:${primaryAuthor}`);
  if (opts.publisher?.trim()) qParts.push(`inpublisher:${opts.publisher.trim()}`);
  const params = new URLSearchParams({
    q: qParts.join('+'),
    maxResults: '5',
    printType: 'books',
  });
  const res = await fetch(`https://www.googleapis.com/books/v1/volumes?${params.toString()}`);
  if (!res.ok) return [];
  const data = (await res.json()) as {
    items?: Array<{
      id?: string;
      volumeInfo?: {
        title?: string;
        authors?: string[];
        publisher?: string;
        publishedDate?: string;
        description?: string;
        imageLinks?: {
          thumbnail?: string;
          smallThumbnail?: string;
          medium?: string;
          large?: string;
        };
      };
    }>;
  };
  return (data.items ?? []).slice(0, 5).map((item, idx) => {
    const info = item.volumeInfo ?? {};
    const rawCover =
      info.imageLinks?.large ||
      info.imageLinks?.medium ||
      info.imageLinks?.thumbnail ||
      info.imageLinks?.smallThumbnail;
    const httpsCover = rawCover ? rawCover.replace(/^http:\/\//i, 'https://') : undefined;
    return {
      id: `gb-${item.id ?? idx}`,
      title: info.title?.trim() || title,
      author: info.authors?.[0],
      publisher: info.publisher?.trim() || undefined,
      year: info.publishedDate ? info.publishedDate.slice(0, 4) : undefined,
      synopsis: stripHtmlToPlainText(info.description) || undefined,
      coverUrl: sanitizeImageUrl(httpsCover),
      source: 'Google Books' as const,
    };
  });
}

export async function searchBookMetadataOnline(
  rawTitle: string,
  rawAuthor?: string,
  extra?: { publisher?: string; year?: string }
): Promise<BookMetadataCandidate[]> {
  const title = cleanBookTitleForSearch(rawTitle);
  const author = rawAuthor?.trim() || '';
  const publisher = extra?.publisher?.trim() || '';
  const year = extra?.year?.trim() || '';
  if (!title) return [];

  let results: BookMetadataCandidate[] = [];

  // In the web preview, use our Express proxy to avoid browser CORS quirks.
  if (!isTauriApp()) {
    const params = new URLSearchParams({ title });
    if (author) params.set('author', author);
    if (publisher) params.set('publisher', publisher);
    if (year) params.set('year', year);
    const res = await fetch(`/api/book-metadata?${params.toString()}`);
    if (!res.ok) {
      throw new Error('Could not reach book lookup service right now.');
    }
    const payload = (await res.json()) as { results?: BookMetadataCandidate[] };
    results = (payload.results ?? []).map((item) => ({
      ...item,
      coverUrl: sanitizeImageUrl(item.coverUrl),
      synopsis: stripHtmlToPlainText(item.synopsis) || undefined,
    }));
  } else {
    // In Tauri desktop, query Open Library + Google Books directly over HTTPS.
    const opts = { author, publisher, year };
    const [olRes, gbRes] = await Promise.allSettled([
      searchOpenLibraryDirect(title, opts),
      searchGoogleBooksDirect(title, opts),
    ]);
    if (olRes.status === 'fulfilled') results.push(...olRes.value);
    if (gbRes.status === 'fulfilled') results.push(...gbRes.value);
  }

  return results
    .sort(
      (a, b) =>
        scoreMetadataCandidate(b, { title, author, publisher, year }) -
        scoreMetadataCandidate(a, { title, author, publisher, year })
    )
    .slice(0, 8);
}
