/**
 * Detects garbled text produced by PDFs with broken or custom-shifted ToUnicode CMap tables
 * (e.g. "3UHIDFH =(52 72 21( (9(5< 020(17 ,1 %86,1(66...").
 * When true, callers should attempt shift recovery first, and only fall back to
 * visual/canvas rendering if the text cannot be cleanly decoded.
 */
export function isGarbledPdfText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 24) return false;

  // 1. Replacement chars (U+FFFD) or Private Use Area glyphs (U+E000..U+F8FF)
  let badUnicode = 0;
  let controlChars = 0;
  let nonSpace = 0;
  let asciiLower = 0;
  let letters = 0;
  let vowels = 0;
  let weirdSymbols = 0;

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') continue;
    nonSpace++;
    const code = ch.charCodeAt(0);
    if (code === 0xfffd || (code >= 0xe000 && code <= 0xf8ff)) {
      badUnicode++;
    }
    if (code >= 0x01 && code <= 0x1f) {
      controlChars++;
      continue;
    }
    if (/\p{L}/u.test(ch)) {
      letters++;
      if (code >= 97 && code <= 122) asciiLower++;
      if ('aeiouAEIOU'.includes(ch)) vowels++;
    } else if ('=%$\\¶<>[];^{}|~*'.includes(ch)) {
      weirdSymbols++;
    }
  }

  if (nonSpace === 0) return false;
  if (badUnicode / nonSpace >= 0.04) return true;
  if (controlChars / nonSpace >= 0.03) return true;

  // 2. Words (3+ chars) mixing letters with digits or mid-word symbols/punctuation
  //    (e.g. "3UHIDFH", "=(52", "%86,1(66", "ZRQ¶W", "RQO\", "V\VWHP")
  const tokens = trimmed.split(/\s+/);
  let multiCharTokens = 0;
  let corruptedTokens = 0;
  for (const raw of tokens) {
    // Strip standard leading/trailing prose punctuation before inspecting token interior
    const core = raw.replace(/^[("'“‘[\u2014-]+|[.,!?;:"'”’)\]\u2014-]+$/g, '');
    if (core.length < 3) continue;
    multiCharTokens++;
    const hasLetter = /\p{L}/u.test(core);
    const hasInternalCorruption = /[\x01-\x1f0-9=%$\\¶<>[\];^{}|~*,()\/]/.test(core);
    if (hasLetter && hasInternalCorruption) {
      corruptedTokens++;
    }
  }

  if (multiCharTokens >= 4 && corruptedTokens / multiCharTokens >= 0.2) {
    return true;
  }

  // 3. Shifted-ASCII signature: long Latin text with almost no lowercase letters
  //    combined with either high symbol density or abnormally low standard vowel ratio
  if (letters >= 40 && asciiLower / letters < 0.06) {
    if (weirdSymbols / nonSpace >= 0.04 || vowels / letters < 0.2) {
      return true;
    }
  }

  return false;
}

const COMMON_PROSE_WORDS = new Set([
  'the',
  'and',
  'to',
  'of',
  'in',
  'is',
  'it',
  'that',
  'for',
  'you',
  'with',
  'are',
  'not',
  'be',
  'on',
  'as',
  'from',
  'this',
  'but',
  'by',
  'or',
  'an',
  'will',
  'one',
  'all',
  'we',
  'can',
  'have',
  'more',
  'if',
  'no',
  'only',
  'they',
  'what',
  'when',
  'who',
  'about',
  'would',
  'their',
]);

/**
 * Applies a constant ASCII character shift (plus control-char recovery for shifted
 * digits/punctuation like '.' = 0x11, ',' = 0x0F, '0' = 0x13 and '¶' -> '’')
 * to recover text from PDFs with a shifted ToUnicode CMap.
 */
export function shiftPdfText(text: string, delta: number): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 32 || code === 10 || code === 13 || code === 9) {
      out += text[i];
    } else if (delta > 0 && code >= 0x03 && code <= 0x1f) {
      const shifted = code + delta;
      out += shifted >= 32 && shifted <= 126 ? String.fromCharCode(shifted) : text[i];
    } else if (code >= 33 && code <= 126) {
      const shifted = code + delta;
      out += shifted >= 32 && shifted <= 126 ? String.fromCharCode(shifted) : text[i];
    } else if (delta === 29 && code === 0x00b6) {
      // Shifted PDFs with +29 offset commonly map right-apostrophe (’) to pilcrow (¶)
      out += '’';
    } else if (delta === 29 && code === 0x00b2) {
      // Shifted PDFs with +29 offset commonly map em-dash (—) to superscript 2 (²)
      out += '—';
    } else {
      out += text[i];
    }
  }
  return out;
}

/**
 * Detects if garbled PDF text (for a single font or page sample) is caused by a
 * uniform ASCII character shift (e.g. -29) and returns the recovery delta, or null
 * if no shift produces clean readable prose.
 *
 * Tolerates a small fraction of stray unshifted/out-of-range characters so a single
 * unusual glyph in a font does not disable recovery for the whole font.
 */
export function detectPdfTextShift(sampleText: string): number | null {
  if (!isGarbledPdfText(sampleText)) return null;

  let bestDelta: number | null = null;
  let bestScore = 0;

  // Limit scoring sample size for speed on very long pooled font strings
  const sample = sampleText.length > 4000 ? sampleText.slice(0, 4000) : sampleText;

  for (let delta = -45; delta <= 45; delta++) {
    if (delta === 0) continue;

    let checked = 0;
    let inRange = 0;
    for (let i = 0; i < sample.length; i++) {
      const code = sample.charCodeAt(i);
      if (code >= 33 && code <= 126) {
        checked++;
        const s = code + delta;
        if (s >= 32 && s <= 126) inRange++;
      } else if (delta > 0 && code >= 0x03 && code <= 0x1f) {
        checked++;
        const s = code + delta;
        if (s >= 32 && s <= 126) inRange++;
      }
    }
    if (checked === 0 || inRange / checked < 0.85) continue;

    const candidate = shiftPdfText(sample, delta);
    if (isGarbledPdfText(candidate)) continue;

    const words = candidate.trim().split(/\s+/);
    let cleanWords = 0;
    let totalWords = 0;
    let commonHits = 0;
    let letters = 0;
    let lower = 0;
    let vowels = 0;

    for (const raw of words) {
      const core = raw.replace(/^[("'“‘[\u2014-]+|[.,!?;:"'”’)\]\u2014-]+$/g, '');
      if (core.length < 2) continue;
      totalWords++;
      if (/^[A-Za-z0-9’'-]+$/.test(core)) {
        cleanWords++;
        if (COMMON_PROSE_WORDS.has(core.toLowerCase())) commonHits++;
      }
      for (const ch of core) {
        const c = ch.charCodeAt(0);
        if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
          letters++;
          if (c >= 97) lower++;
          if ('aeiouAEIOU'.includes(ch)) vowels++;
        }
      }
    }

    if (totalWords < 4 || letters < 12) continue;
    const cleanRatio = cleanWords / totalWords;
    const vowelRatio = vowels / letters;
    const lowerRatio = lower / letters;

    if (cleanRatio < 0.65 || vowelRatio < 0.24) continue;

    const score = cleanWords * 1.2 + commonHits * 5 + lowerRatio * 10 + vowelRatio * 8;
    if (score > bestScore) {
      bestScore = score;
      bestDelta = delta;
    }
  }

  return bestDelta;
}
