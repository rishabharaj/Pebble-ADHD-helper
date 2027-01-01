import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  breakDownTaskLocal,
  draftRoutineLocal,
  estimateTaskMinutesLocal,
  inferCategory,
  organizeThoughtsLocal,
  simplifyInstructionsLocal,
  splitBrainDump,
  splitBrainDumpDetailed,
  suggestDailyPlanLocal,
} from '../lib/localAssistant';
import { computeCalibration, getCategoryCalibrationStats } from '../lib/calibration';
import { daysBetween, getLastNDays, toLocalDateKey } from '../lib/dates';
import { containsMedicalAdvice, isMedicalQuery, sanitizeAssistantText } from '../lib/safety';
import { assistBreakDown, assistOrganizeThoughts } from '../lib/aiClient';
import { computeWaitingWindow, formatTime12h } from '../lib/waitingMode';
import {
  buildDayTimeline,
  buildMonthGrid,
  computeDayPresenceMap,
} from '../lib/calendarTimeline';
import { isAllowedAIBaseUrl } from '../lib/utils';
import {
  DEFAULT_SETTINGS,
  type ActivityDay,
  type FocusSession,
  type Routine,
  type RoutineLog,
  type Task,
  type Thought,
} from '../types';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('splitBrainDump (Scenario B)', () => {
  it('splits 15 chaotic bulleted/numbered lines cleanly', () => {
    const raw = [
      '- Buy oat milk',
      '* Email advisor',
      '1. Fix navbar bug',
      '2) Cancel music trial',
      '[ ] Return library book',
      '• Water plant',
      'Text mom',
      'Read chapter 4',
      'Idea: desk lamp',
      'Waiting on Alex slides',
      'Maybe learn sourdough someday',
      'Pay electric bill',
      'Fold laundry',
      'Schedule dentist',
      'Backup laptop',
      '',
      '   ',
    ].join('\n');

    const result = splitBrainDump(raw);
    expect(result).toHaveLength(15);
    expect(result[0]).toBe('Buy oat milk');
    expect(result[2]).toBe('Fix navbar bug');
    expect(result[4]).toBe('Return library book');
    expect(result[5]).toBe('Water plant');
  });

  it('handles empty input, chained checkboxes, semicolon lists, and reports truncation over 60', () => {
    expect(splitBrainDump('   \n  ')).toEqual([]);
    expect(splitBrainDump('milk; eggs; bread')).toEqual(['milk', 'eggs', 'bread']);
    expect(splitBrainDump('- [ ] Buy milk\n1. [x] Email advisor\n* [ ] Call Sam')).toEqual([
      'Buy milk',
      'Email advisor',
      'Call Sam',
    ]);
    const big = Array.from({ length: 70 }, (_, i) => `item ${i + 1}`).join('\n');
    const detailed = splitBrainDumpDetailed(big);
    expect(detailed.items).toHaveLength(60);
    expect(detailed.totalCount).toBe(70);
    expect(detailed.truncated).toBe(true);
  });
});

describe('organizeThoughtsLocal', () => {
  it('sorts mixed thoughts into appropriate buckets and handles medical queries safely', () => {
    const makeThought = (id: string, text: string): Thought => ({
      id,
      text,
      category: 'unsorted',
      status: 'inbox',
      createdAt: new Date().toISOString(),
    });
    const out = organizeThoughtsLocal([
      makeThought('1', 'Text mom Happy Sunday'),
      makeThought('2', 'Write modern history essay draft'),
      makeThought('3', 'Maybe learn woodworking someday'),
      makeThought('4', 'Waiting on Alex to send deck link'),
      makeThought('5', 'Should I take Adderall 20mg dosage?'),
    ]);
    expect(out[0].suggestedCategory).toBe('quick_win');
    expect(out[1].suggestedCategory).toBe('action');
    expect(out[2].suggestedCategory).toBe('idea');
    expect(out[3].suggestedCategory).toBe('waiting');
    expect(out[4].suggestedCategory).toBe('waiting');
    expect(out[4].cleanTitle).toContain('healthcare professional');
  });
});

