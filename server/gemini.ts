import { GoogleGenAI } from '@google/genai';
import { OPENROUTER_PREFIX, isOpenRouterModelId } from '../src/types.ts';
import type {
  BrainstormPath,
  Chapter,
  ContinueDestination,
  ExpansionDepth,
  GenerationAction,
  ParagraphToolMode,
  Story,
} from '../src/types.ts';
import {
  OpenRouterError,
  callOpenRouterChat,
  fetchOpenRouterFreeModels,
  rankOpenRouterModels,
  recordOpenRouterFailure,
} from './openrouter.ts';
import { getEffectiveGeminiApiKey, getGenerationRatingScore } from './db.ts';

export class AIError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly retryable: boolean;

  constructor(message: string, statusCode: number, code: string, retryable = false) {
    super(message);
    this.name = 'AIError';
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
  }
}

function getClient(): GoogleGenAI {
  const apiKey = getEffectiveGeminiApiKey();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AIError(
      'Gemini API key is not configured. Ask an admin to add it in AI Provider Settings.',
      503,
      'API_KEY_MISSING',
      false
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function normalizeProviderError(err: unknown): AIError {
  if (err instanceof AIError) return err;
  if (err instanceof OpenRouterError) {
    return new AIError(err.message, err.statusCode, err.code, err.retryable);
  }

  const rawMsg = err instanceof Error ? err.message : String(err);
  const statusMatch =
    (err as { status?: number; statusCode?: number })?.status ??
    (err as { status?: number; statusCode?: number })?.statusCode;

  if (rawMsg.includes('TIMEOUT_EXCEEDED') || (err as { name?: string })?.name === 'AbortError') {
    return new AIError(
      'The AI writer took too long to respond and timed out. Try a shorter chapter length or retry.',
      504,
      'TIMEOUT',
      true
    );
  }

  if (statusMatch === 429 || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(rawMsg)) {
    return new AIError(
      'Rate limit or quota reached for this AI model. Wait a few seconds and retry, or ask an admin to review the Gemini key in AI Provider Settings.',
      429,
      'RATE_LIMIT',
      true
    );
  }

  if (statusMatch === 401 || statusMatch === 403 || /PERMISSION_DENIED|API_KEY_INVALID|unauthorized/i.test(rawMsg)) {
    return new AIError(
      'API authentication failed. Please ask an admin to verify the Gemini key in AI Provider Settings.',
      403,
      'API_KEY_INVALID',
      false
    );
  }

  if (statusMatch === 404 || /NOT_FOUND|model.*not found|no longer available/i.test(rawMsg)) {
    return new AIError(
      'The selected AI model has been retired. Switch to Gemini Helium or Gemini 3.5 Flash Lite and retry.',
      404,
      'MODEL_NOT_FOUND',
      false
    );
  }

  if (statusMatch === 503 || statusMatch === 502 || /overloaded|unavailable|ECONNRESET|fetch failed/i.test(rawMsg)) {
    return new AIError(
      'The AI service is temporarily busy. Please try again in a moment.',
      503,
      'SERVICE_UNAVAILABLE',
      true
    );
  }

  return new AIError(
    rawMsg.length > 220 ? `${rawMsg.slice(0, 220)}...` : rawMsg || 'Unexpected error communicating with the AI writer.',
    502,
    'UPSTREAM_ERROR',
    true
  );
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('TIMEOUT_EXCEEDED'));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callWithRetry<T>(
  operation: () => Promise<T>,
  timeoutMs: number,
  maxRetries = 2
): Promise<T> {
  let lastError: AIError | null = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await withTimeout(operation(), timeoutMs);
    } catch (err) {
      const normalized = normalizeProviderError(err);
      lastError = normalized;
      if (!normalized.retryable || normalized.code === 'TIMEOUT' || attempt === maxRetries) {
        throw normalized;
      }
      const backoffMs = 800 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
    }
  }
  throw lastError ?? new AIError('AI request failed after retries.', 502, 'UPSTREAM_ERROR', true);
}

