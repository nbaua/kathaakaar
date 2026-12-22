import React, { useEffect, useState } from 'react';
import { BookOpen, Eye, Loader2, ThumbsDown, ThumbsUp, User, X } from 'lucide-react';
import { api } from '../api';
import type { AccountSummary, AuthUser } from '../types';
import type { AccountModalTab } from './AccountMenu';

interface AccountProfileModalProps {
  initialTab?: AccountModalTab;
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onOpenStory: (storyId: string) => void;
  onClose: () => void;
}

export function AccountProfileModal({
  initialTab = 'profile',
  user,
  onUserUpdated,
  onOpenStory,
  onClose,
}: AccountProfileModalProps) {
  const isStaff = user.role === 'admin' || user.role === 'writer';
  const [tab, setTab] = useState<AccountModalTab>(isStaff ? initialTab : 'profile');
  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [displayName, setDisplayName] = useState(user.displayName ?? '');
  const [bio, setBio] = useState(user.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getAccountSummary()
      .then((res) => {
        if (!active) return;
        setSummary(res);
        setDisplayName(res.user.displayName ?? '');
        setBio(res.user.bio ?? '');
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load account details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [saving, onClose]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Display name cannot be empty.');
      return;
    }
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const res = await api.updateAccountProfile({
        displayName: displayName.trim(),
        bio: bio.trim(),
      });
      onUserUpdated(res.user);
      setSummary((prev) => (prev ? { ...prev, user: res.user } : prev));
      setSavedNotice('Profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        <div className="flex shrink-0 items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2
              id="account-modal-title"
              className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50"
            >
              {user.displayName || user.username || user.email?.split('@')[0] || 'Account'}
            </h2>
            <p className="mt-0.5 text-xs capitalize text-slate-500 dark:text-slate-400">
              {user.role} account
              {user.email ? ` · ${user.email}` : user.username ? ` · @${user.username}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isStaff && (
          <div className="grid shrink-0 grid-cols-2 border-b border-slate-200 bg-slate-50/70 px-6 pt-2 dark:border-slate-800 dark:bg-[#0D1218]">
            <button
              type="button"
              onClick={() => setTab('profile')}
              className={`inline-flex items-center justify-center gap-1.5 border-b-2 pb-2.5 pt-1 text-xs font-medium transition-colors ${
                tab === 'profile'
                  ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              Profile & Statistics
            </button>
            <button
              type="button"
              onClick={() => setTab('stories')}
              className={`inline-flex items-center justify-center gap-1.5 border-b-2 pb-2.5 pt-1 text-xs font-medium transition-colors ${
                tab === 'stories'
                  ? 'border-teal-800 text-slate-900 dark:border-teal-400 dark:text-slate-50'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Published Stories ({summary?.stats.publishedCount ?? 0})
            </button>
          </div>
        )}

        <div className="studio-scroll flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading account…
            </div>
          ) : tab === 'profile' ? (
            <div className="space-y-6">
              {/* Statistics overview */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {isStaff ? (
                  <>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                      <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {(summary?.stats.publishedCount ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Published</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                      <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {(summary?.stats.totalViews ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Total views</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                      <p className="font-mono text-lg font-semibold tabular-nums text-teal-800 dark:text-teal-400">
                        {(summary?.stats.totalLikes ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Total likes</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                      <p className="font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {(summary?.stats.totalDislikes ?? 0).toLocaleString()}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Dislikes</p>
                    </div>
                  </>
                ) : (
                  <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D1218]">
                    <p className="font-mono text-lg font-semibold tabular-nums text-teal-800 dark:text-teal-400">
                      {(summary?.stats.likedStoriesCount ?? 0).toLocaleString()}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Stories liked</p>
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
                  {error}
                </div>
              )}

              {savedNotice && (
                <div className="rounded-md border border-teal-700/25 bg-teal-50/70 px-3.5 py-2 text-xs font-medium text-teal-900 dark:border-teal-500/30 dark:bg-teal-950/40 dark:text-teal-200">
                  {savedNotice}
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-display-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Display Name
                  </label>
                  <input
                    id="profile-display-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-bio"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Bio <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    id="profile-bio"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Share a short bio about yourself or your writing..."
                    className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white hover:bg-teal-900 disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {saving ? 'Saving…' : 'Save Profile'}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <div className="space-y-3">
              {!summary || summary.stories.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No stories created yet.
                </p>
              ) : (
                summary.stories.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenStory(st.id);
                    }}
                    className="flex w-full items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-700/50 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0E1319] dark:hover:border-teal-500/50 dark:hover:bg-slate-800/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {st.title}
                      </p>
                      <p className="mt-0.5 text-[11px] capitalize text-slate-500 dark:text-slate-400">
                        {st.accessTier} · {st.isPublished ? 'Published' : 'Draft'} · {st.chapterCount} ch · {st.totalWords.toLocaleString()} words
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1" title="Unique views">
                        <Eye className="h-3.5 w-3.5 text-slate-400" />
                        {st.viewCount ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Likes">
                        <ThumbsUp className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                        {st.likeCount ?? 0}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Dislikes">
                        <ThumbsDown className="h-3.5 w-3.5 text-slate-400" />
                        {st.dislikeCount ?? 0}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