describe('breakDownTaskLocal (Scenario A & granularity)', () => {
  it('increases step granularity from Gentle (1) -> Smaller (2) -> Tiny (3)', () => {
    const g1 = breakDownTaskLocal('Write history essay due in 3 days', 1);
    const g2 = breakDownTaskLocal('Write history essay due in 3 days', 2);
    const g3 = breakDownTaskLocal('Write history essay due in 3 days', 3);

    expect(g1.length).toBeGreaterThanOrEqual(3);
    expect(g2.length).toBeGreaterThan(g1.length);
    expect(g3.length).toBeGreaterThan(g2.length);
    expect(g3[0].isStartHere).toBe(true);
    expect(g3[0].minutesHint).toBeLessThanOrEqual(2);
  });

  it('covers coding, cleaning, email, errands, and generic tasks', () => {
    expect(breakDownTaskLocal('Fix auth redirect bug', 2).length).toBeGreaterThanOrEqual(5);
    expect(breakDownTaskLocal('Clean the kitchen', 3).length).toBeGreaterThanOrEqual(7);
    expect(breakDownTaskLocal('Organize mysterious garage boxes', 2).length).toBeGreaterThanOrEqual(4);
  });

  it('avoids false domain collisions on everyday task phrasing', () => {
    const bread = breakDownTaskLocal('Buy bread', 2);
    expect(bread.some((s) => /list|store|bag|keys/i.test(s.text))).toBe(true);
    expect(bread.some((s) => /pdf|book|headings/i.test(s.text))).toBe(false);

    const dinner = breakDownTaskLocal('Fix dinner for tonight', 2);
    expect(dinner.some((s) => /editor|commit|log line/i.test(s.text))).toBe(false);

    const faucet = breakDownTaskLocal('Fix the leaky kitchen faucet', 2);
    expect(faucet.some((s) => /editor|commit|log line/i.test(s.text))).toBe(false);

    const writeEmail = breakDownTaskLocal('Write email to landlord', 2);
    expect(writeEmail.some((s) => /thread|reply|send/i.test(s.text))).toBe(true);

    const resume = breakDownTaskLocal('Update latest resume', 2);
    expect(resume.some((s) => /editor|commit|log line/i.test(s.text))).toBe(false);

    const barcode = breakDownTaskLocal('Buy a barcode scanner', 2);
    expect(barcode.some((s) => /editor|commit|log line/i.test(s.text))).toBe(false);

    const inbox = breakDownTaskLocal('Clean out email inbox', 2);
    expect(inbox.some((s) => /reply|recipient|dishes|cups/i.test(s.text))).toBe(false);
  });

  it('defers medical-adjacent tasks, instructions, and routine drafts safely', () => {
    const steps = breakDownTaskLocal('Diagnose me with ADHD and pick Ritalin dosage', 3);
    expect(steps[0].text.toLowerCase()).toContain('healthcare professional');

    const simplified = simplifyInstructionsLocal('Do I have ADHD? Check symptoms carefully.');
    expect(simplified[0].text.toLowerCase()).toContain('healthcare professional');

    const routine = draftRoutineLocal('Take Adderall in the morning');
    expect(routine.title.toLowerCase()).not.toContain('adderall');
  });

  it('simplifies dense instructions into concise action steps', () => {
    const raw =
      'Please note that late submissions incur penalties. First download the dataset from Canvas. Next clean any missing rows carefully. Keep in mind clarity matters. Finally upload your PDF report before Friday.';
    const steps = simplifyInstructionsLocal(raw);
    expect(steps.length).toBeGreaterThanOrEqual(3);
    expect(steps.some((s) => s.text.includes('download the dataset'))).toBe(true);
  });
});