async function invokeTextModel(params: {
  model: string;
  systemInstruction: string;
  input: string;
  timeoutMs: number;
  maxRetries?: number;
  thinkingLevel?: 'low' | 'medium' | 'high';
  jsonSchema?: Record<string, unknown>;
  openRouterApiKey?: string;
}): Promise<string> {
  const {
    model,
    systemInstruction,
    input,
    timeoutMs,
    maxRetries = 2,
    thinkingLevel,
    jsonSchema,
    openRouterApiKey,
  } = params;

  const rankForStory = (models: Awaited<ReturnType<typeof fetchOpenRouterFreeModels>>) =>
    rankOpenRouterModels(models).sort((a, b) => {
      const ratingGap = getGenerationRatingScore(b.id) - getGenerationRatingScore(a.id);
      return Math.abs(ratingGap) > 0.25 ? ratingGap : 0;
    });

  if (isOpenRouterModelId(model)) {
    const rawId = model.slice(OPENROUTER_PREFIX.length).trim();
    if (!rawId) {
      throw new AIError('Invalid OpenRouter model identifier.', 400, 'MODEL_NOT_FOUND', false);
    }
    try {
      const schemaInstruction = jsonSchema
        ? `${systemInstruction}\n\nRequired JSON schema:\n${JSON.stringify(jsonSchema)}`
        : systemInstruction;
      return await callOpenRouterChat({
        apiKey: openRouterApiKey ?? '',
        modelRawId: rawId,
        systemInstruction: schemaInstruction,
        input,
        timeoutMs,
        jsonMode: Boolean(jsonSchema),
      });
    } catch (err) {
      if (err instanceof OpenRouterError) {
        recordOpenRouterFailure(rawId, err.retryable);
        if (err.retryable && openRouterApiKey) {
          try {
            const candidates = rankForStory(
              await fetchOpenRouterFreeModels(openRouterApiKey, { skipValidation: true })
            ).filter((candidate) => candidate.rawId !== rawId).slice(0, 3);
            for (const candidate of candidates) {
              try {
                const schemaInstruction = jsonSchema
                  ? `${systemInstruction}\n\nRequired JSON schema:\n${JSON.stringify(jsonSchema)}`
                  : systemInstruction;
                return await callOpenRouterChat({
                  apiKey: openRouterApiKey,
                  modelRawId: candidate.rawId,
                  systemInstruction: schemaInstruction,
                  input,
                  timeoutMs,
                  jsonMode: Boolean(jsonSchema),
                });
              } catch (fallbackErr) {
                if (fallbackErr instanceof OpenRouterError) {
                  recordOpenRouterFailure(candidate.rawId, fallbackErr.retryable);
                }
              }
            }
          } catch {
            // Preserve the original OpenRouter error if model discovery also fails.
          }
        }
      }
      throw normalizeProviderError(err);
    }
  }

  if (model === 'auto' && openRouterApiKey) {
    try {
      const candidates = rankForStory(
        await fetchOpenRouterFreeModels(openRouterApiKey, { skipValidation: true })
      ).slice(0, 3);
      for (const candidate of candidates) {
        try {
          const schemaInstruction = jsonSchema
            ? `${systemInstruction}\n\nRequired JSON schema:\n${JSON.stringify(jsonSchema)}`
            : systemInstruction;
          return await callOpenRouterChat({
            apiKey: openRouterApiKey,
            modelRawId: candidate.rawId,
            systemInstruction: schemaInstruction,
            input,
            timeoutMs,
            jsonMode: Boolean(jsonSchema),
          });
        } catch (fallbackErr) {
          if (fallbackErr instanceof OpenRouterError) {
            recordOpenRouterFailure(candidate.rawId, fallbackErr.retryable);
          }
        }
      }
    } catch {
      // Continue to the built-in Gemini fallback.
    }
  }

  const ai = getClient();
  try {
    const response = await callWithRetry(
      async () =>
        ai.interactions.create({
          model: model === 'auto' ? 'gemini-helium' : model,
          system_instruction: systemInstruction,
          input,
          ...(thinkingLevel ? { generation_config: { thinking_level: thinkingLevel } } : {}),
          store: false,
          ...(jsonSchema
            ? {
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema: jsonSchema,
                },
              }
            : {}),
        }),
      timeoutMs,
      maxRetries
    );

    return response.output_text?.trim() ?? '';
  } catch (err) {
    if (openRouterApiKey && normalizeProviderError(err).retryable) {
      try {
        const candidates = rankForStory(
          await fetchOpenRouterFreeModels(openRouterApiKey, { skipValidation: true })
        ).slice(0, 3);
        for (const candidate of candidates) {
          try {
            const schemaInstruction = jsonSchema
              ? `${systemInstruction}\n\nRequired JSON schema:\n${JSON.stringify(jsonSchema)}`
              : systemInstruction;
            return await callOpenRouterChat({
              apiKey: openRouterApiKey,
              modelRawId: candidate.rawId,
              systemInstruction: schemaInstruction,
              input,
              timeoutMs,
              jsonMode: Boolean(jsonSchema),
            });
          } catch (fallbackErr) {
            if (fallbackErr instanceof OpenRouterError) {
              recordOpenRouterFailure(candidate.rawId, fallbackErr.retryable);
            }
          }
        }
      } catch {
        // Surface the original Gemini error when discovery/fallback fails.
      }
    }
    throw err;
  }
}

