import { locate, spread, spreadStart, startOf } from '../../core/pagination/folioPaginator';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { paperSound } from '../../core/audio/paperSoundEngine';
import {
  deleteBookmark,
  deleteHighlight,
  saveBookmark,
  saveHighlight,
  updateBookRecord,
} from '../../core/storage/libraryDb';
import { useReaderStore } from '../../store/useReaderStore';
import { useThemeStore } from '../../store/useThemeStore';
import type { BookmarkItem, HighlightColor, HighlightNote, TocEntry } from '../../types/reader';
import { FloatingHud } from '../controls/FloatingHud';
import { PaperFilterStudio } from '../controls/PaperFilterStudio';
import { TocNotesDrawer } from '../controls/TocNotesDrawer';
import { TypographySheet } from '../controls/TypographySheet';
import { FolioPageView } from './FolioPageView';
import { ForeEdgeStack } from './ForeEdgeStack';
import { InkRulerOverlay } from './InkRulerOverlay';
import { OriginalPageView } from './OriginalPageView';
import { SmartStripView } from './SmartStripView';

export const ReaderShell: React.FC = () => {
  const {
    activeBook,
    pages,
    activeMeta,
    activeMode,
    setActiveMode,
    folioPageIndex,
    folioTotalPages,
    setFolioPage,
    pdfPageNumber,
    pdfTotalPages,
    setPdfPage,
    stripIndex,
    stripPoint,
    stripBounds,
    stripZoom,
    stripTotalCount,
    setStripPosition,
    activePanel,
    setActivePanel,
    bookmarks,
    setBookmarks,
    highlights,
    setHighlights,
    closeActiveDocument,
  } = useReaderStore();

  const { soundEnabled, toggleUiSkin, inkRuler, updateInkRuler } = useThemeStore();
  const persistTimerRef = useRef<number | null>(null);

  const double = spread(window.innerWidth, window.innerHeight);
  const right = double && pages[folioPageIndex + 1] ? 1 : 0;
  const progressRatio = useMemo(() => {
    if (activeMode === 'folio') {
      return folioTotalPages <= 1 ? 1 : (folioPageIndex + right) / (folioTotalPages - 1);
    }
    if (activeMode === 'strip')
      return (pdfPageNumber - 1 + (stripIndex + 1) / stripTotalCount) / Math.max(1, pdfTotalPages);
    return pdfTotalPages <= 1 ? 1 : (pdfPageNumber - 1) / (pdfTotalPages - 1);
  }, [
    stripIndex,
    stripTotalCount,
    right,
    activeMode,
    folioPageIndex,
    folioTotalPages,
    pdfPageNumber,
    pdfTotalPages,
  ]);

  const progressPercent = Math.round(progressRatio * 100);

  // Persist reading coordinates cleanly to IndexedDB (debounced)
  useEffect(() => {
    if (!activeBook || activeMeta?.pending) return;
    if (persistTimerRef.current) window.clearTimeout(persistTimerRef.current);

    if (activeMode === 'folio' && !pages.length) return;
    const save = () => {
      const record = {
        ...activeBook,
        anchor: startOf(pages[folioPageIndex]) ?? activeBook.anchor,
        lastOpenedAt: Date.now(),
        lastMode: activeMode,
        lastFolioPage: folioPageIndex,
        lastPdfPage: pdfPageNumber,
        lastStripIndex: stripIndex,
        stripPoint,
        stripZoom,
        progressPercent,
      };
      void updateBookRecord(record);
      const state = useReaderStore.getState();
      state.setBooks([record, ...state.books.filter((b) => b.id !== record.id)]);
    };
    persistTimerRef.current = window.setTimeout(save, 450);
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      window.clearTimeout(persistTimerRef.current!);
      if (!useReaderStore.getState().activeBook) save();
    };
  }, [
    activeBook,
    activeMode,
    folioPageIndex,
    pdfPageNumber,
    stripIndex,
    stripPoint,
    stripZoom,
    progressPercent,
    pages,
  ]);

  const handleTurnPage = useCallback(
    (delta: number) => {
      if (soundEnabled) paperSound.playPageTurn();
      if (activeMode === 'folio') {
        setFolioPage(spreadStart(folioPageIndex + delta, folioTotalPages, double));
      } else {
        setPdfPage(pdfPageNumber + delta);
        setStripPosition(0, 1);
      }
      if (activeBook) {
        activeBook.pagesReadToday = (activeBook.pagesReadToday || 0) + 1;
      }
    },
    [
      soundEnabled,
      folioTotalPages,
      double,
      activeMode,
      folioPageIndex,
      setFolioPage,
      pdfPageNumber,
      setPdfPage,
      setStripPosition,
      activeBook,
    ],
  );

  const currentPosIndex =
    activeMode === 'folio' ? folioPageIndex : activeMode === 'strip' ? stripIndex : pdfPageNumber;

  const match = (b: BookmarkItem, kind: BookmarkItem['kind']) =>
    b.kind === kind &&
    b.mode === activeMode &&
    (activeMode !== 'strip' || !b.pdfPage || b.pdfPage === pdfPageNumber) &&
    (activeMode === 'folio' && b.anchor
      ? locate(pages, b.anchor) === folioPageIndex + (kind === 'dog-ear' ? right : 0)
      : activeMode === 'strip' && b.stripPoint && stripBounds
        ? b.stripPoint.x >= stripBounds.x &&
          b.stripPoint.y >= stripBounds.y &&
          b.stripPoint.x <= stripBounds.x + stripBounds.width &&
          b.stripPoint.y <= stripBounds.y + stripBounds.height
        : b.positionIndex === currentPosIndex);
  const activeRibbonBookmark = useMemo(
    () => bookmarks.find((b) => match(b, 'ribbon')),
    [stripBounds, bookmarks, activeMode, currentPosIndex, pages, right, pdfPageNumber],
  );

  const activeDogEar = useMemo(
    () => bookmarks.find((b) => match(b, 'dog-ear')),
    [stripBounds, bookmarks, activeMode, currentPosIndex, pages, right, pdfPageNumber],
  );

  const toggleBookmarkKind = useCallback(
    async (kind: 'ribbon' | 'dog-ear') => {
      if (!activeBook) return;
      const existing = bookmarks.find((b) => match(b, kind));
      if (existing) {
        await deleteBookmark(existing.id);
        setBookmarks(bookmarks.filter((b) => b.id !== existing.id));
        return;
      }

      const position =
        activeMode === 'folio' && kind === 'dog-ear' ? currentPosIndex + right : currentPosIndex;
      const label =
        activeMode === 'strip'
          ? 'PDF Page ' + pdfPageNumber + ' / Strip ' + (stripIndex + 1)
          : activeMode === 'folio'
            ? `Page ${position + 1}`
            : `PDF Page ${pdfPageNumber}`;
      const next: BookmarkItem = {
        id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        bookId: activeBook.id,
        label,
        kind,
        mode: activeMode,
        positionIndex: position,
        stripPoint: activeMode === 'strip' ? stripPoint : undefined,
        pdfPage: pdfPageNumber,
        anchor: activeMode === 'folio' ? startOf(pages[position]) : undefined,
        progressPercent,
        createdAt: Date.now(),
      };
      await saveBookmark(next);
      setBookmarks([next, ...bookmarks]);
    },
    [
      activeBook,
      bookmarks,
      pages,
      right,
      activeMode,
      currentPosIndex,
      stripPoint,
      stripBounds,
      folioPageIndex,
      pdfPageNumber,
      progressPercent,
      setBookmarks,
    ],
  );

  const selection = useRef<Pick<HighlightNote, 'start' | 'end'>>({});
  useEffect(() => {
    const capture = () => {
      const sel = window.getSelection();
      if (!sel?.rangeCount || sel.isCollapsed) return;
      const range = sel.getRangeAt(0);
      function point(node: Node, offset: number) {
        const el = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(
          '[data-block]',
        );
        if (!el) return;
        const prefix = document.createRange();
        prefix.selectNodeContents(el);
        prefix.setEnd(node, offset);
        return { id: el.dataset.block!, offset: Number(el.dataset.offset) + prefix.toString().length };
      }
      const start = point(range.startContainer, range.startOffset),
        end = point(range.endContainer, range.endOffset);
      if (start && end) selection.current = { start, end };
    };
    document.addEventListener('selectionchange', capture);
    return () => document.removeEventListener('selectionchange', capture);
  }, []);
  const handleAddHighlight = useCallback(
    async (quote: string, color: HighlightColor, note?: string) => {
      if (!activeBook) return;
      const item: HighlightNote = {
        ...selection.current,
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        bookId: activeBook.id,
        quote,
        note,
        color,
        pageLabel: activeMode === 'folio' ? `Page ${folioPageIndex + 1}` : `PDF Page ${pdfPageNumber}`,
        createdAt: Date.now(),
      };
      await saveHighlight(item);
      setHighlights([item, ...highlights]);
    },
    [activeBook, activeMode, folioPageIndex, pdfPageNumber, highlights, setHighlights],
  );

  const handleJumpToToc = (entry: TocEntry) => {
    if (activeMode !== 'folio' && entry.pageIndex !== undefined) {
      setPdfPage(entry.pageIndex + 1);
      setStripPosition(0, 1);
      return;
    }

    const block =
      entry.blockIndex !== undefined
        ? activeMeta?.blocks[entry.blockIndex]
        : activeMeta?.blocks.find(
            (b) =>
              b.sourcePage !== undefined &&
              b.sourcePage <= (entry.pageIndex ?? 0) + 1 &&
              (b.sourceEndsAt ?? b.sourcePage) >= (entry.pageIndex ?? 0) + 1,
          );
    if (block)
      setFolioPage(spreadStart(locate(pages, { id: block.id, offset: 0 }), pages.length, double));
  };

  // Keyboard shortcuts for desktop comfort
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.isComposing ||
        target?.isContentEditable ||
        target?.tagName === 'SELECT' ||
        (target?.tagName === 'BUTTON' && e.key === ' ')
      )
        return;
      if (activeMode === 'strip' && ['ArrowRight', 'ArrowLeft', ' '].includes(e.key)) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('folio-strip', { detail: e.key === 'ArrowLeft' ? -1 : 1 }));
        return;
      }
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        const isDesktop = spread(window.innerWidth, window.innerHeight) && activeMode === 'folio';
        handleTurnPage(isDesktop ? 2 : 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const isDesktop = spread(window.innerWidth, window.innerHeight) && activeMode === 'folio';
        handleTurnPage(isDesktop ? -2 : -1);
      } else if (e.key.toLowerCase() === 'f') {
        updateInkRuler({ enabled: !inkRuler.enabled });
      } else if (e.key.toLowerCase() === 'b') {
        void toggleBookmarkKind('ribbon');
      } else if (e.key.toLowerCase() === 't') {
        toggleUiSkin();
      } else if (e.key === 'Escape') {
        setActivePanel('none');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeMode,
    handleTurnPage,
    inkRuler.enabled,
    updateInkRuler,
    toggleBookmarkKind,
    toggleUiSkin,
    setActivePanel,
  ]);

  if (!activeBook || !activeMeta) return null;

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden select-text"
      onClick={() => {
        if (activePanel !== 'none') setActivePanel('none');
      }}
    >
      {/* Physical Left/Right Page Thickness Stack */}
      <ForeEdgeStack progressRatio={progressRatio} />

      {activeMeta.pending && (
        <div role="status" className="absolute bottom-1 left-3 z-50 text-xs">
          Preparing remaining pages...
        </div>
      )}
      {/* Main Reading Viewport */}
      <main className="relative z-10 flex flex-1 items-center justify-center overflow-hidden pt-11 pb-11 sm:pt-14 sm:pb-14">
        {activeMode === 'folio' && (
          <FolioPageView
            onTurnPage={handleTurnPage}
            onAddHighlight={(q, c, n) => void handleAddHighlight(q, c, n)}
            onToggleDogEar={() => void toggleBookmarkKind('dog-ear')}
            isDogEared={Boolean(activeDogEar)}
          />
        )}
        {activeMode === 'strip' && <SmartStripView />}
        {activeMode === 'original' && <OriginalPageView onTurnPage={handleTurnPage} />}
      </main>

      {/* Anti-Line-Skip Ink Ruler & Thumb Rail */}
      <InkRulerOverlay />

      {/* Dual-Skin Floating HUD */}
      <FloatingHud
        onBackToLibrary={closeActiveDocument}
        onToggleBookmark={() => void toggleBookmarkKind('ribbon')}
        hasActiveBookmark={Boolean(activeRibbonBookmark)}
      />

      {/* Contextual Drawers */}
      {activePanel === 'filters' && (
        <PaperFilterStudio isPdf={activeBook.format === 'pdf'} onClose={() => setActivePanel('none')} />
      )}
      {activePanel === 'typography' && <TypographySheet onClose={() => setActivePanel('none')} />}
      {(activePanel === 'toc' || activePanel === 'notes') && (
        <TocNotesDrawer
          onJumpToToc={handleJumpToToc}
          onJumpToBookmark={(bm) => {
            const { mode, positionIndex: index } = bm;
            const target = locate(pages, bm.anchor);
            setActiveMode(mode);
            if (mode === 'folio') {
              if (!pages.length && bm.anchor)
                useReaderStore.setState({ activeBook: { ...activeBook, anchor: bm.anchor } });
              setFolioPage(
                spreadStart(target < 0 ? index : target, pages.length || index + 1, double),
                pages.length || index + 1,
              );
            } else if (mode === 'strip') {
              if (bm.pdfPage) setPdfPage(bm.pdfPage);
              setStripPosition(index, index + 1);
              useReaderStore.setState({
                stripEnd: false,
                stripPoint: bm.stripPoint,
                stripBounds: undefined,
                stripZoom: 1,
              });
            } else setPdfPage(index);
          }}
          onDeleteBookmark={(id) => {
            void deleteBookmark(id);
            setBookmarks(bookmarks.filter((b) => b.id !== id));
          }}
          onDeleteHighlight={(id) => {
            void deleteHighlight(id);
            setHighlights(highlights.filter((h) => h.id !== id));
          }}
          onClose={() => setActivePanel('none')}
        />
      )}
    </div>
  );
};
