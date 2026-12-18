import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  FontFamilyId,
  InkRulerSettings,
  PaperPresetId,
  ScanFilterSettings,
  TypographySettings,
  UiSkin,
} from '../types/reader';
import { DEFAULT_SCAN_FILTERS, PAPER_PRESETS } from '../styles/presets';

interface ThemeState {
  uiSkin: UiSkin;
  paperPreset: PaperPresetId;
  scanFilters: ScanFilterSettings;
  typography: TypographySettings;
  inkRuler: InkRulerSettings;
  soundEnabled: boolean;
  ambientMode: 'off' | 'rain' | 'library' | 'hearth';
  translationLang: string;

  setUiSkin: (skin: UiSkin) => void;
  toggleUiSkin: () => void;
  setPaperPreset: (preset: PaperPresetId) => void;
  updateScanFilters: (patch: Partial<ScanFilterSettings>) => void;
  resetScanFilters: () => void;
  updateTypography: (patch: Partial<TypographySettings>) => void;
  updateInkRuler: (patch: Partial<InkRulerSettings>) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setAmbientMode: (mode: 'off' | 'rain' | 'library' | 'hearth') => void;
  setTranslationLang: (lang: string) => void;
}

export const FONT_FAMILY_CSS: Record<FontFamilyId, string> = {
  literata: "'Literata', Georgia, 'Palatino Linotype', serif",
  crimson: "'Crimson Pro', Georgia, serif",
  georgia: "Georgia, 'Times New Roman', serif",
  inter: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
};

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      uiSkin: 'lucid-glass',
      paperPreset: 'penguin-cream',
      scanFilters: DEFAULT_SCAN_FILTERS,
      typography: {
        fontFamily: 'literata',
        fontSizePx: 18,
        lineHeight: 1.62,
        maxMeasureCh: 62,
        fixationAnchor: false,
        alternateLineTint: false,
      },
      inkRuler: {
        enabled: false,
        mode: 'spotlight',
        positionRatio: 0.42,
        bandHeightPx: 74,
        dimStrength: 0.42,
      },
      soundEnabled: false,
      ambientMode: 'off',
      translationLang: 'hi',

      setUiSkin: (uiSkin) => set({ uiSkin }),
      toggleUiSkin: () =>
        set((s) => ({
          uiSkin: s.uiSkin === 'lucid-glass' ? 'atelier-paper' : 'lucid-glass',
        })),
      setPaperPreset: (paperPreset) =>
        set((s) => ({
          paperPreset,
          scanFilters: {
            ...s.scanFilters,
            warmthOverlay: PAPER_PRESETS[paperPreset].warmthDefault,
          },
        })),
      updateScanFilters: (patch) =>
        set((s) => ({ scanFilters: { ...s.scanFilters, ...patch } })),
      resetScanFilters: () =>
        set((s) => ({
          scanFilters: {
            ...DEFAULT_SCAN_FILTERS,
            warmthOverlay: PAPER_PRESETS[s.paperPreset].warmthDefault,
          },
        })),
      updateTypography: (patch) =>
        set((s) => ({ typography: { ...s.typography, ...patch } })),
      updateInkRuler: (patch) =>
        set((s) => ({ inkRuler: { ...s.inkRuler, ...patch } })),
      setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
      setAmbientMode: (ambientMode) => set({ ambientMode }),
      setTranslationLang: (translationLang) => set({ translationLang }),
    }),
    {
      name: 'gnosapex-theme-preferences-v1',
    }
  )
);