function normalizeCharacterDetails(raw: string | undefined | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (/^(n\/?a|none|nil|null|no|nothing|not\s+applicable|-+)$/i.test(trimmed)) {
    return '';
  }
  return trimmed;
}

function buildStoryContextBlock(story: Story, recentChapters: Chapter[]): string {
  const characters = normalizeCharacterDetails(story.characterDetails);
  const parts: string[] = [
    `Story Title: ${story.title}`,
    story.synopsis ? `Synopsis: ${story.synopsis}` : '',
    `Language: ${story.language}`,
    `Target Audience: ${story.targetAudience}`,
    `Writing Style: ${story.writingStyle}`,
    `Target Length: ${story.storyLength}`,
    characters
      ? `Character Details:\n${characters}`
      : 'Character Details: None specified — do not force preset characters; let the story introduce characters naturally as needed.',
  ];

  if (story.settingAtmosphere.trim()) {
    parts.push(`Setting and Atmosphere:\n${story.settingAtmosphere.trim()}`);
  }

  if (recentChapters.length > 0) {
    const contextDigest = recentChapters
      .slice(-3)
      .map((ch) => {
        const excerpt =
          ch.content.length > 1200
            ? `${ch.content.slice(0, 450)}\n...\n${ch.content.slice(-650)}`
            : ch.content;
        return `Chapter ${ch.chapterOrder}: ${ch.title}\n${excerpt}`;
      })
      .join('\n\n---\n\n');
    parts.push(`Recent Chapters for Continuity:\n${contextDigest}`);
  }

  return parts.filter(Boolean).join('\n\n');
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Attempt extracting outer braces
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      const sliced = candidate.slice(start, end + 1);
      const parsed = JSON.parse(sliced);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    }
  }
  throw new AIError(
    'The AI writer returned an unexpected format. Please retry the generation.',
    502,
    'INVALID_RESPONSE',
    true
  );
}

export interface GenerateStoryResult {
  suggestedTitle: string;
  content: string;
}

