import { z } from 'zod';
import type {
  AssistantResult,
  GranularityLevel,
  OrganizedThoughtSuggestion,
  TaskStep,
  Thought,
  UserSettings,
} from '../types';
import {
  breakDownTaskLocal,
  estimateTaskMinutesLocal,
  organizeThoughtsLocal,
  simplifyInstructionsLocal,
} from './localAssistant';
import { isMedicalQuery, sanitizeAssistantText } from './safety';
import { clamp, uid } from './utils';

const AI_TIMEOUT_MS = 15000;

const RemoteBreakdownSchema = z.object({
  steps: z
    .array(
      z.object({
        text: z.string().min(1).max(200),
        minutesHint: z.number().min(1).max(120).optional(),
      }),
    )
    .min(1)
    .max(12),
});

const RemoteOrganizeSchema = z.object({
  items: z
    .array(
      z.object({
        thoughtId: z.string(),
        suggestedCategory: z.enum(['action', 'quick_win', 'idea', 'waiting', 'maybe']),
        cleanTitle: z.string().min(1).max(180),
        reason: z.string().min(1).max(200),
        estimatedMinutes: z.number().min(1).max(240).optional(),
      }),
    )
    .min(1),
});

const RemoteEstimateSchema = z.object({
  minutes: z.number().min(1).max(360),
  reason: z.string().min(1).max(240),
});

function buildSystemPrompt(): string {
  return [
    'You are Pebble Assistant, a calm, concise, non-judgmental everyday organization helper.',
    'STRICT RULES:',
    '- Return valid JSON only matching the requested shape.',
    '- Never diagnose ADHD or any condition.',
    '- Never recommend medications, supplements, dosages, or clinical treatments.',
    '- Never pretend to know the user’s mental state or act like a therapist.',
    '- Never shame the user, never use words like "overdue", "lazy", "failed", or "streak lost".',
    '- Make steps tiny, concrete, physical, and supportive.',
  ].join('\n');
}

function buildUserPrompt(
  action: 'breakdown' | 'organize' | 'simplify' | 'estimate',
  payload: Record<string, unknown>,
): string {
  switch (action) {
    case 'breakdown':
      return `Break down the following task into concrete steps. Granularity: ${String(payload.granularity)} (1=gentle 3-4 steps, 2=smaller 5-6 steps, 3=tiny 7-9 physical steps starting with a 1-2 min opener).\nTask: ${JSON.stringify(payload.title)}\nNotes: ${JSON.stringify(payload.notes ?? '')}\nReturn JSON: {"steps":[{"text":"...","minutesHint":2}]}`;
    case 'simplify':
      return `Simplify these overwhelming instructions into at most 10 short, plain action steps.\nInstructions: ${JSON.stringify(payload.text)}\nReturn JSON: {"steps":[{"text":"...","minutesHint":5}]}`;
    case 'organize':
      return `Sort these captured thoughts into categories ("action", "quick_win", "idea", "waiting", "maybe").\nThoughts: ${JSON.stringify(payload.thoughts)}\nReturn JSON: {"items":[{"thoughtId":"...","suggestedCategory":"action","cleanTitle":"...","reason":"...","estimatedMinutes":15}]}`;
    case 'estimate':
      return `Suggest a realistic baseline duration in minutes for this task (keep planning optimism in mind).\nTask: ${JSON.stringify(payload.title)}\nReturn JSON: {"minutes":25,"reason":"..."}`;
  }
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new SyntaxError('No JSON object found in AI response.');
  }
}

