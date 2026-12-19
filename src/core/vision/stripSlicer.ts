export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface StripRegion extends Rect {
  id: string;
  columnIndex: number;
  isFigureOrMath?: boolean;
}
export interface TextBox extends Rect {
  heading?: boolean;
  caption?: boolean;
  math?: boolean;
}
export interface Hints {
  text: TextBox[];
  graphics: Rect[];
  rtl: boolean;
  scanWidth?: number;
  uncertain?: boolean;
}
export interface Band {
  top: number;
  bottom: number;
  heading?: boolean;
  figure?: boolean;
}
export interface Column {
  multi?: boolean;
  x: number;
  width: number;
  lines: Band[];
  columnIndex: number;
}
export interface Layout {
  width: number;
  height: number;
  columns: Column[];
  body: number;
  scanWidth?: number;
  scanned: boolean;
  color: boolean;
}
export interface View {
  width: number;
  height: number;
}
export type Strip = StripRegion & { scale: number };
export type Point = { x: number; y: number };
const bottom = (r: Rect) => r.y + r.height;
const right = (r: Rect) => r.x + r.width;
const median = (values: number[], fallback: number) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)] || fallback;
function runs(profile: Uint8Array | Uint32Array, origin = 0): Band[] {
  const out: Band[] = [];
  for (let i = 0; i < profile.length;) {
    if (!profile[i]) {
      i++;
      continue;
    }
    const start = i++;
    while (profile[i]) i++;
    out.push({ top: origin + start, bottom: origin + i });
  }
  return out;
}

// Local paper estimates follow slow changes in illumination. Remove isolated
// specks only; thin connected strokes (including fraction bars) remain ink.
function inkMask(p: Uint8ClampedArray, w: number, h: number) {
  const gray = new Uint8Array(w * h),
    hist = new Uint32Array(256);
  let colored = 0;
  for (let i = 0; i < gray.length; i++) {
    const j = i * 4,
      r = p[j],
      g = p[j + 1],
      b = p[j + 2];
    gray[i] = (77 * r + 150 * g + 29 * b) >> 8;
    hist[gray[i]]++;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 38) colored++;
  }
  let base = 0,
    total = 0;
  while (base < 255 && (total += hist[base]) < gray.length * 0.85) base++;
  const dark = base < 95;
  if (dark) {
    for (let i = 0; i < gray.length; i++) gray[i] = 255 - gray[i];
    base = 255 - base;
  }
  const mask = new Uint8Array(w * h);
  const tile = Math.max(28, Math.round(w / 16));
  for (let y = 0; y < h; y += tile)
    for (let x = 0; x < w; x += tile) {
      const endY = Math.min(h, y + tile),
        endX = Math.min(w, x + tile);
      let paper = 0;
      for (let v = y; v < endY; v += 2)
        for (let u = x; u < endX; u += 2) paper = Math.max(paper, gray[v * w + u]);
      const threshold = Math.max(base - 65, Math.min(base + 24, paper) - 18);
      for (let v = y; v < endY; v++)
        for (let u = x; u < endX; u++) {
          const i = v * w + u;
          if (gray[i] < threshold) mask[i] = 1;
        }
    }
  for (let i = w + 1; i < mask.length - w - 1; i++) {
    if (
      mask[i] &&
      !(
        mask[i - 1] ||
        mask[i + 1] ||
        mask[i - w] ||
        mask[i + w] ||
        mask[i - w - 1] ||
        mask[i + w + 1] ||
        mask[i - w + 1] ||
        mask[i + w - 1]
      )
    )
      mask[i] = 0;
  }
  return { mask, color: colored > gray.length * 0.001 || dark };
}

