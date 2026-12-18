import { applyScanRescue, computeContentBoundingBox, type ScanRescueOptions } from './scanAlgorithm';

export interface ScanWorkerRequest {
  id: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
  options: ScanRescueOptions;
}

export interface ScanWorkerResponse {
  id: number;
  width: number;
  height: number;
  crop: { x: number; y: number; width: number; height: number };
  buffer: ArrayBuffer;
}

self.onmessage = (event: MessageEvent<ScanWorkerRequest>) => {
  const { id, width, height, buffer, options } = event.data;
  const pixels = new Uint8ClampedArray(buffer);

  applyScanRescue(pixels, width, height, options);
  const crop = options.autoCropMargins
    ? computeContentBoundingBox(pixels, width, height)
    : { x: 0, y: 0, width, height };

  const response: ScanWorkerResponse = {
    id,
    width,
    height,
    crop,
    buffer: pixels.buffer,
  };

  (self as unknown as Worker).postMessage(response, [pixels.buffer]);
};
