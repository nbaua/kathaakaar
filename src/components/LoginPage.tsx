import React, { useState } from 'react';
import { ArrowLeft, Loader2, Mail, PenTool } from 'lucide-react';
import { api } from '../api';
import type { AuthTab } from './AuthModal';
import type { AuthUser } from '../types';

interface LoginPageProps {
  initialTab?: AuthTab;
  nextPath?: string | null;
  reasonMessage?: string | null;
  onAuthenticated: (user: AuthUser) => void;
  onBackToLibrary: () => void;
}

export function LoginPage({
  initialTab = 'reader',
  nextPath,
  reasonMessage,
  onAuthenticated,
  onBackToLibrary,
}: LoginPageProps) {
  const defaultTab: AuthTab =
    nextPath && (nextPath.startsWith('/admin') || nextPath.startsWith('/author'))
      ? 'writer'
      : initialTab;
  const [tab, setTab] = useState<AuthTab>(defaultTab);

  // Reader email OTP state
  const [email, setEmail] = useState('');
  const [codeStep, setCodeStep] = useState(false);
  const [code, setCode] = useState('');

  // Writer / Admin credentials state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      await api.requestEmailCode(trimmed);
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
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-14 sm:px-6">
      <button
        type="button"
        onClick={onBackToLibrary}
        className="mb-6 inline-flex w-fit items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Library
      </button>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#12171E]">
        <div className="border-b border-slate-200 px-6 py-5 dark:border-slate-800">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            Sign in to KathaaKaar
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {nextPath
              ? `Sign in to continue to ${nextPath}.`
              : 'Access your reading progress, author workspace, or admin console.'}
          </p>
        </div>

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
            Writers &amp; Admins
          </button>
        </div>

        <div className="space-y-4 px-6 py-6">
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
                    htmlFor="login-reader-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Email address
                  </label>
                  <input
                    id="login-reader-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="reader@example.com"
                    className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    autoFocus
                  />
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
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    Code for <strong className="font-medium text-slate-900 dark:text-slate-100">{email}</strong>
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
                <input
                  id="login-reader-otp"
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
                  htmlFor="login-writer-username"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Username
                </label>
                <input
                  id="login-writer-username"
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
                  htmlFor="login-writer-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <input
                  id="login-writer-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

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
        </div>
      </div>
    </div>
  );
}
