import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  BookOpenText,
  Highlighter,
  Languages,
  Loader2,
  StickyNote,
  Volume2,
  X,
} from 'lucide-react';
import {
  extractLookupTarget,
  lookupDictionaryMeaning,
  SUPPORTED_LANGUAGES,
  translateText,
  type DictionaryResult,
  type TranslationResult,
} from '../../core/dictionary/wordLookup';
import { useThemeStore } from '../../store/useThemeStore';
import type { HighlightColor } from '../../types/reader';

export const HIGHLIGHT_SWATCHES: Array<{ id: HighlightColor; bg: string; label: string }> = [
  { id: 'amber', bg: 'rgba(245, 196, 81, 0.42)', label: 'Amber' },
  { id: 'sage', bg: 'rgba(130, 185, 145, 0.42)', label: 'Sage' },
  { id: 'terracotta', bg: 'rgba(218, 126, 98, 0.42)', label: 'Terracotta' },
  { id: 'slate', bg: 'rgba(130, 160, 200, 0.38)', label: 'Slate' },
];

interface SelectionActionBarProps {
  selectionText: string;
  onClose: () => void;
  onAddHighlight: (quote: string, color: HighlightColor, note?: string) => void;
}

export const SelectionActionBar: React.FC<SelectionActionBarProps> = ({
  selectionText,
  onClose,
  onAddHighlight,
}) => {
  const { translationLang, setTranslationLang } = useThemeStore();

  const [lookupOpen, setLookupOpen] = useState(false);
  const [noteInputOpen, setNoteInputOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');

  const [isLoadingLookup, setIsLoadingLookup] = useState(false);
  const [dictResult, setDictResult] = useState<DictionaryResult | null>(null);
  const [transResult, setTransResult] = useState<TranslationResult | null>(null);
  const [savedToNotes, setSavedToNotes] = useState(false);

  const target = useMemo(() => extractLookupTarget(selectionText), [selectionText]);

  // Reset panels whenever the user selects a different word or phrase
  useEffect(() => {
    setLookupOpen(false);
    setNoteInputOpen(false);
    setDictResult(null);
    setTransResult(null);
    setSavedToNotes(false);
  }, [selectionText]);

  // Fetch dictionary meaning + translation whenever lookup card opens or language changes
  useEffect(() => {
    if (!lookupOpen || !target.cleanedSelection) return;
    let cancelled = false;
    setIsLoadingLookup(true);

    const dictPromise = target.lookupWord
      ? lookupDictionaryMeaning(target.lookupWord)
      : Promise.resolve(null);
    const transPromise = translateText(target.cleanedSelection, translationLang);

    void Promise.all([dictPromise, transPromise]).then(([dict, trans]) => {
      if (cancelled) return;
      setDictResult(dict);
      setTransResult(trans);
      setIsLoadingLookup(false);
    });

    return () => {
      cancelled = true;
    };
  }, [lookupOpen, target.cleanedSelection, target.lookupWord, translationLang]);

  const handlePronounce = () => {
    if (dictResult?.audioUrl) {
      const audio = new Audio(dictResult.audioUrl);
      void audio.play();
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(target.lookupWord || target.cleanedSelection);
      utter.lang = 'en-US';
      window.speechSynthesis.speak(utter);
    }
  };

  const handleSaveVocabularyNote = () => {
    const simpleDef = dictResult?.meanings[0]?.definition;
    const translated = transResult?.translatedText;
    const langMeta = SUPPORTED_LANGUAGES.find((l) => l.code === translationLang);
    const parts: string[] = [];
    if (simpleDef) parts.push(`Meaning: ${simpleDef}`);
    if (translated) parts.push(`${langMeta?.label || translationLang}: ${translated}`);
    const noteText = parts.join(' | ') || 'Saved word';
    onAddHighlight(target.cleanedSelection, 'amber', noteText);
    setSavedToNotes(true);
  };

  const activeLangMeta =
    SUPPORTED_LANGUAGES.find((l) => l.code === translationLang) ?? SUPPORTED_LANGUAGES[0];

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed bottom-16 left-1/2 z-50 flex w-[94vw] max-w-md -translate-x-1/2 flex-col gap-2 sm:bottom-20"
    >
      {/* Expanded Dictionary Meaning & Translation Card */}
      {lookupOpen && (
        <section className="themed-surface animate-pop-in max-h-[calc(100vh-155px)] overflow-y-auto p-3.5 sm:p-4">
          {/* Header: Word, Phonetic, Audio, Language Selector */}
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 pb-1">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h4 className="truncate text-sm font-semibold capitalize">
                  {target.isSingleWord
                    ? dictResult?.word || target.lookupWord
                    : `"${target.cleanedSelection.slice(0, 40)}${
                        target.cleanedSelection.length > 40 ? '…' : ''
                      }"`}
                </h4>
                {dictResult?.phonetic && (
                  <span className="text-[11px] opacity-60">{dictResult.phonetic}</span>
                )}
                <button
                  type="button"
                  onClick={handlePronounce}
                  title="Listen pronunciation"
                  aria-label="Pronounce word"
                  className="rounded-full p-1 hover:bg-black/5"
                  style={{ color: 'var(--paper-accent)' }}
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <label className="sr-only" htmlFor="gnosapex-translate-lang">
                Translation language
              </label>
              <select
                id="gnosapex-translate-lang"
                value={translationLang}
                onChange={(e) => setTranslationLang(e.target.value)}
                className="rounded-lg border px-2 py-1 text-[11px] font-medium outline-none"
                style={{
                  borderColor: 'var(--paper-border)',
                  backgroundColor: 'var(--paper-surface)',
                  color: 'var(--paper-ink)',
                }}
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label} ({lang.nativeLabel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isLoadingLookup ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs opacity-70">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Finding simple meaning &amp; {activeLangMeta.label} translation…</span>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Translation Section (Hindi or User-Selected Language) */}
              <div
                className="rounded-xl p-2.5"
                style={{ backgroundColor: 'var(--paper-surface-alt)' }}
              >
                <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider opacity-65">
                  <Languages className="h-3 w-3" style={{ color: 'var(--paper-accent)' }} />
                  {activeLangMeta.label} ({activeLangMeta.nativeLabel})
                </div>
                {transResult ? (
                  <p className="text-sm font-medium leading-relaxed">{transResult.translatedText}</p>
                ) : (
                  <p className="text-xs opacity-65">
                    Translation unavailable right now (check internet connection).
                  </p>
                )}
              </div>

              {/* Simple Words Meaning Section */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                    {target.isSingleWord
                      ? 'Simple Meaning'
                      : `Simple Meaning (${target.lookupWord})`}
                  </span>
                  {dictResult?.source === 'offline' && (
                    <span className="text-[10px] opacity-55">Offline glossary</span>
                  )}
                </div>

                {dictResult && dictResult.meanings.length > 0 ? (
                  <div className="space-y-2">
                    {dictResult.meanings.map((m, idx) => (
                      <div key={`${m.partOfSpeech}-${idx}`} className="text-xs leading-relaxed">
                        <span
                          className="mr-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium italic"
                          style={{
                            backgroundColor: 'var(--paper-accent-soft)',
                            color: 'var(--paper-accent)',
                          }}
                        >
                          {m.partOfSpeech}
                        </span>
                        <span>{m.definition}</span>
                        {m.example && (
                          <p className="mt-0.5 pl-2 text-[11px] italic opacity-65">
                            “{m.example}”
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs opacity-65">
                    {target.isSingleWord
                      ? 'No simple dictionary entry found for this word.'
                      : 'Showing full-phrase translation above.'}
                  </p>
                )}
              </div>

              {/* Save to Marginalia Vocabulary Notes */}
              {(dictResult || transResult) && (
                <div className="flex items-center justify-end pt-1">
                  <button
                    type="button"
                    disabled={savedToNotes}
                    onClick={handleSaveVocabularyNote}
                    className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-black/5 disabled:opacity-60"
                    style={{ color: 'var(--paper-accent)' }}
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    {savedToNotes ? 'Saved to Notes' : 'Save Meaning to Notes'}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Primary Compact Selection Action Bar */}
      <div className="themed-surface animate-pop-in flex flex-col gap-2 p-2.5 sm:p-3">
        <div className="flex items-center justify-between gap-1.5">
          {/* Dictionary / Meaning & Translate Buttons */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setLookupOpen((v) => !v);
                setNoteInputOpen(false);
              }}
              className="apple-press flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-semibold sm:gap-1.5 sm:px-3 sm:text-xs"
              style={
                lookupOpen
                  ? { backgroundColor: 'var(--paper-accent)', color: '#fff' }
                  : {
                      backgroundColor: 'var(--paper-accent-soft)',
                      color: 'var(--paper-accent)',
                    }
              }
            >
              <BookOpenText className="h-3.5 w-3.5 shrink-0" />
              <span>Meaning</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLookupOpen(true);
                setNoteInputOpen(false);
              }}
              className="apple-press flex items-center gap-1 rounded-full px-2 py-1.5 text-[11px] font-medium hover:bg-black/5 sm:text-xs"
              title={`Translate to ${activeLangMeta.label}`}
            >
              <Languages className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--paper-accent)' }} />
              <span className="max-w-[54px] truncate">{activeLangMeta.nativeLabel}</span>
            </button>
          </div>

          {/* Ink Highlights, Note & Close */}
          <div className="flex shrink-0 items-center gap-1">
            <Highlighter className="mr-0.5 hidden h-3.5 w-3.5 opacity-50 sm:inline" />
            {HIGHLIGHT_SWATCHES.map((sw) => (
              <button
                key={sw.id}
                type="button"
                onClick={() => {
                  onAddHighlight(selectionText, sw.id);
                  onClose();
                }}
                title={`Highlight in ${sw.label}`}
                className="h-5 w-5 shrink-0 cursor-pointer rounded-full border border-black/15 transition-transform hover:scale-110"
                style={{ backgroundColor: sw.bg }}
              />
            ))}
            <button
              type="button"
              onClick={() => {
                setNoteInputOpen((v) => !v);
                setLookupOpen(false);
              }}
              aria-label="Add margin note"
              className="apple-press ml-0.5 flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium hover:bg-black/5 sm:text-xs"
            >
              <StickyNote className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Note</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close selection menu"
              className="apple-press rounded-full p-1 opacity-60 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {noteInputOpen && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onAddHighlight(selectionText, 'amber', noteDraft.trim() || undefined);
              setNoteDraft('');
              setNoteInputOpen(false);
              onClose();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              placeholder="Write a margin note..."
              className="flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none"
              style={{
                borderColor: 'var(--paper-border)',
                backgroundColor: 'var(--paper-surface)',
                color: 'var(--paper-ink)',
              }}
              autoFocus
            />
            <button
              type="submit"
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-white"
              style={{ backgroundColor: 'var(--paper-accent)' }}
            >
              Save
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