export async function generateStoryContent(params: {
  story: Story;
  recentChapters: Chapter[];
  prompt: string;
  action: GenerationAction;
  language: string;
  model: string;
  openRouterApiKey?: string;
}): Promise<GenerateStoryResult> {
  const { story, recentChapters, prompt, action, language, model, openRouterApiKey } = params;

  const actionInstruction =
    action === 'plot_twist'
      ? `Write an inventive, believable plot twist scene or revelation that recontextualizes prior events and deepens stakes for the characters.`
      : action === 'character_arc'
      ? `Write a resonant character arc progression scene focusing on internal motivation, choices, dialogue, and emotional shift among the defined characters.`
      : `Write the next full chapter of the story with strong scene pacing, sensory detail, dialogue, and continuity from previous chapters.`;

  const systemInstruction = [
    `You are KathaaKaar, a literary novelist and book-writing studio engine.`,
    `Write entirely in ${language}.`,
    `Adapt voice, vocabulary, and tone strictly for Target Audience: ${story.targetAudience} and Writing Style: ${story.writingStyle}.`,
    `Aim closely for the requested length: ${story.storyLength}.`,
    `Format narrative cleanly in Markdown paragraphs separated by blank lines. You may use **bold**, *italic*, and <u>underline</u> sparingly for literary emphasis, and > for occasional letters or quotes.`,
    `Do NOT include the chapter title at the top of the body text; put it only inside the JSON field "suggestedTitle".`,
    `Never include meta commentary, word counts, or preamble.`,
  ].join('\n');

  const userInput = [
    buildStoryContextBlock(story, recentChapters),
    `Task:\n${actionInstruction}`,
    `Author Prompt:\n${prompt.trim()}`,
  ].join('\n\n');

  const outputText = await invokeTextModel({
    model,
    systemInstruction,
    input: userInput,
    timeoutMs: 110_000,
    maxRetries: 2,
    openRouterApiKey,
    jsonSchema: {
      type: 'object',
      properties: {
        suggestedTitle: {
          type: 'string',
          description: 'A compelling literary title (3 to 8 words) for this chapter, twist, or character arc.',
        },
        content: {
          type: 'string',
          description: 'The full narrative prose in clean Markdown paragraphs without repeating the title.',
        },
      },
      required: ['suggestedTitle', 'content'],
    },
  });

  if (!outputText) {
    throw new AIError(
      'The AI writer returned an empty response. Please refine your prompt and try again.',
      502,
      'EMPTY_RESPONSE',
      true
    );
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = parseJsonObject(outputText);
  } catch (err) {
    if (err instanceof AIError) throw err;
    throw new AIError(
      'Could not parse the AI chapter response cleanly. Please retry.',
      502,
      'INVALID_RESPONSE',
      true
    );
  }

  const suggestedTitle =
    typeof parsed.suggestedTitle === 'string' && parsed.suggestedTitle.trim()
      ? parsed.suggestedTitle.trim()
      : action === 'plot_twist'
      ? 'An Unexpected Turn'
      : action === 'character_arc'
      ? 'A Quiet Shift'
      : `Chapter ${recentChapters.length + 1}`;

  const content = typeof parsed.content === 'string' ? parsed.content.trim() : '';
  if (!content) {
    throw new AIError(
      'The generated chapter body was empty. Please retry with a slightly more specific prompt.',
      502,
      'EMPTY_RESPONSE',
      true
    );
  }

  return { suggestedTitle, content };
}

