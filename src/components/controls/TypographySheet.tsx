import React from 'react';
import { Eye, Languages, X } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../../core/dictionary/wordLookup';
import { useThemeStore } from '../../store/useThemeStore';
import type { FontFamilyId } from '../../types/reader';

interface TypographySheetProps {
  onClose: () => void;
}

const FONT_OPTIONS: Array<{ id: FontFamilyId; label: string; sample: string }> = [
  { id: 'literata', label: 'Literata', sample: 'Book Serif' },
  { id: 'crimson', label: 'Crimson', sample: 'Classic' },
  { id: 'georgia', label: 'Georgia', sample: 'Editorial' },
  { id: 'inter', label: 'Inter', sample: 'Clean Sans' },
];

export const TypographySheet: React.FC<TypographySheetProps> = ({ onClose }) => {
  const {
    typography,
    updateTypography,
    inkRuler,
    updateInkRuler,
    translationLang,
    setTranslationLang,
  } = useThemeStore();

  return (
    <aside
      onClick={(e) => e.stopPropagation()}
      className="themed-surface control-sheet-pos animate-sheet-up fixed right-[calc(12px+var(--safe-right))] bottom-[calc(54px+var(--safe-bottom))] left-[calc(12px+var(--safe-left))] z-50 max-h-[calc(100dvh-76px-var(--safe-top)-var(--safe-bottom))] overflow-y-auto p-4 sm:left-auto sm:right-[calc(24px+var(--safe-right))] sm:bottom-[calc(72px+var(--safe-bottom))] sm:w-[360px] sm:p-5"
    >
      <div className="mb-3.5 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Typography &amp; Focus</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close typography settings"
          className="apple-press rounded-full p-1.5 opacity-65 hover:bg-black/5 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Typeface */}
      <div className="mb-3.5 grid grid-cols-2 gap-1.5">
        {FONT_OPTIONS.map((f) => {
          const active = typography.fontFamily === f.id;
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => updateTypography({ fontFamily: f.id })}
              className="apple-press flex flex-col items-start rounded-2xl border px-3 py-2 text-left"
              style={{
                borderColor: active ? 'var(--paper-accent)' : 'var(--paper-border)',
                backgroundColor: active ? 'var(--paper-accent-soft)' : 'transparent',
              }}
            >
              <span className="text-xs font-semibold">{f.label}</span>
              <span className="text-[10px] opacity-60">{f.sample}</span>
            </button>
          );
        })}
      </div>

      {/* Size, Leading & Measure */}
      <div
        className="space-y-3 rounded-2xl p-3"
        style={{ backgroundColor: 'var(--paper-surface-alt)' }}
      >
        <label className="block">
          <div className="mb-1 flex justify-between text-xs">
            <span>Size</span>
            <span className="tabular-nums opacity-65">{typography.fontSizePx} px</span>
          </div>
          <input
            type="range"
            min={14}
            max={26}
            step={1}
            value={typography.fontSizePx}
            onChange={(e) => updateTypography({ fontSizePx: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-[var(--paper-accent)]"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex justify-between text-xs">
            <span>Line Spacing</span>
            <span className="tabular-nums opacity-65">{typography.lineHeight.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={1.3}
            max={2.0}
            step={0.04}
            value={typography.lineHeight}
            onChange={(e) => updateTypography({ lineHeight: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-[var(--paper-accent)]"
          />
        </label>

        <label className="block">
          <div className="mb-1 flex justify-between text-xs">
            <span>Line Width</span>
            <span className="tabular-nums opacity-65">{typography.maxMeasureCh} ch</span>
          </div>
          <input
            type="range"
            min={44}
            max={76}
            step={2}
            value={typography.maxMeasureCh}
            onChange={(e) => updateTypography({ maxMeasureCh: Number(e.target.value) })}
            className="h-1.5 w-full cursor-pointer accent-[var(--paper-accent)]"
          />
        </label>
      </div>

      {/* Anti-Line-Skip Ink Ruler & Focus Aids */}
      <div
        className="mt-3 space-y-2.5 rounded-2xl p-3"
        style={{ backgroundColor: 'var(--paper-surface-alt)' }}
      >
        <label className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold">
            <Eye className="h-3.5 w-3.5" style={{ color: 'var(--paper-accent)' }} />
            Ink Ruler
          </span>
          <input
            type="checkbox"
            checked={inkRuler.enabled}
            onChange={(e) => updateInkRuler({ enabled: e.target.checked })}
            className="h-4 w-4 accent-[var(--paper-accent)]"
          />
        </label>

        {inkRuler.enabled && (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-2 gap-1.5">
              {(['spotlight', 'ruler'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateInkRuler({ mode })}
                  className="apple-press rounded-full py-1 text-[11px] font-medium"
                  style={{
                    backgroundColor:
                      inkRuler.mode === mode ? 'var(--paper-accent)' : 'var(--paper-surface)',
                    color: inkRuler.mode === mode ? '#fff' : 'inherit',
                  }}
                >
                  {mode === 'spotlight' ? 'Spotlight' : 'Ribbon'}
                </button>
              ))}
            </div>
            <label className="block">
              <div className="mb-1 flex justify-between text-[11px]">
                <span>Band Height</span>
                <span>{inkRuler.bandHeightPx} px</span>
              </div>
              <input
                type="range"
                min={36}
                max={140}
                step={4}
                value={inkRuler.bandHeightPx}
                onChange={(e) => updateInkRuler({ bandHeightPx: Number(e.target.value) })}
                className="h-1.5 w-full cursor-pointer accent-[var(--paper-accent)]"
              />
            </label>
          </div>
        )}

        <label className="flex items-center justify-between text-xs">
          <span className="opacity-85">Paragraph Tint</span>
          <input
            type="checkbox"
            checked={typography.alternateLineTint}
            onChange={(e) => updateTypography({ alternateLineTint: e.target.checked })}
            className="h-4 w-4 accent-[var(--paper-accent)]"
          />
        </label>

        <label className="flex items-center justify-between text-xs">
          <span className="opacity-85">Fixation Guide</span>
          <input
            type="checkbox"
            checked={typography.fixationAnchor}
            onChange={(e) => updateTypography({ fixationAnchor: e.target.checked })}
            className="h-4 w-4 accent-[var(--paper-accent)]"
          />
        </label>
      </div>

      {/* Dictionary & Translation Default Language */}
      <div
        className="mt-3 rounded-2xl p-3"
        style={{ backgroundColor: 'var(--paper-surface-alt)' }}
      >
        <label className="flex items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-1.5 font-medium opacity-85">
            <Languages className="h-3.5 w-3.5" style={{ color: 'var(--paper-accent)' }} />
            Translate To
          </span>
          <select
            value={translationLang}
            onChange={(e) => setTranslationLang(e.target.value)}
            className="max-w-[165px] truncate rounded-xl border px-2 py-1 text-xs outline-none"
            style={{
              borderColor: 'var(--paper-border)',
              backgroundColor: 'var(--paper-surface)',
              color: 'var(--paper-ink)',
            }}
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label} ({lang.nativeLabel})
              </option>
            ))}
          </select>
        </label>
      </div>
    </aside>
  );
};