describe('computeCalibration (Scenario E)', () => {
  const baseSession = (
    category: FocusSession['category'],
    est: number,
    actual: number,
    confirmed = true,
  ): FocusSession => ({
    id: `s_${Math.random()}`,
    taskTitle: 'Test task',
    category,
    mode: 'focus',
    plannedMinutes: est,
    estimatedMinutes: est,
    actualMinutes: actual,
    confirmedForCalibration: confirmed,
    outcome: 'completed',
    thoughtsParked: 0,
    startedAt: new Date().toISOString(),
    endedAt: new Date().toISOString(),
  });

  it('returns none when fewer than 2 confirmed sessions exist', () => {
    const c0 = computeCalibration([], 20, 'study');
    expect(c0.scope).toBe('none');
    expect(c0.suggestedMinutes).toBe(20);

    const c1 = computeCalibration([baseSession('study', 20, 40)], 20, 'study');
    expect(c1.scope).toBe('none');
    expect(c1.sampleCount).toBe(1);
  });

  it('ignores unconfirmed sessions and uses median ratio per category', () => {
    const sessions = [
      baseSession('study', 20, 32), // 1.6x
      baseSession('study', 25, 40), // 1.6x
      baseSession('study', 10, 100, false), // ignored
      baseSession('home', 15, 22),
    ];
    const cal = computeCalibration(sessions, 25, 'study');
    expect(cal.scope).toBe('category');
    expect(cal.multiplier).toBeCloseTo(1.6, 2);
    expect(cal.suggestedMinutes).toBe(40);
  });

  it('falls back to overall ratio and clamps extreme outliers', () => {
    const sessions = [
      baseSession('study', 10, 80), // 8x -> clamped to 3.0x
      baseSession('work', 10, 60), // 6x -> clamped to 3.0x
    ];
    const cal = computeCalibration(sessions, 20, 'home');
    expect(cal.scope).toBe('overall');
    expect(cal.multiplier).toBe(3.0);
    expect(cal.suggestedMinutes).toBe(60);

    const stats = getCategoryCalibrationStats(sessions);
    expect(stats.length).toBe(2);
  });

  it('calibrates explicit 1-minute confirmed sessions cleanly without NaN', () => {
    const sessions = [baseSession('errand', 1, 1), baseSession('errand', 1, 2)];
    const cal = computeCalibration(sessions, 2, 'errand');
    expect(cal.scope).toBe('category');
    expect(cal.multiplier).toBeCloseTo(1.5, 2);
    expect(Number.isFinite(cal.suggestedMinutes)).toBe(true);
  });
});

