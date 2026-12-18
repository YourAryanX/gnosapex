import type { ReflowBlock, TypographySettings } from '../../types/reader';
import { FONT_FAMILY_CSS } from '../../store/useThemeStore';

export interface FolioPage {
  index: number;
  blocks: ReflowBlock[];
  firstBlockIndex: number;
  sourcePage?: number;
}

/**
 * Splits oversized text blocks cleanly on sentence/word boundaries so no paragraph
 * ever overflows a small mobile screen or forces internal page scrolling.
 */
function splitLongText(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];

  const parts: string[] = [];
  let remaining = text;

  while (remaining.length > maxChars) {
    const slice = remaining.slice(0, maxChars);
    // Prefer splitting at sentence end, then whitespace
    let breakAt = Math.max(
      slice.lastIndexOf('. '),
      slice.lastIndexOf('! '),
      slice.lastIndexOf('? ')
    );
    if (breakAt > maxChars * 0.45) {
      breakAt += 1; // keep punctuation on earlier page
    } else {
      breakAt = slice.lastIndexOf(' ');
      if (breakAt <= maxChars * 0.3) {
        breakAt = maxChars;
      }
    }
    parts.push(remaining.slice(0, breakAt).trim());
    remaining = remaining.slice(breakAt).trim();
  }

  if (remaining.length > 0) {
    parts.push(remaining);
  }
  return parts;
}

/**
 * Measures blocks against the exact available page dimensions in an offscreen
 * container and packs them into crisp, zero-scroll Folio Pages.
 */
export function paginateBlocksForViewport(
  rawBlocks: ReflowBlock[],
  availableWidthPx: number,
  availableHeightPx: number,
  typography: TypographySettings
): FolioPage[] {
  if (rawBlocks.length === 0) {
    return [{ index: 0, blocks: [], firstBlockIndex: 0 }];
  }

  const safeWidth = Math.max(240, Math.min(availableWidthPx, typography.maxMeasureCh * typography.fontSizePx * 0.62));
  const safeHeight = Math.max(220, availableHeightPx);

  // Estimate comfortable max characters per single page to pre-split giant paragraphs
  const charsPerLine = Math.max(28, Math.floor(safeWidth / (typography.fontSizePx * 0.52)));
  const linesPerPage = Math.max(6, Math.floor(safeHeight / (typography.fontSizePx * typography.lineHeight)));
  const maxBlockChars = Math.max(180, Math.floor(charsPerLine * linesPerPage * 0.78));

  const expanded: Array<{ block: ReflowBlock; origIndex: number }> = [];
  rawBlocks.forEach((b, origIndex) => {
    if ((b.type === 'p' || b.type === 'blockquote') && b.text && b.text.length > maxBlockChars) {
      const chunks = splitLongText(b.text, maxBlockChars);
      chunks.forEach((chunk, cIdx) => {
        expanded.push({
          origIndex,
          block: {
            ...b,
            id: `${b.id}-part-${cIdx}`,
            text: chunk,
          },
        });
      });
    } else {
      expanded.push({ origIndex, block: b });
    }
  });

  // If DOM isn't available (e.g. unit tests), use fast deterministic metric packing
  if (typeof document === 'undefined') {
    return heuristicPaginate(expanded, charsPerLine, linesPerPage);
  }

  // Create offscreen measurer matching exact reader typography
  const measurer = document.createElement('div');
  measurer.style.position = 'fixed';
  measurer.style.left = '-99999px';
  measurer.style.top = '0';
  measurer.style.visibility = 'hidden';
  measurer.style.pointerEvents = 'none';
  measurer.style.width = `${safeWidth}px`;
  measurer.style.fontFamily = FONT_FAMILY_CSS[typography.fontFamily];
  measurer.style.fontSize = `${typography.fontSizePx}px`;
  measurer.style.lineHeight = String(typography.lineHeight);
  measurer.style.boxSizing = 'border-box';

  const els: HTMLElement[] = expanded.map(({ block }) => {
    const el = document.createElement('div');
    el.style.margin = '0';
    el.style.padding = '0';
    if (block.type === 'h1') {
      el.style.fontSize = `${Math.round(typography.fontSizePx * 1.45)}px`;
      el.style.fontWeight = '600';
      el.style.lineHeight = '1.25';
      el.style.paddingTop = '8px';
      el.style.paddingBottom = '12px';
      el.textContent = block.text || '';
    } else if (block.type === 'h2' || block.type === 'h3') {
      el.style.fontSize = `${Math.round(typography.fontSizePx * 1.2)}px`;
      el.style.fontWeight = '600';
      el.style.lineHeight = '1.3';
      el.style.paddingTop = '6px';
      el.style.paddingBottom = '10px';
      el.textContent = block.text || '';
    } else if (block.type === 'hr') {
      el.style.height = '24px';
    } else if (block.type === 'image') {
      el.style.height = `${Math.min(240, Math.round(safeHeight * 0.45))}px`;
      el.style.paddingBottom = '12px';
    } else if (block.type === 'blockquote') {
      el.style.paddingLeft = '14px';
      el.style.paddingBottom = '14px';
      el.style.fontStyle = 'italic';
      el.textContent = block.text || '';
    } else {
      el.style.paddingBottom = `${Math.round(typography.fontSizePx * 0.72)}px`;
      el.textContent = block.text || '';
    }
    measurer.appendChild(el);
    return el;
  });

  document.body.appendChild(measurer);
  const heights = els.map((el) => el.getBoundingClientRect().height || typography.fontSizePx * typography.lineHeight);
  document.body.removeChild(measurer);

  const pages: FolioPage[] = [];
  let curBlocks: ReflowBlock[] = [];
  let curHeight = 0;
  let firstOrigIdx = expanded[0].origIndex;

  for (let i = 0; i < expanded.length; i++) {
    const h = heights[i];
    const { block, origIndex } = expanded[i];

    // Keep headings paired with at least the next block when possible
    const isHeading = block.type === 'h1' || block.type === 'h2' || block.type === 'h3';
    const nextH = i + 1 < heights.length ? heights[i + 1] : 0;
    const orphanHeading = isHeading && curBlocks.length > 0 && curHeight + h + Math.min(nextH, 90) > safeHeight;

    if ((curBlocks.length > 0 && curHeight + h > safeHeight) || orphanHeading) {
      pages.push({
        index: pages.length,
        blocks: curBlocks,
        firstBlockIndex: firstOrigIdx,
        sourcePage: curBlocks[0]?.sourcePage,
      });
      curBlocks = [];
      curHeight = 0;
      firstOrigIdx = origIndex;
    }

    curBlocks.push(block);
    curHeight += h;
  }

  if (curBlocks.length > 0) {
    pages.push({
      index: pages.length,
      blocks: curBlocks,
      firstBlockIndex: firstOrigIdx,
      sourcePage: curBlocks[0]?.sourcePage,
    });
  }

  return pages.length > 0 ? pages : [{ index: 0, blocks: [], firstBlockIndex: 0 }];
}