async function callRemoteAI(
  settings: UserSettings,
  action: 'breakdown' | 'organize' | 'simplify' | 'estimate',
  payload: Record<string, unknown>,
): Promise<{ json: unknown; modelLabel: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);

  try {
    if (settings.aiMode === 'proxy') {
      const resp = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, payload }),
        signal: controller.signal,
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error((body as { error?: string }).error ?? `Proxy error (${resp.status})`);
      }
      const data = (await resp.json()) as { result: unknown; model?: string };
      return { json: data.result, modelLabel: data.model ?? 'Server proxy AI' };
    }

    // BYO OpenAI-compatible client endpoint (explicitly opted into by the user).
    const base = settings.aiBaseUrl.replace(/\/+$/, '');
    if (!base.startsWith('https://') && !base.startsWith('http://localhost') && !base.startsWith('http://127.0.0.1')) {
      throw new Error('AI endpoint URL must use HTTPS (or localhost for local models).');
    }
    if (!settings.aiApiKey.trim()) {
      throw new Error('No API key configured for Custom AI mode.');
    }

    const requestPayload: Record<string, unknown> = {
      model: settings.aiModel.trim() || 'gpt-4o-mini',
      temperature: 0.3,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: buildSystemPrompt() },
        { role: 'user', content: buildUserPrompt(action, payload) },
      ],
    };

    const sendChat = (bodyObj: Record<string, unknown>) =>
      fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${settings.aiApiKey.trim()}`,
        },
        body: JSON.stringify(bodyObj),
        signal: controller.signal,
      });

    let resp = await sendChat(requestPayload);
    if (resp.status === 400) {
      const errText = await resp.text().catch(() => '');
      if (/response_format|json_object/i.test(errText)) {
        const fallbackPayload = { ...requestPayload };
        delete fallbackPayload.response_format;
        resp = await sendChat(fallbackPayload);
      } else {
        throw new Error('AI provider returned status 400.');
      }
    }
    if (!resp.ok) {
      throw new Error(`AI provider returned status ${resp.status}.`);
    }
    const body = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = body.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('AI provider returned an empty response.');
    }
    return {
      json: extractJsonObject(content),
      modelLabel: settings.aiModel.trim() || 'Custom AI',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkProxyHealth(): Promise<{
  available: boolean;
  configured: boolean;
  model?: string;
}> {
  try {
    const resp = await fetch('/api/health', { signal: AbortSignal.timeout(3000) });
    if (!resp.ok) return { available: false, configured: false };
    const data = (await resp.json()) as { aiConfigured?: boolean; model?: string };
    return { available: true, configured: Boolean(data.aiConfigured), model: data.model };
  } catch {
    return { available: false, configured: false };
  }
}

export async function assistBreakDown(
  title: string,
  granularity: GranularityLevel,
  settings: UserSettings,
  notes?: string,
): Promise<AssistantResult<TaskStep[]>> {
  if (settings.aiMode === 'local' || isMedicalQuery(`${title} ${notes ?? ''}`)) {
    return {
      data: breakDownTaskLocal(title, granularity, notes),
      source: 'local',
      modelLabel: 'Local Smart Engine',
      notice: isMedicalQuery(`${title} ${notes ?? ''}`)
        ? 'Medical-adjacent prompt handled locally with a safe reminder.'
        : undefined,
    };
  }

  try {
    const { json, modelLabel } = await callRemoteAI(settings, 'breakdown', {
      title,
      granularity,
      notes,
    });
    const parsed = RemoteBreakdownSchema.parse(json);
    const steps: TaskStep[] = parsed.steps.map((step, i) => ({
      id: uid('step'),
      text: sanitizeAssistantText(step.text).text,
      done: false,
      minutesHint: step.minutesHint ? Math.round(clamp(step.minutesHint, 1, 120)) : undefined,
      isStartHere: i === 0,
    }));
    return { data: steps, source: settings.aiMode, modelLabel };
  } catch (err) {
    return {
      data: breakDownTaskLocal(title, granularity, notes),
      source: 'local',
      modelLabel: 'Local Smart Engine',
      notice: `Used offline fallback (${err instanceof Error ? err.message : 'AI unavailable'}).`,
    };
  }
}

export async function assistSimplify(
  text: string,
  settings: UserSettings,
): Promise<AssistantResult<TaskStep[]>> {
  if (settings.aiMode === 'local' || isMedicalQuery(text)) {
    return {
      data: simplifyInstructionsLocal(text),
      source: 'local',
      modelLabel: 'Local Smart Engine',
    };
  }
  try {
    const { json, modelLabel } = await callRemoteAI(settings, 'simplify', { text });
    const parsed = RemoteBreakdownSchema.parse(json);
    const steps: TaskStep[] = parsed.steps.map((step, i) => ({
      id: uid('step'),
      text: sanitizeAssistantText(step.text).text,
      done: false,
      minutesHint: step.minutesHint ? Math.round(clamp(step.minutesHint, 1, 120)) : undefined,
      isStartHere: i === 0,
    }));
    return { data: steps, source: settings.aiMode, modelLabel };
  } catch (err) {
    return {
      data: simplifyInstructionsLocal(text),
      source: 'local',
      modelLabel: 'Local Smart Engine',
      notice: `Used offline fallback (${err instanceof Error ? err.message : 'AI unavailable'}).`,
    };
  }
}

export async function assistOrganizeThoughts(
  thoughts: Thought[],
  settings: UserSettings,
): Promise<AssistantResult<OrganizedThoughtSuggestion[]>> {
  if (thoughts.length === 0) {
    return { data: [], source: 'local', modelLabel: 'Local Smart Engine' };
  }
  if (settings.aiMode === 'local') {
    return {
      data: organizeThoughtsLocal(thoughts),
      source: 'local',
      modelLabel: 'Local Smart Engine',
    };
  }

  // Keep medical-adjacent thoughts strictly on-device instead of sending them to a remote provider.
  const localOnly = thoughts.filter((t) => isMedicalQuery(t.text));
  const safeRemote = thoughts.filter((t) => !isMedicalQuery(t.text));
  if (safeRemote.length === 0) {
    return {
      data: organizeThoughtsLocal(localOnly),
      source: 'local',
      modelLabel: 'Local Smart Engine',
      notice: 'Medical-adjacent thoughts were handled locally with a safe reminder.',
    };
  }

  try {
    const { json, modelLabel } = await callRemoteAI(settings, 'organize', {
      thoughts: safeRemote.map((t) => ({ id: t.id, text: t.text })),
    });
    const parsed = RemoteOrganizeSchema.parse(json);
    const byId = new Map(safeRemote.map((t) => [t.id, t]));
    const seen = new Set<string>();
    const mapped: OrganizedThoughtSuggestion[] = [];
    for (const item of parsed.items) {
      if (!byId.has(item.thoughtId) || seen.has(item.thoughtId)) continue;
      seen.add(item.thoughtId);
      mapped.push({
        thoughtId: item.thoughtId,
        originalText: byId.get(item.thoughtId)!.text,
        suggestedCategory: item.suggestedCategory,
        cleanTitle: sanitizeAssistantText(item.cleanTitle).text,
        reason: sanitizeAssistantText(item.reason).text,
        estimatedMinutes: item.estimatedMinutes
          ? Math.round(clamp(item.estimatedMinutes, 1, 240))
          : undefined,
      });
    }
    if (mapped.length === 0) throw new Error('No matching thoughts returned.');

    // Backfill any thoughts omitted by the remote model so none silently disappear.
    const missingRemote = safeRemote.filter((t) => !seen.has(t.id));
    const localFill = missingRemote.length > 0 ? organizeThoughtsLocal(missingRemote) : [];
    const localMed = localOnly.length > 0 ? organizeThoughtsLocal(localOnly) : [];
    const mergedById = new Map(
      [...mapped, ...localFill, ...localMed].map((entry) => [entry.thoughtId, entry]),
    );
    const ordered = thoughts
      .map((t) => mergedById.get(t.id))
      .filter((entry): entry is OrganizedThoughtSuggestion => Boolean(entry));

    const notices: string[] = [];
    if (localMed.length > 0) {
      notices.push(`${localMed.length} medical-adjacent thought${localMed.length === 1 ? '' : 's'} kept local.`);
    }
    if (localFill.length > 0) {
      notices.push(`${localFill.length} omitted thought${localFill.length === 1 ? '' : 's'} filled locally.`);
    }

    return {
      data: ordered,
      source: settings.aiMode,
      modelLabel,
      notice: notices.length > 0 ? notices.join(' ') : undefined,
    };
  } catch (err) {
    return {
      data: organizeThoughtsLocal(thoughts),
      source: 'local',
      modelLabel: 'Local Smart Engine',
      notice: `Used offline fallback (${err instanceof Error ? err.message : 'AI unavailable'}).`,
    };
  }
}

export async function assistEstimate(
  title: string,
  settings: UserSettings,
): Promise<AssistantResult<{ minutes: number; reason: string }>> {
  if (settings.aiMode === 'local' || isMedicalQuery(title)) {
    return {
      data: estimateTaskMinutesLocal(title),
      source: 'local',
      modelLabel: 'Local Smart Engine',
    };
  }
  try {
    const { json, modelLabel } = await callRemoteAI(settings, 'estimate', { title });
    const parsed = RemoteEstimateSchema.parse(json);
    return {
      data: {
        minutes: Math.round(clamp(parsed.minutes, 1, 360)),
        reason: sanitizeAssistantText(parsed.reason).text,
      },
      source: settings.aiMode,
      modelLabel,
    };
  } catch (err) {
    return {
      data: estimateTaskMinutesLocal(title),
      source: 'local',
      modelLabel: 'Local Smart Engine',
      notice: `Used offline fallback (${err instanceof Error ? err.message : 'AI unavailable'}).`,
    };
  }
}
