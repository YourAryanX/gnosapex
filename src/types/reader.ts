export type DocumentFormat = 'pdf' | 'docx' | 'txt';

export type ReadingMode = 'folio' | 'strip' | 'original';

export type UiSkin = 'lucid-glass' | 'atelier-paper';

export type PaperPresetId =
  | 'penguin-cream'
  | 'aged-parchment'
  | 'moleskine-ivory'
  | 'sage-eyecare'
  | 'candlelight-amber'
  | 'charcoal-press';

export interface PaperPreset {
  id: PaperPresetId;
  name: string;
  subtitle: string;
  bg: string;
  surface: string;
  ink: string;
  inkMuted: string;
  accent: string;
  isDark: boolean;
  warmthDefault: number;
}

export interface ScanFilterSettings {
  scanRescueEnabled: boolean;
  scanRescueMode: 'auto' | 'on' | 'off';
  thresholdSensitivity: number; // 4 to 28 (default 14)
  inkDensity: number; // 0.6 to 1.4
  autoCropMargins: boolean;
  warmthOverlay: number; // 0 to 1
  grainOpacity: number; // 0 to 0.12
  spineShadow: boolean;
  pageBrightness: number; // 0.75 to 1.15
  pageContrast: number; // 0.8 to 1.35
}

export type FontFamilyId = 'literata' | 'crimson' | 'inter' | 'georgia';

export interface TypographySettings {
  fontFamily: FontFamilyId;
  fontSizePx: number;
  lineHeight: number;
  maxMeasureCh: number;
  fixationAnchor: boolean;
  alternateLineTint: boolean;
}

export interface InkRulerSettings {
  enabled: boolean;
  mode: 'spotlight' | 'ruler';
  positionRatio: number; // 0.08 to 0.92 vertical position
  bandHeightPx: number; // 36 to 140
  dimStrength: number; // 0.15 to 0.72
}

export interface TocEntry {
  id: string;
  title: string;
  level: number;
  pageIndex?: number; // 0-based PDF page or virtual index
  blockIndex?: number;
}

export type ReflowBlockType = 'h1' | 'h2' | 'h3' | 'p' | 'blockquote' | 'list-item' | 'hr' | 'image';

export interface Anchor {
  id: string;
  offset: number;
  sourcePage?: number;
}
export interface ReflowBlock {
  sourceEndsAt?: number;
  offset?: number;
  breakBefore?: boolean;
  chapterLabel?: boolean;
  compact?: boolean;
  id: string;
  type: ReflowBlockType;
  text?: string;
  html?: string;
  src?: string; // data URL for embedded images
  alt?: string;
  sourcePage?: number; // 1-based original PDF page
}

export interface StripPoint {
  x: number;
  y: number;
}
export interface BookmarkItem {
  stripPoint?: StripPoint;
  id: string;
  bookId: string;
  label: string;
  kind: 'ribbon' | 'dog-ear';
  mode: ReadingMode;
  anchor?: Anchor;
  pdfPage?: number;
  positionIndex: number; // folio page, strip index, or pdf page
  progressPercent: number;
  createdAt: number;
}

export type HighlightColor = 'amber' | 'sage' | 'terracotta' | 'slate';

export interface HighlightNote {
  id: string;
  bookId: string;
  start?: Anchor;
  end?: Anchor;
  quote: string;
  note?: string;
  color: HighlightColor;
  pageLabel: string;
  createdAt: number;
}

export interface BookRecord {
  id: string;
  title: string;
  author?: string;
  format: DocumentFormat;
  fileSize: number;
  addedAt: number;
  lastOpenedAt: number;
  coverDataUrl?: string;
  coverHue?: number;
  totalPagesEstimate: number;
  isScannedPdf?: boolean;
  anchor?: Anchor;
  lastMode: ReadingMode;
  lastFolioPage: number;
  lastPdfPage: number; // 1-based
  lastStripIndex: number;
  stripPoint?: StripPoint;
  stripZoom?: number;
  progressPercent: number;
  pagesReadToday: number;
}

export interface ZoomLockState {
  locked: boolean;
  scale: number;
  offsetXRatio: number; // normalized scroll/pan X ratio across page turns
  offsetYRatio: number;
  activeColumnIndex: number | null;
}

export interface ParsedDocumentMeta {
  pending?: boolean;
  parserVersion?: number;
  title: string;
  format: DocumentFormat;
  pageCount: number;
  isScannedPdf: boolean;
  toc: TocEntry[];
  blocks: ReflowBlock[];
}
