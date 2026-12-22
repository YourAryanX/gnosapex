import type { ReflowBlock, TypographySettings, Anchor } from '../../types/reader';
import { FONT_FAMILY_CSS } from '../../store/useThemeStore';
export interface FolioPage {
  index: number;
  blocks: ReflowBlock[];
}
export function spread(width: number, height: number) {
  return width >= 1024 && height >= 520;
}
export function spreadStart(index: number, total: number, double: boolean) {
  const step = double ? 2 : 1;
  return Math.floor(Math.max(0, Math.min(index, total - 1)) / step) * step;
}
export function locate(pages: FolioPage[], anchor?: Anchor) {
  if (!anchor) return -1;
  return pages.findIndex((page) =>
    page.blocks.some(
      (b) =>
        b.id === anchor.id &&
        (b.offset ?? 0) <= anchor.offset &&
        anchor.offset < (b.offset ?? 0) + Math.max(1, b.text?.length ?? 0),
    ),
  );
}
export function startOf(page?: FolioPage) {
  const b = page?.blocks[0];
  return b ? { id: b.id, offset: b.offset ?? 0, sourcePage: b.sourcePage } : undefined;
}
export function blockStyle(b: ReflowBlock, t: TypographySettings) {
  const major = b.type === 'h1',
    heading = /^h[123]$/.test(b.type),
    quote = b.type === 'blockquote';
  return {
    fontFamily: FONT_FAMILY_CSS[t.fontFamily],
    fontSize: t.fontSizePx * (major ? 1.42 : heading ? 1.18 : b.compact ? 0.87 : 1) + 'px',
    lineHeight: heading ? 1.25 : t.lineHeight,
    fontWeight: heading ? '600' : '400',
    fontStyle: quote ? 'italic' : 'normal',
    paddingLeft: quote ? '14px' : '0',
    whiteSpace: 'pre-wrap' as const,
    overflowWrap: 'anywhere' as const,
    hyphens: 'manual' as const,
    textAlign: major ? ('center' as const) : ('start' as const),
    margin: '0',
    paddingTop: '0',
    paddingBottom: '0',
  };
}
export function gap(b: ReflowBlock, t: TypographySettings) {
  return Math.round(t.fontSizePx * (b.compact ? 0.38 : /^h[123]$/.test(b.type) ? 1 : 0.72));
}
export function isOpenerOnlyBlock(b: ReflowBlock): boolean {
  return /^h[123]$/.test(b.type) || !!b.chapterLabel || b.type === 'hr';
}
/**
 * Decides whether to start a new page before `next`.
 * Never splits consecutive chapter-opener labels/headings/dividers onto empty pages
 * (e.g. "3" + "CHAPTER TITLE", "PART I" + "CHAPTER 1" + "TITLE") across any book format.
 */