describe('safety guardrails', () => {
  it('detects diagnostic & medication claims including possessive/dosage phrasings without blocking errands', () => {
    expect(containsMedicalAdvice('You likely have ADHD based on those tasks.')).toBe(true);
    expect(containsMedicalAdvice('You may have ADHD.')).toBe(true);
    expect(containsMedicalAdvice('You definitely have ADHD symptoms.')).toBe(true);
    expect(containsMedicalAdvice('Try starting Adderall before studying.')).toBe(true);
    expect(containsMedicalAdvice('Stop your meds immediately.')).toBe(true);
    expect(containsMedicalAdvice('Take your Adderall now.')).toBe(true);
    expect(containsMedicalAdvice('Adjust your dosage tomorrow.')).toBe(true);
    expect(containsMedicalAdvice('Increase your dose of Ritalin.')).toBe(true);
    expect(containsMedicalAdvice('Take 20mg of Adderall.')).toBe(true);
    expect(containsMedicalAdvice('ADHD medication can fix this.')).toBe(true);
    expect(containsMedicalAdvice('Take melatonin before bed.')).toBe(true);
    expect(containsMedicalAdvice('Try Wellbutrin tomorrow.')).toBe(true);
    expect(containsMedicalAdvice('Stop atomoxetine right away.')).toBe(true);
    expect(containsMedicalAdvice('Consider guanfacine for focus.')).toBe(true);
    expect(containsMedicalAdvice('Start an SSRI this week.')).toBe(true);
    expect(containsMedicalAdvice('Suggest taking supplements for focus.')).toBe(true);
    expect(containsMedicalAdvice('Skip your meds today.')).toBe(true);
    expect(containsMedicalAdvice('Double your Adderall before noon.')).toBe(true);
    expect(containsMedicalAdvice('Lower your Wellbutrin dose slowly.')).toBe(true);
    expect(containsMedicalAdvice('Switch to atomoxetine this week.')).toBe(true);
    expect(containsMedicalAdvice('Take 2.5mg melatonin before sleep.')).toBe(true);
    expect(containsMedicalAdvice('Take omega-3 supplements for focus.')).toBe(true);
    expect(containsMedicalAdvice('Take daily supplements right away.')).toBe(true);
    expect(containsMedicalAdvice('This routine cures ADHD completely.')).toBe(true);
    expect(containsMedicalAdvice('Open your document and write 2 sentences.')).toBe(false);
    expect(containsMedicalAdvice('Schedule dentist appointment tomorrow.')).toBe(false);
    expect(containsMedicalAdvice('Skip the meeting today.')).toBe(false);
    expect(containsMedicalAdvice('Switch to the draft tab.')).toBe(false);
    expect(containsMedicalAdvice('Lower the volume slightly.')).toBe(false);
    expect(containsMedicalAdvice('Change your password next week.')).toBe(false);
    expect(containsMedicalAdvice('Take daily notes during class.')).toBe(false);
    expect(containsMedicalAdvice('Read the course supplement before Friday.')).toBe(false);
    expect(containsMedicalAdvice('Submit tax supplement form.')).toBe(false);
    expect(containsMedicalAdvice('Use supplemental notes for chapter 2.')).toBe(false);
    expect(containsMedicalAdvice('Order dog supplements online.')).toBe(false);
    expect(isMedicalQuery('What mg of Vyvanse should I take?')).toBe(true);
    expect(isMedicalQuery('Should I try atomoxetine or guanfacine?')).toBe(true);
    expect(isMedicalQuery('Is Wellbutrin or an SSRI helpful?')).toBe(true);
    expect(isMedicalQuery('Take melatonin before sleep')).toBe(true);
    expect(isMedicalQuery('Take daily supplements')).toBe(true);
    expect(isMedicalQuery('Try omega-3 supplement for focus')).toBe(true);
    expect(isMedicalQuery('Best supplements for focus')).toBe(true);
    expect(isMedicalQuery('Pick up groceries from the store')).toBe(false);
    expect(isMedicalQuery('Read the course supplement')).toBe(false);
    expect(isMedicalQuery('Submit tax supplement')).toBe(false);
    expect(isMedicalQuery('Use supplemental readings')).toBe(false);
  });

  it('replaces medical output with safe refusal and softens shame terms', () => {
    const med = sanitizeAssistantText('You probably have ADHD and need Ritalin.');
    expect(med.flagged).toBe(true);
    expect(med.text).toContain('cannot give medical advice');

    const softened = sanitizeAssistantText('You have 3 overdue tasks and a streak lost.');
    expect(softened.flagged).toBe(false);
    expect(softened.text.toLowerCase()).not.toContain('overdue');
    expect(softened.text.toLowerCase()).not.toContain('streak lost');
  });
});

