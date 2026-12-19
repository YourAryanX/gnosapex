import type { ScanFilterSettings } from '../../types/reader';
import { applyScanRescue, computeContentBoundingBox, type CropBounds } from './scanAlgorithm';
import type { ScanWorkerRequest, ScanWorkerResponse } from './scanWorker';

export interface ProcessedCanvasResult {
  canvas: HTMLCanvasElement;
  crop: CropBounds;
}

class ScanWorkerBridge {
  private worker: Worker | null = null;
  private reqId = 0;
  private pending = new Map<
    number,
    { resolve: (res: ScanWorkerResponse) => void; reject: (e: Error) => void }
  >();
  private cache = new Map<string, ProcessedCanvasResult>();
  private readonly maxCacheEntries = 14;

  private getWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.worker) {
      this.worker = new Worker(new URL('./scanWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onerror = () => {
        this.worker?.terminate();
        this.worker = null;
        for (const job of this.pending.values()) job.reject(new Error('Scan processing failed'));
        this.pending.clear();
      };
      this.worker.onmessage = (ev: MessageEvent<ScanWorkerResponse>) => {
        const resolver = this.pending.get(ev.data.id);
        if (resolver) {
          this.pending.delete(ev.data.id);
          resolver.resolve(ev.data);
        }
      };
    }
    return this.worker;
  }

  private cacheKey(
    docId: string,
    page: number,
    scale: number,
    filters: ScanFilterSettings,
    runScanRescue: boolean,
  ): string {
    return [
      docId,
      page,
      scale.toFixed(2),
      runScanRescue ? 1 : 0,
      filters.thresholdSensitivity,
      filters.inkDensity.toFixed(2),
      filters.autoCropMargins ? 1 : 0,
    ].join('|');
  }

  getCached(
    docId: string,
    page: number,
    scale: number,
    filters: ScanFilterSettings,
    runScanRescue: boolean,
  ): ProcessedCanvasResult | undefined {
    const key = this.cacheKey(docId, page, scale, filters, runScanRescue);
    const hit = this.cache.get(key);
    if (hit) {
      // Refresh LRU order
      this.cache.delete(key);
      this.cache.set(key, hit);
    }
    return hit;
  }

  async processCanvas(
    docId: string,
    page: number,
    scale: number,
    sourceCanvas: HTMLCanvasElement,
    filters: ScanFilterSettings,
    runScanRescue: boolean,
  ): Promise<ProcessedCanvasResult> {
    const key = this.cacheKey(docId, page, scale, filters, runScanRescue);
    const existing = this.getCached(docId, page, scale, filters, runScanRescue);
    if (existing) return existing;

    const width = sourceCanvas.width;
    const height = sourceCanvas.height;
    const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return { canvas: sourceCanvas, crop: { x: 0, y: 0, width, height } };
    }

    if (!runScanRescue) {
      // For crisp digital/vector math & diagram PDFs, keep lossless RGB & optionally trim whitespace margins
      const crop = filters.autoCropMargins
        ? computeContentBoundingBox(ctx.getImageData(0, 0, width, height).data, width, height)
        : { x: 0, y: 0, width, height };

      let outCanvas = sourceCanvas;
      if (crop.width < width || crop.height < height) {
        const cropped = document.createElement('canvas');
        cropped.width = crop.width;
        cropped.height = crop.height;
        const cCtx = cropped.getContext('2d');
        if (cCtx) {
          cCtx.drawImage(
            sourceCanvas,
            crop.x,
            crop.y,
            crop.width,
            crop.height,
            0,
            0,
            crop.width,
            crop.height,
          );
          outCanvas = cropped;
        }
      }

      const result: ProcessedCanvasResult = {
        canvas: outCanvas,
        crop,
      };
      this.storeCache(key, result);
      return result;
    }

    const imageData = ctx.getImageData(0, 0, width, height);
    const options = {
      thresholdSensitivity: filters.thresholdSensitivity,
      inkDensity: filters.inkDensity,
      autoCropMargins: filters.autoCropMargins,
    };

    const worker = this.getWorker();
    let processedBuffer: ArrayBuffer;
    let crop: CropBounds;

    if (worker) {
      const id = ++this.reqId;
      const req: ScanWorkerRequest = {
        id,
        width,
        height,
        buffer: imageData.data.buffer,
        options,
      };
      const res = await new Promise<ScanWorkerResponse>((resolve, reject) => {
        this.pending.set(id, { resolve, reject });
        worker.postMessage(req, [req.buffer]);
      });
      processedBuffer = res.buffer;
      crop = res.crop;
    } else {
      applyScanRescue(imageData.data, width, height, options);
      crop = options.autoCropMargins
        ? computeContentBoundingBox(imageData.data, width, height)
        : { x: 0, y: 0, width, height };
      processedBuffer = imageData.data.buffer;
    }

    const outCanvas = document.createElement('canvas');
    outCanvas.width = crop.width;
    outCanvas.height = crop.height;
    const outCtx = outCanvas.getContext('2d');

    if (outCtx) {
      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = width;
      fullCanvas.height = height;
      const fullCtx = fullCanvas.getContext('2d');
      if (fullCtx) {
        const clamped = new Uint8ClampedArray(processedBuffer);
        fullCtx.putImageData(new ImageData(clamped, width, height), 0, 0);
        outCtx.drawImage(
          fullCanvas,
          crop.x,
          crop.y,
          crop.width,
          crop.height,
          0,
          0,
          crop.width,
          crop.height,
        );
      }
    }

    const result = { canvas: outCanvas, crop };
    this.storeCache(key, result);
    return result;
  }

  private storeCache(key: string, result: ProcessedCanvasResult) {
    let pixels = result.canvas.width * result.canvas.height;
    for (const { canvas } of this.cache.values()) pixels += canvas.width * canvas.height;
    while (this.cache.size && (this.cache.size >= this.maxCacheEntries || pixels > 12000000)) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      const old = this.cache.get(oldestKey)!.canvas;
      pixels -= old.width * old.height;
      this.cache.delete(oldestKey);
    }
    this.cache.set(key, result);
  }

  clearDocCache(docId: string) {
    for (const k of this.cache.keys()) {
      if (k.startsWith(`${docId}|`)) {
        this.cache.delete(k);
      }
    }
  }
}

export const scanClient = new ScanWorkerBridge();