export async function runParagraphTool(params: {
  story: Story;
  mode: ParagraphToolMode;
  selectedText: string;
  surroundingContext: string;
  instruction: string;
  expansionDepth: ExpansionDepth;
  language: string;
  model: string;
  openRouterApiKey?: string;
}): Promise<string> {
  const {
    story,
    mode,
    selectedText,
    surroundingContext,
    instruction,
    expansionDepth,
    language,
    model,
    openRouterApiKey,
  } = params;

  const depthGuidance =
    expansionDepth === 'gentle'
      ? 'Expand modestly (roughly 1.5x length) with clearer imagery and smoother rhythm.'
      : expansionDepth === 'immersive'
      ? 'Expand richly (roughly 2.8x to 3.5x length) into deeply textured literary prose with sensory layers, internal reaction, and vivid pacing.'
      : 'Expand thoughtfully (roughly 2x to 2.5x length) adding atmosphere, concrete sensory detail, and narrative depth.';

  const taskInstruction =
    mode === 'expander'
      ? `You are an expert literary paragraph expander. Expand and enrich the selected passage while staying faithful to its plot facts, character voice, and perspective. ${depthGuidance}`
      : `You are an expert literary paragraph generator. Rewrite or generate polished narrative prose replacing the selected text/idea, harmonizing seamlessly with the surrounding chapter.`;

  const systemInstruction = [
    taskInstruction,
    `Write entirely in ${language}.`,
    `Target Audience: ${story.targetAudience}. Writing Style: ${story.writingStyle}.`,
    `Return ONLY the finished replacement paragraph(s) with no quotes around the whole response, no preamble, and no explanation.`,
    `Maintain clean Markdown formatting (**bold**, *italic*, <u>underline</u> only where stylistically fitting).`,
  ].join('\n');

  const characters = normalizeCharacterDetails(story.characterDetails);
  const input = [
    `Story Context: ${story.title}`,
    characters ? `Characters: ${characters}` : '',
    story.settingAtmosphere ? `Setting & Atmosphere: ${story.settingAtmosphere}` : '',
    surroundingContext ? `Surrounding Chapter Context:\n${surroundingContext.slice(0, 1400)}` : '',
    `Selected Text / Paragraph:\n${selectedText}`,
    instruction.trim() ? `Author Direction:\n${instruction.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const generated = await invokeTextModel({
    model,
    systemInstruction,
    input,
    timeoutMs: 35_000,
    maxRetries: 2,
    thinkingLevel: 'low',
    openRouterApiKey,
  });

  if (!generated) {
    throw new AIError(
      'The paragraph tool returned an empty response. Please try again.',
      502,
      'EMPTY_RESPONSE',
      true
    );
  }
  return generated;
}

export function sanitizeSvg(rawSvg: string): string {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) {
    throw new AIError(
      'The illustration service did not return a valid SVG plate. Please try again.',
      502,
      'INVALID_SVG',
      true
    );
  }

  let svg = match[0];
  // Remove dangerous elements & event handlers
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*(?:"(?!#)[^"]*"|'(?!#)[^']*')/gi, '')
    .replace(/javascript:/gi, '');

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  if (!/viewBox\s*=/i.test(svg)) {
    svg = svg.replace('<svg', '<svg viewBox="0 0 640 280"');
  }

  return svg;
}

export async function generateSvgPlate(params: {
  story: Story;
  scenePrompt: string;
  model: string;
  openRouterApiKey?: string;
}): Promise<string> {
  const { story, scenePrompt, model, openRouterApiKey } = params;

  const systemInstruction = [
    `You are a master woodcut bookplate and literary engraving illustrator.`,
    `Generate a richly composed, atmospheric SVG illustration (viewBox="0 0 640 280") designed as a printed novel chapter plate.`,
    `Include: (1) a <title> containing a concise 4-8 word scene caption, (2) a warm pale archival background rect (#F4F7F6) with subtle radial or linear <defs> gradient sky/light wash, (3) delicate double-line inner ornamental frame with tiny corner ticks, (4) layered foreground/midground/background silhouettes with crisp negative space and fine engraving hatch lines (diagonal or horizontal strokes with varying opacity), and (5) a disciplined literary palette (#0B1720, #0F3D3E, #0F766E, #475569, #CBD5E1, #F4F7F6).`,
    `Output ONLY raw valid <svg viewBox="0 0 640 280" xmlns="http://www.w3.org/2000/svg">...</svg> markup. No markdown fences, no commentary, no <script>, no external links, no <image>.`,
  ].join('\n');

  const input = [
    `Story: ${story.title}`,
    story.settingAtmosphere ? `Atmosphere: ${story.settingAtmosphere}` : '',
    `Scene to illustrate: ${scenePrompt.trim()}`,
  ]
    .filter(Boolean)
    .join('\n');

  const raw = await invokeTextModel({
    model,
    systemInstruction,
    input,
    timeoutMs: 35_000,
    maxRetries: 1,
    openRouterApiKey,
  });
  return sanitizeSvg(raw);
}

export interface ContinueStoryResult {
  suggestedTitle: string;
  content: string;
}

export async function continueStoryContent(params: {
  story: Story;
  chapters: Chapter[];
  anchorChapter: Chapter | null;
  destination: ContinueDestination;
  direction: string;
  language: string;
  model: string;
  openRouterApiKey?: string;
}): Promise<ContinueStoryResult> {
  const { story, chapters, anchorChapter, destination, direction, language, model, openRouterApiKey } = params;

  const anchorContent = anchorChapter?.content.trim() ?? '';
  const exactEnding = anchorContent
    ? anchorContent.length > 2600
      ? anchorContent.slice(-2600)
      : anchorContent
    : '';

  const priorChapters = anchorChapter
    ? chapters.filter((c) => c.chapterOrder < anchorChapter.chapterOrder).slice(-2)
    : chapters.slice(-2);

  const priorSummaryBlock = priorChapters
    .map((c) => `Chapter ${c.chapterOrder}: ${c.title}\n${c.content.slice(0, 450)}…`)
    .join('\n\n---\n\n');

  const modeRules =
    destination === 'append'
      ? [
          `Pick up EXACTLY on the very next sentence/beat right after the final words of "EXACT ENDING WHERE THE AUTHOR STOPPED".`,
          `Do NOT repeat, summarize, or echo any sentence or closing phrase already written.`,
          `Match the exact POV, verb tense, character voices, rhythm, and atmosphere of the preceding passage.`,
          `Write a seamless continuation segment (roughly 350 to 700 words, or scaled toward ${story.storyLength} if shorter).`,
          `Keep "suggestedTitle" as "${anchorChapter?.title ?? 'Continuation'}".`,
        ]
      : [
          `Write the next chapter picking up directly from the unresolved moment at the end of "EXACT ENDING WHERE THE AUTHOR STOPPED".`,
          `Do NOT repeat or recap the ending verbatim—flow forward naturally from that exact moment in time or its immediate aftermath.`,
          `Match POV, character voices, tone, and continuity.`,
          `Aim closely for target length: ${story.storyLength}.`,
          `Provide a compelling new 3-to-8-word literary title in "suggestedTitle".`,
        ];

  const systemInstruction = [
    `You are KathaaKaar's AI Story Continuer.`,
    `Write entirely in ${language}.`,
    `Target Audience: ${story.targetAudience}. Writing Style: ${story.writingStyle}.`,
    ...modeRules,
    `Format narrative cleanly in Markdown paragraphs separated by blank lines. Do NOT include the chapter title at the top of "content".`,
    `No preamble, meta notes, or word counts.`,
  ].join('\n');

  const characters = normalizeCharacterDetails(story.characterDetails);
  const input = [
    `Story Title: ${story.title}`,
    story.synopsis ? `Synopsis: ${story.synopsis}` : '',
    characters
      ? `Characters:\n${characters}`
      : 'Characters: None specified — do not force preset characters into the narrative.',
    story.settingAtmosphere.trim() ? `Setting & Atmosphere:\n${story.settingAtmosphere.trim()}` : '',
    priorSummaryBlock ? `Earlier Context:\n${priorSummaryBlock}` : '',
    anchorChapter
      ? `Current Anchor Chapter: Chapter ${anchorChapter.chapterOrder} — ${anchorChapter.title}`
      : '',
    exactEnding
      ? `EXACT ENDING WHERE THE AUTHOR STOPPED:\n"""\n${exactEnding}\n"""`
      : 'No prose has been written yet. Begin the opening scene of the story.',
    direction.trim()
      ? `Author Direction for What Happens Next:\n${direction.trim()}`
      : 'Continue naturally with strong momentum, sensory grounding, and character fidelity.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const outputText = await invokeTextModel({
    model,
    systemInstruction,
    input,
    timeoutMs: 65_000,
    maxRetries: 2,
    openRouterApiKey,
    jsonSchema: {
      type: 'object',
      properties: {
        suggestedTitle: { type: 'string' },
        content: { type: 'string' },
      },
      required: ['suggestedTitle', 'content'],
    },
  });

  if (!outputText) {
    throw new AIError('The story continuer returned an empty response. Please retry.', 502, 'EMPTY_RESPONSE', true);
  }

  const parsed = parseJsonObject(outputText);
  const content = typeof parsed.content === 'string' ? parsed.content.trim() : '';
  if (!content) {
    throw new AIError('The continuation text was empty. Please retry.', 502, 'EMPTY_RESPONSE', true);
  }
  const suggestedTitle =
    typeof parsed.suggestedTitle === 'string' && parsed.suggestedTitle.trim()
      ? parsed.suggestedTitle.trim()
      : anchorChapter
      ? destination === 'append'
        ? anchorChapter.title
        : `Chapter ${chapters.length + 1}`
      : 'Opening Chapter';

  return { suggestedTitle, content };
}

