import React, { useEffect, useMemo, useState } from 'react';
import {
  MessageSquare,
  ChevronDown,
  ChevronUp,
  Reply,
  Trash2,
  Flag,
  Send,
  PenTool,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { AuthUser, ChapterComment, ReportReason } from '../types';

interface ChapterCommentsPanelProps {
  chapterId: string;
  storyOwnerId?: string | null;
  currentUser: AuthUser | null;
  enableReports: boolean;
  onRequireSignIn: () => void;
}

const REPORT_REASONS: Array<{ value: ReportReason; label: string }> = [
  { value: 'harassment', label: 'Harassment or abuse' },
  { value: 'spam', label: 'Spam or self-promotion' },
  { value: 'copyright', label: 'Copyright issue' },
  { value: 'other', label: 'Other' },
];

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export const ChapterCommentsPanel: React.FC<ChapterCommentsPanelProps> = ({
  chapterId,
  storyOwnerId,
  currentUser,
  enableReports,
  onRequireSignIn,
}) => {
  const [expanded, setExpanded] = useState(true);
  const [comments, setComments] = useState<ChapterComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChapterComment | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>('harassment');
  const [reportNote, setReportNote] = useState('');
  const [reportSuccess, setReportSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getChapterComments(chapterId)
      .then((res) => {
        if (!cancelled) {
          setComments(res.comments);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load comments.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chapterId]);

  const { topLevel, repliesByParent, visibleCount } = useMemo(() => {
    const parents: ChapterComment[] = [];
    const map = new Map<string, ChapterComment[]>();
    for (const c of comments) {
      if (!c.parentId) {
        parents.push(c);
      } else {
        const list = map.get(c.parentId) ?? [];
        list.push(c);
        map.set(c.parentId, list);
      }
    }
    let count = parents.length;
    for (const p of parents) {
      count += (map.get(p.id) ?? []).length;
    }
    return { topLevel: parents, repliesByParent: map, visibleCount: count };
  }, [comments]);

  const canDeleteComment = (comment: ChapterComment): boolean => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;
    if (comment.userId === currentUser.id) return true;
    if (storyOwnerId && storyOwnerId === currentUser.id) return true;
    return false;
  };

  const handlePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    const trimmed = body.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    try {
      const { comment } = await api.createChapterComment(chapterId, { body: trimmed });
      setComments((prev) => [...prev, comment]);
      setBody('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post comment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostReply = async (parentId: string) => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    const trimmed = replyBody.trim();
    if (!trimmed) return;
    setSubmitting(true);
    setError(null);
    try {
      const { comment } = await api.createChapterComment(chapterId, {
        body: trimmed,
        parentId,
      });
      setComments((prev) => [...prev, comment]);
      setReplyBody('');
      setReplyingTo(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post reply.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    setError(null);
    try {
      await api.deleteComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete comment.');
    }
  };

  const handleSubmitReport = async (commentId: string) => {
    if (!currentUser) {
      onRequireSignIn();
      return;
    }
    setError(null);
    try {
      await api.reportComment(commentId, {
        reason: reportReason,
        details: reportNote.trim(),
      });
      setReportingId(null);
      setReportNote('');
      setReportSuccess('Comment reported to moderators.');
      window.setTimeout(() => setReportSuccess(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not report comment.');
    }
  };

  const renderComment = (comment: ChapterComment, isReply = false) => (
    <div
      key={comment.id}
      className={
        isReply
          ? 'ml-8 mt-3 pl-4 border-l-2 border-[#0F766E]/25'
          : 'py-4 border-b border-[#0B1720]/10 last:border-b-0'
      }
      data-testid={`chapter-comment-${comment.id}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[13px] font-semibold text-[#0B1720]">
            {comment.authorName}
          </span>
          {comment.isStoryAuthor && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-[#0F766E]/10 text-[#0F766E] rounded">
              <PenTool className="w-2.5 h-2.5" />
              Author
            </span>
          )}
          <span className="text-[11px] text-[#0B1720]/45">
            {formatRelativeDate(comment.createdAt)}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isReply && (
            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  onRequireSignIn();
                  return;
                }
                setReplyingTo(replyingTo?.id === comment.id ? null : comment);
                setReplyBody('');
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0B1720]/60 hover:text-[#0F766E] rounded transition-colors cursor-pointer"
              aria-label="Reply to comment"
            >
              <Reply className="w-3 h-3" />
              Reply
            </button>
          )}
          {enableReports && currentUser && comment.userId !== currentUser.id && (
            <button
              type="button"
              onClick={() => {
                setReportingId(reportingId === comment.id ? null : comment.id);
                setReportReason('harassment');
                setReportNote('');
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0B1720]/50 hover:text-amber-700 rounded transition-colors cursor-pointer"
              aria-label="Report comment"
            >
              <Flag className="w-3 h-3" />
              Report
            </button>
          )}
          {canDeleteComment(comment) && (
            <button
              type="button"
              onClick={() => handleDelete(comment.id)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0B1720]/45 hover:text-rose-600 rounded transition-colors cursor-pointer"
              aria-label="Delete comment"
            >
              <Trash2 className="w-3 h-3" />
              Delete
            </button>
          )}
        </div>
      </div>

      <p className="mt-1.5 text-[14px] leading-relaxed text-[#0B1720]/85 whitespace-pre-wrap break-words">
        {comment.body}
      </p>

      {reportingId === comment.id && (
        <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-md space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-amber-900">Report comment</span>
            <button
              type="button"
              onClick={() => setReportingId(null)}
              className="text-amber-700/70 hover:text-amber-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value as ReportReason)}
              className="px-2 py-1.5 text-[12px] border border-amber-300 bg-white rounded text-[#0B1720]"
            >
              {REPORT_REASONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              placeholder="Optional note for moderators"
              className="flex-1 min-w-[160px] px-2.5 py-1.5 text-[12px] border border-amber-300 bg-white rounded text-[#0B1720]"
            />
            <button
              type="button"
              onClick={() => handleSubmitReport(comment.id)}
              className="px-3 py-1.5 text-[12px] font-semibold bg-amber-700 text-white rounded hover:bg-amber-800 cursor-pointer"
            >
              Submit report
            </button>
          </div>
        </div>
      )}

      {!isReply && replyingTo?.id === comment.id && (
        <div className="ml-8 mt-3 flex flex-col gap-2">
          <textarea
            value={replyBody}
            onChange={(e) => setReplyBody(e.target.value)}
            rows={2}
            placeholder={`Reply to ${comment.authorName}...`}
            className="w-full px-3 py-2 text-[13px] border border-[#0B1720]/20 bg-white rounded-md text-[#0B1720] focus:outline-none focus:border-[#0F766E]"
          />
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              className="px-3 py-1 text-[12px] font-medium text-[#0B1720]/60 hover:text-[#0B1720] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || !replyBody.trim()}
              onClick={() => handlePostReply(comment.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-[12px] font-semibold bg-[#0F766E] text-white rounded hover:bg-[#0F3D3E] disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              Post reply
            </button>
          </div>
        </div>
      )}

      {!isReply &&
        (repliesByParent.get(comment.id) ?? []).map((reply) => renderComment(reply, true))}
    </div>
  );

  return (
    <section
      className="mt-12 pt-8 border-t border-[#0B1720]/15"
      aria-label="Chapter discussions"
      data-testid="chapter-comments-panel"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between text-left py-2 cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <MessageSquare className="w-4 h-4 text-[#0F766E]" />
          <h3 className="font-display text-[20px] font-semibold text-[#0B1720]">
            Chapter Discussion
          </h3>
          <span className="text-[12px] font-semibold text-[#0B1720]/50">
            ({visibleCount})
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-[#0B1720]/50" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#0B1720]/50" />
        )}
      </button>

      {expanded && (
        <div className="mt-4">
          {reportSuccess && (
            <div className="mb-4 px-3 py-2 text-[12px] font-medium bg-emerald-50 border border-emerald-200 text-emerald-800 rounded">
              {reportSuccess}
            </div>
          )}
          {error && (
            <div className="mb-4 px-3 py-2 text-[12px] font-medium bg-rose-50 border border-rose-200 text-rose-700 rounded">
              {error}
            </div>
          )}

          <form onSubmit={handlePost} className="mb-6 space-y-2.5">
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={3}
              placeholder={
                currentUser
                  ? 'Share a thought on this chapter...'
                  : 'Sign in to join the chapter discussion'
              }
              onFocus={() => {
                if (!currentUser) onRequireSignIn();
              }}
              className="w-full px-3.5 py-2.5 text-[14px] border border-[#0B1720]/20 bg-white rounded-md text-[#0B1720] focus:outline-none focus:border-[#0F766E]"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting || !body.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-[13px] font-semibold bg-[#0B1720] text-white rounded-md hover:bg-[#0F766E] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Posting...' : 'Post comment'}
              </button>
            </div>
          </form>

          {loading ? (
            <p className="text-[13px] text-[#0B1720]/50 py-4">Loading discussion...</p>
          ) : topLevel.length === 0 ? (
            <p className="text-[13px] text-[#0B1720]/50 py-4 italic">
              No comments yet. Start the conversation!
            </p>
          ) : (
            <div>{topLevel.map((comment) => renderComment(comment, false))}</div>
          )}
        </div>
      )}
    </section>
  );
};
