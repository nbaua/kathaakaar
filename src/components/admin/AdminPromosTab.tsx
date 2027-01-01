import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { api } from '../../api';
import type { PromoCodeRecord, PromoDiscountType } from '../../types';

interface AdminPromosTabProps {
  onToast: (message: string) => void;
  onError: (message: string) => void;
  refreshToken: number;
}

const TYPE_LABELS: Record<PromoDiscountType, string> = {
  percent: '% off',
  fixed_cents: 'Fixed off (cents)',
  trial_days: 'Free trial (days)',
  gift_months: 'Gift access (months)',
};

function describePromo(promo: PromoCodeRecord): string {
  if (promo.discountType === 'percent') return `${promo.value}% off`;
  if (promo.discountType === 'fixed_cents') return `${(promo.value / 100).toFixed(2)} off`;
  if (promo.discountType === 'trial_days') return `${promo.value}-day free trial`;
  return `${promo.value} free ${promo.value === 1 ? 'month' : 'months'}`;
}

export function AdminPromosTab({ onToast, onError, refreshToken }: AdminPromosTabProps) {
  const [promos, setPromos] = useState<PromoCodeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<PromoDiscountType>('percent');
  const [value, setValue] = useState('25');
  const [maxUses, setMaxUses] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { promos: items } = await api.getAdminPromos();
      setPromos(items);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load promo codes.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setCreating(true);
    try {
      await api.createAdminPromo({
        code: code.trim(),
        discountType,
        value: Math.max(1, Math.round(Number(value) || 0)),
        maxUses: maxUses.trim() ? Number(maxUses) : null,
        expiresAt: expiresAt.trim() ? `${expiresAt}T23:59:59.999Z` : null,
        notes: notes.trim() || undefined,
      });
      setCode('');
      setMaxUses('');
      setExpiresAt('');
      setNotes('');
      onToast('Promo code created.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not create promo code.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (promo: PromoCodeRecord) => {
    try {
      await api.updateAdminPromo(promo.id, { active: !promo.active });
      onToast(`${promo.code} ${promo.active ? 'paused' : 'activated'}.`);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not update promo code.');
    }
  };

  const handleDelete = async (promo: PromoCodeRecord) => {
    try {
      await api.deleteAdminPromo(promo.id);
      onToast(`Deleted promo ${promo.code}.`);
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not delete promo code.');
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#11161D]"
      >
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
            Create Promo Code or Gift Pass
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Readers can redeem codes directly inside the Premium checkout dialog.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label htmlFor="promo-code" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Code
            </label>
            <input
              id="promo-code"
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="WELCOME25"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs uppercase text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="promo-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Type
            </label>
            <select
              id="promo-type"
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as PromoDiscountType)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {Object.entries(TYPE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="promo-value" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Value
            </label>
            <input
              id="promo-value"
              type="number"
              min={1}
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="promo-max-uses" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Max uses (optional)
            </label>
            <input
              id="promo-max-uses"
              type="number"
              min={1}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="Unlimited"
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label htmlFor="promo-expires" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Expires (optional)
              </label>
              <input
                id="promo-expires"
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="min-w-[200px] flex-1 space-y-1">
              <label htmlFor="promo-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Notes (optional)
              </label>
              <input
                id="promo-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Campaign or partner note"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
          >
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Create Promo
          </button>
        </div>
      </form>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#11161D]">
        {loading && promos.length === 0 ? (
          <div className="flex items-center justify-center py-16 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading promo codes…
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-[#0D1218] dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Offer</th>
                  <th className="px-4 py-2.5">Redemptions</th>
                  <th className="px-4 py-2.5">Expires</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {promos.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center text-slate-500 dark:text-slate-400">
                      No promo codes yet. Create one above to run discounts, trials, or gifts.
                    </td>
                  </tr>
                ) : (
                  promos.map((promo) => (
                    <tr key={promo.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {promo.code}
                        </p>
                        {promo.notes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {promo.notes}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {describePromo(promo)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {promo.usedCount} / {promo.maxUses ?? '∞'}
                      </td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                        {promo.expiresAt ? new Date(promo.expiresAt).toLocaleDateString() : 'Never'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-medium ${
                            promo.active
                              ? 'text-teal-800 dark:text-teal-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {promo.active ? 'Active' : 'Paused'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleActive(promo)}
                            className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            {promo.active ? 'Pause' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete promo ${promo.code}`}
                            onClick={() => void handleDelete(promo)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
