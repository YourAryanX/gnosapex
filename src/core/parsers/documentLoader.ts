import type { BookRecord, DocumentFormat, ParsedDocumentMeta, ReadingMode } from '../../types/reader';
import { parseDocxDocument } from './docxParser';
import { parsePdfDocument } from './pdfParser';
import { parseTxtDocument } from './txtParser';

export function detectFormat(fileName: string): DocumentFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return 'txt';
  return null;
}

export async function parseDocumentBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  format: DocumentFormat,
  preview?: (meta: ParsedDocumentMeta) => void,
): Promise<{ meta: ParsedDocumentMeta; coverDataUrl?: string }> {
  if (format === 'txt') {
    return { meta: parseTxtDocument(buffer, fileName) };
  }
  if (format === 'docx') {
    return { meta: await parseDocxDocument(buffer, fileName) };
  }
  return parsePdfDocument(buffer, fileName, preview);
}

export function createNewBookRecord(
  fileName: string,
  fileSize: number,
  format: DocumentFormat,
  meta: ParsedDocumentMeta,
  coverDataUrl?: string,
  author?: string,
  fixedId?: string,
  hue?: number,
): BookRecord {
  const defaultMode: ReadingMode = format === 'pdf' && meta.isScannedPdf ? 'strip' : 'folio';

  const now = Date.now();
  return {
    id: fixedId || `book-${now}-${Math.random().toString(36).slice(2, 8)}`,
    title: meta.title || fileName.replace(/\.[^.]+$/, ''),
    author,
    format,
    fileSize,
    addedAt: now,
    lastOpenedAt: now,
    coverDataUrl,
    coverHue: hue ?? (fileName.charCodeAt(0) * 37) % 360,
    totalPagesEstimate: meta.pageCount,
    isScannedPdf: meta.isScannedPdf,
    lastMode: defaultMode,
    lastFolioPage: 0,
    lastPdfPage: 1,
    lastStripIndex: 0,
    progressPercent: 0,
    pagesReadToday: 0,
  };
}
