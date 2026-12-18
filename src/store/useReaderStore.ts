import { create } from 'zustand';
import type {
  BookmarkItem,
  BookRecord,
  HighlightNote,
  ParsedDocumentMeta,
  ReadingMode,
  ZoomLockState,
} from '../types/reader';

interface ReaderState {
  books: BookRecord[];
  activeBook: BookRecord | null;
  activeMeta: ParsedDocumentMeta | null;
  activeFileBuffer: ArrayBuffer | null;
  activeMode: ReadingMode;
  folioPageIndex: number;
  folioTotalPages: number;
  pdfPageNumber: number; // 1-based
  pdfTotalPages: number;
  stripIndex: number;
  stripTotalCount: number;
  turnDirection: 'next' | 'prev';
  hudVisible: boolean;
  activePanel: 'none' | 'filters' | 'typography' | 'toc' | 'notes';
  bookmarks: BookmarkItem[];
  highlights: HighlightNote[];
  zoomLock: ZoomLockState;
  isLoadingDoc: boolean;
  loadError: string | null;

  setBooks: (books: BookRecord[]) => void;
  setActiveDocument: (payload: {
    book: BookRecord;
    meta: ParsedDocumentMeta;
    buffer: ArrayBuffer;
  }) => void;
  closeActiveDocument: () => void;
  setActiveMode: (mode: ReadingMode) => void;
  setFolioPage: (index: number, total?: number) => void;
  setPdfPage: (page: number) => void;
  setStripPosition: (index: number, total?: number) => void;
  setHudVisible: (visible: boolean) => void;
  toggleHud: () => void;
  setActivePanel: (panel: 'none' | 'filters' | 'typography' | 'toc' | 'notes') => void;
  setBookmarks: (bookmarks: BookmarkItem[]) => void;
  setHighlights: (highlights: HighlightNote[]) => void;
  updateZoomLock: (patch: Partial<ZoomLockState>) => void;
  setLoadingState: (isLoading: boolean, error?: string | null) => void;
}

export const useReaderStore = create<ReaderState>((set) => ({
  books: [],
  activeBook: null,
  activeMeta: null,
  activeFileBuffer: null,
  activeMode: 'folio',
  folioPageIndex: 0,
  folioTotalPages: 1,
  pdfPageNumber: 1,
  pdfTotalPages: 1,
  stripIndex: 0,
  stripTotalCount: 1,
  turnDirection: 'next',
  hudVisible: true,
  activePanel: 'none',
  bookmarks: [],
  highlights: [],
  zoomLock: {
    locked: false,
    scale: 1,
    offsetXRatio: 0,
    offsetYRatio: 0,
    activeColumnIndex: null,
  },
  isLoadingDoc: false,
  loadError: null,

  setBooks: (books) => set({ books }),
  setActiveDocument: ({ book, meta, buffer }) =>
    set({
      activeBook: book,
      activeMeta: meta,
      activeFileBuffer: buffer,
      activeMode: book.lastMode,
      folioPageIndex: book.lastFolioPage || 0,
      pdfPageNumber: Math.max(1, book.lastPdfPage || 1),
      pdfTotalPages: Math.max(1, meta.pageCount),
      stripIndex: book.lastStripIndex || 0,
      hudVisible: true,
      activePanel: 'none',
      isLoadingDoc: false,
      loadError: null,
    }),
  closeActiveDocument: () =>
    set({
      activeBook: null,
      activeMeta: null,
      activeFileBuffer: null,
      activePanel: 'none',
      bookmarks: [],
      highlights: [],
    }),
  setActiveMode: (activeMode) => set({ activeMode }),
  setFolioPage: (index, total) =>
    set((s) => {
      const nextTotal = total ?? s.folioTotalPages;
      const clamped = Math.max(0, Math.min(index, Math.max(0, nextTotal - 1)));
      return {
        folioPageIndex: clamped,
        folioTotalPages: nextTotal,
        turnDirection: clamped >= s.folioPageIndex ? 'next' : 'prev',
      };
    }),
  setPdfPage: (page) =>
    set((s) => {
      const clamped = Math.max(1, Math.min(page, s.pdfTotalPages));
      return {
        pdfPageNumber: clamped,
        turnDirection: clamped >= s.pdfPageNumber ? 'next' : 'prev',
      };
    }),
  setStripPosition: (index, total) =>
    set((s) => {
      const nextTotal = total ?? s.stripTotalCount;
      const clamped = Math.max(0, Math.min(index, Math.max(0, nextTotal - 1)));
      return {
        stripIndex: clamped,
        stripTotalCount: nextTotal,
        turnDirection: clamped >= s.stripIndex ? 'next' : 'prev',
      };
    }),
  setHudVisible: (hudVisible) => set({ hudVisible }),
  toggleHud: () => set((s) => ({ hudVisible: !s.hudVisible, activePanel: 'none' })),
  setActivePanel: (activePanel) => set({ activePanel, hudVisible: true }),
  setBookmarks: (bookmarks) => set({ bookmarks }),
  setHighlights: (highlights) => set({ highlights }),
  updateZoomLock: (patch) => set((s) => ({ zoomLock: { ...s.zoomLock, ...patch } })),
  setLoadingState: (isLoadingDoc, loadError = null) => set({ isLoadingDoc, loadError }),
}));
