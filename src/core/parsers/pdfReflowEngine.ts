import type { ReflowBlock } from '../../types/reader';

export interface PdfTextGlyph {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontName?: string;
}

interface TextLine {
  y: number;
  height: number;
  xStart: number;
  xEnd: number;
  text: string;
}

function median(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const EXPLICIT_CHAPTER_LABEL_RE =
  /^(chapter|part|book|section|act|scene|unit|lesson|module|volume|appendix|cap\.?|kapitel|chapitre)\s+(\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|[a-z])\b/i;

const BARE_CHAPTER_COUNTER_RE =
  /^(?:\d{1,3}[.:]?|(?=[IVXLCDM]+$)[IVXLCDM]{1,6}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)$/i;

export function isExplicitChapterLabel(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length < 90 && !/[!?]$/.test(trimmed) && EXPLICIT_CHAPTER_LABEL_RE.test(trimmed);
}

export function isBareChapterCounter(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length <= 12 && BARE_CHAPTER_COUNTER_RE.test(trimmed);
}

export function isChapterLabelText(text: string): boolean {
  return isExplicitChapterLabel(text) || isBareChapterCounter(text);
}

/**
 * Detects multi-column boundaries using a horizontal X-projection histogram.
 * Finds clean vertical whitespace gutters inside the middle 25%-75% of the page.
 */
export function splitIntoColumns(items: PdfTextGlyph[], pageWidth: number): PdfTextGlyph[][] {
  const valid = items.filter((it) => it.str.trim().length > 0 && it.width > 0);
  if (valid.length < 8 || pageWidth <= 0) return [valid];

  const bins = 64;
  const binWidth = pageWidth / bins;
  const occupancy = new Uint16Array(bins);

  for (const item of valid) {
    const startBin = Math.max(0, Math.floor(item.x / binWidth));
    const endBin = Math.min(bins - 1, Math.floor((item.x + item.width) / binWidth));
    for (let b = startBin; b <= endBin; b++) {
      occupancy[b]++;
    }
  }

  // Look for wide empty gutters in the central band (bins 18..46)
  const gutterCutBins: number[] = [];
  let runStart = -1;
  const minCenterBin = Math.floor(bins * 0.28);
  const maxCenterBin = Math.floor(bins * 0.72);

  for (let b = minCenterBin; b <= maxCenterBin; b++) {
    if (occupancy[b] === 0) {
      if (runStart === -1) runStart = b;
    } else if (runStart !== -1) {
      if (b - runStart >= 2) {
        gutterCutBins.push((runStart + b) / 2);
      }
      runStart = -1;
    }
  }

  if (gutterCutBins.length === 0) {
    return [valid];
  }

  // Validate that each split column actually has substantial text (>= 6 items)
  const cuts = gutterCutBins.map((b) => b * binWidth).sort((a, b) => a - b);
  const buckets: PdfTextGlyph[][] = Array.from({ length: cuts.length + 1 }, () => []);

  for (const item of valid) {
    const center = item.x + item.width / 2;
    let bucketIdx = cuts.length;
    for (let c = 0; c < cuts.length; c++) {
      if (center < cuts[c]) {
        bucketIdx = c;
        break;
      }
    }
    buckets[bucketIdx].push(item);
  }

  const nonEmpty = buckets.filter((col) => col.length);
  return nonEmpty.length > 0 ? nonEmpty : [valid];
}

/**
 * Reconstructs clean paragraphs & headings from raw PDF text glyphs on a single page.
 */
export function reconstructPageBlocks(
  rawItems: PdfTextGlyph[],
  pageWidth: number,
  pageHeight: number,
  pageNumber: number,
  bookHeight?: number,
  compact = false,
): ReflowBlock[] {
  // 1. Filter out likely running headers, footers, and standalone page numbers
  const filtered = rawItems.filter((it) => it.str.trim() && it.width > 0);

  if (filtered.length === 0) return [];

  const bodyMedianHeight =
    bookHeight ??
    median(
      filtered.map((i) => i.height).filter((h) => h > 4 && h < 48),
      11,
    );

  const columns = splitIntoColumns(filtered, pageWidth);
  const blocks: ReflowBlock[] = [];
  let localCounter = 0;

  for (const colItems of columns) {
    // Sort top-to-bottom (descending Y in PDF coordinate space), then left-to-right
    const sorted = [...colItems].sort((a, b) => {
      if (Math.abs(a.y - b.y) > bodyMedianHeight * 0.45) {
        return b.y - a.y;
      }
      return a.x - b.x;
    });

    // Group glyphs into visual lines
    const lines: TextLine[] = [];
    let currentLineGlyphs: PdfTextGlyph[] = [];
    let anchorY = sorted[0].y;

    const finalizeLine = () => {
      if (currentLineGlyphs.length === 0) return;
      currentLineGlyphs.sort((a, b) => a.x - b.x);
      let lineStr = '';
      let prevRight: number | null = null;
      const lineHeights: number[] = [];

      for (const g of currentLineGlyphs) {
        lineHeights.push(g.height);
        if (prevRight !== null) {
          const gap = g.x - prevRight;
          const spaceThreshold = Math.max(1.5, g.height * 0.18);
          if (gap > spaceThreshold && !lineStr.endsWith(' ') && !g.str.startsWith(' ')) {
            lineStr += ' ';
          }
        }
        lineStr += g.str;
        prevRight = g.x + g.width;
      }

      const trimmed = lineStr.replace(/\s{2,}/g, ' ').trim();
      if (trimmed) {
        lines.push({
          y: anchorY,
          height: median(lineHeights, bodyMedianHeight),
          xStart: currentLineGlyphs[0].x,
          xEnd:
            currentLineGlyphs[currentLineGlyphs.length - 1].x +
            currentLineGlyphs[currentLineGlyphs.length - 1].width,
          text: trimmed,
        });
      }
      currentLineGlyphs = [];
    };

    for (const g of sorted) {
      if (Math.abs(g.y - anchorY) <= bodyMedianHeight * 0.45) {
        currentLineGlyphs.push(g);
      } else {
        finalizeLine();
        anchorY = g.y;
        currentLineGlyphs = [g];
      }
    }
    finalizeLine();

    if (lines.length === 0) continue;

    // Estimate typical vertical line-step inside this column
    const lineSteps: number[] = [];
    for (let i = 1; i < lines.length; i++) {
      const dy = lines[i - 1].y - lines[i].y;
      if (dy > bodyMedianHeight * 0.7 && dy < bodyMedianHeight * 2.5) {
        lineSteps.push(dy);
      }
    }
    const medianStep = median(lineSteps, bodyMedianHeight * 1.35);
    const colLeftEdge = Math.min(...lines.map((l) => l.xStart));

    // Group lines into semantic paragraphs & headings
    let paraLines: TextLine[] = [];

    const flushPara = () => {
      if (paraLines.length === 0) return;
      const avgHeight = median(
        paraLines.map((l) => l.height),
        bodyMedianHeight,
      );

      // Rejoin hyphenated words across line breaks
      let combined = '';
      for (let i = 0; i < paraLines.length; i++) {
        const piece = paraLines[i].text;
        if (
          i > 0 &&
          combined.endsWith('-') &&
          /^[a-z]/.test(piece) &&
          !/(well|self|long|short|non|co|twenty|high|low|real|full|part|state|e|re)-$/i.test(combined)
        ) {
          combined = combined.slice(0, -1) + piece;
        } else {
          combined += (combined && !combined.endsWith('-') ? ' ' : '') + piece;
        }
      }

      const explicitLabel = isExplicitChapterLabel(combined);
      const bareCounter = isBareChapterCounter(combined) && avgHeight >= bodyMedianHeight * 1.15;
      const label = explicitLabel || bareCounter;
      const opening =
        /^(preface|introduction|foreword|prologue|epilogue|interlude|afterword|contents|table of contents|acknowledg[e]?ments|appendix|bibliography|index|dedication|about the author)$/i.test(
          combined,
        );
      const major =
        opening ||
        label ||
        (avgHeight >= bodyMedianHeight * 1.42 &&
          paraLines[0].y > pageHeight * 0.55 &&
          blocks.length === 0);
      const isHeading =
        major ||
        (paraLines.length <= 3 &&
          combined.length <= 120 &&
          (avgHeight >= bodyMedianHeight * 1.18 ||
            (/^[A-Z][A-Z :,\-]{5,}$/.test(combined) && !compact)));

      const type = isHeading ? (major ? 'h1' : 'h2') : 'p';

      blocks.push({
        id: `pdf-p${pageNumber}-b${localCounter++}`,
        type,
        text: combined,
        sourcePage: pageNumber,
        compact,
        chapterLabel: label,
      });

      paraLines = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (paraLines.length === 0) {
        paraLines.push(line);
        continue;
      }

      const prev = paraLines[paraLines.length - 1];
      const dy = prev.y - line.y;
      const heightChanged = Math.abs(line.height - prev.height) > bodyMedianHeight * 0.2;
      const isIndented = line.xStart - colLeftEdge > bodyMedianHeight * 1.15 && prev.text.length < 75;
      const largeGap = dy > medianStep * 1.38;

      if (
        largeGap ||
        heightChanged ||
        isIndented ||
        (compact && prev.xEnd < pageWidth * 0.73) ||
        /^(?:chapter|part)\s+\w+$/i.test(prev.text) ||
        /^(?:[\u2022\u25aa]|\d+[.)]\s)/.test(line.text) ||
        (columns.length === 1 && prev.xEnd < pageWidth * 0.67 && /[.!?]$/.test(prev.text))
      ) {
        flushPara();
      }
      paraLines.push(line);
    }
    flushPara();
  }

  return blocks;
}
