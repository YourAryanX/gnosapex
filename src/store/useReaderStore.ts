import type { FolioPage } from '../core/pagination/folioPaginator';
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
  stripEnd?: boolean;
  stripPoint?: import('../types/reader').StripPoint;
  stripBounds?: { x: number; y: number; width: number; height: number };
  stripZoom: number;

  pages: FolioPage[];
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
  pages: [],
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
  stripZoom: 1,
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
      pages: [],
      activeBook: book,
      activeMeta: meta,
      activeFileBuffer: buffer,
      activeMode: book.lastMode,
      folioPageIndex: book.lastFolioPage || 0,
      pdfPageNumber: Math.max(1, book.lastPdfPage || 1),
      pdfTotalPages: Math.max(1, meta.pageCount),
      stripIndex: book.lastStripIndex || 0,
      stripTotalCount: 1,
      stripEnd: false,
      stripPoint: book.stripPoint,
      stripBounds: undefined,
      stripZoom: book.stripZoom ?? 1,
      hudVisible: true,
      activePanel: 'none',
      isLoadingDoc: false,
      loadError: null,
    }),
  closeActiveDocument: () =>
    set({
      pages: [],
      activeBook: null,
      activeMeta: null,
      activeFileBuffer: null,
      activePanel: 'none',
      bookmarks: [],
      highlights: [],
    }),
  setActiveMode: (activeMode) =>
    set((state) => {
      if (state.activeMode === activeMode) return {};
      if (state.activeMode === 'folio') {
        const source = state.pages[state.folioPageIndex]?.blocks[0]?.sourcePage;
        return {
          activeMode,
          pdfPageNumber: source ?? state.pdfPageNumber,
          ...(source === state.pdfPageNumber
            ? {}
            : {
                stripEnd: false,
                stripPoint: undefined,
                stripIndex: 0,
                stripBounds: undefined,
                stripZoom: 1,
              }),
        };
      }
      if (activeMode === 'folio') {
        const match = (b: import('../types/reader').ReflowBlock) =>
          !!b.sourcePage &&
          b.sourcePage <= state.pdfPageNumber &&
          (b.sourceEndsAt ?? b.sourcePage) >= state.pdfPageNumber;
        const index = state.pages.findIndex((p) => p.blocks.some(match));
        const block = state.activeMeta?.blocks.find(match);
        if (index >= 0) return { activeMode, folioPageIndex: index };
        if (block && state.activeBook)
          return {
            activeMode,
            activeBook: { ...state.activeBook, anchor: { id: block.id, offset: 0 } },
          };
      }
      return { activeMode };
    }),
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
        stripEnd: false,
        stripPoint: undefined,
        stripBounds: undefined,
        stripZoom: 1,
        stripIndex: 0,
        stripTotalCount: 1,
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
