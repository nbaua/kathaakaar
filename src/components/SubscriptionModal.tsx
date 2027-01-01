import React, { useEffect, useState } from 'react';
import { Check, CreditCard, Crown, Loader2, Ticket, X } from 'lucide-react';
import { api, ApiError } from '../api';
import { formatPrice } from '../types';
import type {
  AuthUser,
  BillingPlans,
  PromoValidationResult,
  SubscriptionPayment,
  SubscriptionPlan,
} from '../types';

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
  const [promoInput, setPromoInput] = useState('');
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<PromoValidationResult | null>(null);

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
  const finalPriceCents = appliedPromo ? appliedPromo.finalAmountCents : selectedPriceCents;
  const isFreePromo = Boolean(appliedPromo && appliedPromo.finalAmountCents === 0);

  const handleSelectPlan = (nextPlan: SubscriptionPlan) => {
    setSelectedPlan(nextPlan);
    if (appliedPromo) {
      setAppliedPromo(null);
      setPromoError(null);
    }
  };

  const handleApplyPromo = async () => {
    const trimmed = promoInput.trim();
    if (!trimmed) {
      setPromoError('Enter a promo code first.');
      return;
    }
    setApplyingPromo(true);
    setPromoError(null);
    setError(null);
    try {
      const { promo } = await api.validatePromoCode(trimmed, selectedPlan);
      setAppliedPromo(promo);
    } catch (err) {
      setAppliedPromo(null);
      setPromoError(err instanceof Error ? err.message : 'Promo code could not be applied.');
    } finally {
      setApplyingPromo(false);
    }
  };

  const handleClearPromo = () => {
    setAppliedPromo(null);
    setPromoInput('');
    setPromoError(null);
  };

  const fillTestCard = (kind: 'success' | 'decline') => {
    setError(null);
    setCardNumber(kind === 'success' ? '4242 4242 4242 4242' : '4000 0000 0000 0002');
    setCardExpiry('12/29');
    setCardCvc('424');
    if (!cardholderName.trim()) {
      setCardholderName('Reader');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plans.billingEnabled && !isFreePromo) {
      setError('Premium subscriptions are currently paused.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.checkoutSubscription({
        plan: selectedPlan,
        ...(isFreePromo
          ? {}
          : {
              cardholderName: cardholderName.trim(),
              cardNumber,
              cardExpiry,
              cardCvc,
            }),
        promoCode: appliedPromo?.code,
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
              onClick={() => handleSelectPlan('monthly')}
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
              onClick={() => handleSelectPlan('yearly')}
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

          {!plans.billingEnabled && !isFreePromo && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
              Premium checkout is temporarily paused by the administrator.
            </div>
          )}

          {/* Promo code */}
          <div className="space-y-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <label
              htmlFor="sub-promo-code"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              <Ticket className="h-3.5 w-3.5 text-slate-400" />
              <span>Promo or gift code</span>
              <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="sub-promo-code"
                type="text"
                value={promoInput}
                disabled={Boolean(appliedPromo) || applyingPromo}
                onChange={(e) => {
                  setPromoInput(e.target.value.toUpperCase());
                  if (promoError) setPromoError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !appliedPromo) {
                    e.preventDefault();
                    void handleApplyPromo();
                  }
                }}
                placeholder="e.g. WELCOME25"
                className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-900 placeholder:normal-case placeholder:font-sans placeholder:text-slate-400 focus:border-teal-700 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              {appliedPromo ? (
                <button
                  type="button"
                  onClick={handleClearPromo}
                  className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  disabled={applyingPromo || !promoInput.trim()}
                  onClick={() => void handleApplyPromo()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-teal-700 px-3 py-2 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-50 whitespace-nowrap dark:border-teal-500 dark:text-teal-300 dark:hover:bg-teal-950/40"
                >
                  {applyingPromo && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Apply
                </button>
              )}
            </div>
            {promoError && (
              <p className="text-[11px] font-medium text-rose-700 dark:text-rose-400">
                {promoError}
              </p>
            )}
            {appliedPromo && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-teal-200 bg-teal-50/70 px-3 py-2 text-xs text-teal-900 dark:border-teal-800/70 dark:bg-teal-950/35 dark:text-teal-200">
                <span>
                  <span className="font-mono font-semibold">{appliedPromo.code}</span> applied ·{' '}
                  {appliedPromo.summary}
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {appliedPromo.finalAmountCents === 0
                    ? 'Total: $0.00'
                    : `Total: ${formatPrice(appliedPromo.finalAmountCents, plans.currency)}`}
                </span>
              </div>
            )}
          </div>

          {/* Simulated Stripe card form (hidden for $0 trial/gift redemptions) */}
          {isFreePromo ? (
            <div className="rounded-lg border border-teal-200 bg-teal-50/50 px-3.5 py-3 text-xs text-teal-900 dark:border-teal-800/60 dark:bg-teal-950/30 dark:text-teal-200">
              No card required for this code. Click below to activate your Premium access immediately.
            </div>
          ) : (
            <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <CreditCard className="h-3.5 w-3.5 text-slate-400" />
                  <span>Card details</span>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => fillTestCard('success')}
                    className="font-medium text-teal-800 hover:underline whitespace-nowrap dark:text-teal-400"
                  >
                    Fill sample card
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
                  required={!isFreePromo}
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
                  required={!isFreePromo}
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
                    required={!isFreePromo}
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
                    required={!isFreePromo}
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
                No real charge is made. Card numbers and CVC codes are never stored—only the card brand and last four digits are recorded in the payment ledger.
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <X className="h-3 w-3" />
              Cancel Anytime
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
                disabled={submitting || (!plans.billingEnabled && !isFreePromo)}
                className="inline-flex items-center gap-2 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-900 disabled:opacity-50 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {submitting
                  ? 'Processing…'
                  : isFreePromo
                  ? 'Activate free access'
                  : `Pay ${formatPrice(finalPriceCents, plans.currency)}`}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