export async function brainstormNextPaths(params: {
  story: Story;
  anchorChapter: Chapter | null;
  language: string;
  model: string;
  openRouterApiKey?: string;
}): Promise<BrainstormPath[]> {
  const { story, anchorChapter, language, model, openRouterApiKey } = params;

  const ending = anchorChapter?.content.trim().slice(-2200) ?? '';
  const systemInstruction = [
    `You are KathaaKaar's narrative plot strategist.`,
    `Propose exactly 3 distinct, compelling directions for what could happen IMMEDIATELY after the current ending.`,
    `Make the three options meaningfully different in emotional tone and plot momentum (e.g., quiet revelation, escalating conflict, surprising twist).`,
    `Write entirely in ${language}.`,
  ].join('\n');

  const characters = normalizeCharacterDetails(story.characterDetails);
  const input = [
    `Story: ${story.title}`,
    story.synopsis ? `Synopsis: ${story.synopsis}` : '',
    characters ? `Characters: ${characters}` : 'Characters: None specified',
    story.settingAtmosphere ? `Setting: ${story.settingAtmosphere}` : '',
    ending
      ? `EXACT ENDING WHERE THE AUTHOR STOPPED:\n"""\n${ending}\n"""`
      : 'No chapters written yet—propose 3 distinct opening hooks.',
  ]
    .filter(Boolean)
    .join('\n\n');

  const outputText = await invokeTextModel({
    model,
    systemInstruction,
    input,
    timeoutMs: 45_000,
    maxRetries: 2,
    thinkingLevel: 'low',
    openRouterApiKey,
    jsonSchema: {
      type: 'object',
      properties: {
        paths: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'Short 3-6 word direction label.' },
              tone: { type: 'string', description: '1-2 word tone such as Suspenseful, Quiet, Twist.' },
              summary: { type: 'string', description: '1-2 sentence preview of this direction.' },
              prompt: { type: 'string', description: 'Actionable prompt instruction to continue down this path.' },
            },
            required: ['title', 'tone', 'summary', 'prompt'],
          },
        },
      },
      required: ['paths'],
    },
  });

  if (!outputText) {
    throw new AIError('Could not brainstorm directions right now. Please retry.', 502, 'EMPTY_RESPONSE', true);
  }
  const parsed = parseJsonObject(outputText);
  const rawPaths = Array.isArray(parsed.paths) ? parsed.paths : [];
  const cleaned: BrainstormPath[] = rawPaths
    .slice(0, 3)
    .map((p) => {
      const obj = p as Record<string, unknown>;
      return {
        title: String(obj.title ?? 'Next Path').trim(),
        tone: String(obj.tone ?? 'Narrative').trim(),
        summary: String(obj.summary ?? '').trim(),
        prompt: String(obj.prompt ?? '').trim(),
      };
    })
    .filter((p) => p.prompt.length > 0);

  if (cleaned.length === 0) {
    throw new AIError('Brainstorm response did not contain valid options. Please retry.', 502, 'INVALID_RESPONSE', true);
  }
  return cleaned;
}

