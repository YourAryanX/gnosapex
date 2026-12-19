import { describe, it, expect } from 'vitest';
import { analyze, nearest, plan, pointAt, type Hints } from '../vision/stripSlicer';

const w = 600,
  h = 900;
function page(gray = 255) {
  const pixels = new Uint8ClampedArray(w * h * 4).fill(gray);
  function ink(x: number, y: number, width: number, height: number) {
    for (let j = y; j < y + height; j++) pixels.fill(20, (j * w + x) * 4, (j * w + x + width) * 4);
  }
  return { pixels, ink };
}
const desktop = { width: 760, height: 590 };
const small = { width: 340, height: 210 };
const hints: Hints = { text: [], graphics: [], rtl: false };
describe('Smart Strip geometry', () => {
  it('keeps a disconnected label and a caption inside one protected image', () => {
    const { pixels, ink } = page();
    ink(40, 100, 510, 10);
    ink(100, 260, 85, 12);
    ink(145, 480, 24, 12);
    ink(260, 590, 190, 14);
    ink(45, 800, 500, 10);
    const layout = analyze(pixels, w, h, {
      ...hints,
      graphics: [{ x: 85, y: 200, width: 420, height: 375 }],
      text: [{ x: 260, y: 590, width: 190, height: 14, caption: true }],
    });
    const strips = plan(layout, small);
    const fig = strips.find((r) => r.isFigureOrMath)!;
    expect(fig.y).toBeLessThanOrEqual(200);
    expect(fig.y + fig.height).toBeGreaterThanOrEqual(604);
    expect(fig.x + fig.width).toBeGreaterThanOrEqual(505);
    expect(fig.x).toBeLessThanOrEqual(85);
    expect(fig.height * fig.scale).toBeLessThanOrEqual(small.height);
  });
  it('keeps sparse labels at a reasonable size', () => {
    const { pixels, ink } = page();
    ink(244, 320, 100, 12);
    const [label] = plan(analyze(pixels, w, h), desktop);
    expect(label.width * label.scale).toBeLessThan(250);
  });
  it('covers every line exactly once on gray paper with isolated noise', () => {
    const { pixels, ink } = page(158);
    for (let y = 24; y < 875; y += 19) {
      ink(54, y, 477, 10);
      ink(563, y + 14, 1, 1);
    }
    const layout = analyze(pixels, w, h);
    const strips = plan(layout, small);
    expect(strips).toHaveLength(3);
    expect(
      Math.max(...strips.map((s) => s.height)) - Math.min(...strips.map((s) => s.height)),
    ).toBeLessThanOrEqual(22);
    for (let y = 24; y < 875; y += 19) {
      expect(
        strips.filter((r) => r.x <= 54 && r.x + r.width >= 531 && r.y <= y && r.y + r.height >= y + 10),
      ).toHaveLength(1);
    }
    for (const r of strips) expect(r.width * r.scale).toBeLessThanOrEqual(small.width + 0.001);
  });
  it('orders three columns and respects RTL', () => {
    const { pixels, ink } = page();
    for (const x of [22, 222, 422]) for (let y = 60; y < 620; y += 26) ink(x, y, 148, 12);
    for (const rtl of [false, true]) {
      const strips = plan(analyze(pixels, w, h, { ...hints, rtl }), small);
      const order = Array.from(new Set(strips.map((r) => r.x)));
      expect(order).toHaveLength(3);
      expect(order[0] < order[2]).toBe(!rtl);
    }
  });
  it('locates the same source point after resizing', () => {
    const { pixels, ink } = page();
    for (let y = 10; y < 880; y += 22) ink(40, y, 500, 13);
    const l = analyze(pixels, w, h);
    const old = plan(l, small),
      next = plan(l, desktop);
    const point = pointAt(old.at(-1)!, l);
    expect(nearest(next, l, point)).toBe(next.length - 1);
  });
  it('does not cut a tall table, even when it exceeds the viewport', () => {
    const { pixels, ink } = page();
    ink(45, 80, 3, 720);
    ink(548, 80, 3, 720);
    for (let y = 80; y < 800; y += 60) ink(45, y, 503, 2);
    const result = plan(analyze(pixels, w, h), small);
    expect(result).toHaveLength(1);
    expect(result[0].isFigureOrMath).toBe(true);
  });
  it('keeps a chapter heading with following lines', () => {
    const { pixels, ink } = page();
    for (let y = 40; y < 480; y += 20) ink(30, y, 510, 12);
    const l = analyze(pixels, w, h, {
      ...hints,
      text: [{ x: 30, y: 100, width: 300, height: 12, heading: true }],
    });
    const result = plan(l, desktop, true, 74);
    expect(result[1].y).toBeLessThanOrEqual(100);
    expect(result[1].y + result[1].height).toBeGreaterThan(132);
  });
  it('keeps scans with uncertain geometry whole', () => {
    const { pixels, ink } = page();
    ink(50, 30, 40, 1);
    const [r] = plan(analyze(pixels, w, h, { ...hints, uncertain: true }), desktop);
    expect([r.x, r.y, r.width, r.height]).toEqual([0, 0, w, h]);
  });
});
