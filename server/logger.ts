import crypto from 'node:crypto';
import type express from 'express';
import { insertAuditLog } from './db.ts';
import type { AuditLogCategory, AuthUser } from '../src/types.ts';

const REDACTED_KEYS = new Set([
  'password',
  'pass',
  'token',
  'code',
  'otp',
  'apikey',
  'api_key',
  'secret',
  'cookie',
  'authorization',
  'set-cookie',
]);

export function redactMeta(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => redactMeta(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactMeta(v, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === 'string' && value.length > 500) {
    return `${value.slice(0, 500)}…`;
  }
  return value;
}

export function getRequestIp(req: express.Request): string | null {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd?.split(',')[0]?.trim();
  return (raw || req.ip || req.socket?.remoteAddress || '').trim() || null;
}

export function logServerEvent(
  level: 'info' | 'warn' | 'error',
  message: string,
  meta?: Record<string, unknown>
): void {
  const payload: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...(meta ? (redactMeta(meta) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function createRequestLoggerMiddleware(): express.RequestHandler {
  return (req, res, next) => {
    if (!req.path.startsWith('/api')) {
      next();
      return;
    }
    const requestId = crypto.randomBytes(6).toString('hex');
    const startedAt = Date.now();
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      // Skip noisy health checks unless they fail
      if (req.path === '/api/health' && res.statusCode < 400) return;
      const user = (req as express.Request & { user?: AuthUser | null }).user ?? null;
      const level: 'info' | 'warn' | 'error' =
        res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      logServerEvent(level, 'api_request', {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
        userId: user?.id ?? null,
        role: user?.role ?? null,
        ip: getRequestIp(req),
      });
    });

    next();
  };
}

export function recordAudit(
  req: express.Request | null,
  params: {
    actor?: AuthUser | null;
    actorLabel?: string | null;
    actorRole?: string | null;
    category: AuditLogCategory;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    summary: string;
    metadata?: Record<string, unknown> | null;
  }
): void {
  try {
    const actor =
      params.actor !== undefined
        ? params.actor
        : req
          ? ((req as express.Request & { user?: AuthUser | null }).user ?? null)
          : null;
    const derivedLabel =
      params.actorLabel ??
      (actor
        ? actor.displayName?.trim() || actor.username || actor.email || actor.id
        : 'Anonymous');
    const safeMeta = params.metadata
      ? (redactMeta(params.metadata) as Record<string, unknown>)
      : null;

    insertAuditLog({
      actorUserId: actor?.id ?? null,
      actorLabel: derivedLabel,
      actorRole: params.actorRole ?? actor?.role ?? null,
      category: params.category,
      action: params.action,
      targetType: params.targetType ?? null,
      targetId: params.targetId ?? null,
      summary: params.summary,
      metadataJson: safeMeta ? JSON.stringify(safeMeta) : null,
      ipAddress: req ? getRequestIp(req) : null,
    });
  } catch (err) {
    logServerEvent('error', 'audit_log_write_failed', {
      action: params.action,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