export function analyze(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  hints: Hints = { graphics: [], text: [], rtl: false },
): Layout {
  const { mask, color } = inkMask(pixels, width, height);
  const columns: Column[] = [];
  const native = hints.text;
  const rows = (left: number, end: number, top: number, stop: number) => {
    const profile = new Uint8Array(stop - top);
    for (let y = top; y < stop; y++)
      for (let x = left; x < end; x++)
        if (mask[y * width + x]) {
          profile[y - top] = 1;
          break;
        }
    return runs(profile, top);
  };
  const raw = rows(0, width, 0, height);
  const body = median(
    native.map((t) => t.height),
    median(
      raw.map((b) => b.bottom - b.top).filter((h) => h > 2 && h < height * 0.12),
      width / 44,
    ) * 1.25,
  );
  const layout = {
    width,
    height,
    columns,
    body,
    color,
    scanned: !native.length || !!hints.scanWidth,
    scanWidth: hints.scanWidth,
  };
  const whole = (): Layout => ({
    ...layout,
    columns: [{ x: 0, width, columnIndex: 0, lines: [{ top: 0, bottom: height, figure: true }] }],
  });
  if (!raw.length || hints.uncertain || width < 20 || height < 20) return whole();

  // Never infer a gutter through an embedded figure, a glyph run or a table.
  // Project protected shapes before looking for whitespace inside the page.
  const graphics = [...hints.graphics, ...native.filter((t) => t.math)];
  const guards: Band[] = [];
  for (const r of graphics) {
    let top = r.y,
      stop = bottom(r);
    const margin = r.height > body * 2 ? body * 1.6 : body * 0.65;
    for (const t of native) {
      if (t.y > bottom(r) + (t.caption ? body * 3 : margin) || bottom(t) < r.y - margin) continue;
      if (t.caption || t.width < width * 0.55 || t.math) {
        top = Math.min(top, t.y);
        stop = Math.max(stop, bottom(t));
      }
    }
    guards.push({
      top: Math.max(0, Math.floor(top)),
      bottom: Math.min(height, Math.ceil(stop)),
      figure: true,
    });
  }
  for (const b of raw)
    if (b.bottom - b.top > Math.max(body * 2.5, height * 0.045) || b.bottom - b.top > height * 0.22)
      guards.push({ ...b, figure: true });
  const original = mask.slice();
  for (const g of guards) {
    for (let y = g.top; y < g.bottom; y++) mask[y * width + Math.floor(width / 2)] = 1;
  }
  for (const t of native) {
    const x = Math.max(0, Math.floor(t.x)),
      end = Math.min(width, Math.ceil(right(t)));
    if (end <= x) continue;
    // Join the glyph's core rows so accents cannot create extra split points.
    const top = Math.max(0, Math.floor(t.y + t.height * 0.1)),
      endY = Math.min(height, Math.ceil(t.y + t.height * 0.9));
    for (let y = top; y < endY; y++) mask.fill(1, y * width + x, y * width + end);
  }
  const lines = rows(0, width, 0, height);
  for (const b of lines) {
    b.figure = guards.some((g) => g.top < b.bottom && g.bottom > b.top);
    b.heading = native.some(
      (t) => t.heading && t.y + t.height / 2 >= b.top && t.y + t.height / 2 < b.bottom,
    );
  }
  // Separate a graphic from surrounding prose. Merge nearby short labels and
  // captions; do not absorb a following pair of dense columns.
  for (let i = 0; i < lines.length; i++) {
    const b = lines[i];
    if (!b.figure) continue;
    for (const direction of [-1, 1]) {
      for (let n = 0; n < 6; n++) {
        const other = lines[i + direction];
        if (!other) break;
        const distance = direction === 1 ? other.top - b.bottom : b.top - other.bottom;
        const caption = native.some(
          (t) => t.caption && t.y + t.height / 2 >= other.top && t.y + t.height / 2 < other.bottom,
        );
        if (distance > body * (caption ? 4 : 2.15)) break;
        let min = width,
          max = 0;
        for (let y = other.top; y < other.bottom; y++)
          for (let x = 0; x < width; x++)
            if (mask[y * width + x]) {
              min = Math.min(x, min);
              max = Math.max(x, max);
            }
        if (!caption && !other.figure && max - min > width * 0.62) break;
        b.top = Math.min(b.top, other.top);
        b.bottom = Math.max(b.bottom, other.bottom);
        lines.splice(i + direction, 1);
        if (direction < 0) i--;
      }
    }
  }
  function column(left: number, end: number, bands: Band[], index: number, multi = false) {
    if (!bands.length) return;
    let min = end,
      max = left;
    for (const line of bands) {
      for (let y = line.top; y < line.bottom; y++)
        for (let x = left; x < end; x++)
          if (original[y * width + x]) {
            min = Math.min(min, x);
            max = Math.max(max, x + 1);
          }
      if (!line.heading)
        line.heading = native.some(
          (t) =>
            t.heading &&
            t.x >= left &&
            t.x < end &&
            t.y + t.height / 2 >= line.top &&
            t.y + t.height / 2 < line.bottom,
        );
    }
    if (bands[0].figure) {
      for (const g of graphics)
        if (g.y <= bands[0].bottom && bottom(g) >= bands[0].top) {
          min = Math.min(min, Math.floor(g.x));
          max = Math.max(max, Math.ceil(right(g)));
        }
    }
    const pad = Math.max(3, Math.round(body * 0.8));
    if (min >= max) {
      min = left;
      max = end;
    }
    const x = Math.max(left, min - pad);
    columns.push({ x, width: Math.min(end, max + pad) - x, lines: bands, columnIndex: index, multi });
  }
  function section(bands: Band[], depth = 0) {
    if (!bands.length) return;
    const top = bands[0].top,
      stop = bands.at(-1)!.bottom;
    const ink = new Uint32Array(width);
    for (let y = top; y < stop; y++) for (let x = 0; x < width; x++) ink[x] += mask[y * width + x];
    const spans = runs(ink);
    const cuts = [0];
    for (let i = 1; i < spans.length; i++) {
      const a = spans[i - 1].bottom,
        b = spans[i].top,
        mid = Math.round((a + b) / 2);
      if (
        b - a < Math.max(body * 0.95, width * 0.022) ||
        mid - cuts.at(-1)! < width * 0.18 ||
        width - mid < width * 0.18
      )
        continue;
      cuts.push(mid);
    }
    cuts.push(width);
    if (cuts.length > 2 && cuts.length <= 5) {
      const parts = cuts
        .slice(1)
        .map((end, i) => ({ left: cuts[i], end, bands: rows(cuts[i], end, top, stop) }));
      const viable = parts.every(
        (p) =>
          p.bands.length >= 2 &&
          p.bands.at(-1)!.bottom - p.bands[0].top > (stop - top) * 0.48 &&
          ink.slice(p.left, p.end).filter((n) => n > 0).length > (p.end - p.left) * 0.29,
      );
      if (viable) {
        if (hints.rtl) parts.reverse();
        parts.forEach((p, i) => column(p.left, p.end, p.bands, i, true));
        return;
      }
    }
    // Isolate spanning titles above columns without turning each paragraph
    // into a separate strip.
    if (depth < 4 && bands.length >= 3) {
      let split = 0,
        gap = body * 1.4;
      for (let i = 1; i < bands.length; i++) {
        const d = bands[i].top - bands[i - 1].bottom;
        if (d > gap || bands[i - 1].heading) {
          gap = d;
          split = i;
          if (bands[i - 1].heading) break;
        }
      }
      if (split) {
        const before = columns.length;
        section(bands.slice(0, split), depth + 1);
        section(bands.slice(split), depth + 1);
        if (columns.slice(before).some((c) => c.columnIndex > 0)) return;
        columns.length = before;
      }
    }
    column(0, width, bands, 0);
  }
  let pending: Band[] = [];
  for (const b of lines) {
    if (!b.figure) {
      pending.push(b);
      continue;
    }
    section(pending);
    pending = [];
    column(0, width, [b], 0);
  }
  section(pending);
  if (!columns.length || columns.some((c) => c.width <= 0)) return whole();
  // Ensure source ink has exactly one owner, including isolated small regions.
  const coverage = new Uint8Array(width * height);
  for (const c of columns)
    for (const b of c.lines) {
      for (let y = b.top; y < b.bottom; y++)
        for (let x = c.x; x < c.x + c.width; x++) coverage[y * width + x]++;
    }
  for (let i = 0; i < original.length; i++) if (original[i] && coverage[i] !== 1) return whole();
  return layout;
}

