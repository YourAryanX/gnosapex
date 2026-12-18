export interface StripRegion {
  id: string;
  columnIndex: number;
  isFigureOrMath?: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface BandRange {
  y1: number;
  y2: number;
}

/**
 * Math- & Diagram-Safe XY-Cut Whitespace Slicer (100% client-side).
 *
 * 1. Scans every pixel row accurately so thin math symbols, fraction bars, subscripts,
 *    and diagram strokes are never overlooked.
 * 2. Checks first for a clean page-wide 2-column gutter; if blocked by wide diagrams/headers,
 *    splits into horizontal bands at major whitespace gaps (XY-Cut) so centered equations,
 *    wide tables, and full-width diagrams are NEVER sliced down the middle.
 * 3. Keeps contiguous tall blocks & boxed diagrams/equations intact as atomic strips.
 */
export function sliceCanvasIntoStrips(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  targetStripMaxHeight = 520
): StripRegion[] {
  if (width < 20 || height < 20) {
    return [{ id: 'strip-0', columnIndex: 0, x: 0, y: 0, width, height }];
  }

  const isInk = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    const lum = pixels[idx] * 0.299 + pixels[idx + 1] * 0.587 + pixels[idx + 2] * 0.114;
    return lum < 232;
  };

  // Step 1: Full-width horizontal ink profile
  const fullRowHasInk = new Uint8Array(height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isInk(x, y)) {
        fullRowHasInk[y] = 1;
        break;
      }
    }
  }

  let globalTop = 0;
  while (globalTop < height && !fullRowHasInk[globalTop]) globalTop++;
  let globalBottom = height - 1;
  while (globalBottom > globalTop && !fullRowHasInk[globalBottom]) globalBottom--;

  if (globalBottom - globalTop < 12) {
    return [{ id: 'strip-0', columnIndex: 0, x: 0, y: 0, width, height }];
  }

  // Helper: check whether a vertical band cleanly splits into 2 dense columns
  const detectBandColumns = (y1: number, y2: number): Array<{ x1: number; x2: number }> => {
    const bandH = y2 - y1;
    if (bandH < Math.max(36, Math.round(height * 0.045))) {
      return [{ x1: 0, x2: width }];
    }

    const colInkHits = new Uint32Array(width);
    for (let y = y1; y < y2; y++) {
      for (let x = 0; x < width; x++) {
        if (isInk(x, y)) colInkHits[x]++;
      }
    }

    const midStart = Math.floor(width * 0.34);
    const midEnd = Math.floor(width * 0.66);
    const minGutterWidth = Math.max(12, Math.floor(width * 0.022));

    let bestStart = -1;
    let bestLen = 0;
    let curStart = -1;

    for (let x = midStart; x <= midEnd; x++) {
      if (colInkHits[x] === 0) {
        if (curStart === -1) curStart = x;
      } else if (curStart !== -1) {
        const len = x - curStart;
        if (len > bestLen) {
          bestLen = len;
          bestStart = curStart;
        }
        curStart = -1;
      }
    }
    if (curStart !== -1 && midEnd - curStart > bestLen) {
      bestLen = midEnd - curStart;
      bestStart = curStart;
    }

    if (bestLen >= minGutterWidth && bestStart > 0) {
      const splitX = Math.floor(bestStart + bestLen / 2);
      let leftActiveCols = 0;
      let rightActiveCols = 0;
      for (let x = 0; x < splitX; x++) if (colInkHits[x] > 0) leftActiveCols++;
      for (let x = splitX; x < width; x++) if (colInkHits[x] > 0) rightActiveCols++;

      if (leftActiveCols > splitX * 0.25 && rightActiveCols > (width - splitX) * 0.25) {
        return [
          { x1: 0, x2: splitX },
          { x1: splitX, x2: width },
        ];
      }
    }
    return [{ x1: 0, x2: width }];
  };

  // If the entire page has a pure full-height 2-column gutter, preserve both columns intact top-to-bottom
  const pageCols = detectBandColumns(globalTop, globalBottom + 1);
  let bands: BandRange[];

  if (pageCols.length > 1) {
    bands = [{ y1: globalTop, y2: globalBottom + 1 }];
  } else {
    // Mixed/single-column page: split at major section/figure gaps (>= ~2.2% of page height)
    const minBandGap = Math.max(18, Math.round(height * 0.02));
    bands = [];
    let bandStart = globalTop;
    let blankRun = 0;

    for (let y = globalTop; y <= globalBottom; y++) {
      if (!fullRowHasInk[y]) {
        blankRun++;
      } else {
        if (blankRun >= minBandGap) {
          const prevEnd = y - blankRun;
          if (prevEnd > bandStart + 6) {
            bands.push({ y1: bandStart, y2: prevEnd });
          }
          bandStart = y;
        }
        blankRun = 0;
      }
    }
    if (globalBottom + 1 > bandStart + 6) {
      bands.push({ y1: bandStart, y2: globalBottom + 1 });
    }
  }

  const strips: StripRegion[] = [];
  let stripCounter = 0;

  // Helper: trim tight horizontal bounds inside a region with generous padding
  const trimHorizontalBounds = (
    x1: number,
    x2: number,
    y1: number,
    y2: number
  ): { x: number; width: number } => {
    let minX = x2 - 1;
    let maxX = x1;
    let found = false;
    for (let y = y1; y < y2; y += 2) {
      for (let x = x1; x < x2; x++) {
        if (isInk(x, y)) {
          found = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    if (!found || maxX <= minX) return { x: x1, width: x2 - x1 };
    const pad = Math.max(14, Math.round(width * 0.02));
    const tx1 = Math.max(x1, minX - pad);
    const tx2 = Math.min(x2, maxX + 1 + pad);
    return { x: tx1, width: Math.max(40, tx2 - tx1) };
  };

  // Detect if a region contains vertical graphic borders/brackets or tall continuous equation/figure strokes
  const regionHasGraphicOrMathStructure = (
    x1: number,
    x2: number,
    y1: number,
    y2: number,
    inkBlockHeights: number[]
  ): boolean => {
    const span = y2 - y1;
    if (span < 45) return false;

    const sorted = [...inkBlockHeights].sort((a, b) => a - b);
    const medianLineH = sorted.length > 0 ? sorted[Math.floor(sorted.length / 2)] : 24;
    if (inkBlockHeights.some((h) => h > Math.max(58, medianLineH * 2.8))) {
      return true;
    }

    // Check for long continuous vertical strokes (diagram boxes, tables, tall brackets, tree edges)
    let maxRunInCol = 0;
    for (let x = x1; x < x2; x += 2) {
      let run = 0;
      for (let y = y1; y < y2; y++) {
        if (isInk(x, y)) {
          run++;
          if (run > maxRunInCol) maxRunInCol = run;
        } else {
          run = 0;
        }
      }
      if (maxRunInCol >= Math.max(40, span * 0.45)) {
        return true;
      }
    }
    return false;
  };

  // Step 2 & 3: Process each band & column
  for (const band of bands) {
    const bandH = band.y2 - band.y1;
    const columnRanges = pageCols.length > 1 ? pageCols : detectBandColumns(band.y1, band.y2);

    columnRanges.forEach((col, columnIndex) => {
      const rowHasInk = new Uint8Array(bandH);
      for (let dy = 0; dy < bandH; dy++) {
        const y = band.y1 + dy;
        for (let x = col.x1; x < col.x2; x++) {
          if (isInk(x, y)) {
            rowHasInk[dy] = 1;
            break;
          }
        }
      }

      let topDy = 0;
      while (topDy < bandH && !rowHasInk[topDy]) topDy++;
      let bottomDy = bandH - 1;
      while (bottomDy > topDy && !rowHasInk[bottomDy]) bottomDy--;
      if (bottomDy - topDy < 8) return;

      const inkBlockHeights: number[] = [];
      const cleanCuts: number[] = [];
      let inkRun = 0;
      let gapRun = 0;

      for (let dy = topDy; dy <= bottomDy; dy++) {
        if (rowHasInk[dy]) {
          if (gapRun >= 5 && dy - gapRun > topDy) {
            cleanCuts.push(band.y1 + Math.floor(dy - gapRun / 2));
          }
          gapRun = 0;
          inkRun++;
        } else {
          if (inkRun > 0) {
            inkBlockHeights.push(inkRun);
            inkRun = 0;
          }
          gapRun++;
        }
      }
      if (inkRun > 0) inkBlockHeights.push(inkRun);

      const totalSpan = bottomDy - topDy + 1;
      const isFigureOrMath = regionHasGraphicOrMathStructure(
        col.x1,
        col.x2,
        band.y1 + topDy,
        band.y1 + bottomDy + 1,
        inkBlockHeights
      );

      if (
        totalSpan <= targetStripMaxHeight ||
        (isFigureOrMath && totalSpan <= targetStripMaxHeight * 1.45)
      ) {
        const y1 = Math.max(0, band.y1 + topDy - 12);
        const y2 = Math.min(height, band.y1 + bottomDy + 14);
        const hb = trimHorizontalBounds(col.x1, col.x2, y1, y2);
        strips.push({
          id: `strip-${stripCounter++}`,
          columnIndex,
          isFigureOrMath,
          x: hb.x,
          y: y1,
          width: hb.width,
          height: y2 - y1,
        });
        return;
      }

      let sliceStart = Math.max(0, band.y1 + topDy - 12);
      let lastCut = sliceStart;

      for (const cut of cleanCuts) {
        if (cut - sliceStart >= targetStripMaxHeight) {
          const endY = lastCut > sliceStart + 60 ? lastCut : cut;
          const y2 = Math.min(height, endY + 8);
          const hb = trimHorizontalBounds(col.x1, col.x2, sliceStart, y2);
          strips.push({
            id: `strip-${stripCounter++}`,
            columnIndex,
            isFigureOrMath,
            x: hb.x,
            y: sliceStart,
            width: hb.width,
            height: Math.max(40, y2 - sliceStart),
          });
          sliceStart = Math.max(0, endY - 10);
          lastCut = cut;
        } else {
          lastCut = cut;
        }
      }

      const finalEnd = Math.min(height, band.y1 + bottomDy + 14);
      if (finalEnd - sliceStart > 16) {
        const hb = trimHorizontalBounds(col.x1, col.x2, sliceStart, finalEnd);
        strips.push({
          id: `strip-${stripCounter++}`,
          columnIndex,
          isFigureOrMath,
          x: hb.x,
          y: sliceStart,
          width: hb.width,
          height: finalEnd - sliceStart,
        });
      }
    });
  }

  if (strips.length === 0) {
    return [{ id: 'strip-0', columnIndex: 0, x: 0, y: 0, width, height }];
  }

  return strips;
}
