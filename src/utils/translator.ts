export interface TranslationLanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
}

export const TRANSLATION_LANGUAGES: TranslationLanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español' },
  { code: 'fr', label: 'French', nativeLabel: 'Français' },
  { code: 'de', label: 'German', nativeLabel: 'Deutsch' },
  { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা' },
  { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'ja', label: 'Japanese', nativeLabel: '日本語' },
  { code: 'pt', label: 'Portuguese', nativeLabel: 'Português' },
  { code: 'it', label: 'Italian', nativeLabel: 'Italiano' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية' },
];

interface BrowserTranslatorInstance {
  translate(input: string): Promise<string>;
  destroy?: () => void;
}

interface BrowserTranslatorAPI {
  availability?: (opts: { sourceLanguage: string; targetLanguage: string }) => Promise<string>;
  create(opts: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: EventTarget) => void;
  }): Promise<BrowserTranslatorInstance>;
}

function getBrowserTranslator(): BrowserTranslatorAPI | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { Translator?: BrowserTranslatorAPI }).Translator;
  if (candidate && typeof candidate.create === 'function') {
    return candidate;
  }
  return null;
}

export function isBrowserTranslatorAvailable(): boolean {
  return getBrowserTranslator() !== null;
}

function guessSourceLanguageCode(languageName?: string): string {
  const normalized = (languageName ?? 'en').trim().toLowerCase();
  const match = TRANSLATION_LANGUAGES.find(
    (l) =>
      l.code === normalized ||
      l.label.toLowerCase() === normalized ||
      l.nativeLabel.toLowerCase() === normalized
  );
  return match?.code ?? 'en';
}

export async function translateWithBrowser(params: {
  title: string;
  content: string;
  sourceLanguage?: string;
  targetCode: string;
  onProgress?: (pct: number) => void;
}): Promise<{ title: string; content: string } | null> {
  const api = getBrowserTranslator();
  if (!api) return null;

  const sourceLanguage = guessSourceLanguageCode(params.sourceLanguage);
  if (sourceLanguage === params.targetCode) {
    return { title: params.title, content: params.content };
  }

  try {
    if (typeof api.availability === 'function') {
      const status = await api.availability({
        sourceLanguage,
        targetLanguage: params.targetCode,
      });
      if (status === 'unavailable') return null;
    }

    const translator = await api.create({
      sourceLanguage,
      targetLanguage: params.targetCode,
      monitor(m) {
        m.addEventListener('downloadprogress', (event: Event) => {
          const e = event as unknown as { loaded?: number };
          if (typeof e.loaded === 'number') {
            params.onProgress?.(Math.min(95, Math.round(e.loaded * 100)));
          }
        });
      },
    });

    try {
      const title = await translator.translate(params.title);
      const chunks = params.content.split(/\n{2,}/);
      const out: string[] = [];
      for (let i = 0; i < chunks.length; i += 1) {
        const chunk = chunks[i];
        if (!chunk.trim() || chunk.trim().startsWith('```svg') || chunk.trim().startsWith('[[SVG_PLATE:')) {
          out.push(chunk);
        } else {
          out.push(await translator.translate(chunk));
        }
        params.onProgress?.(Math.round(((i + 1) / Math.max(1, chunks.length)) * 100));
      }
      return { title, content: out.join('\n\n') };
    } finally {
      translator.destroy?.();
    }
  } catch {
    return null;
  }
}