export function plan(layout: Layout, view: View, autoCrop = true, limit?: number): Strip[] {
  const { width, height, columns, body } = layout;
  const out: Strip[] = [];
  const inset = Math.max(1, Math.round(body * 0.38));
  const targetScale = Math.min(
    20 / Math.max(body, 1),
    layout.scanWidth ? (layout.scanWidth / width) * 1.35 : Infinity,
    2.25,
  );
  for (const col of columns) {
    const lines = col.lines;
    const x = autoCrop || col.multi ? col.x : 0;
    const w = autoCrop || col.multi ? col.width : width;
    const scale = Math.min(view.width / w, targetScale);
    const capacity = limit ?? Math.max(1, view.height / scale - 2 * inset);
    // Minimise the number of turns and uneven strip heights. Prefer paragraph
    // breaks, and avoid leaving one or two lines behind a section heading.
    const costs = new Float64Array(lines.length + 1);
    const cuts = new Uint32Array(lines.length);
    for (let i = lines.length - 1; i >= 0; i--) {
      let best = Infinity;
      for (let j = i + 1; j <= lines.length; j++) {
        const span = lines[j - 1].bottom - lines[i].top;
        if (j > i + 1 && span > capacity) break;
        let cost = 1 + costs[j] + Math.max(0, 1 - span / capacity) ** 2;
        if (j < lines.length) {
          if (lines[j - 1].heading) cost += 5;
          else if (j - i >= 2 && lines[j - 2].heading) cost += 0.45;
          if (lines[j].top - lines[j - 1].bottom < body * 0.72) cost += 0.06;
        }
        if (j === i + 1 && lines.length >= 3) cost += 0.5;
        if (cost < best) {
          best = cost;
          cuts[i] = j;
        }
      }
      costs[i] = best;
    }
    for (let i = 0; i < lines.length;) {
      const j = cuts[i];
      const first = lines[i],
        last = lines[j - 1];
      const y = Math.max(
        0,
        first.top - inset,
        i ? Math.floor((lines[i - 1].bottom + first.top) / 2) : 0,
      );
      const end = Math.min(
        height,
        last.bottom + inset,
        j < lines.length ? Math.floor((last.bottom + lines[j].top) / 2) : height,
      );
      const figure = !!first.figure || (last.bottom - first.top > capacity && j === i + 1);
      out.push({
        id: 'strip-' + out.length,
        columnIndex: col.columnIndex,
        x,
        y,
        width: w,
        height: end - y,
        isFigureOrMath: figure,
        scale: Math.min(scale, view.height / (end - y)),
      });
      i = j;
    }
  }
  // Vertical padding must stop in whitespace, including across a spanning figure.
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1],
      b = out[i];
    if (a.y < b.y && bottom(a) > b.y && a.x < right(b) && b.x < right(a)) {
      const mid = Math.floor((bottom(a) + b.y) / 2);
      b.height = bottom(b) - mid;
      b.y = mid;
      a.height = mid - a.y;
    }
  }
  return out;
}
export function pointAt(r: Rect, l: View): Point {
  return { x: (r.x + r.width / 2) / l.width, y: (r.y + r.height / 2) / l.height };
}
export function nearest(strips: Rect[], layout: View, point: Point) {
  let distance = Infinity,
    index = 0;
  strips.forEach((s, i) => {
    const x = point.x * layout.width,
      y = point.y * layout.height;
    const d = Math.hypot(Math.max(0, s.x - x, x - right(s)), Math.max(0, s.y - y, y - bottom(s)));
    if (d < distance) {
      distance = d;
      index = i;
    }
  });
  return index;
}
export function sliceCanvasIntoStrips(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  targetStripMaxHeight = 520,
): StripRegion[] {
  return plan(analyze(pixels, width, height), { width, height }, true, targetStripMaxHeight);
}