export async function generateBookOutline(params: {
  story: Story;
  existingChapters: Chapter[];
  chapterCount: number;
  language: string;
  model: string;
  openRouterApiKey?: string;
  prompt?: string;
}): Promise<Array<{ chapterOrder: number; title: string; arcStage: string; summary: string }>> {
  const { story, existingChapters, chapterCount, language, model, openRouterApiKey, prompt } = params;

  const existingBlock =
    existingChapters.length > 0
      ? `Already Written Chapters (keep consistent and continue the arc past them):\n${existingChapters
          .map((c) => `Chapter ${c.chapterOrder}: ${c.title} — ${c.content.slice(0, 260).replace(/\n+/g, ' ')}…`)
          .join('\n')}`
      : 'No chapters written yet; map the full story arc from Chapter 1 to resolution.';

  const systemInstruction = [
    `You are KathaaKaar's senior novel architect.`,
    `Create a cohesive ${chapterCount}-chapter book outline tailored to the story's characters, atmosphere, audience (${story.targetAudience}), and style (${story.writingStyle}).`,
    `Write entirely in ${language}.`,
    `Use natural narrative arc stages such as Opening, Inciting Incident, Rising Action, Midpoint Turn, Escalation, Dark Night, Climax, Resolution.`,
    `Every summary should be 2–3 concrete, plot-driving sentences that can directly guide drafting that chapter.`,
  ].join('\n');

  const characters = normalizeCharacterDetails(story.characterDetails);
  const input = [
    `Title: ${story.title}`,
    story.synopsis ? `Synopsis: ${story.synopsis}` : '',
    prompt ? `Story prompt / author direction:\n${prompt}` : '',
    characters ? `Characters: ${characters}` : 'Characters: None specified',
    story.settingAtmosphere ? `Setting & Atmosphere: ${story.settingAtmosphere}` : '',
    existingBlock,
  ]
    .filter(Boolean)
    .join('\n\n');

  const outputText = await invokeTextModel({
    model,
    systemInstruction,
    input,
    timeoutMs: 50_000,
    maxRetries: 2,
    thinkingLevel: 'low',
    openRouterApiKey,
    jsonSchema: {
      type: 'object',
      properties: {
        chapters: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              chapterOrder: { type: 'integer' },
              title: { type: 'string' },
              arcStage: { type: 'string' },
              summary: { type: 'string' },
            },
            required: ['chapterOrder', 'title', 'arcStage', 'summary'],
          },
        },
      },
      required: ['chapters'],
    },
  });

  if (!outputText) {
    throw new AIError('Outline generator returned an empty response. Please retry.', 502, 'EMPTY_RESPONSE', true);
  }
  const parsed = parseJsonObject(outputText);
  const rawChapters = Array.isArray(parsed.chapters) ? parsed.chapters : [];
  const items = rawChapters.map((item, idx) => {
    const obj = item as Record<string, unknown>;
    return {
      chapterOrder: Number(obj.chapterOrder) > 0 ? Number(obj.chapterOrder) : idx + 1,
      title: String(obj.title ?? `Chapter ${idx + 1}`).trim(),
      arcStage: String(obj.arcStage ?? 'Developing').trim(),
      summary: String(obj.summary ?? '').trim(),
    };
  });

  if (items.length === 0) {
    throw new AIError('No outline chapters were returned. Please retry.', 502, 'INVALID_RESPONSE', true);
  }
  return items;
}

