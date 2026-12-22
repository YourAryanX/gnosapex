import { describe, expect, it } from 'vitest';
import { decodeTxtBytes, parseTxtDocument } from '../parsers/txtParser';
import { reconstructPageBlocks, splitIntoColumns, type PdfTextGlyph } from '../parsers/pdfReflowEngine';
import { detectPdfTextShift, isGarbledPdfText, shiftPdfText } from '../parsers/pdfTextSanity';

describe('TXT Parser & Encoding Detection', () => {
  it('decodes UTF-8 BOM and extracts chapters + unwraps hard-wrapped paragraphs', () => {
    const sample =
      '\uFEFFChapter 1: The Beginning\n\n' +
      'This is a long sentence that was wrapped at\n' +
      'seventy characters for an older screen.\n\n' +
      'Second paragraph here.\n';
    const bytes = new TextEncoder().encode(sample);
    const meta = parseTxtDocument(bytes.buffer, 'novel.txt');

    expect(meta.title).toBe('novel');
    expect(meta.toc.length).toBe(1);
    expect(meta.toc[0].title).toBe('Chapter 1: The Beginning');
    expect(meta.blocks[0].type).toBe('h1');
    expect(meta.blocks[1].text).toBe(
      'This is a long sentence that was wrapped at seventy characters for an older screen.'
    );
    expect(meta.blocks[2].text).toBe('Second paragraph here.');
  });

  it('decodes UTF-16 LE BOM cleanly', () => {
    const str = 'Hello World';
    const buf = new ArrayBuffer(2 + str.length * 2);
    const view = new Uint8Array(buf);
    view[0] = 0xff;
    view[1] = 0xfe;
    for (let i = 0; i < str.length; i++) {
      view[2 + i * 2] = str.charCodeAt(i);
      view[2 + i * 2 + 1] = 0;
    }
    expect(decodeTxtBytes(buf)).toBe('Hello World');
  });
});

describe('PDF Geometric Reflow Engine', () => {
  it('detects two columns cleanly and reconstructs reading order left-col then right-col', () => {
    const pageW = 600;
    const pageH = 800;
    const glyphs: PdfTextGlyph[] = [
      // Left column (x ~ 50..240)
      { str: 'Left', x: 50, y: 700, width: 30, height: 11 },
      { str: 'column', x: 85, y: 700, width: 45, height: 11 },
      { str: 'line', x: 50, y: 684, width: 28, height: 11 },
      { str: 'two.', x: 83, y: 684, width: 25, height: 11 },
      { str: 'More', x: 50, y: 668, width: 30, height: 11 },
      { str: 'left', x: 85, y: 668, width: 24, height: 11 },
      // Right column (x ~ 340..530)
      { str: 'Right', x: 340, y: 700, width: 34, height: 11 },
      { str: 'column', x: 380, y: 700, width: 45, height: 11 },
      { str: 'line', x: 340, y: 684, width: 28, height: 11 },
      { str: 'two.', x: 374, y: 684, width: 25, height: 11 },
      { str: 'End', x: 340, y: 668, width: 25, height: 11 },
      { str: 'right.', x: 370, y: 668, width: 35, height: 11 },
    ];

    const cols = splitIntoColumns(glyphs, pageW);
    expect(cols.length).toBe(2);

    const blocks = reconstructPageBlocks(glyphs, pageW, pageH, 1);
    expect(blocks.length).toBe(2);
    expect(blocks[0].text).toContain('Left column line two');
    expect(blocks[1].text).toContain('Right column line two');
  });

  it('rejoins hyphenated words broken across lines', () => {
    const glyphs: PdfTextGlyph[] = [
      { str: 'typo-', x: 50, y: 600, width: 40, height: 11 },
      { str: 'graphy', x: 50, y: 584, width: 48, height: 11 },
    ];
    const blocks = reconstructPageBlocks(glyphs, 400, 800, 1);
    expect(blocks[0].text).toBe('typography');
  });

  it('detects garbled shifted-ToUnicode PDF text while allowing normal prose', () => {
    const garbled =
      '3UHIDFH =(52 72 21( (9(5< 020(17 ,1 %86,1(66 KDSSHQV RQO\\ RQFH 7KH QH[W %LOO *DWHV ZLOO QRW EXLOG DQ RSHUDWLQJ V\\VWHP';
    const garbledWithStray =
      garbled + ' e \u0011 ,I \\RX DUH FRS\\LQJ WKHVH JX\\V \\RX DUHQ\u00b6W OHDUQLQJ IURP WKHP';
    const garbledWithControls =
      'KRZ WR GR WDNHV WKH ZRUOG IURP \u0013 WR \u0014\u0011 DGGLQJ PRUH RI VR';
    const normal =
      'Every moment in business happens only once. The next Bill Gates will not build an operating system. The next Larry Page or Sergey Brin won’t make a search engine.';
    const allCapsHeading = 'PREFACE: ZERO TO ONE — NOTES ON STARTUPS AND THE FUTURE';

    expect(isGarbledPdfText(garbled)).toBe(true);
    expect(isGarbledPdfText(garbledWithStray)).toBe(true);
    expect(isGarbledPdfText(garbledWithControls)).toBe(true);
    expect(isGarbledPdfText(normal)).toBe(false);
    expect(isGarbledPdfText(allCapsHeading)).toBe(false);

    expect(detectPdfTextShift(garbled)).toBe(29);
    expect(detectPdfTextShift(garbledWithStray)).toBe(29);
    expect(detectPdfTextShift(garbledWithControls)).toBe(29);
    expect(shiftPdfText(garbled, 29)).toContain('Preface ZERO TO ONE EVERY MOMENT IN BUSINESS happens only once');
    expect(shiftPdfText(garbledWithStray, 29)).toContain('aren’t learning from them');
    expect(shiftPdfText(garbledWithControls, 29)).toContain('from 0 to 1.');
    expect(shiftPdfText('enough\u00b2you', 29)).toBe('enough—you');
  });
});