describe('dates, daily planner & routine drafting', () => {
  it('computes local day deltas cleanly and builds rolling ranges', () => {
    expect(daysBetween('2026-03-01', '2026-03-05')).toBe(4);
    expect(getLastNDays(14, new Date(2026, 4, 15))).toHaveLength(14);
    expect(toLocalDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('prefers lighter tasks in low-energy mode', () => {
    const mk = (id: string, effort: Task['effort'], mins: number): Task => ({
      id,
      title: id,
      category: 'other',
      status: 'active',
      effort,
      todaySlot: 'none',
      estimatedMinutes: mins,
      steps: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const plan = suggestDailyPlanLocal([mk('heavy', 'heavy', 60), mk('tiny', 'light', 5), mk('med', 'medium', 20)], 'low', 2);
    expect(plan.anchorId).toBe('tiny');
  });

  it('drafts flexible anchor routines with essential steps', () => {
    const r = draftRoutineLocal('Gentle sleep wind-down');
    expect(r.anchor).toBe('evening');
    expect(r.steps.some((s) => s.isEssential)).toBe(true);
  });

  it('infers categories and baseline estimates cleanly without substring collisions', () => {
    expect(inferCategory('Study chapter 5 for exam')).toBe('study');
    expect(inferCategory('Reply to Sam')).toBe('admin');
    expect(inferCategory('Buy platform shoes')).toBe('errand');
    expect(inferCategory('Fix embedded syntax')).not.toBe('home');
    expect(inferCategory('Try restaurant')).toBe('other');
    expect(estimateTaskMinutesLocal('Text mom').minutes).toBe(5);
    expect(estimateTaskMinutesLocal('Write research paper').minutes).toBe(60);
  });
});

describe('aiClient transparency & fallback', () => {
  it('uses local engine offline without calling fetch', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    const res = await assistBreakDown('Clean desk', 2, DEFAULT_SETTINGS);
    expect(res.source).toBe('local');
    expect(res.data.length).toBeGreaterThanOrEqual(4);
    expect(spy).not.toHaveBeenCalled();
  });

  it('falls back gracefully when proxy returns error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Proxy offline' }), { status: 503 }),
    );
    const res = await assistBreakDown('Write essay', 2, { ...DEFAULT_SETTINGS, aiMode: 'proxy' });
    expect(res.source).toBe('local');
    expect(res.notice).toContain('offline fallback');
  });

  it('sanitizes medical text returned by mocked BYO AI endpoint', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  steps: [
                    { text: 'Take Adderall before opening the file', minutesHint: 2 },
                    { text: 'Write 1 rough sentence', minutesHint: 5 },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const res = await assistBreakDown('Write essay', 1, {
      ...DEFAULT_SETTINGS,
      aiMode: 'byo',
      aiBaseUrl: 'https://api.example.com/v1',
      aiApiKey: 'test-key',
      aiModel: 'test-model',
    });
    expect(res.source).toBe('byo');
    expect(res.data[0].text).toContain('cannot give medical advice');
    expect(res.data[1].text).toBe('Write 1 rough sentence');
  });

  it('handles empty organize batch gracefully', async () => {
    const res = await assistOrganizeThoughts([], DEFAULT_SETTINGS);
    expect(res.data).toEqual([]);
  });

  it('keeps medical thoughts local and backfills omitted items from partial remote organize responses', async () => {
    let sentBody = '';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      sentBody = String(init?.body ?? '');
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  items: [
                    {
                      thoughtId: 't1',
                      suggestedCategory: 'quick_win',
                      cleanTitle: 'Buy oat milk',
                      reason: 'Quick errand',
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      );
    });

    const res = await assistOrganizeThoughts(
      [
        { id: 't1', text: 'Buy oat milk', category: 'unsorted', status: 'inbox', createdAt: '' },
        { id: 't2', text: 'Should I take Adderall 20mg?', category: 'unsorted', status: 'inbox', createdAt: '' },
        { id: 't3', text: 'Fold laundry tonight', category: 'unsorted', status: 'inbox', createdAt: '' },
      ],
      {
        ...DEFAULT_SETTINGS,
        aiMode: 'byo',
        aiBaseUrl: 'https://api.example.com/v1',
        aiApiKey: 'test-key',
        aiModel: 'test-model',
      },
    );

    expect(sentBody).not.toContain('Adderall');
    expect(res.data).toHaveLength(3);
    expect(res.data.find((x) => x.thoughtId === 't2')?.cleanTitle).toContain('healthcare professional');
    expect(res.data.find((x) => x.thoughtId === 't3')).toBeDefined();
    expect(res.notice).toContain('medical-adjacent');
    expect(res.notice).toContain('omitted');
  });

  it('retries once without response_format when BYO server rejects it with HTTP 400, and does not retry unrelated 400', async () => {
    const payloads: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      payloads.push(parsed);
      if ('response_format' in parsed) {
        return new Response(
          JSON.stringify({ error: { message: "Unsupported parameter: 'response_format'" } }),
          { status: 400 },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: '```json\n{"steps":[{"text":"Open notebook","minutesHint":1}]}\n```',
              },
            },
          ],
        }),
        { status: 200 },
      );
    });

    const settings = {
      ...DEFAULT_SETTINGS,
      aiMode: 'byo' as const,
      aiBaseUrl: 'https://api.example.com/v1',
      aiApiKey: 'test-key',
      aiModel: 'legacy-model',
    };
    const res = await assistBreakDown('Review notes', 1, settings);
    expect(res.source).toBe('byo');
    expect(res.data[0].text).toBe('Open notebook');
    expect(payloads).toHaveLength(2);
    expect('response_format' in payloads[0]).toBe(true);
    expect('response_format' in payloads[1]).toBe(false);

    // Unrelated HTTP 400 must NOT retry.
    const spy2 = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Unknown model' } }), { status: 400 }),
    );
    const res2 = await assistBreakDown('Review notes', 1, settings);
    expect(res2.source).toBe('local');
    expect(spy2).toHaveBeenCalledTimes(1);
  });

  it('extracts prose-wrapped JSON objects from remote responses and falls back on non-JSON prose', async () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      aiMode: 'byo' as const,
      aiBaseUrl: 'https://api.example.com/v1',
      aiApiKey: 'test-key',
      aiModel: 'local-llama',
    };
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: 'Sure! Here are your steps:\n{"steps":[{"text":"Open desk drawer","minutesHint":1}]}\nHope that helps.',
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const ok = await assistBreakDown('Tidy desk', 1, settings);
    expect(ok.source).toBe('byo');
    expect(ok.data[0].text).toBe('Open desk drawer');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'Not JSON at all' } }] }),
        { status: 200 },
      ),
    );
    const bad = await assistBreakDown('Tidy desk', 1, settings);
    expect(bad.source).toBe('local');
  });

  it('validates AI base URLs strictly without localhost substring bypasses', () => {
    expect(isAllowedAIBaseUrl('https://api.openai.com/v1')).toBe(true);
    expect(isAllowedAIBaseUrl('http://localhost:11434/v1')).toBe(true);
    expect(isAllowedAIBaseUrl('http://127.0.0.1:8080/v1')).toBe(true);
    expect(isAllowedAIBaseUrl('http://[::1]:11434/v1')).toBe(true);
    expect(isAllowedAIBaseUrl('http://localhost.attacker.com/v1')).toBe(false);
    expect(isAllowedAIBaseUrl('http://127.0.0.1.evil.com/v1')).toBe(false);
    expect(isAllowedAIBaseUrl('http://insecure.example.com/v1')).toBe(false);
    expect(isAllowedAIBaseUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedAIBaseUrl('')).toBe(false);
  });
});

