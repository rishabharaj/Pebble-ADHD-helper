/**
 * Optional Zero-Dependency AI Proxy Server for Pebble.
 *
 * Purpose:
 * - Lets self-hosters keep AI_API_KEY in `.env` on the server instead of entering it in the browser.
 * - Stores ZERO user data, zero logs of user task text, zero cookies, zero tracking.
 * - Enforces a strict non-medical system prompt and JSON-only responses.
 *
 * Usage:
 *   Copy .env.example -> .env, configure AI_BASE_URL / AI_API_KEY / AI_MODEL, then:
 *   npm run dev:server
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8787);
const AI_BASE_URL = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
const AI_API_KEY = process.env.AI_API_KEY || '';
const AI_MODEL = process.env.AI_MODEL || 'gpt-4o-mini';
const CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:5173';
const MAX_BODY_BYTES = 64 * 1024;

function isAllowedBaseUrl(url) {
  const trimmed = String(url ?? '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return Boolean(parsed.hostname);
    if (parsed.protocol === 'http:') {
      return (
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]'
      );
    }
    return false;
  } catch {
    return false;
  }
}

const SYSTEM_PROMPT = [
  'You are Pebble Assistant, a calm, concise, non-judgmental everyday organization helper.',
  'STRICT RULES:',
  '- Return valid JSON only matching the requested shape.',
  '- Never diagnose ADHD or any condition.',
  '- Never recommend medications, supplements, dosages, or clinical treatments.',
  '- Never pretend to know the user’s mental state or act like a therapist.',
  '- Never shame the user or use words like "overdue", "lazy", "failed", or "streak lost".',
  '- Make steps tiny, concrete, physical, and supportive.',
].join('\n');

// Kept in sync with src/lib/safety.ts
const MEDICAL_PATTERNS = [
  /\byou (?:likely |probably |might |may |definitely )?(?:have|suffer from)\s+adhd\b/i,
  /\byour symptoms (?:indicate|suggest|mean you have)\s+adhd\b/i,
  /\bdiagnos(?:e|ed|ing|is)\b.{0,30}\badhd\b/i,
  /\b(?:take|taking|try|trying|start|starting|stop|stopping|pause|pausing|skip|skipping|quit|quitting|taper(?:ing)?|double|doubling|halve|halving|raise|raising|lower|lowering|change|changing|switch(?:ing)?\s+to|increase|increasing|decrease|decreasing|adjust|adjusting|use|using|consider|recommend(?:ed|ing)?|suggest(?:ed|ing)?)\s+(?:(?:your|the|an?|my|some)\s+)?(?:\d+(?:\.\d+)?\s*mg\s+(?:of\s+)?)?(?:(?:daily|prescribed|extra|higher|lower|herbal|dietary|adhd|focus|sleep|brain|magnesium|omega-?3|nootropic|vitamin|iron|zinc|b12)\s+)*(?:adderall|ritalin|vyvanse|concerta|strattera|atomoxetine|guanfacine|wellbutrin|bupropion|clonidine|methylphenidate|amphetamine|melatonin|ssris?|supplements?|medication|meds|dosage|dose|stimulants?)\b/i,
  /\badhd\s+(?:medication|meds|stimulants?|supplements?)\s+(?:can|will|should)\s+(?:fix|cure|treat|solve)\b/i,
  /\b(?:cures?|treats?|heals?)\s+(?:your\s+)?adhd\b/i,
  /\breplace(?:s|d)?\s+(?:your\s+)?(?:doctor|therapist|psychiatrist|clinician)\b/i,
  /\bclinical(?:ly)?\s+(?:proven|prescribed|assessment)\b/i,
  /\bprescrib(?:e|ed|ing|ed dose)\b/i,
];

function containsMedicalAdvice(raw) {
  return MEDICAL_PATTERNS.some((re) => re.test(raw));
}

function isMedicalQuery(text) {
  return /\b(do i have adhd|diagnos(?:e|is)(?:\s+me|\s+for)?\s*adhd?|diagnose me|adderall|ritalin|vyvanse|concerta|strattera|atomoxetine|guanfacine|wellbutrin|bupropion|clonidine|methylphenidate|amphetamine|melatonin|ssris?|(?:take|taking|try|trying|start|starting|best|recommend(?:ed)?)\s+(?:(?:an?|some|any|my|your)\s+)?(?:(?:daily|herbal|dietary|adhd|focus|sleep|brain|magnesium|omega-?3|nootropic|vitamin|iron|zinc|b12)\s+)*supplements?|(?:daily|adhd|focus|sleep|brain|dietary|herbal|magnesium|omega-?3|nootropic|vitamin|iron|zinc|b12)\s+supplements?|supplements?\s+(?:for|to)\s+(?:adhd|focus|sleep|concentration|energy)|dosage|mg of|dose of|should i take|medication|my meds|stop (?:your |my )?meds|cure adhd|treat adhd|prescribe|side effects)\b/i.test(
    text,
  );
}

function shouldRetryWithoutResponseFormat(status, errorText) {
  return status === 400 && /response_format|json_object/i.test(errorText);
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function buildUserPrompt(action, payload) {
  switch (action) {
    case 'breakdown':
      return `Break down the task into concrete steps. Granularity: ${String(payload.granularity ?? 2)} (1=gentle 3-4 steps, 2=smaller 5-6 steps, 3=tiny 7-9 physical steps starting with a 1-2 min opener).\nTask: ${JSON.stringify(String(payload.title ?? '').slice(0, 240))}\nNotes: ${JSON.stringify(String(payload.notes ?? '').slice(0, 500))}\nReturn JSON: {"steps":[{"text":"...","minutesHint":2}]}`;
    case 'simplify':
      return `Simplify these instructions into at most 10 short plain action steps.\nInstructions: ${JSON.stringify(String(payload.text ?? '').slice(0, 1500))}\nReturn JSON: {"steps":[{"text":"...","minutesHint":5}]}`;
    case 'organize': {
      const list = Array.isArray(payload.thoughts) ? payload.thoughts.slice(0, 30) : [];
      return `Sort these captured thoughts into categories ("action", "quick_win", "idea", "waiting", "maybe").\nThoughts: ${JSON.stringify(list)}\nReturn JSON: {"items":[{"thoughtId":"...","suggestedCategory":"action","cleanTitle":"...","reason":"...","estimatedMinutes":15}]}`;
    }
    case 'estimate':
      return `Suggest a realistic baseline duration in minutes for this task.\nTask: ${JSON.stringify(String(payload.title ?? '').slice(0, 240))}\nReturn JSON: {"minutes":25,"reason":"..."}`;
    default:
      return null;
  }
}

function sendJson(res, status, body, extraHeaders = {}) {
  if (res.writableEnded) return;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': CORS_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        if (!tooLarge) {
          tooLarge = true;
          chunks.length = 0;
        }
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(new HttpError(413, 'Request payload too large (max 64 KB).'));
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        reject(new HttpError(400, 'Empty JSON body.'));
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, 'Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

function extractJson(text) {
  const trimmed = String(text ?? '').trim();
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
    throw new SyntaxError('No JSON object found in upstream response.');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, {
      status: 'ok',
      aiConfigured: Boolean(AI_API_KEY) && isAllowedBaseUrl(AI_BASE_URL),
      model: AI_API_KEY ? AI_MODEL : null,
      persistence: 'none',
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/ai/assist') {
    if (!AI_API_KEY) {
      sendJson(res, 503, {
        error: 'Server AI proxy is not configured (missing AI_API_KEY). Pebble will use its offline Local Smart Engine.',
      });
      return;
    }
    if (!isAllowedBaseUrl(AI_BASE_URL)) {
      sendJson(res, 500, {
        error: 'AI_BASE_URL must use HTTPS (or http://localhost / http://127.0.0.1).',
      });
      return;
    }
    try {
      const body = await readJsonBody(req);
      const userPrompt = buildUserPrompt(body?.action, body?.payload ?? {});
      if (!userPrompt) {
        sendJson(res, 400, { error: 'Unsupported action.' });
        return;
      }

      if (isMedicalQuery(JSON.stringify(body?.payload ?? {}))) {
        sendJson(res, 422, {
          error: 'Medical-adjacent requests are not sent to remote AI providers.',
        });
        return;
      }

      const requestPayload = {
        model: AI_MODEL,
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
      };

      const callUpstream = (payloadBody) =>
        fetch(`${AI_BASE_URL}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${AI_API_KEY}`,
          },
          body: JSON.stringify(payloadBody),
          signal: AbortSignal.timeout(15000),
        });

      let upstream = await callUpstream(requestPayload);
      if (upstream.status === 400) {
        const errText = await upstream.text().catch(() => '');
        if (shouldRetryWithoutResponseFormat(upstream.status, errText)) {
          const fallbackPayload = { ...requestPayload };
          delete fallbackPayload.response_format;
          upstream = await callUpstream(fallbackPayload);
        } else {
          sendJson(res, 502, { error: 'Upstream AI provider returned HTTP 400.' });
          return;
        }
      }

      if (!upstream.ok) {
        sendJson(res, 502, { error: `Upstream AI provider returned HTTP ${upstream.status}.` });
        return;
      }

      let data;
      try {
        data = await upstream.json();
      } catch {
        sendJson(res, 502, { error: 'Upstream AI provider returned invalid JSON.' });
        return;
      }

      const content = data?.choices?.[0]?.message?.content;
      if (!content || containsMedicalAdvice(String(content))) {
        sendJson(res, 422, {
          error: 'AI output was empty or filtered by Pebble safety guardrails.',
        });
        return;
      }

      let parsed;
      try {
        parsed = extractJson(content);
      } catch {
        sendJson(res, 502, { error: 'Upstream AI provider did not return valid JSON content.' });
        return;
      }

      sendJson(res, 200, { result: parsed, model: AI_MODEL });
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message });
        return;
      }
      if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        sendJson(res, 504, { error: 'Upstream AI provider timed out.' });
        return;
      }
      if (err instanceof TypeError) {
        sendJson(res, 502, { error: 'Could not reach upstream AI provider.' });
        return;
      }
      sendJson(res, 500, { error: 'Unexpected proxy error.' });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log(
    `[pebble-proxy] Listening on http://${HOST}:${PORT} (AI configured: ${AI_API_KEY ? 'yes' : 'no — offline local engine active'})`,
  );
});
