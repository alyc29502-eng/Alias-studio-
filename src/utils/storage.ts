import { Book } from '../types/book';
import { SAMPLE_BOOKS } from '../data/sampleBooks';
import { buildPersuasiveSalesDescription } from './salesDescriptionBuilder';
import { sanitizeFrenchGrammarAndTypography } from '../engine/frenchEditorialGuard';

const STORAGE_KEY = 'alias_books_library_v1';
const SALES_DESC_KEY = 'alias_sales_descriptions_v1';
const COVER_META_KEY = 'alias_cover_meta_v1';
const IDB_NAME = 'alias_books_persistent_db';
const IDB_VERSION = 1;
const IDB_STORE = 'books_store';
const IDB_KEY = 'library_books';

interface CoverMetaEntry {
  title?: string;
  subtitle?: string;
  coverMode?: 'auto' | 'import';
  coverColor?: string;
  zoneLibre?: 'haut' | 'centre' | 'bas';
  hasCoverImage?: boolean;
  coverUpdatedAt?: string;
}

function getCoverMetaMap(): Record<string, CoverMetaEntry> {
  try {
    const raw = localStorage.getItem(COVER_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCoverMetaEntry(book: Book): void {
  try {
    const map = getCoverMetaMap();
    map[book.id] = {
      title: book.title,
      subtitle: book.subtitle,
      coverMode: book.coverMode,
      coverColor: book.coverColor,
      zoneLibre: book.coverBrief?.zone_libre_pour_titre,
      hasCoverImage: Boolean(book.coverImage),
      coverUpdatedAt: book.coverUpdatedAt || book.updatedAt || new Date().toISOString(),
    };
    localStorage.setItem(COVER_META_KEY, JSON.stringify(map));
  } catch (e) {
    console.warn('Could not save cover metadata entry:', e);
  }
}

function deleteCoverMetaEntry(bookId: string): void {
  try {
    const map = getCoverMetaMap();
    if (bookId in map) {
      delete map[bookId];
      localStorage.setItem(COVER_META_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

function getSalesDescriptionsMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(SALES_DESC_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveSalesDescriptionEntry(bookId: string, salesDescription: string): void {
  try {
    const map = getSalesDescriptionsMap();
    map[bookId] = salesDescription;
    localStorage.setItem(SALES_DESC_KEY, JSON.stringify(map));
  } catch (e) {
    console.warn('Could not save sales description entry:', e);
  }
}

function deleteSalesDescriptionEntry(bookId: string): void {
  try {
    const map = getSalesDescriptionsMap();
    if (bookId in map) {
      delete map[bookId];
      localStorage.setItem(SALES_DESC_KEY, JSON.stringify(map));
    }
  } catch {
    // ignore
  }
}

function sanitizeNonVerbatimBookFrench(book: Book): Book {
  if (book.isVerbatimUserText) return book;
  const isFrench = !book.language || /^fr/i.test(book.language);
  if (!isFrench) return book;

  let changed = false;
  const fix = (s: string | undefined): string | undefined => {
    if (!s) return s;
    const cleaned = sanitizeFrenchGrammarAndTypography(s);
    if (cleaned !== s) changed = true;
    return cleaned;
  };

  const title = fix(book.title) || book.title;
  const subtitle = fix(book.subtitle);
  const description = fix(book.description) || book.description;
  const chapters = (book.chapters || []).map((ch) => ({
    ...ch,
    title: fix(ch.title) || ch.title,
    epigraph: fix(ch.epigraph),
    paragraphs: (ch.paragraphs || []).map((p) => fix(p) || p),
  }));

  return changed ? { ...book, title, subtitle, description, chapters } : book;
}

function applyCoverMetaOverride(book: Book, coverMetaMap?: Record<string, CoverMetaEntry>): Book {
  const map = coverMetaMap ?? getCoverMetaMap();
  const meta = map[book.id];
  if (!meta) return book;

  const metaTime = Date.parse(meta.coverUpdatedAt || '') || 0;
  const bookTime = Date.parse(book.coverUpdatedAt || book.updatedAt || book.createdAt || '') || 0;
  if (metaTime < bookTime) return book;

  const nextBrief =
    meta.zoneLibre && book.coverBrief
      ? { ...book.coverBrief, zone_libre_pour_titre: meta.zoneLibre }
      : book.coverBrief;

  return {
    ...book,
    title: meta.title ?? book.title,
    subtitle: meta.subtitle !== undefined ? meta.subtitle : book.subtitle,
    coverMode: meta.coverMode ?? book.coverMode,
    coverColor: meta.coverColor !== undefined ? meta.coverColor : book.coverColor,
    coverImage: meta.hasCoverImage === false ? undefined : book.coverImage,
    coverBrief: nextBrief,
    coverUpdatedAt: meta.coverUpdatedAt || book.coverUpdatedAt,
  };
}

export function hydrateBookSalesDescription(
  book: Book,
  salesMap?: Record<string, string>,
  coverMetaMap?: Record<string, CoverMetaEntry>
): Book {
  const withCoverMeta = applyCoverMetaOverride(book, coverMetaMap);
  const sanitizedBook = sanitizeNonVerbatimBookFrench(withCoverMeta);
  const map = salesMap ?? getSalesDescriptionsMap();
  const savedMapDesc = map[sanitizedBook.id];
  const resolved =
    (typeof savedMapDesc === 'string' && savedMapDesc.trim()) ||
    (typeof sanitizedBook.salesDescription === 'string' && sanitizedBook.salesDescription.trim()) ||
    buildPersuasiveSalesDescription(sanitizedBook);

  if (sanitizedBook.salesDescription === resolved) {
    return sanitizedBook;
  }
  return {
    ...sanitizedBook,
    salesDescription: resolved,
  };
}

function openBooksDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetBooks(): Promise<Book[] | null> {
  const db = await openBooksDatabase();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_KEY);
      req.onsuccess = () => {
        const val = req.result;
        resolve(Array.isArray(val) ? val : null);
      };
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function idbSetBooks(books: Book[]): Promise<void> {
  const db = await openBooksDatabase();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(books, IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

function writeBooksToLocalStorageWithFallback(books: Book[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
    return;
  } catch {
    // Pass 1: Strip inline chapter scene images FIRST so custom/AI book coverImages stay intact
    try {
      const keepCoversOnly = books.map((b) => ({
        ...b,
        chapters: (b.chapters || []).map((ch) => ({
          ...ch,
          scenes: (ch.scenes || []).map((sc) => ({
            ...sc,
            imageUrl: !(sc.imageUrl || '').startsWith('data:image/') ? sc.imageUrl : undefined,
          })),
        })),
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(keepCoversOnly));
      return;
    } catch {
      // Pass 2: Keep coverImages for the most recently updated books + strip older covers in localStorage
      // (full coverImages remain safely in IndexedDB)
      try {
        const sortedByCoverUpdate = [...books].sort(
          (a, b) =>
            (Date.parse(b.coverUpdatedAt || b.updatedAt || '') || 0) -
            (Date.parse(a.coverUpdatedAt || a.updatedAt || '') || 0)
        );
        const keepIds = new Set(sortedByCoverUpdate.slice(0, 3).map((b) => b.id));
        const slimmed = books.map((b) => ({
          ...b,
          coverImage:
            keepIds.has(b.id) || !(b.coverImage || '').startsWith('data:image/')
              ? b.coverImage
              : undefined,
          chapters: (b.chapters || []).map((ch) => ({
            ...ch,
            scenes: (ch.scenes || []).map((sc) => ({
              ...sc,
              imageUrl: !(sc.imageUrl || '').startsWith('data:image/') ? sc.imageUrl : undefined,
            })),
          })),
        }));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(slimmed));
        return;
      } catch {
        // Pass 3: Strip all inline data images from localStorage fallback; IndexedDB + COVER_META_KEY hold full assets.
        try {
          const textOnly = books.map((b) => ({
            ...b,
            coverImage: !(b.coverImage || '').startsWith('data:image/') ? b.coverImage : undefined,
            chapters: (b.chapters || []).map((ch) => ({
              ...ch,
              scenes: (ch.scenes || []).map((sc) => ({
                ...sc,
                imageUrl: !(sc.imageUrl || '').startsWith('data:image/') ? sc.imageUrl : undefined,
              })),
            })),
          }));
          localStorage.setItem(STORAGE_KEY, JSON.stringify(textOnly));
        } catch (innerErr) {
          console.warn('localStorage fallback write failed:', innerErr);
        }
      }
    }
  }
}

export function getSavedBooks(): Book[] {
  try {
    const salesMap = getSalesDescriptionsMap();
    const coverMetaMap = getCoverMetaMap();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      const hydratedSamples = SAMPLE_BOOKS.map((b) =>
        hydrateBookSalesDescription(b, salesMap, coverMetaMap)
      );
      writeBooksToLocalStorageWithFallback(hydratedSamples);
      hydratedSamples.forEach((b) => {
        if (b.salesDescription) saveSalesDescriptionEntry(b.id, b.salesDescription);
      });
      void idbSetBooks(hydratedSamples);
      return hydratedSamples;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((b: Book) => hydrateBookSalesDescription(b, salesMap, coverMetaMap));
  } catch (e) {
    console.error('Failed to load books from localStorage:', e);
    return [];
  }
}

export async function loadPersistentBooks(): Promise<Book[]> {
  const salesMap = getSalesDescriptionsMap();
  const coverMetaMap = getCoverMetaMap();
  const localBooks = getSavedBooks();
  const idbBooks = await idbGetBooks();

  if (!idbBooks || idbBooks.length === 0) {
    if (localBooks.length > 0) {
      void idbSetBooks(localBooks);
    }
    return localBooks;
  }

  // Merge localStorage and IndexedDB keeping the most recently updated copy per book ID,
  // restoring IndexedDB coverImage ONLY when cover metadata confirms the book still expects a cover image.
  const mergedMap = new Map<string, Book>();
  for (const b of idbBooks) {
    mergedMap.set(b.id, hydrateBookSalesDescription(b, salesMap, coverMetaMap));
  }
  for (const lb of localBooks) {
    const existing = mergedMap.get(lb.id);
    if (!existing) {
      mergedMap.set(lb.id, hydrateBookSalesDescription(lb, salesMap, coverMetaMap));
    } else {
      const localTime = Date.parse(lb.updatedAt || lb.createdAt || '') || 0;
      const idbTime = Date.parse(existing.updatedAt || existing.createdAt || '') || 0;
      const winner = localTime > idbTime ? lb : existing;
      const meta = coverMetaMap[lb.id];
      const coverExplicitlyCleared = meta?.hasCoverImage === false;
      const hydrated = hydrateBookSalesDescription(
        {
          ...winner,
          coverImage: coverExplicitlyCleared
            ? undefined
            : winner.coverImage || existing.coverImage,
        },
        salesMap,
        coverMetaMap
      );
      mergedMap.set(lb.id, hydrated);
    }
  }

  const merged = Array.from(mergedMap.values());
  void idbSetBooks(merged);
  return merged;
}

export function saveBook(book: Book): Book {
  const now = new Date().toISOString();
  const salesMap = getSalesDescriptionsMap();
  const resolvedSales =
    (typeof book.salesDescription === 'string' && book.salesDescription.trim()) ||
    salesMap[book.id] ||
    buildPersuasiveSalesDescription(book);

  const normalizedBook: Book = {
    ...book,
    salesDescription: resolvedSales,
    createdAt: book.createdAt || now,
    updatedAt: now,
    coverUpdatedAt: book.coverUpdatedAt || now,
  };

  saveSalesDescriptionEntry(normalizedBook.id, resolvedSales);
  saveCoverMetaEntry(normalizedBook);

  try {
    const books = getSavedBooks();
    const existingIndex = books.findIndex((b) => b.id === normalizedBook.id);
    if (existingIndex >= 0) {
      books[existingIndex] = normalizedBook;
    } else {
      books.unshift(normalizedBook);
    }
    writeBooksToLocalStorageWithFallback(books);
    void idbSetBooks(books);
  } catch (e) {
    console.error('Failed to save book:', e);
  }

  return normalizedBook;
}

export function deleteBook(bookId: string): void {
  try {
    deleteSalesDescriptionEntry(bookId);
    deleteCoverMetaEntry(bookId);
    const books = getSavedBooks().filter((b) => b.id !== bookId);
    writeBooksToLocalStorageWithFallback(books);
    void idbSetBooks(books);
  } catch (e) {
    console.error('Failed to delete book from storage:', e);
  }
}

export function getBookById(bookId: string): Book | undefined {
  const books = getSavedBooks();
  return books.find((b) => b.id === bookId);
}

export function updateReadingProgress(bookId: string, pageNumber: number, totalPages: number): void {
  const book = getBookById(bookId);
  if (book) {
    const progress = Math.min(100, Math.round((pageNumber / Math.max(1, totalPages)) * 100));
    saveBook({
      ...book,
      lastReadPage: pageNumber,
      readingProgress: progress,
    });
  }
}

export function toggleBookmark(bookId: string, pageNumber: number): number[] {
  const book = getBookById(bookId);
  if (!book) return [];
  const bookmarks = new Set(book.bookmarks || []);
  if (bookmarks.has(pageNumber)) {
    bookmarks.delete(pageNumber);
  } else {
    bookmarks.add(pageNumber);
  }
  const updatedList = Array.from(bookmarks).sort((a, b) => a - b);
  saveBook({ ...book, bookmarks: updatedList });
  return updatedList;
}
