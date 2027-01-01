import React, { useEffect, useState } from 'react';
import { Loader2, Mail, PenTool, X } from 'lucide-react';
import { api } from '../api';
import type { AuthUser } from '../types';

export type AuthTab = 'reader' | 'writer';

interface AuthModalProps {
  initialTab?: AuthTab;
  reasonMessage?: string | null;
  onAuthenticated: (user: AuthUser) => void;
  onOpenFullLogin?: () => void;
  onClose: () => void;
}

export function AuthModal({
  initialTab = 'reader',
  reasonMessage,
  onAuthenticated,
  onOpenFullLogin,
  onClose,
}: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>(initialTab);

  // Reader email OTP state
  const [email, setEmail] = useState('');
  const [codeStep, setCodeStep] = useState(false);
  const [code, setCode] = useState('');
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  // Writer / Admin credentials state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.requestEmailCode(trimmed);
      setExpiresAt(res.expiresAt);
      setCode('');
      setCodeStep(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send login code.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = code.replace(/\D/g, '').slice(0, 4);
    if (cleaned.length !== 4) {
      setError('Enter the 4-digit verification code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.verifyEmailCode(email.trim(), cleaned);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired code.');
    } finally {
      setBusy(false);
    }
  };

  const handleWriterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError('Enter both username and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.writerLogin(username.trim(), password);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid username or password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="auth-modal-title"
              className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50"
            >
              Sign in to KathaaKaar
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Sessions stay active for 6 hours via secure cookie.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50/70 px-6 pt-2 dark:border-slate-800 dark:bg-[#0D1218]">
          <button
            type="button"
            onClick={() => {
              setTab('reader');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 border-b-2 pb-2.5 pt-1 text-xs font-medium transition-colors ${
              tab === 'reader'
                ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            Readers
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('writer');
              setError(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 border-b-2 pb-2.5 pt-1 text-xs font-medium transition-colors ${
              tab === 'writer'
                ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            Writers
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          {reasonMessage && (
            <p className="rounded-md border border-teal-700/25 bg-teal-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-teal-950 dark:border-teal-500/30 dark:bg-teal-950/35 dark:text-teal-100">
              {reasonMessage}
            </p>
          )}

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
              {error}
            </div>
          )}

          {tab === 'reader' ? (
            !codeStep ? (
              <form onSubmit={handleRequestCode} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="reader-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Email address
                  </label>
                  <input
                    id="reader-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="reader@example.com"
                    className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    autoFocus
                  />
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    Sign in to unlock Freemium and Premium content.<br/>A 4-digit verification code will be generated for your email.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-800 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-teal-900 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {busy ? 'Generating code…' : 'Send 4-digit code'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyCode} className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-300">
                      Code generated for <strong className="font-medium text-slate-900 dark:text-slate-100">{email}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCodeStep(false);
                        setCode('');
                        setError(null);
                      }}
                      className="text-[11px] font-medium text-teal-800 hover:underline dark:text-teal-400"
                    >
                      Change
                    </button>
                  </div>

                  <label
                    htmlFor="reader-otp"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    4-digit verification code
                  </label>
                  <input
                    id="reader-otp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={4}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="0000"
                    className="w-full rounded-md border border-slate-300 bg-white px-4 py-3 text-center font-mono text-2xl tracking-[0.45em] text-slate-900 placeholder:text-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-600"
                    autoFocus
                  />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRequestCode}
                    className="rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    New code
                  </button>
                  <button
                    type="submit"
                    disabled={busy || code.length !== 4}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-teal-800 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {busy ? 'Verifying…' : 'Verify & Sign In'}
                  </button>
                </div>
              </form>
            )
          ) : (
            <form onSubmit={handleWriterSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="writer-username"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Username
                </label>
                <input
                  id="writer-username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter your username"
                  className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  autoFocus
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="writer-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <input
                  id="writer-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Writers and admins sign in here. Authors can edit only their own stories; admins can manage all stories and access tiers.
              </p>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-800 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-teal-900 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          )}
          {onOpenFullLogin && (
            <div className="border-t border-slate-100 pt-3 text-center dark:border-slate-800">
              <button
                type="button"
                disabled={busy}
                onClick={onOpenFullLogin}
                className="text-[11px] font-medium text-slate-500 transition-colors hover:text-teal-800 hover:underline disabled:opacity-50 dark:text-slate-400 dark:hover:text-teal-400"
              >
                Open full sign-in page
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
