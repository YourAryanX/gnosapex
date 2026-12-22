/**
 * Detects garbled text produced by PDFs with broken or custom-shifted ToUnicode CMap tables
 * (e.g. "3UHIDFH =(52 72 21( (9(5< 020(17 ,1 %86,1(66...").
 * When true, the caller should fall back to visual/canvas rendering (Smart Strip / Original)
 * instead of reflowing unreadable characters in Folio mode.
 */
export function isGarbledPdfText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 30) return false;

  // 1. Replacement chars (U+FFFD) or Private Use Area glyphs (U+E000..U+F8FF)
  let badUnicode = 0;
  let nonSpace = 0;
  let asciiLower = 0;
  let letters = 0;
  let vowels = 0;
  let weirdSymbols = 0;

  for (const ch of trimmed) {
    if (/\s/.test(ch)) continue;
    nonSpace++;
    const code = ch.charCodeAt(0);
    if (code === 0xfffd || (code >= 0xe000 && code <= 0xf8ff)) {
      badUnicode++;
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
    const hasInternalCorruption = /[0-9=%$\\¶<>[\];^{}|~*,()\/]/.test(core);
    if (hasLetter && hasInternalCorruption) {
      corruptedTokens++;
    }
  }

  if (multiCharTokens >= 5 && corruptedTokens / multiCharTokens >= 0.22) {
    return true;
  }

  // 3. Shifted-ASCII signature: long Latin text with almost no lowercase letters
  //    combined with either high symbol density or abnormally low standard vowel ratio
  if (letters >= 60 && asciiLower / letters < 0.05) {
    if (weirdSymbols / nonSpace >= 0.05 || vowels / letters < 0.18) {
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
]);

/**
 * Applies a constant ASCII character shift (and common PDF ligature/apostrophe fixes)
 * to recover text from PDFs with a shifted ToUnicode CMap.
 */
export function shiftPdfText(text: string, delta: number): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 33 && code <= 126) {
      const shifted = code + delta;
      out += shifted >= 32 && shifted <= 126 ? String.fromCharCode(shifted) : text[i];
    } else if (delta === 29 && code === 0x00b6) {
      // Shifted PDFs with +29 offset commonly map right-apostrophe (’) to pilcrow (¶)
      out += '’';
    } else {
      out += text[i];
    }
  }
  return out;
}

/**
 * Detects if garbled PDF text is caused by a uniform ASCII character shift (e.g. -29)
 * and returns the recovery delta, or null if the text cannot be cleanly decoded.
 */
export function detectPdfTextShift(sampleText: string): number | null {
  if (!isGarbledPdfText(sampleText)) return null;

  let bestDelta: number | null = null;
  let bestScore = 0;

  for (let delta = -45; delta <= 45; delta++) {
    if (delta === 0) continue;

    let valid = true;
    for (let i = 0; i < sampleText.length; i++) {
      const code = sampleText.charCodeAt(i);
      if (code >= 33 && code <= 126) {
        const s = code + delta;
        if (s < 32 || s > 126) {
          valid = false;
          break;
        }
      }
    }
    if (!valid) continue;

    const candidate = shiftPdfText(sampleText, delta);
    if (isGarbledPdfText(candidate)) continue;

    const words = candidate.trim().split(/\s+/);
    let cleanWords = 0;
    let commonHits = 0;
    for (const raw of words) {
      const core = raw.replace(/^[("'“‘-]+|[.,!?;:"'”’)-]+$/g, '');
      if (core.length < 2) continue;
      if (/^[A-Za-z’'-]+$/.test(core)) {
        cleanWords++;
        if (COMMON_PROSE_WORDS.has(core.toLowerCase())) commonHits++;
      }
    }

    const score = cleanWords + commonHits * 4;
    if (cleanWords >= Math.max(4, words.length * 0.55) && score > bestScore) {
      bestScore = score;
      bestDelta = delta;
    }
  }

  return bestDelta;
}
