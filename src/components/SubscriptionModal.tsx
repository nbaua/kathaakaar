import React, { useEffect, useState } from 'react';
import { Check, CreditCard, Crown, Loader2, Lock, X } from 'lucide-react';
import { api, ApiError } from '../api';
import { formatPrice } from '../types';
import type { AuthUser, BillingPlans, SubscriptionPayment, SubscriptionPlan } from '../types';

interface SubscriptionModalProps {
  user: AuthUser;
  plans: BillingPlans;
  initialPlan?: SubscriptionPlan;
  contextTitle?: string;
  onSuccess: (user: AuthUser, payment: SubscriptionPayment) => void;
  onClose: () => void;
}

function formatCardNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function SubscriptionModal({
  user,
  plans,
  initialPlan = 'yearly',
  contextTitle,
  onSuccess,
  onClose,
}: SubscriptionModalProps) {
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan>(initialPlan);
  const [cardholderName, setCardholderName] = useState(
    user.displayName?.trim() || user.username || user.email?.split('@')[0] || ''
  );
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [submitting, onClose]);

  const monthlyEquivalentCents = Math.round(plans.yearlyPriceCents / 12);
  const annualBaselineCents = plans.monthlyPriceCents * 12;
  const savingsPct =
    annualBaselineCents > 0 && plans.yearlyPriceCents < annualBaselineCents
      ? Math.round(((annualBaselineCents - plans.yearlyPriceCents) / annualBaselineCents) * 100)
      : 0;

  const selectedPriceCents =
    selectedPlan === 'yearly' ? plans.yearlyPriceCents : plans.monthlyPriceCents;

  const fillTestCard = (kind: 'success' | 'decline') => {
    setError(null);
    setCardNumber(kind === 'success' ? '4242 4242 4242 4242' : '4000 0000 0000 0002');
    setCardExpiry('12/29');
    setCardCvc('424');
    if (!cardholderName.trim()) {
      setCardholderName('Test Reader');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plans.billingEnabled) {
      setError('Premium subscriptions are currently paused.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.checkoutSubscription({
        plan: selectedPlan,
        cardholderName: cardholderName.trim(),
        cardNumber,
        cardExpiry,
        cardCvc,
      });
      onSuccess(res.user, res.payment);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Payment could not be completed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="subscription-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-teal-800 dark:text-teal-400">
              <Crown className="h-3.5 w-3.5" />
              <span>KathaaKaar Premium</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-500 dark:text-slate-400">Stripe Test Mode</span>
            </div>
            <h2
              id="subscription-modal-title"
              className="mt-1 font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50"
            >
              {contextTitle ? `Unlock “${contextTitle}”` : 'Upgrade to Premium'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Unlimited access to every published premium story across the library.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close subscription dialog"
            className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="studio-scroll flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Plan selector */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setSelectedPlan('monthly')}
              className={`rounded-lg border p-4 text-left transition-colors ${
                selectedPlan === 'monthly'
                  ? 'border-teal-700 bg-teal-50/70 dark:border-teal-400 dark:bg-teal-950/35'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1218] dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Monthly plan
                </span>
                {selectedPlan === 'monthly' && (
                  <Check className="h-4 w-4 text-teal-800 dark:text-teal-400" />
                )}
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {formatPrice(plans.monthlyPriceCents, plans.currency)}
                <span className="font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
                  {' '}
                  / month
                </span>
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Flexible 30-day billing. Cancel anytime.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSelectedPlan('yearly')}
              className={`rounded-lg border p-4 text-left transition-colors ${
                selectedPlan === 'yearly'
                  ? 'border-teal-700 bg-teal-50/70 dark:border-teal-400 dark:bg-teal-950/35'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1218] dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Yearly plan
                  {savingsPct > 0 && (
                    <span className="ml-1.5 font-normal text-teal-800 dark:text-teal-400">
                      · Save {savingsPct}%
                    </span>
                  )}
                </span>
                {selectedPlan === 'yearly' && (
                  <Check className="h-4 w-4 text-teal-800 dark:text-teal-400" />
                )}
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {formatPrice(plans.yearlyPriceCents, plans.currency)}
                <span className="font-sans text-xs font-normal text-slate-500 dark:text-slate-400">
                  {' '}
                  / year
                </span>
              </p>
              <p className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                {formatPrice(monthlyEquivalentCents, plans.currency)} / mo billed annually.
              </p>
            </button>
          </div>

          {!plans.billingEnabled && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              Premium checkout is temporarily paused by the administrator.
            </div>
          )}

          {/* Simulated Stripe card form */}
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <CreditCard className="h-3.5 w-3.5 text-slate-400" />
                <span>Test card details</span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => fillTestCard('success')}
                  className="font-medium text-teal-800 hover:underline whitespace-nowrap dark:text-teal-400"
                >
                  Use 4242 test card
                </button>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => fillTestCard('decline')}
                  className="font-medium text-slate-500 hover:text-rose-700 hover:underline whitespace-nowrap dark:text-slate-400 dark:hover:text-rose-400"
                >
                  Simulate decline
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="sub-cardholder"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Name on card
              </label>
              <input
                id="sub-cardholder"
                type="text"
                required
                value={cardholderName}
                onChange={(e) => setCardholderName(e.target.value)}
                placeholder="Priya Sharma"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="sub-card-number"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Card number
              </label>
              <input
                id="sub-card-number"
                type="text"
                inputMode="numeric"
                required
                autoComplete="cc-number"
                value={cardNumber}
                onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                placeholder="4242 4242 4242 4242"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="sub-expiry"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Expiry (MM/YY)
                </label>
                <input
                  id="sub-expiry"
                  type="text"
                  inputMode="numeric"
                  required
                  autoComplete="cc-exp"
                  value={cardExpiry}
                  onChange={(e) => setCardExpiry(formatExpiry(e.target.value))}
                  placeholder="12/29"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="sub-cvc"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  CVC
                </label>
                <input
                  id="sub-cvc"
                  type="text"
                  inputMode="numeric"
                  required
                  autoComplete="cc-csc"
                  maxLength={4}
                  value={cardCvc}
                  onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="424"
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-teal-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              No real charge is made. Card numbers and CVC codes are never stored—only the card brand and last four digits are recorded in the test payment ledger.
            </p>
          </div>

          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Lock className="h-3 w-3" />
              Test checkout · Cancel anytime
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="rounded-md border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !plans.billingEnabled}
                className="inline-flex items-center gap-2 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-900 disabled:opacity-50 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {submitting
                  ? 'Processing…'
                  : `Pay ${formatPrice(selectedPriceCents, plans.currency)}`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
