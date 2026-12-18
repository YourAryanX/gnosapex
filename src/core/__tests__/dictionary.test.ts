import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLookupCaches,
  extractLookupTarget,
  lookupDictionaryMeaning,
  simplifyDefinition,
  translateText,
} from '../dictionary/wordLookup';

describe('Dictionary Meaning & Translation Helper', () => {
  beforeEach(() => {
    clearLookupCaches();
    vi.restoreAllMocks();
  });

  it('extracts clean single word and multi-word phrase targets', () => {
    expect(extractLookupTarget('  "stillness,"  ')).toEqual({
      cleanedSelection: '"stillness,"',
      lookupWord: 'stillness',
      isSingleWord: true,
    });

    expect(extractLookupTarget('ephemeral light across water')).toEqual({
      cleanedSelection: 'ephemeral light across water',
      lookupWord: 'ephemeral',
      isSingleWord: false,
    });
  });

  it('simplifies verbose dictionary definitions into plain words', () => {
    const raw =
      '(literary) To remain in a place longer than expected because of reluctance to leave; to stay somewhere pleasantly without hurrying away.';
    const simple = simplifyDefinition(raw);
    expect(simple.startsWith('(literary)')).toBe(false);
    expect(simple).toBe('To remain in a place longer than expected because of reluctance to leave.');
  });

  it('falls back gracefully to offline literary glossary when network fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const res = await lookupDictionaryMeaning('ephemeral');
    expect(res).not.toBeNull();
    expect(res?.source).toBe('offline');
    expect(res?.meanings[0].definition).toContain('short time');
  });

  it('translates a selected word into Hindi using translation endpoint', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => [[['शांति', 'stillness', null, null, 10]]],
      })
    );
    const res = await translateText('stillness', 'hi');
    expect(res).toEqual({
      translatedText: 'शांति',
      targetLang: 'hi',
    });
  });
});
