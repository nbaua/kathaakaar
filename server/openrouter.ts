import { OPENROUTER_PREFIX } from '../src/types.ts';
import type { OpenRouterModelOption } from '../src/types.ts';

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export class OpenRouterError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly retryable: boolean;

  constructor(message: string, statusCode: number, code: string, retryable = false) {
    super(message);
    this.name = 'OpenRouterError';
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
  }
}

function buildHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey.trim()}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': process.env.APP_URL || 'http://localhost:3000',
    'X-Title': 'KathaaKaar',
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new OpenRouterError(
        'OpenRouter took too long to respond and timed out. Try again or pick a faster model.',
        504,
        'TIMEOUT',
        true
      );
    }
    throw new OpenRouterError(
      'Unable to reach OpenRouter right now. Check your network connection and retry.',
      502,
      'NETWORK_ERROR',
      true
    );
  } finally {
    clearTimeout(timer);
  }
}

interface RawOpenRouterModel {
  id?: unknown;
  name?: unknown;
  context_length?: unknown;
  pricing?: {
    prompt?: unknown;
    completion?: unknown;
  };
}

function isZeroPrice(value: unknown): boolean {
  if (value === 0 || value === '0') return true;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return false;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed === 0;
  }
  return false;
}

const PREFERRED_STORY_PATTERNS = [
  /deepseek.*r1|deepseek.*chat|deepseek.*v3/i,
  /llama.*3\.3.*70b|llama.*3\.1.*70b|llama.*4/i,
  /qwen.*3|qwen.*2\.5.*72b/i,
  /mistral.*small|mistral.*nemo|mistral.*7b/i,
  /gemma.*3|gemini.*flash/i,
];

const modelHealth = new Map<
  string,
  { failures: number; successes: number; cooldownUntil: number }
>();

const excludedStoryModelPatterns =
  /(code|coder|coding|embed|embedding|vision|image|audio|speech|tts|moderation|classif|rerank|search|research|math|ocr)/i;

export function isEligibleStoryModel(model: OpenRouterModelOption): boolean {
  const haystack = `${model.rawId} ${model.label}`;
  return !excludedStoryModelPatterns.test(haystack);
}

export function recordOpenRouterSuccess(modelRawId: string): void {
  const current = modelHealth.get(modelRawId) ?? { failures: 0, successes: 0, cooldownUntil: 0 };
  modelHealth.set(modelRawId, {
    failures: Math.max(0, current.failures - 1),
    successes: current.successes + 1,
    cooldownUntil: 0,
  });
}

export function recordOpenRouterFailure(modelRawId: string, retryable: boolean): void {
  const current = modelHealth.get(modelRawId) ?? { failures: 0, successes: 0, cooldownUntil: 0 };
  modelHealth.set(modelRawId, {
    failures: current.failures + 1,
    successes: current.successes,
    cooldownUntil: retryable ? Date.now() + Math.min(15 * 60_000, 60_000 * 2 ** current.failures) : 0,
  });
}

export function rankOpenRouterModels(models: OpenRouterModelOption[]): OpenRouterModelOption[] {
  const now = Date.now();
  return [...models].sort((a, b) => {
    const ah = modelHealth.get(a.rawId);
    const bh = modelHealth.get(b.rawId);
    const aCooldown = ah && ah.cooldownUntil > now ? 1 : 0;
    const bCooldown = bh && bh.cooldownUntil > now ? 1 : 0;
    if (aCooldown !== bCooldown) return aCooldown - bCooldown;
    const aScore = ah ? ah.successes - ah.failures : 0;
    const bScore = bh ? bh.successes - bh.failures : 0;
    if (aScore !== bScore) return bScore - aScore;
    const rankDiff = rankModel(a) - rankModel(b);
    if (rankDiff !== 0) return rankDiff;
    return a.label.localeCompare(b.label);
  });
}

function rankModel(model: OpenRouterModelOption): number {
  const hay = `${model.rawId} ${model.label}`;
  for (let i = 0; i < PREFERRED_STORY_PATTERNS.length; i++) {
    if (PREFERRED_STORY_PATTERNS[i].test(hay)) return i;
  }
  return PREFERRED_STORY_PATTERNS.length;
}

