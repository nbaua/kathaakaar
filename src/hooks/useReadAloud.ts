import { useCallback, useEffect, useRef, useState } from 'react';

export interface ReaderPreferences {
  fontScale: number; // 90 | 100 | 115 | 130 | 150 | 175
  fontFamily: 'serif' | 'sans' | 'spaced';
  lineSpacing: 'normal' | 'relaxed' | 'airy';
  measure: 'narrow' | 'standard' | 'wide';
  paperTone: 'theme' | 'sepia' | 'ink';
  focusRuler: boolean;
  dropCaps: boolean;
}

export const DEFAULT_READER_PREFS: ReaderPreferences = {
  fontScale: 100,
  fontFamily: 'serif',
  lineSpacing: 'relaxed',
  measure: 'standard',
  paperTone: 'theme',
  focusRuler: false,
  dropCaps: true,
};

export const FONT_SCALE_STEPS = [90, 100, 115, 130, 150, 175] as const;
export const SPEECH_RATES = [0.5, 1, 1.5, 2, 3] as const;

const STORAGE_KEY = 'kathaakaar-reader-prefs';

export function loadReaderPrefs(): ReaderPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_READER_PREFS;
    const parsed = JSON.parse(raw) as Partial<ReaderPreferences>;
    return {
      fontScale: FONT_SCALE_STEPS.includes(parsed.fontScale as (typeof FONT_SCALE_STEPS)[number])
        ? (parsed.fontScale as number)
        : DEFAULT_READER_PREFS.fontScale,
      fontFamily:
        parsed.fontFamily === 'serif' ||
        parsed.fontFamily === 'sans' ||
        parsed.fontFamily === 'spaced'
          ? parsed.fontFamily
          : DEFAULT_READER_PREFS.fontFamily,
      lineSpacing:
        parsed.lineSpacing === 'normal' ||
        parsed.lineSpacing === 'relaxed' ||
        parsed.lineSpacing === 'airy'
          ? parsed.lineSpacing
          : DEFAULT_READER_PREFS.lineSpacing,
      measure:
        parsed.measure === 'narrow' ||
        parsed.measure === 'standard' ||
        parsed.measure === 'wide'
          ? parsed.measure
          : DEFAULT_READER_PREFS.measure,
      paperTone:
        parsed.paperTone === 'sepia' || parsed.paperTone === 'ink'
          ? parsed.paperTone
          : 'theme',
      focusRuler: Boolean(parsed.focusRuler),
      dropCaps: typeof parsed.dropCaps === 'boolean' ? parsed.dropCaps : DEFAULT_READER_PREFS.dropCaps,
    };
  } catch {
    return DEFAULT_READER_PREFS;
  }
}

export function saveReaderPrefs(prefs: ReaderPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

function stripMarkdownForSpeech(title: string, content: string): string {
  const cleaned = content
    .replace(/```svg[\s\S]*?```/gi, ' Illustration plate. ')
    .replace(/\[\[SVG_PLATE:[^\]]*\]\]/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/---+/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
  return title.trim() ? `${title.trim()}. ${cleaned}` : cleaned;
}

export type ReadAloudStatus = 'idle' | 'playing' | 'paused';

export function useReadAloud(chapterKey: string | null, title: string, content: string, language: string) {
  const supported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined';

  const [status, setStatus] = useState<ReadAloudStatus>('idle');
  const [rate, setRate] = useState<number>(1);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const spokenOffsetRef = useRef(0);

  const stop = useCallback(() => {
    if (!supported) return;
    utteranceRef.current = null;
    spokenOffsetRef.current = 0;
    window.speechSynthesis.cancel();
    setStatus('idle');
  }, [supported]);

  // Cancel speech cleanly whenever chapter changes or unmounts
  useEffect(() => {
    stop();
  }, [chapterKey, stop]);

  useEffect(() => {
    return () => {
      if (supported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [supported]);

  const startSpeaking = useCallback(
    (nextRate: number, startOffset = 0) => {
      if (!supported) return;
      const text = stripMarkdownForSpeech(title, content);
      if (!text) return;
      const safeOffset = Math.max(0, Math.min(startOffset, text.length));
      if (safeOffset >= text.length) {
        utteranceRef.current = null;
        spokenOffsetRef.current = 0;
        setStatus('idle');
        return;
      }

      utteranceRef.current = null;
      window.speechSynthesis.cancel();
      const remainingText = text.slice(safeOffset);
      const utterance = new SpeechSynthesisUtterance(remainingText);
      utterance.rate = nextRate;
      spokenOffsetRef.current = safeOffset;

      const langMap: Record<string, string> = {
        English: 'en-US',
        Hindi: 'hi-IN',
        Spanish: 'es-ES',
        French: 'fr-FR',
        German: 'de-DE',
        Bengali: 'bn-IN',
        Marathi: 'mr-IN',
        Tamil: 'ta-IN',
        Japanese: 'ja-JP',
        Portuguese: 'pt-BR',
        Italian: 'it-IT',
        Arabic: 'ar-SA',
      };
      if (langMap[language]) {
        utterance.lang = langMap[language];
      }

      utterance.onend = () => {
        if (utteranceRef.current === utterance) {
          utteranceRef.current = null;
          spokenOffsetRef.current = 0;
          setStatus('idle');
        }
      };
      utterance.onerror = (event) => {
        if (utteranceRef.current !== utterance) return;
        utteranceRef.current = null;
        setStatus('idle');
        if (event.error !== 'canceled' && event.error !== 'interrupted') {
          console.warn('Read aloud failed:', event.error);
        }
      };
      utterance.onboundary = (event) => {
        if (utteranceRef.current === utterance && event.name !== 'sentence') {
          spokenOffsetRef.current = safeOffset + event.charIndex;
        }
      };

      utteranceRef.current = utterance;
      setStatus('playing');
      window.speechSynthesis.speak(utterance);
    },
    [content, language, supported, title]
  );

  const togglePlayPause = useCallback(() => {
    if (!supported) return;
    if (status === 'playing') {
      window.speechSynthesis.pause();
      setStatus('paused');
    } else if (status === 'paused') {
      // Native resume is unreliable in several browsers. Recreate from the
      // last boundary instead of relying on the paused speech engine state.
      utteranceRef.current = null;
      window.speechSynthesis.cancel();
      startSpeaking(rate, spokenOffsetRef.current);
    } else {
      startSpeaking(rate);
    }
  }, [rate, startSpeaking, status, supported]);

  const setReadingRate = useCallback((nextRate: number) => {
    if (!SPEECH_RATES.includes(nextRate as (typeof SPEECH_RATES)[number])) return;
    setRate(nextRate);
    if (status === 'playing' || status === 'paused') {
      // Web Speech utterances do not reliably allow changing rate in place.
      // Recreate the utterance so the selected rate is applied.
      startSpeaking(nextRate, spokenOffsetRef.current);
    }
  }, [startSpeaking, status]);

  return {
    supported,
    status,
    rate,
    togglePlayPause,
    stop,
    setReadingRate,
  };
}
