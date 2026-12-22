import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isDesktopSpreadView, isMobileLandscape } from '../../core/layout/viewport';
import {
  blockStyle,
  gap,
  locate,
  startOf,
  spreadStart,
  paginateBlocksForViewport,
  splitFixationWord,
  type FolioPage,
} from '../../core/pagination/folioPaginator';
import { usePdfDocument } from '../../hooks/usePdfPageCanvas';
import { FONT_FAMILY_CSS, useThemeStore } from '../../store/useThemeStore';
import { useReaderStore } from '../../store/useReaderStore';
import type { HighlightColor, ReflowBlock } from '../../types/reader';
import { HIGHLIGHT_SWATCHES, SelectionActionBar } from './SelectionActionBar';

interface FolioPageViewProps {
  onTurnPage: (delta: number) => void;
  onAddHighlight: (quote: string, color: HighlightColor, note?: string) => void;
  onToggleDogEar: () => void;
  isDogEared: boolean;
}

function useViewportBox() {
  const [box, setBox] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 390,
    height: typeof window !== 'undefined' ? window.innerHeight : 844,
  });

  useEffect(() => {
    let raf = 0;
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const width = Math.floor(window.innerWidth);
        const height = Math.floor(window.innerHeight);
        setBox((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
      });
    };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return box;
}