export async function validateOpenRouterKey(apiKey: string): Promise<void> {
  const cleaned = apiKey.trim();
  if (!cleaned) {
    throw new OpenRouterError(
      'Please enter your OpenRouter API key.',
      400,
      'OPENROUTER_KEY_MISSING',
      false
    );
  }

  const res = await fetchWithTimeout(
    `${OPENROUTER_BASE_URL}/auth/key`,
    { method: 'GET', headers: buildHeaders(cleaned) },
    15_000
  );

  if (res.status === 401 || res.status === 403) {
    throw new OpenRouterError(
      'OpenRouter rejected that API key. Please check the key and try again.',
      401,
      'OPENROUTER_KEY_INVALID',
      false
    );
  }

  if (!res.ok) {
    throw new OpenRouterError(
      `OpenRouter key check failed (HTTP ${res.status}). Please retry in a moment.`,
      res.status >= 500 ? 503 : res.status,
      'OPENROUTER_AUTH_ERROR',
      res.status >= 500 || res.status === 429
    );
  }
}

export async function fetchOpenRouterFreeModels(
  apiKey: string,
  options: { skipValidation?: boolean } = {}
): Promise<OpenRouterModelOption[]> {
  if (!options.skipValidation) {
    await validateOpenRouterKey(apiKey);
  }

  const res = await fetchWithTimeout(
    `${OPENROUTER_BASE_URL}/models`,
    { method: 'GET', headers: buildHeaders(apiKey) },
    20_000
  );

  if (res.status === 401 || res.status === 403) {
    throw new OpenRouterError(
      'OpenRouter rejected the configured API key.',
      401,
      'OPENROUTER_KEY_INVALID',
      false
    );
  }

  if (!res.ok) {
    throw new OpenRouterError(
      `Could not fetch models from OpenRouter (HTTP ${res.status}).`,
      res.status >= 500 ? 503 : res.status,
      'OPENROUTER_MODELS_ERROR',
      res.status >= 500 || res.status === 429
    );
  }

  const payload = (await res.json()) as { data?: unknown };
  const rows = Array.isArray(payload.data) ? (payload.data as RawOpenRouterModel[]) : [];

  const freeModels: OpenRouterModelOption[] = [];
  const seen = new Set<string>();

  for (const row of rows) {
    const rawId = typeof row.id === 'string' ? row.id.trim() : '';
    if (!rawId || seen.has(rawId)) continue;

    const freeByPricing =
      isZeroPrice(row.pricing?.prompt) && isZeroPrice(row.pricing?.completion);
    const freeBySuffix = rawId.toLowerCase().endsWith(':free');
    if (!freeByPricing && !freeBySuffix) continue;

    const rawLabel = typeof row.name === 'string' && row.name.trim() ? row.name.trim() : rawId;
    const label = rawLabel.replace(/\s*\(free\)\s*$/i, '').trim() || rawId;
    const modelOption = {
      id: `${OPENROUTER_PREFIX}${rawId}`,
      rawId,
      label,
      contextLength:
        typeof row.context_length === 'number' && Number.isFinite(row.context_length)
          ? row.context_length
          : undefined,
      isFree: true,
    };
    if (!isEligibleStoryModel(modelOption)) continue;

    seen.add(rawId);
    const contextLength =
      typeof row.context_length === 'number' && Number.isFinite(row.context_length)
        ? row.context_length
        : undefined;

    freeModels.push({
      id: `${OPENROUTER_PREFIX}${rawId}`,
      rawId,
      label,
      contextLength,
      isFree: true,
    });
  }

  freeModels.sort((a, b) => {
    const rankDiff = rankModel(a) - rankModel(b);
    if (rankDiff !== 0) return rankDiff;
    return a.label.localeCompare(b.label);
  });

  return freeModels;
}

