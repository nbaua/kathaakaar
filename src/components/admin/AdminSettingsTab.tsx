import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import { api } from '../../api';
import { DEFAULT_SITE_CONFIG } from '../../types';
import type { AnnouncementTone, SiteConfig } from '../../types';

interface AdminSettingsTabProps {
  onConfigUpdated: (config: SiteConfig) => void;
  onToast: (message: string) => void;
  onError: (message: string) => void;
  refreshToken: number;
}

export function AdminSettingsTab({
  onConfigUpdated,
  onToast,
  onError,
  refreshToken,
}: AdminSettingsTabProps) {
  const [saved, setSaved] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [draft, setDraft] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { config } = await api.getAdminSettings();
      setSaved(config);
      setDraft(config);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load site settings.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { config } = await api.updateAdminSettings({
        siteName: draft.siteName,
        tagline: draft.tagline,
        announcementBanner: draft.announcementBanner,
        featuredCount: Number(draft.featuredCount),
        rotationSeconds: Number(draft.rotationSeconds),
        allowReaderSignup: draft.allowReaderSignup,
        maintenanceMode: draft.maintenanceMode,
        maintenanceMessage: draft.maintenanceMessage,
        enableComments: draft.enableComments,
        enableTranslation: draft.enableTranslation,
        enableReports: draft.enableReports,
        enableFollows: draft.enableFollows,
        enableAiTools: draft.enableAiTools,
      });
      setSaved(config);
      setDraft(config);
      onConfigUpdated(config);
      onToast('Site settings saved.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save site settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !saved.updatedAt) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-20 text-xs text-slate-500 dark:border-slate-800 dark:bg-[#11161D] dark:text-slate-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading site settings…
      </div>
    );
  }

  const flagRows: Array<{
    key: keyof Pick<
      SiteConfig,
      'enableReports' | 'enableTranslation' | 'enableComments' | 'enableFollows' | 'enableAiTools'
    >;
    label: string;
    description: string;
  }> = [
    {
      key: 'enableReports',
      label: 'Content reporting',
      description: 'Show the "Report issue" button in the reader so readers can flag issues.',
    },
    {
      key: 'enableTranslation',
      label: 'In-chapter translation',
      description: 'Allow readers to translate chapter prose into another language.',
    },
    {
      key: 'enableComments',
      label: 'Reader comments & discussions',
      description: 'Enable end-of-chapter reader discussion threads.',
    },
    {
      key: 'enableFollows',
      label: 'Author follows & notifications',
      description: 'Let readers follow authors for new chapter alerts.',
    },
    {
      key: 'enableAiTools',
      label: 'Author AI writing tools',
      description: 'Allow writers to use continuation, outline, and paragraph assistance.',
    },
  ];

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {/* Branding & Carousel */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#11161D]">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
            Branding &amp; Featured Carousel
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Control site identity, the optional top announcement banner, and hero carousel timing.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="setting-site-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Site name
            </label>
            <input
              id="setting-site-name"
              type="text"
              value={draft.siteName}
              onChange={(e) => setDraft({ ...draft, siteName: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="setting-tagline" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tagline
            </label>
            <input
              id="setting-tagline"
              type="text"
              value={draft.tagline}
              onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="setting-featured-count" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Featured hero stories (1–8)
            </label>
            <input
              id="setting-featured-count"
              type="number"
              min={1}
              max={8}
              value={draft.featuredCount}
              onChange={(e) =>
                setDraft({ ...draft, featuredCount: Number(e.target.value) || 1 })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="setting-rotation-sec" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Carousel rotation interval (seconds, 5–30)
            </label>
            <input
              id="setting-rotation-sec"
              type="number"
              min={5}
              max={30}
              value={draft.rotationSeconds}
              onChange={(e) =>
                setDraft({ ...draft, rotationSeconds: Number(e.target.value) || 5 })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Announcement banner
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Display a slim notice bar across the top of the app.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={draft.announcementBanner.enabled}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    announcementBanner: {
                      ...draft.announcementBanner,
                      enabled: e.target.checked,
                    },
                  })
                }
                className="h-4 w-4 accent-teal-700"
              />
              Enabled
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="text"
              aria-label="Announcement banner text"
              value={draft.announcementBanner.text}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  announcementBanner: { ...draft.announcementBanner, text: e.target.value },
                })
              }
              placeholder="e.g. New anthology drops every Friday evening!"
              className="sm:col-span-3 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <select
              aria-label="Announcement banner tone"
              value={draft.announcementBanner.tone}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  announcementBanner: {
                    ...draft.announcementBanner,
                    tone: e.target.value as AnnouncementTone,
                  },
                })
              }
              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="info">Info</option>
              <option value="success">Success</option>
              <option value="warning">Warning</option>
            </select>
          </div>
        </div>
      </div>

      {/* Access & Maintenance */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#11161D]">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
            Access &amp; Maintenance
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Administrators always bypass maintenance mode so you can test and re-open safely.
          </p>
        </div>

        <label className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
              Allow new reader signups
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              When off, existing readers can still sign in, but new email accounts are blocked.
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.allowReaderSignup}
            onChange={(e) => setDraft({ ...draft, allowReaderSignup: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-teal-700"
          />
        </label>

        <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <label className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Maintenance mode
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Temporarily show a maintenance screen to non-admin visitors.
              </p>
            </div>
            <input
              type="checkbox"
              checked={draft.maintenanceMode}
              onChange={(e) => setDraft({ ...draft, maintenanceMode: e.target.checked })}
              className="mt-0.5 h-4 w-4 accent-amber-600"
            />
          </label>
          <textarea
            rows={2}
            aria-label="Maintenance message"
            value={draft.maintenanceMessage}
            onChange={(e) => setDraft({ ...draft, maintenanceMessage: e.target.value })}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Feature Flags */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#11161D]">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
            Feature Flags
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enable or pause platform capabilities instantly without redeploying.
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {flagRows.map((flag) => (
            <label
              key={flag.key}
              className="flex cursor-pointer items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
            >
              <div>
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {flag.label}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {flag.description}
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft[flag.key]}
                onChange={(e) => setDraft({ ...draft, [flag.key]: e.target.checked })}
                className="mt-0.5 h-4 w-4 accent-teal-700"
              />
            </label>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => setDraft(saved)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          {saving ? 'Saving…' : 'Save Settings'}
        </button>
      </div>
    </form>
  );
}
