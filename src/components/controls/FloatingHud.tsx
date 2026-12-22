import React from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Eye,
  FileImage,
  Layers,
  List,
  Palette,
  SlidersHorizontal,
  Sparkles,
  Type,
} from 'lucide-react';
import { useReaderStore } from '../../store/useReaderStore';
import { useThemeStore } from '../../store/useThemeStore';
import type { ReadingMode } from '../../types/reader';

interface FloatingHudProps {
  onBackToLibrary: () => void;
  onToggleBookmark: () => void;
  hasActiveBookmark: boolean;
}

/**
 * Dual-Skin Floating HUD:
 * Automatically renders as translucent frosted glass ("Lucid Glass")
 * or crafted letterpress stationery ("Atelier Paper") via semantic tokens.
 */
export const FloatingHud: React.FC<FloatingHudProps> = ({
  onBackToLibrary,
  onToggleBookmark,
  hasActiveBookmark,
}) => {
  const {
    activeBook,
    activeMeta,
    activeMode,
    setActiveMode,
    hudVisible,
    activePanel,
    setActivePanel,
    folioPageIndex,
    folioTotalPages,
    pdfPageNumber,
    pdfTotalPages,
  } = useReaderStore();

  const { uiSkin, toggleUiSkin, inkRuler, updateInkRuler } = useThemeStore();

  const isPdf = activeBook?.format === 'pdf';
  const canFolio = !isPdf || (activeMeta && activeMeta.blocks.length > 0);

  const modes: Array<{ id: ReadingMode; label: string; icon: React.ReactNode; show: boolean }> = [
    {
      id: 'folio',
      label: 'Folio',
      icon: <BookOpen className="h-3.5 w-3.5" />,
      show: Boolean(canFolio),
    },
    {
      id: 'strip',
      label: 'Smart Strip',
      icon: <Sparkles className="h-3.5 w-3.5" />,
      show: Boolean(isPdf),
    },
    {
      id: 'original',
      label: 'Page',
      icon: <FileImage className="h-3.5 w-3.5" />,
      show: Boolean(isPdf),
    },
  ];

  const pageLabel =
    activeMode === 'folio'
      ? `${folioPageIndex + 1} / ${folioTotalPages}`
      : `${pdfPageNumber} / ${pdfTotalPages}`;

  return (
    <>
      {/* Minimal Pull-Down Silk Ribbon when HUD is hidden */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleBookmark();
        }}
        title="Silk Ribbon Bookmark"
        aria-label="Toggle silk ribbon bookmark"
        aria-hidden={hudVisible}
        tabIndex={hudVisible ? -1 : 0}
        className="fixed top-0 right-12 z-30 transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] hover:translate-y-1"
        style={{
          opacity: hudVisible ? 0 : 1,
          transform: hudVisible ? 'translate3d(0, -100%, 0)' : 'translate3d(0, 0, 0)',
          pointerEvents: hudVisible ? 'none' : 'auto',
        }}
      >
        <div
          className="flex w-6 items-end justify-center pb-1.5 shadow-md transition-all duration-200"
          style={{
            height: hasActiveBookmark ? '46px' : '18px',
            backgroundColor: hasActiveBookmark ? 'var(--paper-accent)' : 'var(--paper-surface-alt)',
            clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%)',
          }}
        />
      </button>

      {/* Top Floating Bar (slides & fades smoothly like iOS/Apple Books) */}
      <header
        onClick={(e) => e.stopPropagation()}
        aria-hidden={!hudVisible}
        className="themed-surface hud-top-bar fixed z-40 mx-auto flex max-w-[920px] items-center justify-between gap-2 px-3 py-1.5 sm:px-3.5 sm:py-2"
        style={{
          opacity: hudVisible ? 1 : 0,
          transform: hudVisible
            ? 'translate3d(0, 0, 0) scale(1)'
            : 'translate3d(0, -18px, 0) scale(0.97)',
          pointerEvents: hudVisible ? 'auto' : 'none',
        }}
      >
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onBackToLibrary}
            aria-label="Back to library"
            className="apple-press rounded-full p-1.5 hover:bg-black/5 sm:p-2"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setActivePanel(activePanel === 'toc' ? 'none' : 'toc')}
            aria-label="Table of contents and notes"
            className="apple-press rounded-full p-1.5 hover:bg-black/5 sm:p-2"
          >
            <List className="h-4 w-4" />
          </button>
          <div className="hud-top-meta min-w-0">
            <div className="editorial-display truncate text-xs font-semibold sm:text-sm">
              {activeBook?.title}
            </div>
            <div className="shrink-0 text-[10px] opacity-60 tabular-nums">{pageLabel}</div>
          </div>
        </div>

        {/* Mode Switcher + Quick Skin + Ribbon Bookmark */}
        <div className="flex shrink-0 items-center gap-1.5">
          {isPdf && (
            <div
              className="hidden items-center gap-0.5 rounded-full p-1 sm:flex"
              style={{ backgroundColor: 'var(--paper-surface-alt)' }}
            >
              {modes
                .filter((m) => m.show)
                .map((m) => {
                  const active = activeMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setActiveMode(m.id)}
                      className="apple-press flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium"
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--paper-surface)',
                              color: 'var(--paper-accent)',
                              boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                            }
                          : { opacity: 0.7 }
                      }
                    >
                      {m.icon}
                      {m.label}
                    </button>
                  );
                })}
            </div>
          )}

          <button
            type="button"
            onClick={toggleUiSkin}
            title={`Switch to ${uiSkin === 'lucid-glass' ? 'Atelier Paper' : 'Lucid Glass'} UI`}
            aria-label="Toggle UI skin"
            className="apple-press flex items-center gap-1 rounded-full p-1.5 text-[11px] font-medium hover:bg-black/5 md:px-2.5 md:py-1.5"
          >
            <Layers className="h-4 w-4 md:h-3.5 md:w-3.5" style={{ color: 'var(--paper-accent)' }} />
            <span className="hidden md:inline">
              {uiSkin === 'lucid-glass' ? 'Glass UI' : 'Paper UI'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleBookmark}
            aria-label="Toggle silk bookmark"
            title="Silk Ribbon Bookmark"
            className="apple-press rounded-full p-2 hover:bg-black/5"
            style={{ color: hasActiveBookmark ? 'var(--paper-accent)' : 'inherit' }}
          >
            <Bookmark className="h-4 w-4" fill={hasActiveBookmark ? 'currentColor' : 'none'} />
          </button>
        </div>
      </header>

      {/* Bottom Thumb-Zone Control Dock */}
      <nav
        onClick={(e) => e.stopPropagation()}
        aria-hidden={!hudVisible}
        className="themed-pill hud-bottom-dock fixed left-1/2 z-40 flex max-w-[94vw] items-center gap-0.5 whitespace-nowrap px-2 py-1 sm:gap-2 sm:px-3.5 sm:py-1.5"
        style={{
          opacity: hudVisible ? 1 : 0,
          transform: hudVisible
            ? 'translate3d(-50%, 0, 0) scale(1)'
            : 'translate3d(-50%, 20px, 0) scale(0.96)',
          pointerEvents: hudVisible ? 'auto' : 'none',
        }}
      >
        {isPdf && (
          <button
            type="button"
            onClick={() => {
              const order: ReadingMode[] = canFolio
                ? ['folio', 'strip', 'original']
                : ['strip', 'original'];
              const next = order[(order.indexOf(activeMode) + 1) % order.length];
              setActiveMode(next);
            }}
            className="apple-press flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium hover:bg-black/5 sm:hidden"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--paper-accent)' }} />
            <span className="capitalize">{activeMode === 'strip' ? 'Strip' : activeMode}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => updateInkRuler({ enabled: !inkRuler.enabled })}
          className="apple-press flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium hover:bg-black/5 sm:gap-1.5 sm:px-3 sm:text-xs"
          style={
            inkRuler.enabled
              ? { backgroundColor: 'var(--paper-accent-soft)', color: 'var(--paper-accent)' }
              : undefined
          }
          title="Toggle Anti-Line-Skip Ink Ruler"
        >
          <Eye className="h-3.5 w-3.5 shrink-0" />
          <span className="sm:hidden">Ruler</span>
          <span className="hidden sm:inline">Ink Ruler</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel(activePanel === 'typography' ? 'none' : 'typography')}
          className="apple-press flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium hover:bg-black/5 sm:gap-1.5 sm:px-3 sm:text-xs"
          style={
            activePanel === 'typography'
              ? { backgroundColor: 'var(--paper-accent-soft)', color: 'var(--paper-accent)' }
              : undefined
          }
        >
          <Type className="h-3.5 w-3.5 shrink-0" />
          <span>Text</span>
        </button>

        <button
          type="button"
          onClick={() => setActivePanel(activePanel === 'filters' ? 'none' : 'filters')}
          className="apple-press flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium hover:bg-black/5 sm:gap-1.5 sm:px-3 sm:text-xs"
          style={
            activePanel === 'filters'
              ? { backgroundColor: 'var(--paper-accent-soft)', color: 'var(--paper-accent)' }
              : undefined
          }
        >
          {isPdf ? (
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Palette className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="sm:hidden">Paper</span>
          <span className="hidden sm:inline">Paper Studio</span>
        </button>
      </nav>
    </>
  );
};
