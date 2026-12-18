export interface LanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'te', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी' },
  { code: 'ur', label: 'Urdu', nativeLabel: 'اردو' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'zh-CN', label: 'Chinese', nativeLabel: '中文' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский' },
];

export interface SimpleMeaning {
  partOfSpeech: string;
  definition: string;
  example?: string;
}

export interface DictionaryResult {
  word: string;
  phonetic?: string;
  audioUrl?: string;
  meanings: SimpleMeaning[];
  source: 'api' | 'offline';
}

export interface TranslationResult {
  translatedText: string;
  targetLang: string;
}

const OFFLINE_MINI_GLOSSARY: Record<string, SimpleMeaning[]> = {
  stillness: [{ partOfSpeech: 'noun', definition: 'Complete quiet and calm without movement or noise.' }],
  ephemeral: [{ partOfSpeech: 'adjective', definition: 'Lasting for only a very short time.' }],
  solitude: [{ partOfSpeech: 'noun', definition: 'Being alone peacefully, away from noise or crowds.' }],
  nuance: [{ partOfSpeech: 'noun', definition: 'A small, subtle difference in meaning, tone, or feeling.' }],
  linger: [{ partOfSpeech: 'verb', definition: 'To stay longer in one place because you enjoy it or do not want to leave.' }],
  luminance: [{ partOfSpeech: 'noun', definition: 'The amount of light coming off a surface or screen.' }],
  choreography: [{ partOfSpeech: 'noun', definition: 'A planned sequence of movements or steps.' }],
  milestone: [{ partOfSpeech: 'noun', definition: 'An important event or turning point in a journey.' }],
  apprentice: [{ partOfSpeech: 'noun', definition: 'A beginner learning a skill or trade from an experienced teacher.' }],
};

const dictCache = new Map<string, DictionaryResult>();
const transCache = new Map<string, TranslationResult>();

/**
 * Extracts a clean lookup word (and flags whether the selection is a single word or phrase).
 */
export function extractLookupTarget(raw: string): {
  cleanedSelection: string;
  lookupWord: string;
  isSingleWord: boolean;
} {
  const cleanedSelection = raw.trim().replace(/\s+/g, ' ');
  const tokens = cleanedSelection.split(' ').filter(Boolean);
  const firstToken = (tokens[0] || '')
    .replace(/^[^a-zA-Z0-9\u0900-\u097F]+|[^a-zA-Z0-9\u0900-\u097F'-]+$/g, '')
    .toLowerCase();

  return {
    cleanedSelection,
    lookupWord: firstToken,
    isSingleWord: tokens.length === 1 && firstToken.length > 0,
  };
}

/**
 * Simplifies verbose dictionary phrasing into clear, plain everyday wording.
 */
export function simplifyDefinition(rawDef: string): string {
  let text = rawDef.trim();
  // Remove bracketed domain/usage prefixes like "(archaic)" or "(chiefly US)"
  text = text.replace(/^\([^)]+\)\s*/g, '');
  // Trim overly long semi-colon secondary clauses for fast reading comfort
  if (text.length > 85 && text.includes(';')) {
    text = text.split(';')[0].trim() + '.';
  }
  return text;
}

export async function lookupDictionaryMeaning(rawWord: string): Promise<DictionaryResult | null> {
  const word = rawWord.trim().toLowerCase();
  if (!word || !/^[a-z'-]+$/i.test(word)) return null;

  const cached = dictCache.get(word);
  if (cached) return cached;

  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`
    );
    if (res.ok) {
      const data = (await res.json()) as Array<{
        word?: string;
        phonetic?: string;
        phonetics?: Array<{ text?: string; audio?: string }>;
        meanings?: Array<{
          partOfSpeech?: string;
          definitions?: Array<{ definition?: string; example?: string }>;
        }>;
      }>;

      const entry = data?.[0];
      if (entry && Array.isArray(entry.meanings)) {
        const phonetic =
          entry.phonetic || entry.phonetics?.find((p) => p.text)?.text || undefined;
        const audioUrl = entry.phonetics?.find((p) => p.audio && p.audio.length > 0)?.audio;
        const meanings: SimpleMeaning[] = [];

        for (const m of entry.meanings) {
          const defObj = m.definitions?.[0];
          if (defObj?.definition) {
            meanings.push({
              partOfSpeech: m.partOfSpeech || 'word',
              definition: simplifyDefinition(defObj.definition),
              example: defObj.example,
            });
          }
          if (meanings.length >= 3) break;
        }

        if (meanings.length > 0) {
          const result: DictionaryResult = {
            word: entry.word || word,
            phonetic,
            audioUrl,
            meanings,
            source: 'api',
          };
          dictCache.set(word, result);
          return result;
        }
      }
    }
  } catch {
    // Fall through to offline glossary
  }

  const offline = OFFLINE_MINI_GLOSSARY[word];
  if (offline) {
    const res: DictionaryResult = {
      word,
      meanings: offline,
      source: 'offline',
    };
    dictCache.set(word, res);
    return res;
  }

  return null;
}

export async function translateText(
  rawText: string,
  targetLang: string
): Promise<TranslationResult | null> {
  const text = rawText.trim();
  if (!text) return null;

  const cacheKey = `${targetLang}|${text.toLowerCase()}`;
  const cached = transCache.get(cacheKey);
  if (cached) return cached;

  // Primary: public Google Translate endpoint (fast, accurate for Hindi & Indic scripts)
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
      targetLang
    )}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url);
    if (res.ok) {
      const json = (await res.json()) as unknown[];
      if (Array.isArray(json) && Array.isArray(json[0])) {
        const translated = (json[0] as Array<unknown[]>)
          .map((seg) => (typeof seg[0] === 'string' ? seg[0] : ''))
          .join('')
          .trim();
        if (translated) {
          const out = { translatedText: translated, targetLang };
          transCache.set(cacheKey, out);
          return out;
        }
      }
    }
  } catch {
    // Fallback to MyMemory
  }

  // Fallback: MyMemory free translation API
  try {
    const langPair = `en|${targetLang.split('-')[0]}`;
    const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text
    )}&langpair=${encodeURIComponent(langPair)}`;
    const res = await fetch(mmUrl);
    if (res.ok) {
      const data = (await res.json()) as {
        responseData?: { translatedText?: string };
      };
      const translated = data?.responseData?.translatedText?.trim();
      if (translated) {
        const out = { translatedText: translated, targetLang };
        transCache.set(cacheKey, out);
        return out;
      }
    }
  } catch {
    // Offline or blocked
  }

  return null;
}

export function clearLookupCaches(): void {
  dictCache.clear();
  transCache.clear();
}
