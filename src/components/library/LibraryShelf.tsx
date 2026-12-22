import React, { useRef, useState } from 'react';
import {
  BookOpen,
  FileText,
  Layers,
  Loader2,
  Palette,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createNewBookRecord,
  detectFormat,
  parseDocumentBuffer,
} from '../../core/parsers/documentLoader';
import { PDF_PARSER_VERSION } from '../../core/parsers/pdfParser';
import { isGarbledPdfText } from '../../core/parsers/pdfTextSanity';
import { BUILT_IN_SAMPLES } from '../../core/parsers/sampleBooks';
import {
  cachedLayout,
  cacheLayout,
  deleteBook,
  getBookFileBuffer,
  listBookmarks,
  listBooks,
  listHighlights,
  saveBookAndFile,
} from '../../core/storage/libraryDb';
import { useReaderStore } from '../../store/useReaderStore';
import { useThemeStore } from '../../store/useThemeStore';
import type { BookRecord } from '../../types/reader';

export const LibraryShelf: React.FC = () => {
  const {
    books,
    setBooks,
    setActiveDocument,
    setBookmarks,
    setHighlights,
    isLoadingDoc,
    loadError,
    setLoadingState,
  } = useReaderStore();
  const { uiSkin, toggleUiSkin, paperPreset, setPaperPreset } = useThemeStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const openBookFromStorage = async (book: BookRecord) => {
    try {
      setLoadingState(true, null);
      const buffer = await getBookFileBuffer(book.id);
      if (!buffer) {
        setLoadingState(false, 'Could not locate the stored file bytes in IndexedDB.');
        return;
      }
      const cached = await cachedLayout(book.id);
      const stalePdfCache =
        book.format === 'pdf' &&
        (!cached ||
          cached.parserVersion !== PDF_PARSER_VERSION ||
          cached.blocks?.some((b) => b.text && isGarbledPdfText(b.text)));
      const meta =
        cached && !stalePdfCache
          ? cached
          : (await parseDocumentBuffer(buffer, book.title + '.' + book.format, book.format)).meta;
      if (stalePdfCache && book.format === 'pdf') void cacheLayout(book.id, meta);
      const [bms, hls] = await Promise.all([listBookmarks(book.id), listHighlights(book.id)]);
      setBookmarks(bms);
      setHighlights(hls);
      setActiveDocument({ book, meta, buffer });
    } catch (err) {
      setLoadingState(false, err instanceof Error ? err.message : 'Failed to open book.');
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setLoadingState(true, null);

    try {
      const files = Array.from(fileList);
      let lastOpenedPayload: {
        book: BookRecord;
        meta: Awaited<ReturnType<typeof parseDocumentBuffer>>['meta'];
        buffer: ArrayBuffer;
      } | null = null;

      for (const file of files) {
        const format = detectFormat(file.name);
        if (!format) {
          setLoadingState(false, `Unsupported file "${file.name}". Please choose PDF, DOCX, or TXT.`);
          return;
        }
        const buffer = await file.arrayBuffer();

        let partial: BookRecord | undefined;
        const { meta, coverDataUrl } = await parseDocumentBuffer(
          buffer,
          file.name,
          format,
          files.length === 1
            ? (preview) => {
                partial = createNewBookRecord(file.name, file.size, format, preview);
                setActiveDocument({ book: partial, meta: preview, buffer });
              }
            : undefined,
        );

        const record = createNewBookRecord(
          file.name,
          file.size,
          format,
          meta,
          coverDataUrl,
          undefined,
          partial?.id,
        );
        await saveBookAndFile(record, buffer);
        if (format === 'pdf') void cacheLayout(record.id, meta);
        if (partial) {
          const state = useReaderStore.getState();
          if (state.activeBook?.id === record.id)
            useReaderStore.setState({ activeBook: record, activeMeta: meta });
          setBooks(await listBooks());
          return;
        }
        lastOpenedPayload = { book: record, meta, buffer };
      }

      const refreshed = await listBooks();
      setBooks(refreshed);

      if (files.length === 1 && lastOpenedPayload) {
        setBookmarks([]);
        setHighlights([]);
        setActiveDocument(lastOpenedPayload);
      } else {
        setLoadingState(false, null);
      }
    } catch (err) {
      if (useReaderStore.getState().activeMeta?.pending) useReaderStore.getState().closeActiveDocument();
      setLoadingState(false, err instanceof Error ? err.message : 'Failed to parse document.');
    }
  };

  const openBuiltInSample = async (sampleId: string) => {
    const sample = BUILT_IN_SAMPLES.find((s) => s.id === sampleId);
    if (!sample) return;

    const existing = books.find((b) => b.id === sample.id);
    if (existing) {
      await openBookFromStorage(existing);
      return;
    }

    setLoadingState(true, null);
    const bytes = new TextEncoder().encode(sample.content);
    const buffer = bytes.buffer;
    const { meta } = await parseDocumentBuffer(buffer, sample.fileName, 'txt');
    const record = createNewBookRecord(
      sample.fileName,
      bytes.byteLength,
      'txt',
      meta,
      undefined,
      sample.author,
      sample.id,
      sample.hue,
    );
    await saveBookAndFile(record, buffer);
    setBooks(await listBooks());
    setBookmarks([]);
    setHighlights([]);
    setActiveDocument({ book: record, meta, buffer });
  };

  const handleDelete = async (e: React.MouseEvent, bookId: string) => {
    e.stopPropagation();
    await deleteBook(bookId);
    setBooks(await listBooks());
  };

  const totalPagesToday = books.reduce((sum, b) => sum + (b.pagesReadToday || 0), 0);

  return (
    <div
      className="relative min-h-full w-full pt-[calc(20px+var(--safe-top))] pr-[calc(16px+var(--safe-right))] pb-[calc(64px+var(--safe-bottom))] pl-[calc(16px+var(--safe-left))] sm:pt-[calc(32px+var(--safe-top))] sm:pr-[calc(32px+var(--safe-right))] sm:pl-[calc(32px+var(--safe-left))]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        void handleFiles(e.dataTransfer.files);
      }}
    >
      <div className="mx-auto max-w-5xl">
        {/* Top Library Header */}
        <header className="themed-surface mb-5 flex items-center justify-between gap-2 px-3.5 py-3 sm:mb-6 sm:px-6 sm:py-3.5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm sm:h-10 sm:w-10"
              style={{ backgroundColor: 'var(--paper-accent)' }}
            >
              <BookOpen className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <h1 className="truncate text-base font-semibold tracking-tight sm:text-xl">Gnosapex</h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {totalPagesToday > 0 && (
              <span
                className="hidden rounded-full px-3 py-1 text-xs font-medium md:inline-flex"
                style={{
                  backgroundColor: 'var(--paper-accent-soft)',
                  color: 'var(--paper-accent)',
                }}
              >
                {totalPagesToday} pages today
              </span>
            )}

            <button
              type="button"
              onClick={toggleUiSkin}
              className="themed-pill apple-press flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-[11px] font-medium sm:px-3.5 sm:text-xs"
            >
              <Layers className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--paper-accent)' }} />
              <span className="sm:hidden">{uiSkin === 'lucid-glass' ? 'Glass' : 'Paper'}</span>
              <span className="hidden sm:inline">
                {uiSkin === 'lucid-glass' ? 'Lucid Glass' : 'Atelier Paper'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setPaperPreset(paperPreset === 'charcoal-press' ? 'penguin-cream' : 'charcoal-press')
              }
              className="themed-pill apple-press flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-[11px] font-medium sm:px-3.5 sm:text-xs"
              title="Toggle Day Paper / Charcoal Night"
            >
              <Palette className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--paper-accent)' }} />
              <span className="sm:hidden">{paperPreset === 'charcoal-press' ? 'Night' : 'Day'}</span>
              <span className="hidden sm:inline">
                {paperPreset === 'charcoal-press' ? 'Night Ink' : 'Day Paper'}
              </span>
            </button>
          </div>
        </header>

        {/* Dropzone / Import Card */}
        <section
          onClick={() => fileInputRef.current?.click()}
          className={`themed-surface mb-8 flex cursor-pointer flex-col items-center justify-center border-2 border-dashed px-6 py-8 text-center transition-all sm:py-10 ${
            isDragging ? 'scale-[1.01]' : 'hover:scale-[1.005]'
          }`}
          style={{
            borderColor: isDragging ? 'var(--paper-accent)' : 'var(--paper-border)',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.md"
            multiple
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />

          {isLoadingDoc ? (
            <div className="flex flex-col items-center gap-2 py-2">
              <Loader2 className="h-7 w-7 animate-spin" style={{ color: 'var(--paper-accent)' }} />
              <p className="text-sm font-medium">Preparing paper sheets &amp; layout…</p>
            </div>
          ) : (
            <>
              <div
                className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl"
                style={{
                  backgroundColor: 'var(--paper-accent-soft)',
                  color: 'var(--paper-accent)',
                }}
              >
                <Upload className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold">Open PDF, DOCX, or TXT</h2>
              <span
                className="mt-3.5 inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white shadow-sm"
                style={{ backgroundColor: 'var(--paper-accent)' }}
              >
                <Plus className="h-3.5 w-3.5" /> Choose File
              </span>
            </>
          )}
        </section>

        {loadError && (
          <div className="mb-6 rounded-xl border border-red-400/50 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            {loadError}
          </div>
        )}

        {/* Personal Bookshelf */}
        {books.length > 0 && (
          <section className="mb-9">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider opacity-60">
                Library ({books.length})
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-4">
              {books.map((book) => (
                <article
                  key={book.id}
                  onClick={() => void openBookFromStorage(book)}
                  className="themed-surface apple-card-hover group relative flex cursor-pointer flex-col overflow-hidden"
                >
                  {/* Cover */}
                  <div
                    className="relative aspect-[3/4] w-full overflow-hidden border-b"
                    style={{ borderColor: 'var(--paper-border)' }}
                  >
                    {book.coverDataUrl ? (
                      <img
                        src={book.coverDataUrl}
                        alt={book.title}
                        className="h-full w-full object-cover object-top pdf-multiply-canvas"
                      />
                    ) : (
                      <div
                        className="flex h-full w-full flex-col justify-between p-4 text-white"
                        style={{
                          background: `linear-gradient(145deg, hsl(${book.coverHue ?? 25} 38% 34%), hsl(${book.coverHue ?? 25} 42% 22%))`,
                        }}
                      >
                        <div className="border-l-2 border-white/25 pl-2 text-[10px] uppercase tracking-widest opacity-80">
                          {book.format}
                        </div>
                        <div>
                          <div className="font-serif text-sm font-semibold leading-snug line-clamp-3">
                            {book.title}
                          </div>
                          {book.author && (
                            <div className="mt-1 text-[10px] opacity-75">{book.author}</div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Spine Binding Crease */}
                    <div className="book-spine-edge-left pointer-events-none absolute inset-y-0 left-0 w-3 opacity-80" />

                    {/* Delete button */}
                    <button
                      type="button"
                      onClick={(e) => void handleDelete(e, book.id)}
                      aria-label={`Remove ${book.title}`}
                      className="absolute top-2 right-2 rounded-full bg-black/50 p-1.5 text-white opacity-80 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* Metadata Footer */}
                  <div className="flex flex-1 flex-col justify-between p-3">
                    <h3 className="text-xs font-semibold line-clamp-2">{book.title}</h3>
                    <div className="mt-2 flex items-center justify-between text-[10px] opacity-65">
                      <span className="uppercase">{book.format}</span>
                      <span>{book.progressPercent}% read</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Instant Try-It Sample Editions */}
        <section>
          <div className="mb-3 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--paper-accent)' }} />
            <h2 className="text-xs font-semibold uppercase tracking-wider opacity-60">Sample Books</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {BUILT_IN_SAMPLES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => void openBuiltInSample(s.id)}
                className="themed-surface apple-card-hover flex items-center gap-3.5 p-4 text-left"
              >
                <div
                  className="flex h-12 w-10 shrink-0 items-center justify-center rounded-md text-white shadow-sm"
                  style={{
                    background: `linear-gradient(145deg, hsl(${s.hue} 42% 36%), hsl(${s.hue} 44% 24%))`,
                  }}
                >
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{s.title}</div>
                  <div className="text-xs opacity-60">{s.author}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
