import React, { useEffect, useRef } from 'react';
import { Lock, LockOpen, Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import { usePdfDocument, useProcessedPdfPage } from '../../hooks/usePdfPageCanvas';
import { useReaderStore } from '../../store/useReaderStore';
import { useThemeStore } from '../../store/useThemeStore';

interface OriginalPageViewProps {
  onTurnPage: (delta: number) => void;
}

/**
 * High-DPI Original PDF Page View with Zoom-Lock & Double-Tap Column-Snap:
 * Preserves the exact zoom scale and horizontal pan coordinate across page turns
 * so readers never fall back into the mobile pinch-and-zoom loop.
 */
export const OriginalPageView: React.FC<OriginalPageViewProps> = ({ onTurnPage }) => {
  const {
    activeBook,
    activeFileBuffer,
    pdfPageNumber,
    zoomLock,
    updateZoomLock,
    toggleHud,
  } = useReaderStore();
  const { scanFilters } = useThemeStore();

  const pdfDoc = usePdfDocument(activeFileBuffer);
  const { result, isRendering } = useProcessedPdfPage(
    pdfDoc,
    activeBook?.id,
    pdfPageNumber,
    2.2,
    scanFilters,
    activeBook?.isScannedPdf
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollWrapRef = useRef<HTMLDivElement | null>(null);
  const touchMovedRef = useRef(false);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);

  // Paint processed canvas
  useEffect(() => {
    const dest = canvasRef.current;
    if (!dest || !result) return;
    dest.width = result.canvas.width;
    dest.height = result.canvas.height;
    const ctx = dest.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(result.canvas, 0, 0);

    // Restore Zoom-Lock horizontal & vertical coordinates across page turns
    const wrap = scrollWrapRef.current;
    if (wrap && zoomLock.locked) {
      requestAnimationFrame(() => {
        wrap.scrollLeft = zoomLock.offsetXRatio * Math.max(0, wrap.scrollWidth - wrap.clientWidth);
        wrap.scrollTop = zoomLock.offsetYRatio * Math.max(0, wrap.scrollHeight - wrap.clientHeight);
      });
    } else if (wrap) {
      wrap.scrollTop = 0;
    }
  }, [result, zoomLock.locked, zoomLock.offsetXRatio, zoomLock.offsetYRatio]);

  const handleScrollSync = () => {
    const wrap = scrollWrapRef.current;
    if (!wrap || !zoomLock.locked) return;
    const maxX = Math.max(1, wrap.scrollWidth - wrap.clientWidth);
    const maxY = Math.max(1, wrap.scrollHeight - wrap.clientHeight);
    updateZoomLock({
      offsetXRatio: wrap.scrollLeft / maxX,
      offsetYRatio: wrap.scrollTop / maxY,
    });
  };

  // Double-tap / double-click snaps cleanly to left or right half-column and locks zoom
  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const wrap = scrollWrapRef.current;
    if (!wrap) return;

    if (zoomLock.scale > 1.25) {
      updateZoomLock({ scale: 1, offsetXRatio: 0, offsetYRatio: 0, activeColumnIndex: null });
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    const colIdx = relX < 0.5 ? 0 : 1;
    updateZoomLock({
      locked: true,
      scale: 1.75,
      offsetXRatio: colIdx === 0 ? 0.04 : 0.96,
      offsetYRatio: 0,
      activeColumnIndex: colIdx,
    });
  };

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center">
      {/* Compact Floating Zoom-Lock Pill */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="themed-pill original-zoom-pill fixed top-[calc(50px+var(--safe-top))] right-[calc(10px+var(--safe-right))] z-30 flex items-center gap-1.5 px-2.5 py-1 text-xs sm:top-[calc(64px+var(--safe-top))] sm:right-[calc(16px+var(--safe-right))] sm:py-1.5"
      >
        <button
          type="button"
          onClick={() => updateZoomLock({ locked: !zoomLock.locked })}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 font-medium"
          style={{
            color: zoomLock.locked ? 'var(--paper-accent)' : 'inherit',
          }}
          title="Lock zoom & horizontal position across page turns"
        >
          {zoomLock.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{zoomLock.locked ? 'Zoom Locked' : 'Lock Zoom'}</span>
        </button>
        <span className="h-3.5 w-px opacity-20 bg-current" />
        <button
          type="button"
          onClick={() =>
            updateZoomLock({ scale: Math.max(0.8, Number((zoomLock.scale - 0.25).toFixed(2))) })
          }
          aria-label="Zoom out"
          className="rounded p-1 hover:bg-black/5"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-[3ch] text-center tabular-nums">
          {Math.round(zoomLock.scale * 100)}%
        </span>
        <button
          type="button"
          onClick={() =>
            updateZoomLock({ scale: Math.min(2.6, Number((zoomLock.scale + 0.25).toFixed(2))) })
          }
          aria-label="Zoom in"
          className="rounded p-1 hover:bg-black/5"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Scrollable Page Sheet */}
      <div
        ref={scrollWrapRef}
        onScroll={handleScrollSync}
        onDoubleClick={handleDoubleClick}
        onTouchStart={(e) => {
          touchMovedRef.current = e.touches.length > 1;
          touchOriginRef.current =
            e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
        }}
        onTouchMove={(e) => {
          const o = touchOriginRef.current;
          if (!o || e.touches.length > 1) {
            touchMovedRef.current = true;
            return;
          }
          if (Math.hypot(e.touches[0].clientX - o.x, e.touches[0].clientY - o.y) > 10) {
            touchMovedRef.current = true;
          }
        }}
        onClick={(e) => {
          if (touchMovedRef.current) {
            touchMovedRef.current = false;
            return;
          }
          const browserZoomed =
            typeof window !== 'undefined' && (window.visualViewport?.scale ?? 1) > 1.04;
          if (browserZoomed) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = (e.clientX - rect.left) / rect.width;
          if (zoomLock.scale <= 1.05) {
            if (relX < 0.2) onTurnPage(-1);
            else if (relX > 0.8) onTurnPage(1);
            else toggleHud();
          } else {
            toggleHud();
          }
        }}
        className="folio-sheet landscape-sheet strip-card-pad media-sheet-wrap relative flex h-full w-full items-start justify-center overflow-auto p-2.5 sm:p-5"
        style={{
          filter:
            scanFilters.pageBrightness !== 1 || scanFilters.pageContrast !== 1
              ? `brightness(${scanFilters.pageBrightness}) contrast(${scanFilters.pageContrast})`
              : undefined,
        }}
      >
        {isRendering && !result ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 opacity-60">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span className="text-xs">Rendering page {pdfPageNumber}...</span>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className="pdf-multiply-canvas origin-top-left rounded shadow-sm transition-transform duration-150"
            style={{
              width: `${Math.round(zoomLock.scale * 100)}%`,
              height: 'auto',
            }}
          />
        )}
      </div>
    </div>
  );
};
