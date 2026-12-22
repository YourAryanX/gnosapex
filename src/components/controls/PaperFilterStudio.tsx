import React from 'react';
import { RotateCcw, Sparkles, Sun, Volume2, VolumeX, X } from 'lucide-react';
import { PAPER_PRESETS } from '../../styles/presets';
import { useThemeStore } from '../../store/useThemeStore';
import type { PaperPresetId } from '../../types/reader';

interface PaperFilterStudioProps {
  isPdf: boolean;
  onClose: () => void;
}

export const PaperFilterStudio: React.FC<PaperFilterStudioProps> = ({ isPdf, onClose }) => {
  const {
    uiSkin,
    setUiSkin,
    paperPreset,
    setPaperPreset,
    scanFilters,
    updateScanFilters,
    resetScanFilters,
    soundEnabled,
    setSoundEnabled,
    ambientMode,
    setAmbientMode,
  } = useThemeStore();

  return (
    <aside
      onClick={(e) => e.stopPropagation()}
      className="themed-surface control-sheet-pos animate-sheet-up fixed right-[calc(12px+var(--safe-right))] bottom-[calc(54px+var(--safe-bottom))] left-[calc(12px+var(--safe-left))] z-50 max-h-[calc(100dvh-76px-var(--safe-top)-var(--safe-bottom))] overflow-y-auto p-4 sm:left-auto sm:right-[calc(24px+var(--safe-right))] sm:bottom-[calc(72px+var(--safe-bottom))] sm:w-[370px] sm:p-5"
    >
      <div className="mb-3.5 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Paper Studio</h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={resetScanFilters}
            title="Reset filters"
            className="apple-press rounded-full p-1.5 opacity-65 hover:bg-black/5 hover:opacity-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio"
            className="apple-press rounded-full p-1.5 opacity-65 hover:bg-black/5 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Dual UI Skin Switcher */}
      <div className="mb-4">
        <div
          className="grid grid-cols-2 gap-1 rounded-full p-1"
          style={{ backgroundColor: 'var(--paper-surface-alt)' }}
        >
          <button
            type="button"
            onClick={() => setUiSkin('lucid-glass')}
            className={`apple-press rounded-full px-3 py-1.5 text-xs font-semibold ${
              uiSkin === 'lucid-glass' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
            }`}
            style={
              uiSkin === 'lucid-glass'
                ? { backgroundColor: 'var(--paper-surface)', color: 'var(--paper-ink)' }
                : undefined
            }
          >
            Lucid Glass
          </button>
          <button
            type="button"
            onClick={() => setUiSkin('atelier-paper')}
            className={`apple-press rounded-full px-3 py-1.5 text-xs font-semibold ${
              uiSkin === 'atelier-paper' ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
            }`}
            style={
              uiSkin === 'atelier-paper'
                ? { backgroundColor: 'var(--paper-surface)', color: 'var(--paper-ink)' }
                : undefined
            }
          >
            Atelier Paper
          </button>
        </div>
      </div>

      {/* 6 Paper Substrates */}
      <div className="mb-4">
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(PAPER_PRESETS) as PaperPresetId[]).map((id) => {
            const p = PAPER_PRESETS[id];
            const active = paperPreset === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setPaperPreset(id)}
                className="apple-press flex items-center justify-center rounded-2xl border px-2 py-2.5 text-center"
                style={{
                  backgroundColor: p.bg,
                  color: p.ink,
                  borderColor: active ? 'var(--paper-accent)' : 'rgba(100,85,65,0.18)',
                  boxShadow: active ? '0 0 0 2px var(--paper-accent-soft)' : undefined,
                }}
              >
                <span className="text-[11px] font-semibold leading-tight">{p.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Physical Paper Feel */}
      <div
        className="space-y-3 rounded-2xl p-3"
        style={{ backgroundColor: 'var(--paper-surface-alt)' }}
      >
        <SliderRow
          label="Paper Grain"
          valueLabel={`${Math.round((scanFilters.grainOpacity / 0.14) * 100)}%`}
          min={0}
          max={0.14}
          step={0.005}
          value={scanFilters.grainOpacity}
          onChange={(v) => updateScanFilters({ grainOpacity: v })}
        />
        <SliderRow
          label="Warmth"
          valueLabel={`${Math.round(scanFilters.warmthOverlay * 100)}%`}
          min={0}
          max={0.35}
          step={0.02}
          value={scanFilters.warmthOverlay}
          onChange={(v) => updateScanFilters({ warmthOverlay: v })}
        />
        <SliderRow
          label="Brightness"
          valueLabel={`${Math.round(scanFilters.pageBrightness * 100)}%`}
          min={0.75}
          max={1.12}
          step={0.02}
          value={scanFilters.pageBrightness}
          onChange={(v) => updateScanFilters({ pageBrightness: v })}
        />

        <label className="flex items-center justify-between pt-0.5 text-xs">
          <span className="flex items-center gap-1.5 opacity-85">
            <Sun className="h-3.5 w-3.5 opacity-70" /> Spine Shadow
          </span>
          <input
            type="checkbox"
            checked={scanFilters.spineShadow}
            onChange={(e) => updateScanFilters({ spineShadow: e.target.checked })}
            className="h-4 w-4 accent-[var(--paper-accent)]"
          />
        </label>
      </div>

      {/* Camera-Scan PDF Rescue Controls */}
      {isPdf && (
        <div
          className="mt-3 space-y-3 rounded-2xl p-3"
          style={{ backgroundColor: 'var(--paper-surface-alt)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--paper-accent)' }} />
              Scan Rescue
            </span>
            <div
              className="flex gap-0.5 rounded-full p-0.5"
              style={{ backgroundColor: 'var(--paper-surface)' }}
            >
              {(['auto', 'on', 'off'] as const).map((mode) => {
                const active = (scanFilters.scanRescueMode ?? 'auto') === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() =>
                      updateScanFilters({
                        scanRescueMode: mode,
                        scanRescueEnabled: mode !== 'off',
                      })
                    }
                    className="apple-press rounded-full px-2.5 py-0.5 text-[10px] font-semibold capitalize"
                    style={
                      active
                        ? { backgroundColor: 'var(--paper-accent)', color: '#fff' }
                        : { opacity: 0.65 }
                    }
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          {(scanFilters.scanRescueMode ?? 'auto') !== 'off' && (
            <>
              <SliderRow
                label="Shadow Cleanup"
                valueLabel={`${scanFilters.thresholdSensitivity}`}
                min={6}
                max={26}
                step={1}
                value={scanFilters.thresholdSensitivity}
                onChange={(v) => updateScanFilters({ thresholdSensitivity: v })}
              />
              <SliderRow
                label="Ink Weight"
                valueLabel={`${Math.round(scanFilters.inkDensity * 100)}%`}
                min={0.65}
                max={1.35}
                step={0.05}
                value={scanFilters.inkDensity}
                onChange={(v) => updateScanFilters({ inkDensity: v })}
              />
              <label className="flex items-center justify-between text-xs">
                <span className="opacity-85">Auto-Crop Borders</span>
                <input
                  type="checkbox"
                  checked={scanFilters.autoCropMargins}
                  onChange={(e) => updateScanFilters({ autoCropMargins: e.target.checked })}
                  className="h-4 w-4 accent-[var(--paper-accent)]"
                />
              </label>
            </>
          )}
        </div>
      )}

      {/* Tactile Sound & Ambient Atmosphere */}
      <div
        className="mt-3 space-y-2.5 rounded-2xl p-3"
        style={{ backgroundColor: 'var(--paper-surface-alt)' }}
      >
        <label className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5">
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5" style={{ color: 'var(--paper-accent)' }} />
            ) : (
              <VolumeX className="h-3.5 w-3.5 opacity-65" />
            )}
            Page Sound
          </span>
          <input
            type="checkbox"
            checked={soundEnabled}
            onChange={(e) => setSoundEnabled(e.target.checked)}
            className="h-4 w-4 accent-[var(--paper-accent)]"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs opacity-80">Ambience</span>
          <div className="flex flex-wrap gap-1">
            {(['off', 'rain', 'library', 'hearth'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setAmbientMode(m)}
                className="apple-press rounded-full px-2.5 py-1 text-[10px] font-medium capitalize"
                style={{
                  backgroundColor:
                    ambientMode === m ? 'var(--paper-accent)' : 'var(--paper-surface)',
                  color: ambientMode === m ? '#fff' : 'inherit',
                }}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};

const SliderRow: React.FC<{
  label: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}> = ({ label, valueLabel, min, max, step, value, onChange }) => (
  <label className="block">
    <div className="mb-1 flex items-center justify-between text-xs">
      <span className="opacity-85">{label}</span>
      <span className="tabular-nums text-[11px] opacity-65">{valueLabel}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="h-1.5 w-full cursor-pointer accent-[var(--paper-accent)]"
    />
  </label>
);
