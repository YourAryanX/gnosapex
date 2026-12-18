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

  const progressRatio = useMemo(() => {
    if (activeMode === 'folio') {
      return folioTotalPages <= 1 ? 1 : folioPageIndex / (folioTotalPages - 1);
    }
    return pdfTotalPages <= 1 ? 1 : (pdfPageNumber - 1) / (pdfTotalPages - 1);
  }, [activeMode, folioPageIndex, folioTotalPages, pdfPageNumber, pdfTotalPages]);

  const progressPercent = Math.round(progressRatio * 100);

  // Persist reading coordinates cleanly to IndexedDB (debounced)
  useEffect(() => {
    if (!activeBook) return;
    if (persistTimerRef.current) window.clearTimeout(persistTimerRef.current);

    persistTimerRef.current = window.setTimeout(() => {
      void updateBookRecord({
        ...activeBook,
        lastOpenedAt: Date.now(),
        lastMode: activeMode,
        lastFolioPage: folioPageIndex,
        lastPdfPage: pdfPageNumber,
        lastStripIndex: stripIndex,
        progressPercent,
      });
    }, 450);

    return () => {
      if (persistTimerRef.current) window.clearTimeout(persistTimerRef.current);
    };
  }, [activeBook, activeMode, folioPageIndex, pdfPageNumber, stripIndex, progressPercent]);

  const handleTurnPage = useCallback(
    (delta: number) => {
      if (soundEnabled) paperSound.playPageTurn();
      if (activeMode === 'folio') {
        setFolioPage(folioPageIndex + delta);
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
      activeMode,
      folioPageIndex,
      setFolioPage,
      pdfPageNumber,
      setPdfPage,
      setStripPosition,
      activeBook,
    ]
  );

  const currentPosIndex =
    activeMode === 'folio'
      ? folioPageIndex
      : activeMode === 'strip'
        ? stripIndex
        : pdfPageNumber;

  const activeRibbonBookmark = useMemo(
    () =>
      bookmarks.find(
        (b) => b.kind === 'ribbon' && b.mode === activeMode && b.positionIndex === currentPosIndex
      ),
    [bookmarks, activeMode, currentPosIndex]
  );

  const activeDogEar = useMemo(
    () =>
      bookmarks.find(
        (b) => b.kind === 'dog-ear' && b.mode === activeMode && b.positionIndex === currentPosIndex
      ),
    [bookmarks, activeMode, currentPosIndex]
  );

  const toggleBookmarkKind = useCallback(
    async (kind: 'ribbon' | 'dog-ear') => {
      if (!activeBook) return;
      const existing = bookmarks.find(
        (b) => b.kind === kind && b.mode === activeMode && b.positionIndex === currentPosIndex
      );
      if (existing) {
        await deleteBookmark(existing.id);
        setBookmarks(bookmarks.filter((b) => b.id !== existing.id));
        return;
      }

      const label =
        activeMode === 'folio'
          ? `Page ${folioPageIndex + 1}`
          : `PDF Page ${pdfPageNumber}`;
      const next: BookmarkItem = {
        id: `bm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        bookId: activeBook.id,
        label,
        kind,
        mode: activeMode,
        positionIndex: currentPosIndex,
        progressPercent,
        createdAt: Date.now(),
      };
      await saveBookmark(next);
      setBookmarks([next, ...bookmarks]);
    },
    [
      activeBook,
      bookmarks,
      activeMode,
      currentPosIndex,
      folioPageIndex,
      pdfPageNumber,
      progressPercent,
      setBookmarks,
    ]
  );

  const handleAddHighlight = useCallback(
    async (quote: string, color: HighlightColor, note?: string) => {
      if (!activeBook) return;
      const item: HighlightNote = {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        bookId: activeBook.id,
        quote,
        note,
        color,
        pageLabel:
          activeMode === 'folio'
            ? `Page ${folioPageIndex + 1}`
            : `PDF Page ${pdfPageNumber}`,
        createdAt: Date.now(),
      };
      await saveHighlight(item);
      setHighlights([item, ...highlights]);
    },
    [activeBook, activeMode, folioPageIndex, pdfPageNumber, highlights, setHighlights]
  );

  const handleJumpToToc = (entry: TocEntry) => {
    if (activeMode !== 'folio' && entry.pageIndex !== undefined) {
      setPdfPage(entry.pageIndex + 1);
      setStripPosition(0, 1);
      return;
    }
    if (activeMeta && entry.blockIndex !== undefined && activeMeta.blocks.length > 0) {
      const ratio = entry.blockIndex / Math.max(1, activeMeta.blocks.length);
      setFolioPage(Math.round(ratio * Math.max(0, folioTotalPages - 1)));
    } else if (entry.pageIndex !== undefined && pdfTotalPages > 0) {
      const ratio = entry.pageIndex / Math.max(1, pdfTotalPages);
      setFolioPage(Math.round(ratio * Math.max(0, folioTotalPages - 1)));
    }
  };

  // Keyboard shortcuts for desktop comfort
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        const isDesktop = window.innerWidth >= 1024 && activeMode === 'folio';
        handleTurnPage(isDesktop ? 2 : 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const isDesktop = window.innerWidth >= 1024 && activeMode === 'folio';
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
        {activeMode === 'strip' && <SmartStripView onTurnPage={handleTurnPage} />}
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
        <PaperFilterStudio
          isPdf={activeBook.format === 'pdf'}
          onClose={() => setActivePanel('none')}
        />
      )}
      {activePanel === 'typography' && (
        <TypographySheet onClose={() => setActivePanel('none')} />
      )}
      {(activePanel === 'toc' || activePanel === 'notes') && (
        <TocNotesDrawer
          onJumpToToc={handleJumpToToc}
          onJumpToBookmark={(mode, index) => {
            setActiveMode(mode);
            if (mode === 'folio') setFolioPage(index);
            else if (mode === 'strip') setStripPosition(index);
            else setPdfPage(index);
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