export function shouldFlushBeforeBlock(items: ReflowBlock[], next: ReflowBlock): boolean {
  if (items.length === 0) return false;
  if (next.breakBefore) return true;
  if (next.type === 'h1') {
    return items.some((item) => !isOpenerOnlyBlock(item));
  }
  return false;
}
export function splitFixationWord(word: string) {
  const head = Array.from(word)
    .slice(0, word.length <= 3 ? 1 : Math.min(4, Math.ceil(word.length * 0.42)))
    .join('');
  return { head, tail: word.slice(head.length) };
}
export function paginateBlocksForViewport(
  blocks: ReflowBlock[],
  width: number,
  height: number,
  t: TypographySettings,
) {
  const host = document.createElement('div');
  Object.assign(host.style, {
    position: 'fixed',
    visibility: 'hidden',
    left: '-100000px',
    width: width + 'px',
    top: '0',
  });
  const nodes = blocks.map((b) => {
    const el = document.createElement('div');
    Object.assign(el.style, blockStyle(b, t));
    el.dir = 'auto';
    const text = b.text ?? (b.type === 'hr' ? '\u2766' : '');
    if (t.fixationAnchor && !/^h[123]$/.test(b.type)) {
      for (const word of text.split(/(\s+)/)) {
        if (!word.trim()) {
          el.append(word);
          continue;
        }
        const { head, tail } = splitFixationWord(word);
        const strong = document.createElement('strong');
        strong.style.fontWeight = '600';
        strong.textContent = head;
        el.append(strong, tail);
      }
    } else el.textContent = text;
    host.append(el);
    return el;
  });
  document.body.append(host);
  const pages: FolioPage[] = [];
  let used = 0,
    items: ReflowBlock[] = [];
  function flush() {
    if (items.length) pages.push({ index: pages.length, blocks: items });
    items = [];
    used = 0;
  }
  try {
    const heights = nodes.map((el, i) =>
      blocks[i].type === 'image' ? height : el.getBoundingClientRect().height,
    );
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i],
        el = nodes[i],
        text = b.text ?? '';
      const heading = /^h[123]$/.test(b.type);
      if (b.type === 'image') {
        flush();
        items.push(b);
        flush();
        continue;
      }
      if (shouldFlushBeforeBlock(items, b)) flush();
      let space = items.length ? gap(b, t) : 0;
      if (heading || b.type === 'hr') {
        let group = heights[i] + space;
        for (let j = i + 1; j < blocks.length; j++) {
          if (blocks[j].breakBefore && !isOpenerOnlyBlock(blocks[j])) break;
          if (blocks[j].type === 'image') break;
          group += gap(blocks[j], t);
          if (!/^h[123]$/.test(blocks[j].type)) {
            group += Math.min(heights[j], 3 * t.fontSizePx * t.lineHeight);
            break;
          }
          group += heights[j];
        }
        if (items.length && used + group > height && items.some((item) => !isOpenerOnlyBlock(item))) {
          flush();
          space = 0;
        }
      }
      if (used + space + heights[i] <= height) {
        items.push(b);
        used += space + heights[i];
        continue;
      }
      if (heading && heights[i] <= height) {
        flush();
        items.push(b);
        used = heights[i];
        continue;
      }
      // Locate browser line endings using a range across the original text nodes.
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const runs: { node: Node; start: number }[] = [];
      let pos = 0;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        runs.push({ node, start: pos });
        pos += node.textContent!.length;
      }
      const line = parseFloat(getComputedStyle(el).lineHeight);
      const range = document.createRange();
      range.setStart(el, 0);
      const boundaries = [0];
      for (const part of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text))
        boundaries.push(part.index + part.segment.length);
      function endAt(lines: number) {
        let lo = 0,
          hi = boundaries.length;
        while (lo + 1 < hi) {
          const mid = (lo + hi) >> 1,
            offset = boundaries[mid];
          let l = 0,
            r = runs.length;
          while (l + 1 < r) {
            const k = (l + r) >> 1;
            if (runs[k].start < offset) l = k;
            else r = k;
          }
          range.setEnd(runs[l].node, offset - runs[l].start);
          if (
            range.getBoundingClientRect().bottom - el.getBoundingClientRect().top <=
            lines * line + 0.5
          )
            lo = mid;
          else hi = mid;
        }
        return boundaries[lo];
      }
      let offset = 0,
        consumed = 0;
      const total = Math.round(heights[i] / line);
      do {
        space = items.length ? gap(b, t) : 0;
        let count = Math.floor((height - used - space) / line);
        const left = total - consumed;
        if (items.length && (count < Math.min(2, left) || (left <= 3 && count < left))) {
          flush();
          continue;
        }
        count = Math.max(1, Math.min(count, left));
        if (left - count === 1 && count >= 3) count--;
        let end = count >= left ? text.length : endAt(consumed + count);
        if (end <= offset) end = boundaries.find((n) => n > offset) ?? text.length;
        items.push({ ...b, offset, text: text.slice(offset, end) });
        used += space + count * line;
        offset = end;
        consumed += count;
        if (offset < text.length) flush();
      } while (offset < text.length);
    }
    flush();
    // Verify every fragment against its source without normalising whitespace.
    let at = 0,
      position = 0;
    for (const page of pages)
      for (const fragment of page.blocks) {
        const original = blocks[at],
          piece = fragment.text ?? '';
        if (
          !original ||
          fragment.id !== original.id ||
          (fragment.offset ?? 0) !== position ||
          !(original.text ?? '').startsWith(piece, position)
        ) {
          return blocks.map((block, index) => ({ index, blocks: [block] }));
        }
        position += piece.length;
        if (position === (original.text ?? '').length) {
          at++;
          position = 0;
        }
      }
    if (at !== blocks.length) return blocks.map((block, index) => ({ index, blocks: [block] }));
    return pages.length ? pages : [{ index: 0, blocks: [] }];
  } finally {
    host.remove();
  }
}