export const FolioPageView: React.FC<FolioPageViewProps> = ({
  onTurnPage,
  onAddHighlight,
  onToggleDogEar,
  isDogEared,
}) => {
  const { activeMeta, folioPageIndex, turnDirection, toggleHud, highlights } =
    useReaderStore();
  const { typography, scanFilters } = useThemeStore();
  const viewport = useViewportBox();

  const landscapeMobile = isMobileLandscape(viewport.width, viewport.height);
  const isDesktopSpread = isDesktopSpreadView(viewport.width, viewport.height);
  const isTablet = viewport.width >= 640 && !isDesktopSpread && !landscapeMobile;

  // Compute exact available inner reading width & padding; height fills <main> dynamically
  const pageDims = useMemo(() => {
    if (isDesktopSpread) {
      return {
        sheetW: 1100,
        padX: 36,
        padTop: 28,
      };
    }
    if (landscapeMobile) {
      return {
        sheetW: Math.min(840, viewport.width - 20),
        padX: 28,
        padTop: 12,
      };
    }
    if (isTablet) {
      return {
        sheetW: Math.min(680, viewport.width - 48),
        padX: 32,
        padTop: 24,
      };
    }
    // Mobile portrait (tiny 320px through large 440px phones)
    return {
      sheetW: Math.max(280, viewport.width - 16),
      padX: viewport.width < 360 ? 16 : 20,
      padTop: 18,
    };
  }, [isDesktopSpread, landscapeMobile, isTablet, viewport.width]);

  const bodyRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const boxInitRef = useRef(false);
  const [fontVersion, refresh] = useState(0);
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    let timer = 0;
    const commit = (width: number, height: number) => {
      setBox((prev) =>
        Math.abs(prev.width - width) < 2 && Math.abs(prev.height - height) < 2
          ? prev
          : { width, height },
      );
    };
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height - 2);
      if (width <= 0 || height <= 0) return;
      if (!boxInitRef.current) {
        boxInitRef.current = true;
        commit(width, height);
        return;
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => commit(width, height), 140);
    });
    observer.observe(el);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [folioPageIndex, isDesktopSpread]);
  useEffect(() => {
    let live = true;
    let timer = 0;
    const scheduleRefresh = () => {
      if (!live) return;
      window.clearTimeout(timer);
      // Coalesce multiple font-face loadingdone events into a single re-pagination pass
      timer = window.setTimeout(() => {
        if (live) refresh((v) => v + 1);
      }, 150);
    };
    document.fonts.addEventListener('loadingdone', scheduleRefresh);
    void document.fonts.ready.then(scheduleRefresh);
    return () => {
      live = false;
      window.clearTimeout(timer);
      document.fonts.removeEventListener('loadingdone', scheduleRefresh);
    };
  }, [typography.fontFamily]);
  const buffer = useReaderStore((s) => s.activeFileBuffer);
  const pdf = usePdfDocument(
    activeMeta?.format === 'pdf' && activeMeta.blocks.some((b) => b.type === 'image') ? buffer : null,
  );
  const pages: FolioPage[] = useMemo(() => {
    if (!activeMeta || box.width <= 0 || box.height <= 0) return [{ index: 0, blocks: [] }];
    return paginateBlocksForViewport(activeMeta.blocks, box.width, box.height, typography);
  }, [activeMeta, box.width, box.height, typography, fontVersion]);
  const hasPaginatedRef = useRef(false);
  const prevPageRef = useRef(folioPageIndex);
  const suppressAnimRef = useRef(false);
  const shouldAnimateTurn =
    hasPaginatedRef.current && prevPageRef.current !== folioPageIndex && !suppressAnimRef.current;
  useEffect(() => {
    if (box.width > 0 && activeMeta) {
      hasPaginatedRef.current = true;
    }
    prevPageRef.current = folioPageIndex;
    suppressAnimRef.current = false;
  }, [box.width, activeMeta, folioPageIndex]);
  useLayoutEffect(() => {
    if (!box.width || !activeMeta) return;
    const state = useReaderStore.getState();
    const target = locate(pages, startOf(state.pages[state.folioPageIndex]) ?? state.activeBook?.anchor);
    const nextIndex = spreadStart(
      target < 0 ? state.folioPageIndex : target,
      pages.length,
      isDesktopSpread,
    );
    if (nextIndex !== state.folioPageIndex || pages.length !== state.folioTotalPages) {
      // Suppress page-turn animation when page index adjusts due to resize or HUD expand
      suppressAnimRef.current = true;
      useReaderStore.setState({
        pages,
        folioPageIndex: nextIndex,
        folioTotalPages: pages.length,
      });
    } else {
      useReaderStore.setState({ pages });
    }
  }, [pages, isDesktopSpread, activeMeta, box.width]);
  const isBrowserZoomed = () =>
    typeof window !== 'undefined' && (window.visualViewport?.scale ?? 1) > 1.04;

  // Selection popover for Dictionary Meaning, Translation, Ink Highlighter & Marginalia
  const [selectionText, setSelectionText] = useState('');
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    axis: 'none' | 'h' | 'v';
  } | null>(null);
  const multiTouchUntilRef = useRef(0);
  const suppressClickUntilRef = useRef(0);

  const captureActiveSelection = () => {
    const selObj = window.getSelection();
    const sel = selObj?.toString().trim() || '';
    if (
      sel.length >= 2 &&
      sel.length < 600 &&
      selObj?.anchorNode &&
      containerRef.current?.contains(selObj.anchorNode)
    ) {
      setSelectionText(sel);
    }
  };

  // Supports mobile long-press text selection as well as desktop mouse drag / double-click
  useEffect(() => {
    let timer: number | null = null;
    const onSelectionChange = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const selObj = window.getSelection();
        const sel = selObj?.toString().trim() || '';
        if (
          sel.length >= 2 &&
          sel.length < 600 &&
          selObj?.anchorNode &&
          containerRef.current?.contains(selObj.anchorNode)
        ) {
          setSelectionText(sel);
        }
      }, 180);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const handleMouseUp = () => {
    captureActiveSelection();
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    // Multi-touch pinch zoom: abort any page swipe and apply short cooldown
    if (e.touches.length !== 1 || isBrowserZoomed()) {
      multiTouchUntilRef.current = Date.now() + 420;
      touchStartRef.current = null;
      if (isDragging) {
        setIsDragging(false);
        setDragX(0);
      }
      return;
    }
    if (Date.now() < multiTouchUntilRef.current) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
      axis: 'none',
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    if (!start) return;
    if (e.touches.length !== 1 || isBrowserZoomed()) {
      multiTouchUntilRef.current = Date.now() + 420;
      touchStartRef.current = null;
      setIsDragging(false);
      setDragX(0);
      return;
    }
    const dx = e.touches[0].clientX - start.x;
    const dy = e.touches[0].clientY - start.y;
    if (start.axis === 'none') {
      if (Math.hypot(dx, dy) < 8) return;
      start.axis = Math.abs(dx) > Math.abs(dy) * 1.25 ? 'h' : 'v';
      if (start.axis === 'h') {
        setIsDragging(true);
        suppressClickUntilRef.current = Date.now() + 420;
      }
    }
    if (start.axis !== 'h') return;

    const step = isDesktopSpread ? 2 : 1;
    const atStart = folioPageIndex <= 0 && dx > 0;
    const atEnd = folioPageIndex + step >= pages.length && dx < 0;
    // Physical rubber-band resistance at book boundaries
    setDragX(atStart || atEnd ? dx * 0.24 : dx * 0.85);
  };

  const handleTouchCancel = () => {
    touchStartRef.current = null;
    setIsDragging(false);
    setDragX(0);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (isDragging) setIsDragging(false);
    if (!start || e.changedTouches.length !== 1 || isBrowserZoomed()) {
      setDragX(0);
      return;
    }
    if (Date.now() < multiTouchUntilRef.current) {
      setDragX(0);
      return;
    }

    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    const dt = Math.max(1, Date.now() - start.time);
    const velocity = Math.abs(dx) / dt;

    if (Math.hypot(dx, dy) > 10) {
      suppressClickUntilRef.current = Date.now() + 420;
    }

    const threshold = Math.min(88, (containerRef.current?.clientWidth || 360) * 0.22);
    const shouldTurn =
      (start.axis === 'h' || (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.35)) &&
      (Math.abs(dx) >= threshold || (velocity > 0.45 && Math.abs(dx) > 28));

    setDragX(0);
    if (shouldTurn) {
      const step = isDesktopSpread ? 2 : 1;
      const dir = dx < 0 ? 1 : -1;
      const targetIdx = folioPageIndex + dir * step;
      if (targetIdx >= 0 && targetIdx < pages.length) {
        onTurnPage(dir * step);
      }
    }
  };

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() < suppressClickUntilRef.current || Date.now() < multiTouchUntilRef.current) return;
    if (isBrowserZoomed()) return;
    const sel = window.getSelection()?.toString().trim();
    if (sel && sel.length > 2) return;
    if (selectionText) {
      setSelectionText('');
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const step = isDesktopSpread ? 2 : 1;

    if (relX < 0.22) {
      onTurnPage(-step);
    } else if (relX > 0.78) {
      onTurnPage(step);
    } else {
      toggleHud();
    }
  };

  const currentLeftPage = pages[folioPageIndex] ?? pages[0];
  const currentRightPage = isDesktopSpread ? pages[folioPageIndex + 1] : undefined;

  const animClass = shouldAnimateTurn
    ? turnDirection === 'next'
      ? 'animate-page-next'
      : 'animate-page-prev'
    : '';
  const hasFilter = scanFilters.pageBrightness !== 1 || scanFilters.pageContrast !== 1;

  const renderBlock = (block: ReflowBlock, idx: number) => {
    if (block.type === 'image') {
      return block.src ? (
        <img key={block.id} src={block.src} className="w-full h-full object-contain" alt={block.alt} />
      ) : (
        <SourcePage key={block.id} pdf={pdf} page={block.sourcePage!} />
      );
    }
    const renderTextContent = (text: string) => {
      // Highlight matching saved quotes cleanly
      const renderWords = (segment: string) => {
        if (!typography.fixationAnchor) return segment;
        return segment.split(/(\s+)/).map((token, tIdx) => {
          if (/^\s+$/.test(token)) return token;
          const { head, tail } = splitFixationWord(token);
          return (
            <React.Fragment key={tIdx}>
              <strong className="font-semibold">{head}</strong>
              <span className="opacity-90">{tail}</span>
            </React.Fragment>
          );
        });
      };

      const base = block.offset ?? 0;
      const at = activeMeta!.blocks.findIndex((b) => b.id === block.id);
      let cursor = 0;
      const pieces: React.ReactNode[] = [];
      const ranges = highlights
        .flatMap((h) => {
          if (h.start && h.end) {
            const a = activeMeta!.blocks.findIndex((b) => b.id === h.start!.id),
              z = activeMeta!.blocks.findIndex((b) => b.id === h.end!.id);
            if (a < 0 || at < a || at > z) return [];
            return [
              {
                h,
                start: a === at ? h.start.offset - base : 0,
                end: z === at ? h.end.offset - base : text.length,
              },
            ];
          }
          const start = text.indexOf(h.quote);
          return start < 0 ? [] : [{ h, start, end: start + h.quote.length }];
        })
        .sort((a, b) => a.start - b.start);
      for (const r of ranges) {
        const start = Math.max(cursor, r.start),
          end = Math.min(text.length, r.end);
        if (end <= start) continue;
        pieces.push(
          <React.Fragment key={r.h.id + 'before'}>
            {renderWords(text.slice(cursor, start))}
          </React.Fragment>,
          <mark
            key={r.h.id}
            className="text-inherit"
            style={{ backgroundColor: HIGHLIGHT_SWATCHES.find((s) => s.id === r.h.color)?.bg }}
          >
            {renderWords(text.slice(start, end))}
          </mark>,
        );
        cursor = end;
      }
      return (
        <>
          {pieces}
          {renderWords(text.slice(cursor))}
        </>
      );
    };
    const heading = /^h[123]$/.test(block.type);
    const Tag = block.type === 'h1' ? 'h1' : heading ? 'h2' : 'p';
    return (
      <Tag
        key={block.id}
        data-block={block.id}
        data-offset={block.offset ?? 0}
        dir="auto"
        style={{
          ...blockStyle(block, typography),
          marginTop: idx ? gap(block, typography) : 0,
          color: heading && block.type !== 'h1' ? 'var(--paper-accent)' : undefined,
          background: typography.alternateLineTint && idx % 2 ? 'rgba(128,110,88,.035)' : undefined,
          textAlign: block.type === 'hr' ? 'center' : blockStyle(block, typography).textAlign,
        }}
      >
        {block.type === 'hr' ? '\u2766' : heading ? block.text : renderTextContent(block.text ?? '')}
      </Tag>
    );
  };
  const renderPageCard = (page: FolioPage | undefined, side: 'single' | 'left' | 'right') => {
    if (!page) {
      return (
        <div className="folio-sheet relative flex-1 rounded-r-lg opacity-40">
          <div className="flex h-full items-center justify-center text-sm italic opacity-60">
            {activeMeta?.pending ? 'Preparing pages...' : 'End of volume'}
          </div>
        </div>
      );
    }

    const showDogEar = (side === 'single' || side === 'right') && isDogEared;

    return (
      <article
        className={`folio-sheet landscape-sheet relative flex h-full flex-col justify-between overflow-hidden ${
          side === 'single' ? 'w-full' : 'flex-1'
        }`}
        style={{
          borderColor: 'var(--paper-border)',
          fontFamily: FONT_FAMILY_CSS[typography.fontFamily],
          borderTopRightRadius: side === 'left' ? 0 : undefined,
          borderBottomRightRadius: side === 'left' ? 0 : undefined,
          borderTopLeftRadius: side === 'right' ? 0 : undefined,
          borderBottomLeftRadius: side === 'right' ? 0 : undefined,
          filter: hasFilter
            ? `brightness(${scanFilters.pageBrightness}) contrast(${scanFilters.pageContrast})`
            : undefined,
        }}
      >
        {/* Spine Shadow */}
        {scanFilters.spineShadow && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 z-10 w-7 ${
              side === 'left' ? 'right-0 rotate-180 book-spine-edge-left' : 'left-0 book-spine-edge-left'
            }`}
          />
        )}

        {/* Interactive Dog-Ear Corner */}
        {(side === 'single' || side === 'right') && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleDogEar();
            }}
            title={showDogEar ? 'Unfold dog-ear bookmark' : 'Fold corner to dog-ear this page'}
            aria-label="Toggle dog-ear corner bookmark"
            className="group absolute top-0 right-0 z-20 h-11 w-11 cursor-pointer focus:outline-none"
          >
            <span
              className="absolute top-0 right-0 block transition-all duration-200"
              style={{
                width: 0,
                height: 0,
                borderStyle: 'solid',
                borderWidth: showDogEar ? '0 34px 34px 0' : '0 14px 14px 0',
                borderColor: showDogEar
                  ? 'transparent var(--paper-bg) transparent transparent'
                  : 'transparent rgba(120,100,80,0.08) transparent transparent',
              }}
            />
            {showDogEar && (
              <span
                className="absolute top-0 right-0 block shadow-sm"
                style={{
                  width: 0,
                  height: 0,
                  borderStyle: 'solid',
                  borderWidth: '34px 0 0 34px',
                  borderColor: 'transparent transparent transparent var(--paper-surface-alt)',
                }}
              />
            )}
          </button>
        )}

        {/* Content body — no z-0 so pdf-multiply-canvas blends cleanly onto .folio-sheet */}
        <div
          ref={side === 'right' ? undefined : bodyRef}
          className="relative flex-1 min-h-0 overflow-auto"
          style={{
            fontSize: typography.fontSizePx,
            paddingLeft: pageDims.padX,
            paddingRight: `${pageDims.padX}px`,
            paddingTop: `${pageDims.padTop}px`,
            paddingBottom: '4px',
            maxWidth: 'calc(' + typography.maxMeasureCh + 'ch + ' + pageDims.padX * 2 + 'px)',
            marginInline: 'auto',
            width: '100%',
          }}
        >
          {page.blocks.map((b, i) => renderBlock(b, i))}
        </div>

        {/* Minimal Folio Page Number */}
        <footer
          className={`relative z-10 flex items-center justify-end px-5 text-[11px] tracking-wide opacity-45 ${
            landscapeMobile ? 'pb-1.5 text-[10px]' : 'pb-2.5'
          }`}
          style={{ fontFamily: 'var(--ui-font)' }}
        >
          <span className="tabular-nums">
            {page.index + 1} / {pages.length}
          </span>
        </footer>
      </article>
    );
  };

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full items-center justify-center"
      onMouseUp={handleMouseUp}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchCancel={handleTouchCancel}
      onTouchEnd={handleTouchEnd}
      onClick={handleSurfaceClick}
    >
      {/* Spread / Single Page Container */}
      <div
        key={`${folioPageIndex}-${isDesktopSpread ? '2p' : '1p'}`}
        className={`folio-sheet-wrap relative flex h-full w-full items-stretch justify-center ${
          isDragging ? '' : animClass
        }`}
        style={
          dragX !== 0 || isDragging
            ? {
                transform: `translate3d(${dragX}px, 0, 0)`,
                transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }
            : {
                transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }
        }
      >
        {isDesktopSpread ? (
          <div className="relative flex h-full w-full items-stretch rounded-xl shadow-2xl">
            {renderPageCard(currentLeftPage, 'left')}
            {/* Central Book Spine Gutter */}
            {scanFilters.spineShadow && (
              <div
                aria-hidden="true"
                className="book-spine-center pointer-events-none absolute inset-y-0 left-1/2 z-20 w-10 -translate-x-1/2"
              />
            )}
            {renderPageCard(currentRightPage, 'right')}
          </div>
        ) : (
          renderPageCard(currentLeftPage, 'single')
        )}
      </div>

      {/* Floating Dictionary, Translation, Ink Highlighter & Marginalia Bar */}
      {selectionText && (
        <SelectionActionBar
          selectionText={selectionText}
          onAddHighlight={onAddHighlight}
          onClose={() => {
            setSelectionText('');
            window.getSelection()?.removeAllRanges();
          }}
        />
      )}
    </div>
  );
};

function SourcePage({ pdf, page }: { pdf: ReturnType<typeof usePdfDocument>; page: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    if (!pdf) return;
    let live = true;
    setStatus('loading');
    const out = ref.current;
    if (out) {
      out.width = 0;
      out.height = 0;
    }
    void pdf
      .getPage(page)
      .then(async (p) => {
        if (!live) return;
        const size = p.getViewport({ scale: 1 });
        const maxDim = typeof window !== 'undefined' && window.innerWidth < 640 ? 1500 : 2100;
        const viewport = p.getViewport({
          scale: Math.min(2.5, maxDim / Math.max(size.width, size.height)),
        });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        try {
          await p.render({ canvasContext: canvas.getContext('2d')!, viewport }).promise;
          if (live && ref.current) {
            const dest = ref.current;
            dest.width = canvas.width;
            dest.height = canvas.height;
            dest.getContext('2d')!.drawImage(canvas, 0, 0);
            setStatus('ready');
          }
        } finally {
          // Immediately free mobile GPU backing store
          canvas.width = 0;
          canvas.height = 0;
        }
      })
      .catch(() => {
        if (live) setStatus('error');
      });
    return () => {
      live = false;
    };
  }, [pdf, page]);
  if (status === 'error') {
    return <p className="text-center text-sm opacity-70">Open original page {page} in Page mode.</p>;
  }
  return (
    <div className="relative flex h-full w-full items-center justify-center">
      {status === 'loading' && (
        <span className="pointer-events-none absolute text-xs opacity-50">Loading page {page}…</span>
      )}
      <canvas className="pdf-multiply-canvas h-full w-full object-contain" ref={ref} />
    </div>
  );
}
