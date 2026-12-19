import mammoth from 'mammoth';
import type { ParsedDocumentMeta, ReflowBlock, TocEntry } from '../../types/reader';

/**
 * Converts a .docx file client-side via Mammoth into clean, reflowable semantic blocks
 * while preserving headings, lists, blockquotes, and embedded images.
 */
export async function parseDocxDocument(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<ParsedDocumentMeta> {
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer.slice(0) });
  const html = result.value || '';

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild;

  const blocks: ReflowBlock[] = [];
  const toc: TocEntry[] = [];
  let counter = 0;

  const pushBlock = (block: Omit<ReflowBlock, 'id'>) => {
    const id = `docx-b-${counter++}`;
    blocks.push({ id, ...block });
    return id;
  };

  if (root) {
    const walk = (el: Element) => {
      const tag = el.tagName.toLowerCase();

      if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
        const text = (el.textContent || '').trim();
        if (text) {
          const level = tag === 'h1' ? 1 : tag === 'h2' ? 2 : 3;
          const type = level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3';
          pushBlock({ type, text });
          toc.push({
            id: `toc-${toc.length}`,
            title: text,
            level,
            blockIndex: blocks.length - 1,
          });
        }
        return;
      }

      if (tag === 'blockquote') {
        const text = (el.textContent || '').trim();
        if (text) pushBlock({ type: 'blockquote', text });
        return;
      }

      if (tag === 'ul' || tag === 'ol') {
        const items = el.querySelectorAll(':scope > li');
        items.forEach((li, idx) => {
          const text = (li.textContent || '').trim();
          if (text) {
            const prefix = tag === 'ol' ? `${idx + 1}. ` : '• ';
            pushBlock({ type: 'list-item', text: `${prefix}${text}` });
          }
        });
        return;
      }

      if (tag === 'img') {
        const src = el.getAttribute('src');
        if (src) {
          pushBlock({
            type: 'image',
            src,
            alt: el.getAttribute('alt') || 'Document illustration',
          });
        }
        return;
      }

      if (tag === 'hr') {
        pushBlock({ type: 'hr' });
        return;
      }

      if (tag === 'table') {
        for (const row of Array.from(el.querySelectorAll('tr'))) {
          pushBlock({
            type: 'p',
            compact: true,
            text: Array.from(row.children)
              .map((c) => c.textContent)
              .join('  |  '),
          });
        }
        return;
      }
      if (tag === 'p') {
        let text = '';
        const flush = () => {
          if (text.trim()) pushBlock({ type: 'p', text: text.trim() });
          text = '';
        };
        function collect(n: Node) {
          if (n.nodeType === 3) text += n.textContent;
          else if (n instanceof Element && n.tagName === 'IMG') {
            flush();
            walk(n);
          } else if (n instanceof Element && n.tagName === 'BR') text += '\n';
          else n.childNodes.forEach(collect);
        }
        collect(el);
        flush();
        return;
      }
      // Recurse into generic wrapper containers
      Array.from(el.children).forEach(walk);
    };

    Array.from(root.children).forEach(walk);
  }

  if (blocks.length === 0) {
    blocks.push({
      id: 'docx-empty',
      type: 'p',
      text: 'This document appears to contain no readable text.',
    });
  }

  const cleanTitle = fileName.replace(/\.[^.]+$/, '');
  const estimatedPages = Math.max(1, Math.ceil(blocks.length / 7));

  return {
    title: cleanTitle || 'Untitled Document',
    format: 'docx',
    pageCount: estimatedPages,
    isScannedPdf: false,
    toc,
    blocks,
  };
}
