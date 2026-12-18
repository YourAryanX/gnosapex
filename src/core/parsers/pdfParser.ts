import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ParsedDocumentMeta, ReflowBlock, TocEntry } from '../../types/reader';
import { reconstructPageBlocks, type PdfTextGlyph } from './pdfReflowEngine';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PdfDocumentProxy = pdfjsLib.PDFDocumentProxy;

export async function loadPdfProxy(buffer: ArrayBuffer): Promise<PdfDocumentProxy> {
  const data = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data });
  return loadingTask.promise;
}

/**
 * Extracts PDF metadata, native TOC outline, cover thumbnail, and reflowable blocks
 * (auto-detecting whether the PDF is primarily camera-scanned/image-based).
 */
export async function parsePdfDocument(
  buffer: ArrayBuffer,
  fileName: string
): Promise<{ meta: ParsedDocumentMeta; coverDataUrl?: string }> {
  const pdf = await loadPdfProxy(buffer);
  const pageCount = pdf.numPages;

  // Sample first up to 5 pages to determine if PDF is scanned vs text-rich
  const sampleLimit = Math.min(pageCount, 5);
  let totalSampleChars = 0;

  for (let p = 1; p <= sampleLimit; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    for (const item of tc.items) {
      if ('str' in item) {
        totalSampleChars += item.str.trim().length;
      }
    }
  }

  const avgCharsPerPage = totalSampleChars / Math.max(1, sampleLimit);
  const isScannedPdf = avgCharsPerPage < 55;

  // Render crisp cover thumbnail from page 1
  let coverDataUrl: string | undefined;
  try {
    const firstPage = await pdf.getPage(1);
    const vp = firstPage.getViewport({ scale: 0.45 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(vp.width));
    canvas.height = Math.max(1, Math.floor(vp.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await firstPage.render({ canvasContext: ctx, viewport: vp }).promise;
      coverDataUrl = canvas.toDataURL('image/jpeg', 0.78);
    }
  } catch {
    coverDataUrl = undefined;
  }

  // Extract native PDF outline if available
  const toc: TocEntry[] = [];
  try {
    const outline = await pdf.getOutline();
    if (outline && outline.length > 0) {
      const walkOutline = async (
        items: Awaited<ReturnType<PdfDocumentProxy['getOutline']>>,
        level: number
      ) => {
        if (!items) return;
        for (const item of items) {
          let pageIndex: number | undefined;
          if (typeof item.dest === 'string') {
            const dest = await pdf.getDestination(item.dest);
            if (dest && dest[0]) {
              pageIndex = await pdf.getPageIndex(dest[0]);
            }
          } else if (Array.isArray(item.dest) && item.dest[0]) {
            pageIndex = await pdf.getPageIndex(item.dest[0]);
          }
          toc.push({
            id: `pdf-toc-${toc.length}`,
            title: item.title || 'Section',
            level,
            pageIndex,
          });
          if (item.items && item.items.length > 0 && level < 3) {
            await walkOutline(item.items, level + 1);
          }
        }
      };
      await walkOutline(outline, 1);
    }
  } catch {
    // Some PDFs have malformed outline destinations; ignore safely
  }

  // Build geometric reflow blocks if text-rich (cap initial synchronous parse at 120 pages for instant open)
  const blocks: ReflowBlock[] = [];
  if (!isScannedPdf) {
    const reflowLimit = Math.min(pageCount, 120);
    for (let p = 1; p <= reflowLimit; p++) {
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const glyphs: PdfTextGlyph[] = [];
      for (const item of tc.items) {
        if ('str' in item && item.str.length > 0) {
          glyphs.push({
            str: item.str,
            x: item.transform[4],
            y: item.transform[5],
            width: item.width,
            height: item.height || Math.abs(item.transform[3]) || 11,
            fontName: item.fontName,
          });
        }
      }
      const pageBlocks = reconstructPageBlocks(glyphs, vp.width, vp.height, p);
      for (const b of pageBlocks) {
        blocks.push(b);
        if (toc.length === 0 && (b.type === 'h1' || b.type === 'h2') && b.text) {
          toc.push({
            id: `pdf-auto-toc-${toc.length}`,
            title: b.text,
            level: b.type === 'h1' ? 1 : 2,
            pageIndex: p - 1,
            blockIndex: blocks.length - 1,
          });
        }
      }
    }
    if (pageCount > reflowLimit) {
      blocks.push({
        id: 'pdf-truncation-notice',
        type: 'blockquote',
        text: `Showing fast Folio reflow for the first ${reflowLimit} pages of ${pageCount}. Switch to Smart Strip or Original mode for full-length page access.`,
      });
    }
  }

  let docTitle = fileName.replace(/\.[^.]+$/, '');
  try {
    const meta = await pdf.getMetadata();
    const infoTitle = (meta.info as Record<string, unknown> | undefined)?.Title;
    if (typeof infoTitle === 'string' && infoTitle.trim().length > 2) {
      docTitle = infoTitle.trim();
    }
  } catch {
    // keep filename fallback
  }

  await pdf.destroy();

  return {
    meta: {
      title: docTitle,
      format: 'pdf',
      pageCount,
      isScannedPdf,
      toc,
      blocks,
    },
    coverDataUrl,
  };
}
