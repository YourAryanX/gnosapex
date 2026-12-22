import React, { useState } from 'react';
import { Bookmark, List, StickyNote, Trash2, X } from 'lucide-react';
import { useReaderStore } from '../../store/useReaderStore';
import type { TocEntry } from '../../types/reader';

interface TocNotesDrawerProps {
  onJumpToToc: (entry: TocEntry) => void;
  onJumpToBookmark: (bm: import('../../types/reader').BookmarkItem) => void;
  onDeleteBookmark: (id: string) => void;
  onDeleteHighlight: (id: string) => void;
  onClose: () => void;
}

export const TocNotesDrawer: React.FC<TocNotesDrawerProps> = ({
  onJumpToToc,
  onJumpToBookmark,
  onDeleteBookmark,
  onDeleteHighlight,
  onClose,
}) => {
  const { activeMeta, bookmarks, highlights, activePanel } = useReaderStore();
  const [tab, setTab] = useState<'toc' | 'bookmarks' | 'notes'>(
    activePanel === 'notes' ? 'notes' : 'toc',
  );

  return (
    <aside
      onClick={(e) => e.stopPropagation()}
      className="themed-surface animate-drawer-left fixed top-[calc(var(--hud-edge-gap)+var(--safe-top))] bottom-[calc(var(--hud-edge-gap)+var(--safe-bottom))] left-[calc(10px+var(--safe-left))] z-50 flex w-[88vw] max-w-[355px] flex-col overflow-hidden p-4"
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold truncate">{activeMeta?.title}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close drawer"
          className="rounded-lg p-1.5 opacity-70 hover:bg-black/5 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tabs */}
      <div
        className="mb-3 grid grid-cols-3 gap-1 rounded-full p-1 text-xs"
        style={{ backgroundColor: 'var(--paper-surface-alt)' }}
      >
        <button
          type="button"
          onClick={() => setTab('toc')}
          className="apple-press flex items-center justify-center gap-1 rounded-full py-1.5 font-medium"
          style={
            tab === 'toc'
              ? { backgroundColor: 'var(--paper-surface)', color: 'var(--paper-accent)' }
              : { opacity: 0.7 }
          }
        >
          <List className="h-3.5 w-3.5" /> Contents
        </button>
        <button
          type="button"
          onClick={() => setTab('bookmarks')}
          className="apple-press flex items-center justify-center gap-1 rounded-full py-1.5 font-medium"
          style={
            tab === 'bookmarks'
              ? { backgroundColor: 'var(--paper-surface)', color: 'var(--paper-accent)' }
              : { opacity: 0.7 }
          }
        >
          <Bookmark className="h-3.5 w-3.5" /> Marks ({bookmarks.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('notes')}
          className="apple-press flex items-center justify-center gap-1 rounded-full py-1.5 font-medium"
          style={
            tab === 'notes'
              ? { backgroundColor: 'var(--paper-surface)', color: 'var(--paper-accent)' }
              : { opacity: 0.7 }
          }
        >
          <StickyNote className="h-3.5 w-3.5" /> Notes ({highlights.length})
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto pr-1">
        {tab === 'toc' && (
          <div className="space-y-1">
            {!activeMeta?.toc.length ? (
              <p className="py-8 text-center text-xs opacity-60">
                No explicit chapter outline found in this file.
              </p>
            ) : (
              activeMeta.toc.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => {
                    onJumpToToc(entry);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-black/5"
                  style={{ paddingLeft: `${10 + (entry.level - 1) * 14}px` }}
                >
                  <span className="line-clamp-2 font-medium">{entry.title}</span>
                  {entry.pageIndex !== undefined && (
                    <span className="ml-2 shrink-0 text-[10px] opacity-55">p.{entry.pageIndex + 1}</span>
                  )}
                </button>
              ))
            )}
          </div>
        )}

        {tab === 'bookmarks' && (
          <div className="space-y-2">
            {bookmarks.length === 0 ? (
              <p className="py-8 text-center text-xs opacity-60">
                Tap the top-right page corner to dog-ear, or tap the Ribbon Bookmark icon.
              </p>
            ) : (
              bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="flex items-center justify-between rounded-xl border p-2.5 text-xs"
                  style={{ borderColor: 'var(--paper-border)' }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToBookmark(bm);
                      onClose();
                    }}
                    className="flex-1 text-left"
                  >
                    <div className="font-semibold">{bm.label}</div>
                    <div className="mt-0.5 text-[10px] opacity-60 capitalize">
                      {bm.kind} • {bm.mode} mode • {Math.round(bm.progressPercent)}%
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteBookmark(bm.id)}
                    aria-label="Delete bookmark"
                    className="rounded p-1.5 opacity-55 hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'notes' && (
          <div className="space-y-2.5">
            {highlights.length === 0 ? (
              <p className="py-8 text-center text-xs opacity-60">
                Select any text in Folio mode to highlight passages and attach margin notes.
              </p>
            ) : (
              highlights.map((hl) => (
                <div
                  key={hl.id}
                  className="rounded-xl border p-2.5 text-xs"
                  style={{ borderColor: 'var(--paper-border)' }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <blockquote
                      className="border-l-2 pl-2 italic opacity-90 line-clamp-4"
                      style={{ borderColor: 'var(--paper-accent)' }}
                    >
                      “{hl.quote}”
                    </blockquote>
                    <button
                      type="button"
                      onClick={() => onDeleteHighlight(hl.id)}
                      aria-label="Delete highlight"
                      className="shrink-0 rounded p-1 opacity-55 hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {hl.note && (
                    <p
                      className="mt-2 rounded-lg px-2 py-1.5 text-[11px]"
                      style={{ backgroundColor: 'var(--paper-surface-alt)' }}
                    >
                      {hl.note}
                    </p>
                  )}
                  <div className="mt-1.5 text-[10px] opacity-55">{hl.pageLabel}</div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
