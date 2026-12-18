export interface ScanRescueOptions {
  thresholdSensitivity: number; // e.g., 8..26 (higher = cleaner white background, lighter strokes)
  inkDensity: number; // 0.6..1.4
  autoCropMargins: boolean;
}

export interface CropBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Fast O(1)-per-pixel 2D Integral Image local adaptive thresholding.
 * Removes uneven camera shadows, yellowing gradients, vignette borders, and bleed-through
 * while preserving crisp anti-aliased ink edges for multiply compositing onto paper.
 */
export function applyScanRescue(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  options: ScanRescueOptions
): void {
  const total = width * height;
  if (total === 0) return;

  const gray = new Float32Array(total);
  for (let i = 0, j = 0; i < pixels.length; i += 4, j++) {
    gray[j] = pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
  }

  // Build 2D prefix sum (integral image)
  const integral = new Float64Array(total);
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      rowSum += gray[rowOffset + x];
      integral[rowOffset + x] = rowSum + (y > 0 ? integral[(y - 1) * width + x] : 0);
    }
  }

  const windowRadius = Math.max(9, Math.min(36, Math.floor(width / 32)));
  const tFactor = (100 - options.thresholdSensitivity) / 100;
  const softMargin = 14; // Anti-aliased transition band (avoids jagged 1-bit text)
  const inkMin = Math.max(12, Math.min(80, Math.round(32 / Math.max(0.5, options.inkDensity))));

  for (let y = 0; y < height; y++) {
    const y1 = Math.max(0, y - windowRadius);
    const y2 = Math.min(height - 1, y + windowRadius);
    const rowOffset = y * width;

    for (let x = 0; x < width; x++) {
      const x1 = Math.max(0, x - windowRadius);
      const x2 = Math.min(width - 1, x + windowRadius);

      const count = (x2 - x1 + 1) * (y2 - y1 + 1);
      const a = integral[y2 * width + x2];
      const b = x1 > 0 ? integral[y2 * width + (x1 - 1)] : 0;
      const c = y1 > 0 ? integral[(y1 - 1) * width + x2] : 0;
      const d = x1 > 0 && y1 > 0 ? integral[(y1 - 1) * width + (x1 - 1)] : 0;
      const localMean = (a - b - c + d) / count;

      const idx = rowOffset + x;
      const lum = gray[idx];
      const cutoff = localMean * tFactor;
      const pIdx = idx * 4;

      if (lum >= cutoff + softMargin) {
        // Pure paper background (will blend to paper preset via mix-blend-mode: multiply)
        pixels[pIdx] = 255;
        pixels[pIdx + 1] = 255;
        pixels[pIdx + 2] = 255;
      } else if (lum <= cutoff - softMargin) {
        // Solid foreground ink (neutral dark charcoal scaled by inkDensity)
        const inkVal = Math.max(inkMin, Math.min(95, Math.round((lum / Math.max(1, cutoff)) * 52)));
        pixels[pIdx] = inkVal;
        pixels[pIdx + 1] = inkVal;
        pixels[pIdx + 2] = inkVal;
      } else {
        // Smooth edge feathering so serif curves stay crisp
        const ratio = (lum - (cutoff - softMargin)) / (2 * softMargin);
        const val = Math.round(inkMin + ratio * (255 - inkMin));
        pixels[pIdx] = val;
        pixels[pIdx + 1] = val;
        pixels[pIdx + 2] = val;
      }
      pixels[pIdx + 3] = 255;
    }
  }
}

/**
 * Computes tight content bounds after background cleanup, stripping blank margins
 * and dark scanner edge artifacts.
 */
export function computeContentBoundingBox(
  pixels: Uint8ClampedArray,
  width: number,
  height: number
): CropBounds {
  if (width < 40 || height < 40) {
    return { x: 0, y: 0, width, height };
  }

  // Ignore extreme 2% outer scanner rim when hunting for ink content
  const rimX = Math.floor(width * 0.02);
  const rimY = Math.floor(height * 0.02);

  let minX = width - 1;
  let maxX = 0;
  let minY = height - 1;
  let maxY = 0;
  let inkFound = false;

  // Sample every 2nd pixel for instant speed
  for (let y = rimY; y < height - rimY; y += 2) {
    const rowOff = y * width;
    for (let x = rimX; x < width - rimX; x += 2) {
      const idx = (rowOff + x) * 4;
      if (pixels[idx] < 210) {
        inkFound = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (!inkFound || maxX - minX < width * 0.15 || maxY - minY < height * 0.1) {
    return { x: 0, y: 0, width, height };
  }

  const padX = Math.round(width * 0.025);
  const padY = Math.round(height * 0.02);

  const cx = Math.max(0, minX - padX);
  const cy = Math.max(0, minY - padY);
  const cw = Math.min(width - cx, maxX - cx + padX);
  const ch = Math.min(height - cy, maxY - cy + padY);

  return { x: cx, y: cy, width: cw, height: ch };
}
