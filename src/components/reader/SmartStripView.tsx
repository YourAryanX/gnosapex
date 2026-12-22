import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { Loader2, Maximize2, Minimize2, Sparkles, Minus, Plus } from 'lucide-react';
import { usePdfDocument } from '../../hooks/usePdfPageCanvas';
import { readLayout, renderStrip, type PageLayout } from '../../core/vision/stripSource';
import { plan, pointAt, nearest, type Strip } from '../../core/vision/stripSlicer';
import { scanClient } from '../../core/vision/scanClient';
import { useReaderStore } from '../../store/useReaderStore';
import { useThemeStore } from '../../store/useThemeStore';

function usePageLayout(doc: ReturnType<typeof usePdfDocument>, page: number, retry: number) {
  const [current, setCurrent] = useState<PageLayout>();
  const [failed, setFailed] = useState(false);
  const cache = useMemo(() => new Map<number, PageLayout>(), [doc]);
  useEffect(() => {
    if (!doc) return;
    const controller = new AbortController();
    const { signal } = controller;
    setFailed(false);
    async function load(n: number) {
      if (!doc || n > doc.numPages || signal.aborted) return;
      const layout = cache.get(n) ?? (await readLayout(doc, n, signal));
      if (signal.aborted) return;
      cache.set(n, layout);
      for (const key of cache.keys()) if (Math.abs(n - key) > 2) cache.delete(key);
      if (n === page) setCurrent(layout);
    }
    let timer = 0;
    void load(page)
      .then(() => {
        if (!signal.aborted) timer = window.setTimeout(() => void load(page + 1).catch(() => {}), 350);
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [doc, page, retry, cache]);
  useEffect(
    () => () => {
      if (doc) scanClient.clearDocCache('strip-' + doc.fingerprints[0]);
    },
    [doc],
  );
  return { layout: current?.page === page ? current : undefined, failed };
}

export function SmartStripView() {
  const {
    activeFileBuffer,
    pdfPageNumber: page,
    pdfTotalPages: total,
    stripIndex,
    stripPoint,
    stripEnd,
    stripZoom,
    turnDirection,
    toggleHud,
    activePanel,
    setActiveMode,
  } = useReaderStore();
  const { scanFilters } = useThemeStore();
  const [retry, setRetry] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [docRetry, reload] = useState(0);
  const fail = useCallback(() => setLoadError(true), []);
  const doc = usePdfDocument(activeFileBuffer, fail, docRetry);
  const { layout, failed } = usePageLayout(doc, page, retry);
  const area = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const stripZoomRef = useRef(stripZoom);
  stripZoomRef.current = stripZoom;
  const sizeInitRef = useRef(false);
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    let timer = 0;
    const commit = (width: number, height: number) => {
      setSize((prev) =>
        Math.abs(prev.width - width) < 2 && Math.abs(prev.height - height) < 2
          ? prev
          : { width, height },
      );
    };
    const observer = new ResizeObserver(([entry]) => {
      // Ignore scrollbar-driven resize events while zoomed in so strips never re-slice/shake
      if (stripZoomRef.current > 1) return;
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      if (width <= 0 || height <= 0) return;
      if (!sizeInitRef.current) {
        sizeInitRef.current = true;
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
  }, []);
  const strips = useMemo(
    () => (layout && size.width && size.height ? plan(layout, size, scanFilters.autoCropMargins) : []),
    [layout, size, scanFilters.autoCropMargins],
  );
  const index = stripEnd
    ? Math.max(0, strips.length - 1)
    : stripPoint && layout
      ? nearest(strips, layout, stripPoint)
      : Math.min(stripIndex, Math.max(0, strips.length - 1));
  const strip: Strip | undefined = strips[index];
  useLayoutEffect(() => {
    if (!strip || !layout) return;
    const { width, height } = layout;
    const bounds = {
      x: strip.x / width,
      y: strip.y / height,
      width: strip.width / width,
      height: strip.height / height,
    };
    useReaderStore.setState({
      stripEnd: false,
      stripBounds: bounds,
      stripPoint: stripPoint ?? pointAt(strip, layout),
      stripIndex: index,
      stripTotalCount: strips.length,
    });
  }, [layout, strip, index, strips.length, stripPoint]);

  const [ready, setReady] = useState('');
  const [error, setError] = useState(false);
  const { thresholdSensitivity, inkDensity, scanRescueMode } = scanFilters;
  const key = [
    page,
    index,
    size.width,
    size.height,
    stripZoom,
    thresholdSensitivity,
    inkDensity,
    scanRescueMode,
    scanFilters.autoCropMargins,
    retry,
  ].join(':');
  const loaded = !!strip && ready === key && !error && !failed;
  const userTurnPendingRef = useRef(false);
  const shouldAnimate = loaded && userTurnPendingRef.current;
  useEffect(() => {
    if (loaded) {
      userTurnPendingRef.current = false;
    }
  }, [loaded, page, index]);
  const recent = useMemo(() => new Map<string, HTMLCanvasElement>(), [doc]);
  useEffect(() => {
    if (!layout || !strip || !doc || failed) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer = 0;
    setError(false);
    async function paint(r: Strip, cacheKey: string, visible: boolean) {
      if (!layout || !doc) return;
      const canvas =
        recent.get(cacheKey) ??
        (await renderStrip(doc, layout, r, visible ? stripZoom : 1, scanFilters, signal));
      if (signal.aborted) return;
      recent.set(cacheKey, canvas);
      while (recent.size > 3) recent.delete(recent.keys().next().value!);
      if (!visible || !screen.current) return;
      const dest = screen.current;
      dest.width = canvas.width;
      dest.height = canvas.height;
      dest.getContext('2d')!.drawImage(canvas, 0, 0);
      setReady(cacheKey);
    }
    void paint(strip, key, true)
      .then(() => {
        if (signal.aborted) return;
        const next = strips[index + 1];
        if (next && stripZoom === 1)
          timer = window.setTimeout(
            () =>
              void paint(next, key.replace(/^\d+:\d+:/, page + ':' + (index + 1) + ':'), false).catch(
                () => {},
              ),
            180,
          );
      })
      .catch(() => {
        if (!signal.aborted) setError(true);
      });
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [layout, strip, doc, key, recent, index, page, strips, stripZoom, failed]);
  useLayoutEffect(() => {
    if (area.current) {
      area.current.scrollTop = 0;
      area.current.scrollLeft = 0;
    }
  }, [page, index, stripZoom]);
  const zoom = (value: number) =>
    useReaderStore.setState({ stripZoom: Math.min(5, Math.max(1, value)) });
  const go = useCallback(
    (next: number) => {
      if (!layout || !loaded || activePanel !== 'none' || next === index) return;
      const direction = next > index ? 'next' : 'prev';
      if (next >= 0 && next < strips.length) {
        userTurnPendingRef.current = true;
        useReaderStore.setState({
          stripIndex: next,
          stripPoint: pointAt(strips[next], layout),
          stripBounds: undefined,
          stripZoom: 1,
          turnDirection: direction,
        });
      } else if (next < 0 ? page > 1 : page < total) {
        userTurnPendingRef.current = true;
        useReaderStore.setState({
          pdfPageNumber: page + (next < 0 ? -1 : 1),
          stripPoint: undefined,
          stripBounds: undefined,
          stripIndex: 0,
          stripEnd: next < 0,
          stripTotalCount: 1,
          stripZoom: 1,
          turnDirection: direction,
        });
      }
    },
    [loaded, index, page, total, layout, strips, activePanel],
  );
  useEffect(() => {
    const handler = (e: Event) => go(index + (e as CustomEvent<number>).detail);
    window.addEventListener('folio-strip', handler);
    return () => window.removeEventListener('folio-strip', handler);
  }, [go, index]);
  const isBrowserZoomed = () =>
    typeof window !== 'undefined' && (window.visualViewport?.scale ?? 1) > 1.04;
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const start = useRef<{ x: number; y: number; at: number; axis: 'none' | 'h' | 'v' } | null>(null);
  const suppress = useRef(0);
  const firstDot = Math.max(0, Math.min(index - 5, strips.length - 11));
  const scale = (strip?.scale ?? 1) * stripZoom;
  const issue = failed || error || loadError;
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div
        className="folio-sheet landscape-sheet strip-card-pad media-sheet-wrap relative flex h-full w-full flex-col overflow-hidden p-3 sm:p-5"
        style={{
          filter:
            scanFilters.pageBrightness !== 1 || scanFilters.pageContrast !== 1
              ? 'brightness(' +
                scanFilters.pageBrightness +
                ') contrast(' +
                scanFilters.pageContrast +
                ')'
              : undefined,
        }}
      >
        <div className="mb-1 flex items-center justify-between gap-2 text-[11px] opacity-75">
          <span className="flex items-center gap-1" aria-live="polite">
            <Sparkles className="w-3 h-3" style={{ color: 'var(--paper-accent)' }} />
            {strip ? index + 1 + '/' + strips.length : '...'}
            {strip?.isFigureOrMath && <span className="hidden sm:inline"> &middot; Figure</span>}
          </span>
          <div className="flex items-center gap-1">
            <button
              aria-label="Zoom out"
              disabled={stripZoom <= 1}
              className="p-1.5 disabled:opacity-30"
              onClick={() => zoom(stripZoom / 1.4)}
            >
              <Minus size={14} />
            </button>
            <button
              aria-label={stripZoom > 1 ? 'Fit region' : 'Fill width'}
              disabled={!strip}
              onClick={() => strip && zoom(stripZoom > 1 ? 1 : size.width / (strip.width * strip.scale))}
              className="flex items-center gap-1 p-1"
            >
              {stripZoom > 1 ? (
                <>
                  <Minimize2 size={13} /> Fit
                </>
              ) : (
                <>
                  <Maximize2 size={13} /> Fill width
                </>
              )}
            </button>
            <button
              aria-label="Zoom in"
              disabled={stripZoom >= 5}
              className="p-1.5 disabled:opacity-30"
              onClick={() => zoom(stripZoom * 1.4)}
            >
              <Plus size={14} />
            </button>
          </div>
          <span className="tabular-nums">
            {page} / {total}
          </span>
        </div>
        <div
          ref={area}
          className={
            'relative min-h-0 flex-1 ' + (stripZoom > 1 ? 'overflow-auto' : 'overflow-hidden')
          }
          style={{ touchAction: stripZoom > 1 ? 'auto' : 'pan-y pinch-zoom' }}
          onTouchStart={(e) => {
            if (e.touches.length !== 1 || stripZoom > 1 || isBrowserZoomed()) {
              start.current = null;
              suppress.current = Date.now() + 600;
              if (isDragging) {
                setIsDragging(false);
                setDragX(0);
              }
              return;
            }
            const t = e.touches[0];
            start.current = { x: t.clientX, y: t.clientY, at: Date.now(), axis: 'none' };
          }}
          onTouchMove={(e) => {
            const origin = start.current;
            if (!origin) return;
            if (e.touches.length !== 1 || stripZoom > 1 || isBrowserZoomed()) {
              start.current = null;
              suppress.current = Date.now() + 600;
              setIsDragging(false);
              setDragX(0);
              return;
            }
            const dx = e.touches[0].clientX - origin.x;
            const dy = e.touches[0].clientY - origin.y;
            if (origin.axis === 'none') {
              if (Math.hypot(dx, dy) < 8) return;
              origin.axis = Math.abs(dx) > Math.abs(dy) * 1.25 ? 'h' : 'v';
              if (origin.axis === 'h') {
                setIsDragging(true);
                suppress.current = Date.now() + 550;
              }
            }
            if (origin.axis !== 'h') return;
            const atStart = index <= 0 && page <= 1 && dx > 0;
            const atEnd = index >= strips.length - 1 && page >= total && dx < 0;
            setDragX(atStart || atEnd ? dx * 0.24 : dx * 0.85);
          }}
          onTouchCancel={() => {
            start.current = null;
            suppress.current = Date.now() + 500;
            setIsDragging(false);
            setDragX(0);
          }}
          onTouchEnd={(e) => {
            const origin = start.current;
            start.current = null;
            if (isDragging) setIsDragging(false);
            if (!origin || e.touches.length || !e.changedTouches.length || isBrowserZoomed() || stripZoom > 1) {
              setDragX(0);
              return;
            }
            const dx = e.changedTouches[0].clientX - origin.x,
              dy = e.changedTouches[0].clientY - origin.y;
            const dt = Math.max(1, Date.now() - origin.at);
            const velocity = Math.abs(dx) / dt;
            if (Math.hypot(dx, dy) > 10) suppress.current = Date.now() + 550;
            const threshold = Math.min(84, (area.current?.clientWidth || 340) * 0.22);
            const shouldTurn =
              (origin.axis === 'h' || (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.35)) &&
              (Math.abs(dx) >= threshold || (velocity > 0.45 && Math.abs(dx) > 28));
            setDragX(0);
            if (shouldTurn) go(index + (dx < 0 ? 1 : -1));
          }}
          onClick={(e) => {
            if (Date.now() < suppress.current || issue || !loaded || stripZoom > 1 || isBrowserZoomed()) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const x = (e.clientX - rect.left) / rect.width;
            if (x < 0.22 || x > 0.78) go(index + (x < 0.22 ? -1 : 1));
            else toggleHud();
          }}
        >
          {issue ? (
            <div className="flex h-full items-center justify-center gap-4 text-sm">
              <button
                onClick={() => {
                  if (loadError) {
                    setLoadError(false);
                    reload((n) => n + 1);
                  }
                  setError(false);
                  setRetry((v) => v + 1);
                }}
              >
                Retry
              </button>
              <button onClick={() => setActiveMode('original')}>Open original page</button>
            </div>
          ) : (
            <>
              {!loaded && (
                <div
                  role="status"
                  className="absolute inset-0 flex items-center justify-center gap-2 text-xs opacity-60"
                >
                  <Loader2 size={18} className="animate-spin" /> Preparing strips...
                </div>
              )}
              <div
                className={
                  stripZoom > 1
                    ? 'flex min-h-full min-w-full w-max'
                    : 'flex h-full w-full items-center justify-center overflow-hidden'
                }
              >
                <canvas
                  ref={screen}
                  key={page + '-' + index}
                  aria-label={'Page ' + page + ', strip ' + (index + 1)}
                  className={
                    'pdf-multiply-canvas m-auto max-w-none shrink-0 ' +
                    (loaded
                      ? !isDragging && shouldAnimate
                        ? turnDirection === 'next'
                          ? 'animate-page-next'
                          : 'animate-page-prev'
                        : ''
                      : 'invisible')
                  }
                  style={{
                    width: strip ? Math.floor(strip.width * scale) : 0,
                    height: strip ? Math.floor(strip.height * scale) : 0,
                    maxWidth: stripZoom <= 1 ? '100%' : undefined,
                    maxHeight: stripZoom <= 1 ? '100%' : undefined,
                    transform: dragX !== 0 ? `translate3d(${dragX}px, 0, 0)` : undefined,
                    transition: isDragging
                      ? 'none'
                      : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              </div>
            </>
          )}
        </div>
        <div className="strip-dots-row mt-1 flex h-5 items-center justify-center">
          {strips.slice(firstDot, firstDot + 11).map((item, i) => (
            <button
              key={item.id}
              aria-label={'Go to strip ' + (firstDot + i + 1)}
              aria-current={firstDot + i === index ? 'step' : undefined}
              className="flex justify-center items-center h-6 w-6"
              onClick={() => go(firstDot + i)}
            >
              <span
                className="rounded-full h-1.5"
                style={{
                  width: firstDot + i === index ? 18 : 6,
                  backgroundColor:
                    firstDot + i === index ? 'var(--paper-accent)' : 'var(--paper-border)',
                }}
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
