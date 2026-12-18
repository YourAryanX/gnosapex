import { describe, expect, it } from 'vitest';
import { applyScanRescue, computeContentBoundingBox } from '../vision/scanAlgorithm';
import { sliceCanvasIntoStrips } from '../vision/stripSlicer';

function createSyntheticImage(width: number, height: number, fillGray: number): Uint8ClampedArray {
  const arr = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    arr[i * 4] = fillGray;
    arr[i * 4 + 1] = fillGray;
    arr[i * 4 + 2] = fillGray;
    arr[i * 4 + 3] = 255;
  }
  return arr;
}

function drawRect(
  pixels: Uint8ClampedArray,
  imgW: number,
  x: number,
  y: number,
  w: number,
  h: number,
  gray: number
) {
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      const idx = (py * imgW + px) * 4;
      pixels[idx] = gray;
      pixels[idx + 1] = gray;
      pixels[idx + 2] = gray;
      pixels[idx + 3] = 255;
    }
  }
}

describe('Camera-Scan Rescue & Strip Slicer', () => {
  it('removes shadowed gray paper background while preserving dark ink strokes', () => {
    const w = 80;
    const h = 80;
    // Dim uneven gray background (145) with dark ink stroke (25)
    const pixels = createSyntheticImage(w, h, 145);
    drawRect(pixels, w, 24, 30, 30, 6, 25);

    applyScanRescue(pixels, w, h, {
      thresholdSensitivity: 14,
      inkDensity: 1.0,
      autoCropMargins: false,
    });

    // Background corner should be brightened to 255 pure paper
    expect(pixels[0]).toBe(255);
    // Center of ink block should remain dark
    const inkIdx = (33 * w + 38) * 4;
    expect(pixels[inkIdx]).toBeLessThan(80);
  });

  it('auto-crops outer blank margins to maximize mobile reading area', () => {
    const w = 120;
    const h = 120;
    const pixels = createSyntheticImage(w, h, 255);
    drawRect(pixels, w, 30, 25, 60, 70, 20);

    const crop = computeContentBoundingBox(pixels, w, h);
    expect(crop.x).toBeGreaterThan(15);
    expect(crop.width).toBeLessThan(90);
    expect(crop.height).toBeLessThan(95);
  });

  it('slices a two-column page into separate column strips cleanly', () => {
    const w = 200;
    const h = 160;
    const pixels = createSyntheticImage(w, h, 255);
    // Left column text lines (x: 10..80)
    drawRect(pixels, w, 10, 20, 70, 12, 20);
    drawRect(pixels, w, 10, 48, 70, 12, 20);
    // Right column text lines (x: 120..190) — leaving central gutter at x: 80..120
    drawRect(pixels, w, 120, 20, 70, 12, 20);
    drawRect(pixels, w, 120, 48, 70, 12, 20);

    const strips = sliceCanvasIntoStrips(pixels, w, h, 200);
    expect(strips.length).toBe(2);
    expect(strips[0].columnIndex).toBe(0);
    expect(strips[1].columnIndex).toBe(1);
    expect(strips[1].x).toBeGreaterThan(80);
  });

  it('keeps a wide diagram intact above two-column text (XY-cut protection)', () => {
    const w = 300;
    const h = 360;
    const pixels = createSyntheticImage(w, h, 255);

    // Top band: wide diagram box spanning x: 30..270, y: 20..120 (crosses the center!)
    drawRect(pixels, w, 30, 20, 240, 4, 20); // top border
    drawRect(pixels, w, 30, 116, 240, 4, 20); // bottom border
    drawRect(pixels, w, 30, 20, 4, 100, 20); // left border
    drawRect(pixels, w, 266, 20, 4, 100, 20); // right border
    drawRect(pixels, w, 120, 58, 60, 14, 20); // center label inside diagram

    // Major whitespace gap y: 120..150, then 2-column text below y: 150..290
    drawRect(pixels, w, 20, 155, 110, 14, 20);
    drawRect(pixels, w, 20, 185, 110, 14, 20);
    drawRect(pixels, w, 20, 215, 110, 14, 20);

    drawRect(pixels, w, 170, 155, 110, 14, 20);
    drawRect(pixels, w, 170, 185, 110, 14, 20);
    drawRect(pixels, w, 170, 215, 110, 14, 20);

    const strips = sliceCanvasIntoStrips(pixels, w, h, 260);
    // Strip 0: the complete intact diagram spanning wide across center
    expect(strips[0].width).toBeGreaterThan(220);
    expect(strips[0].isFigureOrMath).toBe(true);
    // Followed by left column strip and right column strip
    const lowerCols = strips.slice(1);
    expect(lowerCols.length).toBe(2);
    expect(lowerCols[0].columnIndex).toBe(0);
    expect(lowerCols[1].columnIndex).toBe(1);
  });
});
