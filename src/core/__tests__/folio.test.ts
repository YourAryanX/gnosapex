import { it, expect } from 'vitest';
import { locate, shouldFlushBeforeBlock, spreadStart } from '../pagination/folioPaginator';
import {
  isBareChapterCounter,
  isChapterLabelText,
  reconstructPageBlocks,
} from '../parsers/pdfReflowEngine';
it('never repeats a final spread', () => {
  expect(spreadStart(264, 264, true)).toBe(262);
  expect(spreadStart(264, 265, true)).toBe(264);
  expect(spreadStart(263, 264, false)).toBe(263);
});
it('resolves exact fragment boundaries', () => {
  expect(
    locate(
      [0, 3].map((offset, index) => ({ index, blocks: [{ id: 'a', type: 'p', offset, text: 'abc' }] })),
      { id: 'a', offset: 3 },
    ),
  ).toBe(1);
});
it('retains unique chapter numbers near the edge', () => {
  expect(
    reconstructPageBlocks([{ str: 'Chapter 4', x: 50, y: 790, width: 80, height: 14 }], 600, 800, 1)[0]
      .type,
  ).toBe('h1');
});
it('keeps stacked chapter numbers, labels, and titles together on one opener page', () => {
  const num = { id: 'n', type: 'h1' as const, text: '3', chapterLabel: false };
  const part = { id: 'pt', type: 'h1' as const, text: 'PART I', chapterLabel: true };
  const chap = { id: 'ch', type: 'h1' as const, text: 'CHAPTER 1', chapterLabel: true };
  const title = { id: 't', type: 'h1' as const, text: 'ALL HAPPY COMPANIES ARE DIFFERENT' };
  const body = { id: 'p', type: 'p' as const, text: 'End of previous chapter.' };

  expect(shouldFlushBeforeBlock([num], title)).toBe(false);
  expect(shouldFlushBeforeBlock([part], chap)).toBe(false);
  expect(shouldFlushBeforeBlock([part, chap], title)).toBe(false);
  expect(shouldFlushBeforeBlock([body], num)).toBe(true);
  expect(shouldFlushBeforeBlock([body], title)).toBe(true);
  expect(isBareChapterCounter('3')).toBe(true);
  expect(isBareChapterCounter('IV')).toBe(true);
  expect(isChapterLabelText('PART II')).toBe(true);
  expect(isChapterLabelText('Kapitel 4')).toBe(true);
});
