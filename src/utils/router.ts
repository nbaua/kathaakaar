import type { AdminTab, AuthorTab } from '../types';

export type AppRoute =
  | { view: 'library' }
  | { view: 'login'; next: string | null }
  | { view: 'reader'; storyId: string; chapterId: string | null }
  | { view: 'editor'; storyId: string; chapterId: string | null }
  | { view: 'admin'; tab: AdminTab }
  | { view: 'author'; tab: AuthorTab };

const ADMIN_TABS = new Set<AdminTab>([
  'overview',
  'stories',
  'users',
  'pricing',
  'payments',
  'moderation',
  'settings',
  'logs',
  'promos',
]);

const AUTHOR_TABS = new Set<AuthorTab>([
  'dashboard',
  'stories',
  'analytics',
  'schedule',
  'notifications',
]);

export function safeInternalNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return null;
  // Block protocol-relative URLs (//evil.com), backslashes, and login loops
  if (trimmed.startsWith('//') || trimmed.includes('\\')) return null;
  if (trimmed === '/login' || trimmed.startsWith('/login?')) return null;
  return trimmed;
}

export function parseLocation(pathname: string, search = ''): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);

  if (clean === '/') {
    return { view: 'library' };
  }

  if (clean === '/login') {
    return { view: 'login', next: safeInternalNextPath(params.get('next')) };
  }

  if (clean === '/admin') {
    return { view: 'admin', tab: 'overview' };
  }
  const adminMatch = clean.match(/^\/admin\/([^/]+)$/);
  if (adminMatch) {
    const seg = decodeURIComponent(adminMatch[1]) as AdminTab;
    return { view: 'admin', tab: ADMIN_TABS.has(seg) ? seg : 'overview' };
  }

  if (clean === '/author') {
    return { view: 'author', tab: 'dashboard' };
  }
  const authorEditMatch = clean.match(/^\/author\/stories\/([^/]+)\/edit(?:\/([^/]+))?$/);
  if (authorEditMatch) {
    return {
      view: 'editor',
      storyId: decodeURIComponent(authorEditMatch[1]),
      chapterId: authorEditMatch[2] ? decodeURIComponent(authorEditMatch[2]) : null,
    };
  }
  const authorTabMatch = clean.match(/^\/author\/([^/]+)$/);
  if (authorTabMatch) {
    const seg = decodeURIComponent(authorTabMatch[1]) as AuthorTab;
    return { view: 'author', tab: AUTHOR_TABS.has(seg) ? seg : 'dashboard' };
  }

  const storyMatch = clean.match(/^\/story\/([^/]+)(?:\/chapter\/([^/]+))?$/);
  if (storyMatch) {
    return {
      view: 'reader',
      storyId: decodeURIComponent(storyMatch[1]),
      chapterId: storyMatch[2] ? decodeURIComponent(storyMatch[2]) : null,
    };
  }

  return { view: 'library' };
}

export function buildPath(route: AppRoute): string {
  switch (route.view) {
    case 'library':
      return '/';
    case 'login':
      return route.next
        ? `/login?next=${encodeURIComponent(route.next)}`
        : '/login';
    case 'admin':
      return `/admin/${route.tab}`;
    case 'author':
      return `/author/${route.tab}`;
    case 'editor':
      return route.chapterId
        ? `/author/stories/${encodeURIComponent(route.storyId)}/edit/${encodeURIComponent(route.chapterId)}`
        : `/author/stories/${encodeURIComponent(route.storyId)}/edit`;
    case 'reader':
      return route.chapterId
        ? `/story/${encodeURIComponent(route.storyId)}/chapter/${encodeURIComponent(route.chapterId)}`
        : `/story/${encodeURIComponent(route.storyId)}`;
  }
}

export function defaultPostLoginPath(role: string): string {
  if (role === 'admin') return '/admin/overview';
  if (role === 'writer') return '/author/dashboard';
  return '/';
}
