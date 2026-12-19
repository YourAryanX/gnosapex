import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ParsedDocumentMeta, BookmarkItem, BookRecord, HighlightNote } from '../../types/reader';

interface GnosapexDB extends DBSchema {
  layouts: { key: string; value: ParsedDocumentMeta };
  books: {
    key: string;
    value: BookRecord;
    indexes: { 'by-last-opened': number };
  };
  files: {
    key: string;
    value: { id: string; buffer: ArrayBuffer };
  };
  bookmarks: {
    key: string;
    value: BookmarkItem;
    indexes: { 'by-book': string };
  };
  highlights: {
    key: string;
    value: HighlightNote;
    indexes: { 'by-book': string };
  };
}

let dbPromise: Promise<IDBPDatabase<GnosapexDB>> | null = null;

function getDb(): Promise<IDBPDatabase<GnosapexDB>> {
  if (!dbPromise) {
    dbPromise = openDB<GnosapexDB>('gnosapex-library-db', 2, {
      upgrade(db, old) {
        db.createObjectStore('layouts');
        if (old >= 1) return;
        const bookStore = db.createObjectStore('books', { keyPath: 'id' });
        bookStore.createIndex('by-last-opened', 'lastOpenedAt');

        db.createObjectStore('files', { keyPath: 'id' });

        const bmStore = db.createObjectStore('bookmarks', { keyPath: 'id' });
        bmStore.createIndex('by-book', 'bookId');

        const hlStore = db.createObjectStore('highlights', { keyPath: 'id' });
        hlStore.createIndex('by-book', 'bookId');
      },
    });
  }
  return dbPromise;
}

export async function listBooks(): Promise<BookRecord[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex('books', 'by-last-opened');
  return all.reverse();
}

export async function saveBookAndFile(book: BookRecord, buffer: ArrayBuffer): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['books', 'files'], 'readwrite');
  await tx.objectStore('books').put(book);
  await tx.objectStore('files').put({ id: book.id, buffer: buffer.slice(0) });
  await tx.done;
}

export async function updateBookRecord(book: BookRecord): Promise<void> {
  const db = await getDb();
  await db.put('books', book);
}

export async function getBookFileBuffer(bookId: string): Promise<ArrayBuffer | null> {
  const db = await getDb();
  const entry = await db.get('files', bookId);
  return entry ? entry.buffer.slice(0) : null;
}

export async function deleteBook(bookId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['books', 'files', 'bookmarks', 'highlights', 'layouts'], 'readwrite');
  await tx.objectStore('layouts').delete(bookId);
  await tx.objectStore('books').delete(bookId);
  await tx.objectStore('files').delete(bookId);

  const bms = await tx.objectStore('bookmarks').index('by-book').getAllKeys(bookId);
  for (const k of bms) await tx.objectStore('bookmarks').delete(k);

  const hls = await tx.objectStore('highlights').index('by-book').getAllKeys(bookId);
  for (const k of hls) await tx.objectStore('highlights').delete(k);

  await tx.done;
}

export async function listBookmarks(bookId: string): Promise<BookmarkItem[]> {
  const db = await getDb();
  return db.getAllFromIndex('bookmarks', 'by-book', bookId);
}

export async function saveBookmark(item: BookmarkItem): Promise<void> {
  const db = await getDb();
  await db.put('bookmarks', item);
}

export async function deleteBookmark(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('bookmarks', id);
}

export async function listHighlights(bookId: string): Promise<HighlightNote[]> {
  const db = await getDb();
  return db.getAllFromIndex('highlights', 'by-book', bookId);
}

export async function saveHighlight(item: HighlightNote): Promise<void> {
  const db = await getDb();
  await db.put('highlights', item);
}

export async function deleteHighlight(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('highlights', id);
}

export async function cachedLayout(id: string) {
  return (await getDb()).get('layouts', id);
}
export async function cacheLayout(id: string, meta: ParsedDocumentMeta) {
  try {
    await (await getDb()).put('layouts', meta, id);
  } catch {
    /* A cache miss just triggers parsing on reopen. */
  }
}