function heuristicPaginate(
  expanded: Array<{ block: ReflowBlock; origIndex: number }>,
  charsPerLine: number,
  linesPerPage: number
): FolioPage[] {
  const pages: FolioPage[] = [];
  let curBlocks: ReflowBlock[] = [];
  let usedLines = 0;
  let firstIdx = 0;

  for (const { block, origIndex } of expanded) {
    const textLen = block.text?.length ?? 40;
    const estLines =
      block.type === 'hr'
        ? 2
        : block.type === 'image'
          ? Math.ceil(linesPerPage * 0.45)
          : Math.max(1, Math.ceil(textLen / charsPerLine)) + 1;

    if (curBlocks.length > 0 && usedLines + estLines > linesPerPage) {
      pages.push({
        index: pages.length,
        blocks: curBlocks,
        firstBlockIndex: firstIdx,
        sourcePage: curBlocks[0]?.sourcePage,
      });
      curBlocks = [];
      usedLines = 0;
      firstIdx = origIndex;
    }
    curBlocks.push(block);
    usedLines += estLines;
  }

  if (curBlocks.length > 0) {
    pages.push({
      index: pages.length,
      blocks: curBlocks,
      firstBlockIndex: firstIdx,
      sourcePage: curBlocks[0]?.sourcePage,
    });
  }
  return pages;
}

/**
 * Formats a paragraph string into subtle fixation-anchor spans if the user enables
 * the optional Fixation Guide toggle.
 */
export function splitFixationWord(word: string): { head: string; tail: string } {
  const clean = word;
  if (clean.length <= 1) return { head: clean, tail: '' };
  if (clean.length <= 3) return { head: clean.slice(0, 1), tail: clean.slice(1) };
  const splitAt = Math.min(4, Math.ceil(clean.length * 0.42));
  return { head: clean.slice(0, splitAt), tail: clean.slice(splitAt) };
}
