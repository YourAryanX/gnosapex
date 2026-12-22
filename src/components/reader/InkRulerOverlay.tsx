import React, { useRef } from 'react';
import { useThemeStore } from '../../store/useThemeStore';

/**
 * Anti-Line-Skip Ink Ruler & Spotlight Overlay:
 * Softly dims peripheral lines or casts a focused reading ribbon while providing
 * a single-handed Thumb Rail on the right edge to glide smoothly line-by-line.
 */
export const InkRulerOverlay: React.FC = () => {
  const { inkRuler, updateInkRuler } = useThemeStore();
  const railRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  if (!inkRuler.enabled) return null;

  const updateFromClientY = (clientY: number) => {
    const vh = window.innerHeight || 1;
    const ratio = Math.max(0.1, Math.min(0.88, clientY / vh));
    updateInkRuler({ positionRatio: ratio });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    draggingRef.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    updateFromClientY(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    draggingRef.current = false;
  };

  const topPx = `calc(${(inkRuler.positionRatio * 100).toFixed(2)}vh - ${inkRuler.bandHeightPx / 2}px)`;
  const bottomStartPx = `calc(${(inkRuler.positionRatio * 100).toFixed(2)}vh + ${inkRuler.bandHeightPx / 2}px)`;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none">
      {inkRuler.mode === 'spotlight' ? (
        <>
          {/* Top dimmed curtain */}
          <div
            className="absolute inset-x-0 top-0 transition-[height] duration-75"
            style={{
              height: topPx,
              backgroundColor: 'var(--paper-bg)',
              opacity: inkRuler.dimStrength,
            }}
          />
          {/* Active focus band subtle top/bottom guide hairlines */}
          <div
            className="absolute inset-x-0 border-y transition-[top] duration-75"
            style={{
              top: topPx,
              height: `${inkRuler.bandHeightPx}px`,
              borderColor: 'var(--paper-accent)',
              opacity: 0.35,
            }}
          />
          {/* Bottom dimmed curtain */}
          <div
            className="absolute inset-x-0 bottom-0 transition-[top] duration-75"
            style={{
              top: bottomStartPx,
              backgroundColor: 'var(--paper-bg)',
              opacity: inkRuler.dimStrength,
            }}
          />
        </>
      ) : (
        /* Translucent tinted Reading Ruler bar */
        <div
          className="absolute inset-x-3 rounded-lg border-y transition-[top] duration-75 sm:inset-x-10"
          style={{
            top: topPx,
            height: `${inkRuler.bandHeightPx}px`,
            backgroundColor: 'var(--paper-accent-soft)',
            borderColor: 'var(--paper-accent)',
          }}
        />
      )}

      {/* One-Handed Right-Edge Thumb Rail */}
      <div
        ref={railRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onClick={(e) => e.stopPropagation()}
        role="slider"
        aria-label="Reading ruler vertical position"
        aria-valuemin={10}
        aria-valuemax={88}
        aria-valuenow={Math.round(inkRuler.positionRatio * 100)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            updateInkRuler({ positionRatio: Math.min(0.88, inkRuler.positionRatio + 0.03) });
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            updateInkRuler({ positionRatio: Math.max(0.1, inkRuler.positionRatio - 0.03) });
          }
        }}
        className="pointer-events-auto fixed right-[calc(6px+var(--safe-right))] top-[14dvh] bottom-[14dvh] z-30 flex w-7 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
      >
        <div
          className="h-full w-1 rounded-full opacity-35"
          style={{ backgroundColor: 'var(--paper-ink-muted)' }}
        />
        <div
          className="themed-pill absolute right-0.5 flex h-11 w-5 items-center justify-center rounded-full border shadow-md"
          style={{
            top: `calc(${((inkRuler.positionRatio - 0.1) / 0.78) * 100}% - 22px)`,
            borderColor: 'var(--paper-accent)',
          }}
          title="Drag thumb rail to guide your reading line"
        >
          <span
            className="h-4 w-0.5 rounded-full"
            style={{ backgroundColor: 'var(--paper-accent)' }}
          />
        </div>
      </div>
    </div>
  );
};