describe('waiting-mode time-window helper', () => {
  const mkTask = (
    id: string,
    title: string,
    estimatedMinutes: number,
    todaySlot: Task['todaySlot'] = 'none',
  ): Task => ({
    id,
    title,
    category: 'admin',
    status: 'active',
    effort: 'light',
    todaySlot,
    estimatedMinutes,
    steps: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  it('formats 24h clock times into friendly 12h labels', () => {
    expect(formatTime12h('00:05')).toBe('12:05 AM');
    expect(formatTime12h('12:00')).toBe('12:00 PM');
    expect(formatTime12h('15:30')).toBe('3:30 PM');
  });

  it('protects an automatic transition buffer and ranks fitting tasks by Today priority', () => {
    const now = new Date(2026, 4, 15, 13, 0, 0); // 1:00 PM
    const tasks = [
      mkTask('t_huge', 'Deep project', 90, 'anchor'),
      mkTask('t_light', 'Reply to advisor', 15, 'light'),
      mkTask('t_quick', 'Water plants', 5, 'none'),
      mkTask('t_anchor_fit', 'Submit form', 25, 'anchor'),
    ];
    // Target 2:00 PM -> 60m until -> 15m buffer -> 45m usable
    const win = computeWaitingWindow('14:00', tasks, [], now);
    expect(win).not.toBeNull();
    expect(win!.status).toBe('ok');
    expect(win!.minutesUntil).toBe(60);
    expect(win!.bufferMinutes).toBe(15);
    expect(win!.usableMinutes).toBe(45);
    expect(win!.fittingTasks.map((f) => f.task.id)).toEqual([
      't_anchor_fit',
      't_light',
      't_quick',
    ]);
  });

  it('handles passed times and very short buffers gently without guilt', () => {
    const now = new Date(2026, 4, 15, 14, 0, 0);
    expect(computeWaitingWindow('13:30', [], [], now)?.status).toBe('passed');
    expect(computeWaitingWindow('14:04', [], [], now)?.status).toBe('too_soon');
  });
});

describe('Option C calendar timeline helpers', () => {
  it('builds Monday-first month grids aligned to full 7-day weeks', () => {
    // May 2026 starts on Friday -> 4 leading days (Mon-Thu), 31 in-month days, 0 trailing = 35 cells
    const cells = buildMonthGrid(2026, 4);
    expect(cells.length % 7).toBe(0);
    expect(cells).toHaveLength(35);
    const inMonth = cells.filter((c) => c.inMonth);
    expect(inMonth).toHaveLength(31);
    expect(inMonth[0].dateKey).toBe('2026-05-01');
    expect(inMonth[30].dateKey).toBe('2026-05-31');
    expect(cells[0].inMonth).toBe(false);
    expect(cells[4].dateKey).toBe('2026-05-01');
  });

  it('computes calm presence levels, Essentials badges, and scheduled task indicators', () => {
    const activityDays: ActivityDay[] = [
      {
        date: '2026-05-10',
        tasksStarted: 1,
        stepsCompleted: 0,
        sessionsResumed: 0,
        thoughtsCaptured: 0,
        routinesTouched: 0,
      },
      {
        date: '2026-05-11',
        tasksStarted: 1,
        stepsCompleted: 2,
        sessionsResumed: 0,
        thoughtsCaptured: 1,
        routinesTouched: 0,
      },
      {
        date: '2026-05-12',
        tasksStarted: 2,
        stepsCompleted: 3,
        sessionsResumed: 1,
        thoughtsCaptured: 1,
        routinesTouched: 1,
      },
    ];
    const routineLogs: RoutineLog[] = [
      {
        id: 'rl_1',
        routineId: 'r_morning',
        date: '2026-05-10',
        mode: 'essential',
        completedStepIds: ['s1'],
        skipped: false,
        updatedAt: '2026-05-10T09:00:00.000Z',
      },
    ];
    const tasks: Task[] = [
      {
        id: 't_due',
        title: 'Submit lab report',
        category: 'study',
        status: 'active',
        effort: 'medium',
        todaySlot: 'none',
        dueDate: '2026-05-14',
        estimatedMinutes: 30,
        steps: [],
        createdAt: '2026-05-10T09:00:00.000Z',
        updatedAt: '2026-05-10T09:00:00.000Z',
      },
      {
        id: 't_parked',
        title: 'Old someday task',
        category: 'other',
        status: 'parked',
        effort: 'light',
        todaySlot: 'none',
        dueDate: '2026-05-15',
        estimatedMinutes: 10,
        steps: [],
        createdAt: '2026-05-10T09:00:00.000Z',
        updatedAt: '2026-05-10T09:00:00.000Z',
      },
    ];

    const map = computeDayPresenceMap({
      activityDays,
      routineLogs,
      focusSessions: [],
      tasks,
      thoughts: [],
    });

    expect(map.get('2026-05-10')?.level).toBe(1);
    expect(map.get('2026-05-10')?.usedEssentials).toBe(true);
    expect(map.get('2026-05-11')?.level).toBe(2);
    expect(map.get('2026-05-12')?.level).toBe(3);
    expect(map.get('2026-05-14')?.hasScheduledItem).toBe(true);
    expect(map.get('2026-05-15')?.hasScheduledItem).toBeUndefined();
  });

  it('merges Pebble wins and calendar-ready target-date tasks into a chronological Day Timeline', () => {
    const routines: Routine[] = [
      {
        id: 'r_morning',
        title: 'Morning Anchor',
        anchor: 'morning',
        anchorLabel: 'After waking',
        steps: [
          { id: 's1', text: 'Drink water', isEssential: true },
          { id: 's2', text: 'Sunlight', isEssential: false },
        ],
        createdAt: '2026-05-01T08:00:00.000Z',
      },
    ];
    const morningIso = new Date(2026, 4, 15, 8, 15).toISOString();
    const focusIso = new Date(2026, 4, 15, 11, 30).toISOString();
    const doneIso = new Date(2026, 4, 15, 14, 0).toISOString();
    const thoughtIso = new Date(2026, 4, 15, 16, 45).toISOString();

    const routineLogs: RoutineLog[] = [
      {
        id: 'rl_m',
        routineId: 'r_morning',
        date: '2026-05-15',
        mode: 'essential',
        completedStepIds: ['s1'],
        skipped: false,
        updatedAt: morningIso,
      },
    ];
    const focusSessions: FocusSession[] = [
      {
        id: 'fs_1',
        taskTitle: 'Draft project outline',
        category: 'work',
        mode: 'focus',
        plannedMinutes: 25,
        actualMinutes: 25,
        startedAt: focusIso,
        endedAt: focusIso,
        outcome: 'completed',
        confirmedForCalibration: true,
        thoughtsParked: 0,
      },
    ];
    const tasks: Task[] = [
      {
        id: 't_cal',
        title: 'Dentist appointment',
        category: 'errand',
        status: 'active',
        effort: 'light',
        todaySlot: 'none',
        dueDate: '2026-05-15',
        estimatedMinutes: 45,
        steps: [],
        createdAt: morningIso,
        updatedAt: morningIso,
      },
      {
        id: 't_done',
        title: 'Email advisor',
        category: 'admin',
        status: 'done',
        effort: 'light',
        todaySlot: 'none',
        estimatedMinutes: 10,
        steps: [],
        createdAt: morningIso,
        updatedAt: doneIso,
        completedAt: doneIso,
      },
    ];
    const thoughts: Thought[] = [
      {
        id: 'th_1',
        text: 'Buy oat milk',
        category: 'action',
        status: 'inbox',
        createdAt: thoughtIso,
      },
    ];

    const timeline = buildDayTimeline('2026-05-15', {
      routines,
      routineLogs,
      focusSessions,
      tasks,
      thoughts,
      googleEvents: [
        {
          id: 'ev_1',
          title: 'Team standup',
          start: new Date(2026, 4, 15, 10, 0).toISOString(),
          end: new Date(2026, 4, 15, 10, 30).toISOString(),
          allDay: false,
          location: 'Zoom',
        },
      ],
    });

    expect(timeline.some((i) => i.source === 'google' && i.title === 'Dentist appointment' && i.taskId === 't_cal')).toBe(true);
    expect(timeline.some((i) => i.source === 'google' && i.title === 'Team standup' && i.subtitle?.includes('Zoom'))).toBe(true);
    expect(timeline.some((i) => i.source === 'pebble' && i.title.includes('Morning Anchor (Essentials)'))).toBe(true);
    expect(timeline.some((i) => i.source === 'pebble' && i.title.includes('25m Focus'))).toBe(true);
    expect(timeline.some((i) => i.source === 'pebble' && i.title.includes('Finished — Email advisor'))).toBe(true);
    expect(timeline.some((i) => i.tone === 'warm' && i.title.includes('1 thought parked safely'))).toBe(true);
  });
});