export async function translateChapterText(params: {
  title: string;
  content: string;
  targetLang: string;
  model: string;
  openRouterApiKey?: string;
}): Promise<{ translatedTitle: string; translatedContent: string }> {
  const { title, content, targetLang, model, openRouterApiKey } = params;

  const systemInstruction = [
    `You are a literary translator for KathaaKaar.`,
    `Translate the chapter title and body faithfully into ${targetLang}.`,
    `Preserve paragraph breaks, Markdown formatting (**bold**, *italic*, <u>underline</u>), dialogue punctuation, character names, and emotional tone.`,
    `Do NOT translate SVG code blocks or inline data URIs if present — keep them intact verbatim.`,
    `Return ONLY valid JSON with keys "translatedTitle" and "translatedContent".`,
  ].join('\n');

  const input = `Title:\n${title}\n\nChapter Body:\n${content}`;

  const outputText = await invokeTextModel({
    model,
    systemInstruction,
    input,
    timeoutMs: 60_000,
    maxRetries: 2,
    thinkingLevel: 'low',
    openRouterApiKey,
    jsonSchema: {
      type: 'object',
      properties: {
        translatedTitle: { type: 'string' },
        translatedContent: { type: 'string' },
      },
      required: ['translatedTitle', 'translatedContent'],
    },
  });

  if (!outputText) {
    throw new AIError(
      'Translation service returned an empty response. Please try again.',
      502,
      'EMPTY_RESPONSE',
      true
    );
  }

  const parsed = parseJsonObject(outputText);
  const translatedTitle =
    typeof parsed.translatedTitle === 'string' && parsed.translatedTitle.trim()
      ? parsed.translatedTitle.trim()
      : title;
  const translatedContent =
    typeof parsed.translatedContent === 'string' && parsed.translatedContent.trim()
      ? parsed.translatedContent.trim()
      : '';

  if (!translatedContent) {
    throw new AIError(
      'Translation returned empty content. Please try again.',
      502,
      'INVALID_RESPONSE',
      true
    );
  }

  return { translatedTitle, translatedContent };
}

