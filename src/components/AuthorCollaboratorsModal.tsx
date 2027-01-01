import React, { useEffect, useState } from 'react';
import { Loader2, Trash2, UserPlus, Users, X } from 'lucide-react';
import { api } from '../api';
import type { CollaboratorRole, StoryCollaboratorRecord } from '../types';

interface AuthorCollaboratorsModalProps {
  storyId: string;
  storyTitle: string;
  onClose: () => void;
}

export function AuthorCollaboratorsModal({
  storyId,
  storyTitle,
  onClose,
}: AuthorCollaboratorsModalProps) {
  const [collaborators, setCollaborators] = useState<StoryCollaboratorRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [identifier, setIdentifier] = useState('');
  const [role, setRole] = useState<CollaboratorRole>('co_author');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getStoryCollaborators(storyId)
      .then((res) => {
        if (active) setCollaborators(res.collaborators);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load collaborators.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [storyId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = identifier.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const { collaborator } = await api.addStoryCollaborator(storyId, {
        identifier: trimmed,
        role,
      });
      setCollaborators((prev) => {
        const rest = prev.filter((c) => c.userId !== collaborator.userId);
        return [...rest, collaborator];
      });
      setIdentifier('');
      setNotice(`Added ${collaborator.displayName} as ${role === 'co_author' ? 'Co-author' : 'Editor'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add collaborator.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (userId: string) => {
    setError(null);
    try {
      await api.removeStoryCollaborator(storyId, userId);
      setCollaborators((prev) => prev.filter((c) => c.userId !== userId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove collaborator.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="collab-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2
              id="collab-modal-title"
              className="flex items-center gap-2 font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              <Users className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              Team & Collaborators
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate max-w-[360px]">
              {storyTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close collaborators dialog"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              {notice}
            </div>
          )}

          <form onSubmit={handleAdd} className="space-y-3">
            <label
              htmlFor="collab-identifier"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Invite by username or email
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="collab-identifier"
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. reader@example.com or writer"
                className="min-w-[180px] flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <select
                aria-label="Collaborator role"
                value={role}
                onChange={(e) => setRole(e.target.value as CollaboratorRole)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="co_author">Co-author</option>
                <option value="editor">Editor</option>
              </select>
              <button
                type="submit"
                disabled={submitting || !identifier.trim()}
                className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-900 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
                Add
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Co-authors can edit and schedule chapters. Editors can submit review decisions and notes.
            </p>
          </form>

          <div>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Current Collaborators ({collaborators.length})
            </h3>
            {loading ? (
              <p className="py-4 text-xs text-slate-400">Loading team…</p>
            ) : collaborators.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500 dark:border-slate-800">
                No collaborators added yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {collaborators.map((c) => (
                  <li
                    key={c.userId}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-[#0E1319]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                        {c.displayName}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {c.email || (c.username ? `@${c.username}` : '')} ·{' '}
                        <span className="capitalize">{c.role === 'co_author' ? 'Co-author' : 'Editor'}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemove(c.userId)}
                      aria-label={`Remove ${c.displayName}`}
                      className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
