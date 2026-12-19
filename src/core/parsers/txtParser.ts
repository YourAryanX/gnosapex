import jschardet from 'jschardet';
import type { ParsedDocumentMeta, ReflowBlock, TocEntry } from '../../types/reader';

/**
 * Decodes raw .txt bytes accurately across UTF-8, UTF-16, Windows-1252, and ISO-8859-1.
 */
export function decodeTxtBytes(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);

  // Check BOMs first for instant deterministic decoding
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes);
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }

  // Try strict UTF-8 first
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Fall back to byte-distribution detection via jschardet on a representative sample
    const sampleSize = Math.min(bytes.length, 24576);
    let binarySample = '';
    for (let i = 0; i < sampleSize; i++) {
      binarySample += String.fromCharCode(bytes[i]);
    }
    const detected = jschardet.detect(binarySample);
    const encoding =
      detected?.encoding && detected.confidence > 0.5 ? detected.encoding : 'windows-1252';
    try {
      return new TextDecoder(encoding).decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }
}

const CHAPTER_REGEX =
  /^(#{1,3}\s+.+|(?:chapter|part|book|section|act|epilogue|prologue|preface)\b[\s:.\-–—\dIVXLC]*.*)$/i;

/**
 * Parses a plain text file into reflowable semantic blocks with smart line-unwrapping
 * (handles Gutenberg/fixed-column 72-char wrapped lines) and chapter extraction.
 */
export function parseTxtDocument(buffer: ArrayBuffer, fileName: string): ParsedDocumentMeta {
  const raw = decodeTxtBytes(buffer).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = raw.split('\n');

  const blocks: ReflowBlock[] = [];
  const toc: TocEntry[] = [];
  let currentParaLines: string[] = [];
  let blockCounter = 0;

  const flushParagraph = () => {
    if (currentParaLines.length === 0) return;
    const preserve = currentParaLines.length >= 3 && currentParaLines.every((l) => l.length < 45);
    const joined = currentParaLines
      .map((l) => l.trim())
      .join(preserve ? '\n' : ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (joined.length > 0) {
      const id = `txt-b-${blockCounter++}`;
      blocks.push({ id, type: 'p', text: joined });
    }
    currentParaLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.length === 0) {
      flushParagraph();
      continue;
    }

    if (/^[-*_]{3,}$/.test(trimmed)) {
      flushParagraph();
      blocks.push({ id: `txt-b-${blockCounter++}`, type: 'hr' });
      continue;
    }

    // Detect chapter/markdown headings on standalone lines
    const prevBlank = i === 0 || lines[i - 1].trim().length === 0;
    const nextBlank = i === lines.length - 1 || lines[i + 1].trim().length === 0;
    const isMarkdownHeading = /^#{1,3}\s+/.test(trimmed);
    const isChapterLine =
      trimmed.length <= 90 &&
      (isMarkdownHeading || (prevBlank && nextBlank && CHAPTER_REGEX.test(trimmed)));

    if (
      isChapterLine ||
      /^(foreword|preface|introduction|acknowledgements|prologue|epilogue|contents|dedication)$/i.test(
        trimmed,
      )
    ) {
      flushParagraph();
      const cleanTitle = trimmed.replace(/^#{1,3}\s+/, '').trim();
      const level = trimmed.startsWith('###') ? 3 : trimmed.startsWith('##') ? 2 : 1;
      const type = level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3';
      const id = `txt-b-${blockCounter++}`;
      blocks.push({ id, type, text: cleanTitle });
      toc.push({
        id: `toc-${toc.length}`,
        title: cleanTitle,
        level,
        blockIndex: blocks.length - 1,
      });
      continue;
    }

    // Preserve dialogue or indented lines as new paragraph starts if previous line ended with punctuation
    const startsIndented = /^\s{2,}/.test(line) && currentParaLines.length > 0;
    if (startsIndented) {
      flushParagraph();
    }

    currentParaLines.push(trimmed);
  }

  flushParagraph();

  const cleanFileName = fileName.replace(/\.[^.]+$/, '');
  const estimatedPages = Math.max(1, Math.ceil(blocks.length / 7));

  return {
    title: cleanFileName || 'Untitled Text',
    format: 'txt',
    pageCount: estimatedPages,
    isScannedPdf: false,
    toc,
    blocks,
  };
}
