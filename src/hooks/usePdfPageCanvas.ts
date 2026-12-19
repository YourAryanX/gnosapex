import { useEffect, useRef, useState } from 'react';
import { loadPdfProxy, type PdfDocumentProxy } from '../core/parsers/pdfParser';
import { scanClient, type ProcessedCanvasResult } from '../core/vision/scanClient';
import type { ScanFilterSettings } from '../types/reader';

export function usePdfDocument(buffer: ArrayBuffer | null, onError?: () => void, retry = 0) {
  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxy | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loaded: PdfDocumentProxy | null = null;

    if (!buffer) {
      setPdfDoc(null);
      return;
    }

    void loadPdfProxy(buffer)
      .then((doc) => {
        if (cancelled) {
          void doc.destroy();
          return;
        }
        loaded = doc;
        setPdfDoc(doc);
      })
      .catch(() => {
        if (!cancelled) onError?.();
      });

    return () => {
      cancelled = true;
      if (loaded) void loaded.destroy();
    };
  }, [buffer, onError, retry]);

  return pdfDoc;
}

export function resolveShouldRunScanRescue(
  filters: ScanFilterSettings,
  isScannedPdf?: boolean,
): boolean {
  const mode = filters.scanRescueMode ?? (filters.scanRescueEnabled ? 'auto' : 'off');
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return Boolean(isScannedPdf);
}

export function useProcessedPdfPage(
  pdfDoc: PdfDocumentProxy | null,
  bookId: string | undefined,
  pageNumber: number,
  scale: number,
  filters: ScanFilterSettings,
  isScannedPdf?: boolean,
) {
  const [result, setResult] = useState<ProcessedCanvasResult | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const activeTaskId = useRef(0);
  const runScanRescue = resolveShouldRunScanRescue(filters, isScannedPdf);

  useEffect(() => {
    if (!pdfDoc || !bookId) return;

    const taskId = ++activeTaskId.current;
    let cancelled = false;

    const renderPage = async (pNum: number): Promise<ProcessedCanvasResult | null> => {
      if (pNum < 1 || pNum > pdfDoc.numPages) return null;

      const cached = scanClient.getCached(bookId, pNum, scale, filters, runScanRescue);
      if (cached) return cached;

      const page = await pdfDoc.getPage(pNum);
      if (cancelled) return null;

      const viewport = page.getViewport({ scale });
      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = Math.max(1, Math.floor(viewport.width));
      rawCanvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = rawCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      if (cancelled) return null;

      return scanClient.processCanvas(bookId, pNum, scale, rawCanvas, filters, runScanRescue);
    };

    setIsRendering(true);
    void renderPage(pageNumber).then((res) => {
      if (!cancelled && taskId === activeTaskId.current && res) {
        setResult(res);
        setIsRendering(false);
        if (pageNumber + 1 <= pdfDoc.numPages) {
          void renderPage(pageNumber + 1);
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    pdfDoc,
    bookId,
    pageNumber,
    scale,
    runScanRescue,
    filters.thresholdSensitivity,
    filters.inkDensity,
    filters.autoCropMargins,
  ]);

  return { result, isRendering };
}
