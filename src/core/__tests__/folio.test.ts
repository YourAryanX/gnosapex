import { it, expect } from 'vitest';
import { locate, spreadStart } from '../pagination/folioPaginator';
import { reconstructPageBlocks } from '../parsers/pdfReflowEngine';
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
