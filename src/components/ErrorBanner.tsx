import { AlertCircle, RefreshCw, X } from 'lucide-react';

interface ErrorBannerProps {
  message: string;
  code?: string;
  retryable?: boolean;
  onRetry?: () => void;
  onDismiss: () => void;
}

export function ErrorBanner({ message, code, retryable, onRetry, onDismiss }: ErrorBannerProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-red-200 bg-red-50/90 px-4 py-3 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium leading-snug">{message}</p>
          {code === 'RATE_LIMIT' && (
            <p className="text-xs text-red-700 dark:text-red-300">
              Tip: Shorten the chapter length or switch to Gemini 3.5 Flash Lite while rate limits reset.
            </p>
          )}
          {code === 'OPENROUTER_RATE_LIMIT' && (
            <p className="text-xs text-red-700 dark:text-red-300">
              Tip: This OpenRouter free model is rate-limited. Wait and retry, or switch to another configured OpenRouter free model.
            </p>
          )}
          {code === 'TIMEOUT' && (
            <p className="text-xs text-red-700 dark:text-red-300">
              Tip: Long chapters can take longer under heavy load. Try Medium or retry once.
            </p>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {retryable && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 transition-colors hover:bg-red-100 whitespace-nowrap dark:border-red-800 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900/70"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          className="rounded-md p-1.5 text-red-700 transition-colors hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/60"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
