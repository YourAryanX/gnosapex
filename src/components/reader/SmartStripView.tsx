import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { sliceCanvasIntoStrips, type StripRegion } from '../../core/vision/stripSlicer';
import { usePdfDocument, useProcessedPdfPage } from '../../hooks/usePdfPageCanvas';
import { useReaderStore } from '../../store/useReaderStore';
import { useThemeStore } from '../../store/useThemeStore';

interface SmartStripViewProps {
  onTurnPage: (delta: number) => void;
}

/**
 * Smart Strip Slice Reader:
 * Optimized for scanned books, math equations, tables, and diagrams on small screens.
 * - Uses XY-Cut horizontal bands so centered formulas & diagrams are never split across columns.
 * - Preserves atomic tall diagram/equation blocks without slicing through fractions or boxes.
 * - Provides scroll-safe viewing and a 1-tap Fit/Fill toggle so nothing is ever clipped.
 */
export const SmartStripView: React.FC<SmartStripViewProps> = ({ onTurnPage }) => {
  const {
    activeBook,
    activeFileBuffer,
    pdfPageNumber,
    pdfTotalPages,
    setPdfPage,
    stripIndex,
    setStripPosition,
    turnDirection,
    toggleHud,
  } = useReaderStore();
  const { scanFilters } = useThemeStore();

  const [fitWholeHeight, setFitWholeHeight] = useState(false);
  const jumpToLastOnLoadRef = useRef(false);

  const pdfDoc = usePdfDocument(activeFileBuffer);
  const { result, isRendering } = useProcessedPdfPage(
    pdfDoc,
    activeBook?.id,
    pdfPageNumber,
    2.1,
    scanFilters,
    activeBook?.isScannedPdf,
  );

  const strips: StripRegion[] = useMemo(() => {
    if (!result || isRendering) return [];
    const ctx = result.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return [];
    const imgData = ctx.getImageData(0, 0, result.canvas.width, result.canvas.height);

    // Dynamic target strip height matched to page resolution so equations & diagrams breathe
    const targetH = Math.max(460, Math.min(760, Math.round(result.canvas.width * 0.56)));
    return sliceCanvasIntoStrips(imgData.data, result.canvas.width, result.canvas.height, targetH);
  }, [result, isRendering]);

  useEffect(() => {
    if (strips.length > 0 && !isRendering) {
      if (jumpToLastOnLoadRef.current) {
        jumpToLastOnLoadRef.current = false;
        setStripPosition(strips.length - 1, strips.length);
      } else {
        setStripPosition(Math.min(stripIndex, strips.length - 1), strips.length);
      }
    }
  }, [strips]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeStrip = strips[stripIndex] ?? strips[0];
  const stripCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  // Paint current strip onto visible canvas and reset scroll to top cleanly
  useEffect(() => {
    const dest = stripCanvasRef.current;
    if (!dest || !result || !activeStrip) return;
    dest.width = activeStrip.width;
    dest.height = activeStrip.height;
    const ctx = dest.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, dest.width, dest.height);
    ctx.drawImage(
      result.canvas,
      activeStrip.x,
      activeStrip.y,
      activeStrip.width,
      activeStrip.height,
      0,
      0,
      activeStrip.width,
      activeStrip.height,
    );
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTop = 0;
    }
  }, [result, activeStrip]);

  const stepStrip = (delta: number) => {
    if (strips.length === 0) {
      if (!isRendering && result) onTurnPage(delta);
      return;
    }
    const next = stripIndex + delta;
    if (next >= strips.length) {
      if (pdfPageNumber < pdfTotalPages) {
        jumpToLastOnLoadRef.current = false;
        setPdfPage(pdfPageNumber + 1);
        setStripPosition(0, 1);
      }
    } else if (next < 0) {
      if (pdfPageNumber > 1) {
        jumpToLastOnLoadRef.current = true;
        setPdfPage(pdfPageNumber - 1);
      }
    } else {
      setStripPosition(next, strips.length);
    }
  };

  useEffect(() => {
    const step = (e: Event) => stepStrip((e as CustomEvent<number>).detail);
    window.addEventListener('folio-strip', step);
    return () => window.removeEventListener('folio-strip', step);
  });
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
    if (dt < 500 && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      stepStrip(dx < 0 ? 1 : -1);
    }
  };

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX < 0.22) {
      stepStrip(-1);
    } else if (relX > 0.78) {
      stepStrip(1);
    } else {
      toggleHud();
    }
  };

  const animClass = turnDirection === 'next' ? 'animate-page-next' : 'animate-page-prev';

  return (
    <div
      className="relative flex h-full w-full flex-col items-center justify-center px-2 py-2 sm:px-6"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onClick={handleSurfaceClick}
    >
      <div
        key={`${pdfPageNumber}-${stripIndex}`}
        className={`folio-sheet relative flex w-full max-w-[780px] flex-col justify-between overflow-hidden rounded-3xl p-3.5 sm:p-6 ${animClass}`}
        style={{
          height: 'calc(100vh - 106px)',
          filter: `brightness(${scanFilters.pageBrightness}) contrast(${scanFilters.pageContrast})`,
        }}
      >
        {/* Minimal Strip Counter & Diagram Fit Toggle */}
        <div className="mb-2 flex items-center justify-between text-[11px] opacity-60">
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1 font-medium">
              <Sparkles className="h-3 w-3" style={{ color: 'var(--paper-accent)' }} />
              {stripIndex + 1}/{Math.max(1, strips.length)}
            </span>
            {activeStrip?.isFigureOrMath && (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                style={{
                  backgroundColor: 'var(--paper-accent-soft)',
                  color: 'var(--paper-accent)',
                }}
              >
                Diagram / Math
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setFitWholeHeight((v) => !v);
              }}
              title={fitWholeHeight ? 'Fill width for larger text' : 'Fit entire diagram inside frame'}
              className="apple-press flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium hover:bg-black/5"
            >
              {fitWholeHeight ? (
                <>
                  <Maximize2 className="h-3 w-3" /> Fill Width
                </>
              ) : (
                <>
                  <Minimize2 className="h-3 w-3" /> Fit Diagram
                </>
              )}
            </button>
            <span className="tabular-nums">
              {pdfPageNumber} / {pdfTotalPages}
            </span>
          </div>
        </div>

        {/* Sliced Paper Strip Canvas (scroll-safe when a tall diagram/proof exceeds frame) */}
        <div
          ref={scrollAreaRef}
          className="relative flex flex-1 items-start justify-center overflow-y-auto overflow-x-hidden pr-0.5"
        >
          {isRendering && !result ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 opacity-60">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-xs">Preparing smart strips…</span>
            </div>
          ) : (
            <div className="my-auto flex w-full justify-center">
              <canvas
                ref={stripCanvasRef}
                className={`pdf-multiply-canvas rounded ${
                  fitWholeHeight
                    ? 'max-h-[calc(100vh-190px)] w-auto max-w-full object-contain'
                    : 'h-auto w-full object-contain'
                }`}
              />
            </div>
          )}
        </div>

        {/* Visual progress dots across strips in current page */}
        <div className="mt-2.5 flex items-center justify-center gap-1.5">
          {strips.slice(0, 14).map((s, idx) => (
            <span
              key={s.id}
              className="h-1.5 rounded-full transition-all"
              style={{
                width: idx === stripIndex ? '18px' : '6px',
                backgroundColor: idx === stripIndex ? 'var(--paper-accent)' : 'var(--paper-border)',
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
