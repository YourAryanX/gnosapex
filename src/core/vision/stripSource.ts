import { OPS, Util, type PDFPageProxy } from 'pdfjs-dist';
import type { PdfDocumentProxy } from '../parsers/pdfParser';
import { analyze, type Hints, type Layout, type Rect, type Strip } from './stripSlicer';
import { scanClient } from './scanClient';
import type { ScanFilterSettings } from '../../types/reader';

export interface PageLayout extends Layout {
  page: number;
  ratio: number;
}
type Viewport = ReturnType<PDFPageProxy['getViewport']>;
function box(matrix: number[], bounds: number[]): Rect {
  const [x, y, x2, y2] = Util.getAxialAlignedBoundingBox(bounds, matrix);
  return { x, y, width: x2 - x, height: y2 - y };
}
async function geometry(page: PDFPageProxy, view: Viewport): Promise<Hints> {
  const [tc, ops] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
  const hints: Hints = { text: [], graphics: [], rtl: false };
  let rtl = 0;
  for (const t of tc.items) {
    if (!('str' in t) || !t.str.trim()) continue;
    if (t.dir === 'rtl') rtl++;
    const matrix = Util.transform(view.transform, t.transform);
    const h = Math.hypot(matrix[2], matrix[3]);
    if (Math.abs(matrix[1]) > h * 0.1 || matrix[0] < 0) {
      hints.uncertain = true;
      continue;
    }
    const caption = /^(?:fig(?:ure)?\.?|table|diagram|source|graph|chart)\s*[\d.:]/i.test(t.str);
    const math = /[\u2200-\u22ff\u00b1\u00f7\u2260]|^\s*\w+\s*=/.test(t.str);
    hints.text.push({
      x: matrix[4],
      y: matrix[5] - 0.82 * h,
      height: h,
      width: t.width * view.scale,
      caption,
      math,
    });
  }
  hints.rtl = rtl > hints.text.length / 2;
  const heights = hints.text.map((t) => t.height).sort((a, b) => a - b);
  const typical = heights[Math.floor(heights.length / 2)] || view.width / 46;
  for (const t of hints.text) t.heading = t.height > typical * 1.17;
  let matrix = view.transform;
  const stack: number[][] = [];
  const images = new Set<number>([
    OPS.paintImageXObject,
    OPS.paintInlineImageXObject,
    OPS.paintImageMaskXObject,
  ]);
  for (let i = 0; i < ops.fnArray.length; i++) {
    const op = ops.fnArray[i],
      args = ops.argsArray[i];
    if (op === OPS.save || op === OPS.paintFormXObjectBegin) {
      stack.push(matrix);
      if (op === OPS.paintFormXObjectBegin && args[0]) matrix = Util.transform(matrix, args[0]);
    } else if (op === OPS.restore || op === OPS.paintFormXObjectEnd)
      matrix = stack.pop() ?? view.transform;
    else if (op === OPS.transform) matrix = Util.transform(matrix, args);
    else if (images.has(op)) {
      const r = box(matrix, [0, 0, 1, 1]);
      if (r.width >= view.width * 0.87 && r.height >= view.height * 0.85) {
        hints.scanWidth = Number(args[1] ?? args[0]?.width) || view.width;
      } else if (Math.max(r.width, r.height) > typical) hints.graphics.push(r);
    } else if (op === OPS.constructPath && args[2]) {
      const r = box(matrix, args[2]);
      if (r.width >= view.width * 0.98 && r.height >= view.height * 0.98) continue;
      if (r.height > typical * 1.35 || r.width > typical * 2) {
        hints.graphics.push({ ...r, y: r.y - 2, height: r.height + 4 });
      }
    } else if (op === OPS.paintImageXObjectRepeat || op === OPS.paintInlineImageXObjectGroup)
      hints.uncertain = true;
  }
  if (hints.graphics.length > 256 || hints.text.length > 6000) hints.uncertain = true;
  return hints;
}

function analyzeAsync(image: ImageData, hints: Hints, signal: AbortSignal): Promise<Layout> {
  const { width, height, data: pixels } = image;
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    let worker: Worker;
    const stop = () => {
      worker?.terminate();
      signal.removeEventListener('abort', abort);
    };
    const abort = () => {
      stop();
      reject(signal.reason);
    };
    const fallback = () => {
      stop();
      try {
        resolve(analyze(pixels, width, height, { ...hints, uncertain: true }));
      } catch (e) {
        reject(e);
      }
    };
    try {
      worker = new Worker(new URL('./stripWorker.ts', import.meta.url), { type: 'module' });
      signal.addEventListener('abort', abort);
      worker.onmessage = (e) => {
        stop();
        resolve(e.data);
      };
      worker.onerror = fallback;
      worker.postMessage({ width, height, pixels, hints });
    } catch {
      fallback();
    }
  });
}
function surface(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas unavailable');
  return ctx;
}
async function draw(
  page: PDFPageProxy,
  viewport: Viewport,
  ctx: CanvasRenderingContext2D,
  signal: AbortSignal,
  transform?: number[],
) {
  signal.throwIfAborted();
  const task = page.render({ viewport, canvasContext: ctx, transform });
  const cancel = () => task.cancel();
  signal.addEventListener('abort', cancel);
  try {
    await task.promise;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
export async function readLayout(
  doc: PdfDocumentProxy,
  num: number,
  signal: AbortSignal,
): Promise<PageLayout> {
  const page = await doc.getPage(num);
  const base = page.getViewport({ scale: 1 });
  const ratio = Math.min(1000 / base.width, 1600 / base.height);
  const view = page.getViewport({ scale: ratio });
  const ctx = surface(view.width, view.height);
  await draw(page, view, ctx, signal);
  const hints = await geometry(page, view).catch(() => ({
    text: [],
    graphics: [],
    rtl: false,
    uncertain: true,
  }));
  const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.canvas.width = 0;
  const layout = await analyzeAsync(image, hints, signal);
  return { ...layout, page: num, ratio };
}
export function renderFactor(r: Strip, zoom: number, dpr: number) {
  return Math.min(
    r.scale * zoom * Math.max(1, dpr),
    4096 / Math.max(r.width, r.height),
    Math.sqrt(3200000 / (r.width * r.height)),
  );
}
export async function renderStrip(
  doc: PdfDocumentProxy,
  layout: PageLayout,
  r: Strip,
  zoom: number,
  filters: ScanFilterSettings,
  signal: AbortSignal,
) {
  const factor = renderFactor(r, zoom, window.devicePixelRatio);
  const page = await doc.getPage(layout.page);
  const ctx = surface(r.width * factor, r.height * factor);
  await draw(page, page.getViewport({ scale: layout.ratio * factor }), ctx, signal, [
    1,
    0,
    0,
    1,
    -r.x * factor,
    -r.y * factor,
  ]);
  const rescue =
    filters.scanRescueMode === 'on' ||
    (filters.scanRescueMode === 'auto' && layout.scanned && !layout.color && !r.isFigureOrMath);
  if (rescue) {
    const output = await scanClient.processCanvas(
      'strip-' +
        doc.fingerprints[0] +
        '|region|' +
        [r.x, r.y, r.width, r.height, ctx.canvas.width, ctx.canvas.height].join(','),
      layout.page,
      factor,
      ctx.canvas,
      { ...filters, autoCropMargins: false },
      true,
    );
    return output.canvas;
  }
  return ctx.canvas;
}