export async function callOpenRouterChat(params: {
  apiKey: string;
  modelRawId: string;
  systemInstruction: string;
  input: string;
  timeoutMs: number;
  jsonMode?: boolean;
}): Promise<string> {
  const { apiKey, modelRawId, systemInstruction, input, timeoutMs, jsonMode } = params;
  const cleanedKey = apiKey.trim();
  if (!cleanedKey) {
    throw new OpenRouterError(
      'OpenRouter is not connected. Add your OpenRouter API key in the model settings first.',
      401,
      'OPENROUTER_KEY_MISSING',
      false
    );
  }

  const systemText = jsonMode
    ? `${systemInstruction}\n\nRespond ONLY with a single valid JSON object matching the requested schema. Do not include markdown fences or extra commentary.`
    : systemInstruction;

  const sendOnce = async (useResponseFormat: boolean): Promise<{ ok: boolean; status: number; bodyText: string }> => {
    const body: Record<string, unknown> = {
      model: modelRawId,
      messages: [
        { role: 'system', content: systemText },
        { role: 'user', content: input },
      ],
    };
    if (useResponseFormat) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetchWithTimeout(
      `${OPENROUTER_BASE_URL}/chat/completions`,
      {
        method: 'POST',
        headers: buildHeaders(cleanedKey),
        body: JSON.stringify(body),
      },
      timeoutMs
    );
    const bodyText = await res.text();
    return { ok: res.ok, status: res.status, bodyText };
  };

  let usedJsonFormat = Boolean(jsonMode);
  let attemptResult = await sendOnce(usedJsonFormat);

  // Some free OpenRouter models reject response_format: json_object with HTTP 400
  if (!attemptResult.ok && usedJsonFormat && attemptResult.status === 400) {
    usedJsonFormat = false;
    attemptResult = await sendOnce(false);
  }

  // One transient retry for rate limits / upstream hiccups
  if (!attemptResult.ok && (attemptResult.status === 429 || attemptResult.status === 502 || attemptResult.status === 503)) {
    await new Promise((resolve) => setTimeout(resolve, 900));
    attemptResult = await sendOnce(usedJsonFormat);
  }

  if (!attemptResult.ok) {
    let detail = '';
    try {
      const parsedErr = JSON.parse(attemptResult.bodyText) as { error?: { message?: string } };
      if (typeof parsedErr?.error?.message === 'string') {
        detail = parsedErr.error.message;
      }
    } catch {
      detail = '';
    }

    if (attemptResult.status === 401 || attemptResult.status === 403) {
      throw new OpenRouterError(
        'OpenRouter rejected your API key. Reconnect your key in the OpenRouter settings.',
        401,
        'OPENROUTER_KEY_INVALID',
        false
      );
    }
    if (attemptResult.status === 429) {
      recordOpenRouterFailure(modelRawId, true);
      throw new OpenRouterError(
        detail || 'Rate limit reached on this free OpenRouter model. Try again in a few seconds or switch models.',
        429,
        'OPENROUTER_RATE_LIMIT',
        true
      );
    }
    if (attemptResult.status === 404) {
      throw new OpenRouterError(
        'That OpenRouter model is no longer available. Open OpenRouter settings and pick another free model.',
        404,
        'MODEL_NOT_FOUND',
        false
      );
    }
    if (attemptResult.status === 502 || attemptResult.status === 503) {
      recordOpenRouterFailure(modelRawId, true);
      throw new OpenRouterError(
        'The selected OpenRouter model is temporarily busy. Retry or choose another model.',
        503,
        'SERVICE_UNAVAILABLE',
        true
      );
    }
    recordOpenRouterFailure(modelRawId, attemptResult.status >= 500);
    throw new OpenRouterError(
      detail ? detail.slice(0, 220) : `OpenRouter request failed (HTTP ${attemptResult.status}).`,
      attemptResult.status >= 400 && attemptResult.status < 600 ? attemptResult.status : 502,
      'OPENROUTER_ERROR',
      attemptResult.status >= 500
    );
  }

  recordOpenRouterSuccess(modelRawId);
  let data: {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };
  try {
    data = JSON.parse(attemptResult.bodyText);
  } catch {
    throw new OpenRouterError(
      'OpenRouter returned an unreadable response. Please retry.',
      502,
      'INVALID_RESPONSE',
      true
    );
  }

  const content = data.choices?.[0]?.message?.content;
  if (typeof content === 'string') {
    return content.trim();
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  return '';
}
