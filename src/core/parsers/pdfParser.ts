import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ParsedDocumentMeta, ReflowBlock, TocEntry } from '../../types/reader';
import {
  isBareChapterCounter,
  isChapterLabelText,
  reconstructPageBlocks,
  type PdfTextGlyph,
} from './pdfReflowEngine';
import { detectPdfTextShift, isGarbledPdfText, shiftPdfText } from './pdfTextSanity';

export const PDF_PARSER_VERSION = 4;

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
  fileName: string,
  preview?: (meta: ParsedDocumentMeta) => void,
): Promise<{ meta: ParsedDocumentMeta; coverDataUrl?: string }> {
  const pdf = await loadPdfProxy(buffer);
  try {
    const pageCount = pdf.numPages;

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
          level: number,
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

    const blocks: ReflowBlock[] = [];
    const counts = new Map<string, Set<number>>();
    const fontCounts = new Map<number, number>();
    const fontSamples = new Map<string, string[]>();
    const key = (g: PdfTextGlyph, h: number) =>
      g.y > h * 0.92 || g.y < h * 0.08
        ? (g.y > h / 2 ? 'top' : 'bottom') + g.str.trim().replace(/^\d+$/, '#')
        : '';
    const sample = new Set(
      Array.from(
        { length: Math.min(pageCount, 16) },
        (_, i) => 1 + Math.floor((i * pageCount) / Math.min(pageCount, 16)),
      ),
    );
    async function extract(p: number) {
      const page = await pdf.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const glyphs: PdfTextGlyph[] = [];
      let complex = !!vp.rotation;
      for (const item of tc.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const [x, y] = vp.convertToViewportPoint(item.transform[4], item.transform[5]);
        if (item.dir === 'rtl' || Math.abs(item.transform[1]) > 0.1) complex = true;
        glyphs.push({
          str: item.str,
          x,
          y: vp.height - y,
          width: item.width || 1,
          height: item.height || 11,
          fontName: item.fontName,
        });
      }
      return { page, vp, glyphs, complex };
    }
    for (const p of sample) {
      const sampled = await extract(p).catch(() => null);
      if (!sampled) continue;
      const { glyphs, vp, page } = sampled;
      for (const g of glyphs) {
        const k = key(g, vp.height);
        if (k) {
          if (!counts.has(k)) counts.set(k, new Set());
          counts.get(k)!.add(p);
        }
        const size = Math.round(g.height);
        fontCounts.set(size, (fontCounts.get(size) ?? 0) + g.str.length);
        if (g.fontName) {
          let list = fontSamples.get(g.fontName);
          if (!list) {
            list = [];
            fontSamples.set(g.fontName, list);
          }
          if (list.length < 300) list.push(g.str);
        }
      }
      page.cleanup();
    }
    // Detect broken/shifted ToUnicode encoding per PDF font using pooled sample text
    const fontShifts = new Map<string, number | null>();
    for (const [name, list] of fontSamples) {
      fontShifts.set(name, detectPdfTextShift(list.join(' ')));
    }
    // Fallback dominant shift for short heading/italic fonts that share the same encoding bug
    const shiftTallies = new Map<number, number>();
    for (const d of fontShifts.values()) {
      if (d !== null) shiftTallies.set(d, (shiftTallies.get(d) ?? 0) + 1);
    }
    const dominantShift = Array.from(shiftTallies.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    const decodeGlyphs = (glyphs: PdfTextGlyph[]): PdfTextGlyph[] => {
      // Check any font not yet seen in the initial sample
      const localByFont = new Map<string, string[]>();
      for (const g of glyphs) {
        if (g.fontName && !fontShifts.has(g.fontName)) {
          let list = localByFont.get(g.fontName);
          if (!list) {
            list = [];
            localByFont.set(g.fontName, list);
          }
          list.push(g.str);
        }
      }
      for (const [name, list] of localByFont) {
        fontShifts.set(name, detectPdfTextShift(list.join(' ')));
      }
      const fallbackShift =
        dominantShift ?? detectPdfTextShift(glyphs.map((g) => g.str).join(' '));
      return glyphs.map((g) => {
        const specific = g.fontName ? fontShifts.get(g.fontName) ?? null : null;
        const delta =
          specific ?? (fallbackShift !== null && isGarbledPdfText(g.str) ? fallbackShift : null);
        return delta !== null ? { ...g, str: shiftPdfText(g.str, delta) } : g;
      });
    };
    const typical = Array.from(fontCounts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const native = toc.length > 0;
    const { OPS } = pdfjsLib;
    const images = new Set<number>([
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintImageMaskXObject,
      OPS.paintImageXObjectRepeat,
    ]);
    let textPages = 0;
    for (let p = 1; p <= pageCount; p++) {
      const original: ReflowBlock = {
        id: 'original-' + p,
        type: 'image',
        sourcePage: p,
        breakBefore: true,
      };
      try {
        const { page, vp, glyphs, complex } = await extract(p);
        const kept = glyphs.filter((g) => {
          if (g.str.length > 60 || /^(chapter|part)\b/i.test(g.str)) return true;
          const k = key(g, vp.height);
          return !k || (counts.get(k)?.size ?? 0) < Math.max(3, sample.size * 0.35);
        });
        const ops = await page.getOperatorList();
        const hasImages = ops.fnArray.some((op) => images.has(op));
        const pathCount = ops.fnArray.filter((op) => op === OPS.constructPath).length;
        // Skip truly blank spacer pages (no text, no images, no meaningful vector art)
        if (kept.length === 0 && !hasImages && pathCount <= 2) {
          page.cleanup();
          continue;
        }
        const workingGlyphs = decodeGlyphs(kept);
        const decodedSampleText = workingGlyphs.map((g) => g.str).join(' ');
        const garbled = isGarbledPdfText(decodedSampleText);
        const visual = garbled || complex || hasImages || pathCount > 15;
        const compact =
          p <= 12 &&
          /copyright|ISBN|all rights reserved|cataloging-in-publication/i.test(decodedSampleText);
        const parts = visual
          ? []
          : reconstructPageBlocks(workingGlyphs, vp.width, vp.height, p, typical, compact);
        if (!parts.length) {
          blocks.push(original);
        } else {
          textPages++;
          const first = parts[0],
            prev = blocks.at(-1);
          if (compact || prev?.compact) first.breakBefore = true;
          if (
            prev?.type === 'p' &&
            first.type === 'p' &&
            !first.breakBefore &&
            prev.text &&
            first.text &&
            /\p{L}$/u.test(prev.text) &&
            /^\p{Ll}/u.test(first.text) &&
            !nativeStart(p)
          ) {
            // Keep a source marker for page navigation while joining a wrapped sentence.
            prev.text += ' ' + first.text;
            prev.sourceEndsAt = p;
            parts.shift();
          }
          for (const b of parts) {
            const entry = toc.find(
              (e) =>
                e.pageIndex === p - 1 && e.title.toLowerCase().trim() === b.text?.toLowerCase().trim(),
            );
            if (entry) {
              entry.blockIndex = blocks.length;
              b.type = entry.level === 1 ? 'h1' : 'h2';
              const prevBlock = blocks.at(-1);
              if (
                b.type === 'h1' &&
                prevBlock &&
                prevBlock.sourcePage === p &&
                prevBlock.text &&
                isChapterLabelText(prevBlock.text)
              ) {
                prevBlock.type = 'h1';
                prevBlock.chapterLabel = true;
              }
            }
            if (
              !native &&
              (b.type === 'h1' || b.type === 'h2') &&
              b.text &&
              !isBareChapterCounter(b.text)
            )
              toc.push({
                id: 'auto-' + b.id,
                title: b.text,
                level: b.type === 'h1' ? 1 : 2,
                pageIndex: p - 1,
                blockIndex: blocks.length,
              });
            blocks.push(b);
          }
        }
        page.cleanup();
      } catch {
        blocks.push(original);
      }
      if (p === 16 && pageCount > 24 && textPages && preview)
        preview({
          parserVersion: PDF_PARSER_VERSION,
          title: fileName,
          format: 'pdf',
          pageCount,
          isScannedPdf: false,
          toc: structuredClone(toc),
          blocks: structuredClone(blocks),
          pending: true,
        });
      if (p % 8 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    function nativeStart(p: number) {
      return native && toc.some((e) => e.pageIndex === p - 1);
    }
    const isScannedPdf = textPages === 0;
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

    return {
      meta: {
        parserVersion: PDF_PARSER_VERSION,
        title: docTitle,
        format: 'pdf',
        pageCount,
        isScannedPdf,
        toc,
        blocks,
      },
      coverDataUrl,
    };
  } finally {
    await pdf.destroy();
  }
}
