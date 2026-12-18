import React, { useEffect, useMemo, useRef, useState } from 'react';
import { paginateBlocksForViewport, splitFixationWord, type FolioPage } from '../../core/pagination/folioPaginator';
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
    const onResize = () => setBox({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return box;
}

export const FolioPageView: React.FC<FolioPageViewProps> = ({
  onTurnPage,
  onAddHighlight,
  onToggleDogEar,
  isDogEared,
}) => {
  const { activeMeta, folioPageIndex, setFolioPage, turnDirection, toggleHud, highlights } =
    useReaderStore();
  const { typography, scanFilters } = useThemeStore();
  const viewport = useViewportBox();

  const isLandscapeMobile = viewport.height < 520 && viewport.width >= 500;
  const isDesktopSpread = viewport.width >= 1024 && !isLandscapeMobile;
  const isTablet = viewport.width >= 640 && !isDesktopSpread && !isLandscapeMobile;

  // Compute exact available inner reading box so pages NEVER overflow or collide with HUD
  const pageDims = useMemo(() => {
    if (isDesktopSpread) {
      const sheetW = Math.min(540, Math.floor((viewport.width - 140) / 2));
      const sheetH = Math.max(320, viewport.height - 136);
      return {
        sheetW,
        sheetH,
        width: sheetW - 72,
        height: sheetH - 64,
        padX: 36,
        padTop: 28,
      };
    }
    if (isLandscapeMobile) {
      const sheetW = Math.min(780, viewport.width - 36);
      const sheetH = Math.max(180, viewport.height - 108);
      return {
        sheetW,
        sheetH,
        width: sheetW - 56,
        height: sheetH - 44,
        padX: 28,
        padTop: 18,
      };
    }
    if (isTablet) {
      const sheetW = Math.min(640, viewport.width - 64);
      const sheetH = Math.max(320, viewport.height - 128);
      return {
        sheetW,
        sheetH,
        width: sheetW - 64,
        height: sheetH - 60,
        padX: 32,
        padTop: 26,
      };
    }
    // Mobile portrait
    const sheetW = Math.max(280, viewport.width - 20);
    const sheetH = Math.max(240, viewport.height - 124);
    return {
      sheetW,
      sheetH,
      width: sheetW - 40,
      height: sheetH - 54,
      padX: 20,
      padTop: 22,
    };
  }, [isDesktopSpread, isLandscapeMobile, isTablet, viewport.width, viewport.height]);

  const pages: FolioPage[] = useMemo(() => {
    if (!activeMeta) return [{ index: 0, blocks: [], firstBlockIndex: 0 }];
    return paginateBlocksForViewport(
      activeMeta.blocks,
      pageDims.width,
      pageDims.height,
      typography
    );
  }, [activeMeta, pageDims.width, pageDims.height, typography]);

  // Keep total page count synced
  useEffect(() => {
    setFolioPage(Math.min(folioPageIndex, Math.max(0, pages.length - 1)), pages.length);
  }, [pages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Selection popover for Dictionary Meaning, Translation, Ink Highlighter & Marginalia
  const [selectionText, setSelectionText] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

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
    if (e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      time: Date.now(),
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    const dt = Date.now() - touchStartRef.current.time;
    touchStartRef.current = null;

    if (dt < 500 && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      onTurnPage(dx < 0 ? 1 : -1);
    }
  };

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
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

  const animClass = turnDirection === 'next' ? 'animate-page-next' : 'animate-page-prev';

  const renderBlock = (block: ReflowBlock, idx: number) => {
    const stripeBg =
      typography.alternateLineTint && idx % 2 === 1
        ? 'rgba(128, 110, 88, 0.035)'
        : 'transparent';

    if (block.type === 'hr') {
      return (
        <div key={block.id} className="my-3 flex items-center justify-center gap-3 opacity-45">
          <span className="h-px w-10 bg-current" />
          <span className="text-xs tracking-widest">❦</span>
          <span className="h-px w-10 bg-current" />
        </div>
      );
    }

    if (block.type === 'image' && block.src) {
      return (
        <figure key={block.id} className="my-2 flex justify-center">
          <img
            src={block.src}
            alt={block.alt || 'Illustration'}
            className="max-h-56 rounded object-contain pdf-multiply-canvas"
          />
        </figure>
      );
    }

    const renderTextContent = (text: string) => {
      // Highlight matching saved quotes cleanly
      const matchingHighlight = highlights.find(
        (h) => h.quote.length > 4 && text.includes(h.quote)
      );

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

      if (matchingHighlight) {
        const start = text.indexOf(matchingHighlight.quote);
        const before = text.slice(0, start);
        const hit = text.slice(start, start + matchingHighlight.quote.length);
        const after = text.slice(start + matchingHighlight.quote.length);
        const swatch =
          HIGHLIGHT_SWATCHES.find((s) => s.id === matchingHighlight.color)?.bg ??
          HIGHLIGHT_SWATCHES[0].bg;
        return (
          <>
            {renderWords(before)}
            <mark className="rounded px-0.5 text-inherit" style={{ backgroundColor: swatch }}>
              {renderWords(hit)}
            </mark>
            {renderWords(after)}
          </>
        );
      }

      return renderWords(text);
    };

    if (block.type === 'h1') {
      return (
        <h1
          key={block.id}
          className="mb-3 pt-1 font-semibold tracking-tight"
          style={{
            fontSize: `${Math.round(typography.fontSizePx * 1.42)}px`,
            lineHeight: 1.24,
            color: 'var(--paper-ink)',
          }}
        >
          {block.text}
        </h1>
      );
    }

    if (block.type === 'h2' || block.type === 'h3') {
      return (
        <h2
          key={block.id}
          className="mb-2.5 pt-1 font-semibold"
          style={{
            fontSize: `${Math.round(typography.fontSizePx * 1.18)}px`,
            lineHeight: 1.3,
            color: 'var(--paper-accent)',
          }}
        >
          {block.text}
        </h2>
      );
    }

    if (block.type === 'blockquote') {
      return (
        <blockquote
          key={block.id}
          className="mb-3.5 border-l-2 pl-3.5 italic opacity-90"
          style={{
            borderColor: 'var(--paper-accent)',
            fontSize: `${typography.fontSizePx}px`,
            lineHeight: typography.lineHeight,
          }}
        >
          {block.text ? renderTextContent(block.text) : null}
        </blockquote>
      );
    }

    return (
      <p
        key={block.id}
        className="rounded-sm"
        style={{
          marginBottom: `${Math.round(typography.fontSizePx * 0.72)}px`,
          fontSize: `${typography.fontSizePx}px`,
          lineHeight: typography.lineHeight,
          backgroundColor: stripeBg,
          textAlign: 'left',
          hyphens: 'auto',
        }}
      >
        {block.text ? renderTextContent(block.text) : null}
      </p>
    );
  };

  const renderPageCard = (page: FolioPage | undefined, side: 'single' | 'left' | 'right') => {
    if (!page) {
      return (
        <div className="folio-sheet relative flex-1 rounded-r-lg p-8 opacity-40">
          <div className="flex h-full items-center justify-center text-sm italic opacity-60">
            End of volume
          </div>
        </div>
      );
    }

    const showDogEar = (side === 'single' || side === 'right') && isDogEared;

    return (
      <article
        className={`folio-sheet relative flex flex-col justify-between overflow-hidden ${
          side === 'single'
            ? 'w-full rounded-2xl sm:rounded-3xl'
            : side === 'left'
              ? 'flex-1 rounded-l-2xl border-r'
              : 'flex-1 rounded-r-2xl'
        }`}
        style={{
          maxWidth: side === 'single' ? `${pageDims.sheetW}px` : undefined,
          height: `${pageDims.sheetH}px`,
          borderColor: 'var(--paper-border)',
          fontFamily: FONT_FAMILY_CSS[typography.fontFamily],
          filter: `brightness(${scanFilters.pageBrightness}) contrast(${scanFilters.pageContrast})`,
        }}
      >
        {/* Spine Shadow */}
        {scanFilters.spineShadow && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 z-10 w-7 ${
              side === 'left'
                ? 'right-0 rotate-180 book-spine-edge-left'
                : 'left-0 book-spine-edge-left'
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

        {/* Content body */}
        <div
          className="relative z-0 flex-1 overflow-hidden"
          style={{
            paddingLeft: `${pageDims.padX}px`,
            paddingRight: `${pageDims.padX}px`,
            paddingTop: `${pageDims.padTop}px`,
            paddingBottom: '4px',
            maxWidth: isLandscapeMobile ? '100%' : `${typography.maxMeasureCh + 6}ch`,
            marginInline: 'auto',
            width: '100%',
          }}
        >
          {page.blocks.map((b, i) => renderBlock(b, i))}
        </div>

        {/* Minimal Folio Page Number */}
        <footer
          className="relative z-10 flex items-center justify-end px-5 pb-2.5 text-[11px] tracking-wide opacity-45"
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
      className="relative flex h-full w-full items-center justify-center px-2 py-2 sm:px-6"
      onMouseUp={handleMouseUp}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onClick={handleSurfaceClick}
    >
      {/* Spread / Single Page Container */}
      <div
        key={`${folioPageIndex}-${isDesktopSpread ? '2p' : '1p'}`}
        className={`relative flex w-full items-center justify-center ${animClass}`}
        style={{ maxWidth: isDesktopSpread ? '1100px' : `${pageDims.sheetW}px` }}
      >
        {isDesktopSpread ? (
          <div className="relative flex w-full items-stretch shadow-2xl rounded-xl">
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
