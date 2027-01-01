import type {
  EnergyLevel,
  GranularityLevel,
  OrganizedThoughtSuggestion,
  RoutineAnchor,
  RoutineStep,
  Task,
  TaskCategory,
  TaskStep,
  Thought,
} from '../types';
import { isMedicalQuery, sanitizeAssistantText } from './safety';
import { clamp, uid } from './utils';

/**
 * Deterministic, offline-first Local Smart Engine.
 * Works with zero API keys, zero network calls, and zero privacy exposure.
 */

export function inferCategory(text: string): TaskCategory {
  const s = text.toLowerCase();
  if (/\b(essay|paper|homework|assignment|exam|study|studying|chapter|lecture|thesis|quiz|flashcard|read\s+ch|course|class|notes)\b/.test(s)) {
    return 'study';
  }
  if (/\b(bug|bugs|debug|code|coding|pr|pull request|deploy|refactor|api|database|meeting|slack|client|report|presentation|ticket|sprint|invoice|spreadsheet|deck|resume)\b/.test(s)) {
    return 'work';
  }
  if (/\b(clean|dishes|laundry|vacuum|kitchen|bedroom|bathroom|trash|tidy|mop|desk|fold|cook|dinner|lunch|meal prep|bed|faucet|spill)\b/.test(s)) {
    return 'home';
  }
  if (/\b(email|reply|call|form|tax|taxes|rent|bill|bills|insurance|bank|renew|schedule|appointment|dentist|cancel|subscription|paperwork|submit)\b/.test(s)) {
    return 'admin';
  }
  if (/\b(buy|grocery|groceries|pick up|store|pharmacy|post office|package|return|drop off|errand|errands|milk|bread)\b/.test(s)) {
    return 'errand';
  }
  if (/\b(water|stretch|walk|sleep|journal|shower|teeth|friend|birthday|gift|hobby|rest)\b/.test(s)) {
    return 'personal';
  }
  return 'other';
}

export const MAX_BRAIN_DUMP_ITEMS = 60;

export function splitBrainDumpDetailed(raw: string): {
  items: string[];
  totalCount: number;
  truncated: boolean;
} {
  const cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return { items: [], totalCount: 0, truncated: false };

  // Prefer newline splitting when multiple lines exist; otherwise split semicolons only if obvious list.
  const lines = cleaned.includes('\n')
    ? cleaned.split('\n')
    : cleaned.split(/\s*;\s*/);

  const allItems = lines
    .map((line) =>
      line
        .replace(/^\s*(?:(?:[-*•]+|\d+[.)]|\[\s?[xX]?\s?\])\s*)+/, '')
        .trim(),
    )
    .filter((line) => line.length > 0);

  return {
    items: allItems.slice(0, MAX_BRAIN_DUMP_ITEMS),
    totalCount: allItems.length,
    truncated: allItems.length > MAX_BRAIN_DUMP_ITEMS,
  };
}

export function splitBrainDump(raw: string): string[] {
  return splitBrainDumpDetailed(raw).items;
}

function makeCleanTitle(text: string): string {
  const trimmed = text
    .replace(
      /^(?:(?:i\s+)?(?:need to|have to|gotta|should|maybe i should)|don't forget to|remember to|please|todo:?)\s+/i,
      '',
    )
    .trim();
  const capped = trimmed.length > 0 ? trimmed : text.trim();
  return capped.charAt(0).toUpperCase() + capped.slice(1);
}

export function estimateTaskMinutesLocal(
  title: string,
  category?: TaskCategory,
  stepCount = 0,
): { minutes: number; reason: string } {
  const s = title.toLowerCase();
  if (/(reply|text|send|email|drink|water|pill|vitamin|trash|bookmark|check\b|turn off|close|pay\s+\w+\s+bill)/.test(s) && s.length < 48) {
    return { minutes: 5, reason: 'Short single-step task heuristic (~5 min).' };
  }
  if (/(essay|research paper|thesis|report|project|refactor|tax|taxes|deep clean|move|study for exam)/.test(s)) {
    return { minutes: 60, reason: 'Multi-phase task heuristic (~60 min baseline — break into chunks).' };
  }
  if (/(clean kitchen|laundry|grocery|groceries|presentation|deck|application|form|study chapter|read chapter|bug|debug)/.test(s)) {
    return { minutes: 35, reason: 'Moderate multi-step task heuristic (~35 min).' };
  }
  if (stepCount >= 5) {
    return { minutes: clamp(stepCount * 6, 15, 90), reason: `Scaled from ${stepCount} steps (~6 min/step average).` };
  }
  const cat = category ?? inferCategory(title);
  const byCat: Record<TaskCategory, number> = {
    admin: 15,
    errand: 30,
    home: 25,
    personal: 15,
    study: 40,
    work: 35,
    other: 20,
  };
  return { minutes: byCat[cat], reason: `Default baseline for ${cat} tasks.` };
}

export function organizeThoughtsLocal(thoughts: Thought[]): OrganizedThoughtSuggestion[] {
  return thoughts.map((t) => {
    const lower = t.text.toLowerCase();
    const safeText = sanitizeAssistantText(t.text).text;
    const cleanTitle = makeCleanTitle(safeText);

    if (isMedicalQuery(lower)) {
      return {
        thoughtId: t.id,
        originalText: t.text,
        suggestedCategory: 'waiting',
        cleanTitle: 'Question for a healthcare professional',
        reason: 'Pebble cannot give medical or diagnostic guidance; keeping this parked for a qualified professional.',
      };
    }

    if (/(waiting on|wait for|ask \w+ if|follow up after|once they|pending|shipped|order #|confirmation|link:|note:|http)/.test(lower)) {
      return {
        thoughtId: t.id,
        originalText: t.text,
        suggestedCategory: 'waiting',
        cleanTitle,
        reason: 'Reads like something pending or saved for reference.',
      };
    }

    if (/(maybe|someday|would be cool|idea:|what if|learn to|try making|wish list|wishlist|podcast|movie|book rec|recipe)/.test(lower)) {
      return {
        thoughtId: t.id,
        originalText: t.text,
        suggestedCategory: 'idea',
        cleanTitle,
        reason: 'Sounds like a curiosity, idea, or future exploration rather than an urgent action.',
      };
    }

    if (/(later|next month|eventually|not urgent|whenever|nice to have|reorganize closet|someday)/.test(lower)) {
      return {
        thoughtId: t.id,
        originalText: t.text,
        suggestedCategory: 'maybe',
        cleanTitle,
        reason: 'Low urgency — safe to park in Maybe Later so Today stays calm.',
      };
    }

    const est = estimateTaskMinutesLocal(cleanTitle);
    if (
      est.minutes <= 5 ||
      /^(text|message|call|reply|drink|take out|plug in|order|bookmark|check|grab|put away|turn off|water|stretch|cancel|send)\b/i.test(
        cleanTitle,
      )
    ) {
      return {
        thoughtId: t.id,
        originalText: t.text,
        suggestedCategory: 'quick_win',
        cleanTitle,
        reason: 'Looks like a concrete quick win you could finish in ~5 minutes.',
        estimatedMinutes: 5,
      };
    }

    if (/(need to|fix|write|clean|buy|email|submit|finish|schedule|prepare|study|cook|wash|fold|pay|renew|update|build|debug|review|pack|plan)/.test(lower)) {
      return {
        thoughtId: t.id,
        originalText: t.text,
        suggestedCategory: 'action',
        cleanTitle,
        reason: `Concrete action (${inferCategory(lower)}).`,
        estimatedMinutes: est.minutes,
      };
    }

    // Default safely to idea if phrased vaguely as a fragment, action otherwise.
    const wordCount = cleanTitle.split(/\s+/).length;
    if (wordCount <= 3 && !/^[a-z]+ing\b/i.test(cleanTitle)) {
      return {
        thoughtId: t.id,
        originalText: t.text,
        suggestedCategory: 'idea',
        cleanTitle,
        reason: 'Short note — keep as an idea or promote if you want to act on it.',
      };
    }
    return {
      thoughtId: t.id,
      originalText: t.text,
      suggestedCategory: 'action',
      cleanTitle,
      reason: `Grouped as a possible action (${inferCategory(lower)}).`,
      estimatedMinutes: est.minutes,
    };
  });
}

type DomainSteps = { gentle: Array<[string, number]>; smaller: Array<[string, number]>; tiny: Array<[string, number]> };

// Ordered from most-specific everyday intents (errands/admin/email/home) to broader verbs (write/study).
const DOMAIN_RECIPES: Array<{ match: RegExp; steps: DomainSteps }> = [
  {
    match: /\b(grocery|groceries|shop|shopping|buy|errand|errands|store|pharmacy|post office|drop off|bread|milk)\b/i,
    steps: {
      gentle: [
        ['Write a short must-have list (max 5–7 items)', 5],
        ['Grab bag/keys/wallet and go', 3],
        ['Pick up items and head home', 25],
      ],
      smaller: [
        ['Check fridge/shelf for only 1 minute', 1],
        ['Write down the must-have items on one note', 4],
        ['Put reusable bag + keys near the door', 2],
        ['Put on shoes and step outside', 3],
        ['Follow the short list only (skip extra decisions)', 20],
        ['Put cold items away first when back', 5],
      ],
      tiny: [
        ['Open a blank list note on your phone', 1],
        ['Type the 3 things you definitely need', 2],
        ['Grab your keys, wallet, and one bag', 2],
        ['Put shoes on right by the door', 2],
        ['Step out and head to the store/drop-off', 5],
        ['Check items off one by one as they hit the basket', 15],
        ['Put cold/urgent items away first and rest', 4],
      ],
    },
  },
  {
    match: /^(?!.*\b(?:clean|cleaning|tidy|declutter|sort|organize|clear\s+out)\b.*\b(?:inbox|emails?)\b).*\b(email|reply|message|call|text|schedule|appointment|dentist|doctor|dm)\b/i,
    steps: {
      gentle: [
        ['Open the message/app and check what is needed', 2],
        ['Write a short 2–3 sentence draft', 5],
        ['Skim once and send', 2],
      ],
      smaller: [
        ['Open the thread or phone dialer (do not reply yet)', 1],
        ['Decide the 1 key point or question you need to say', 2],
        ['Type a plain 2-sentence reply (skip fancy wording)', 3],
        ['Check the name/date/attachment once', 1],
        ['Hit send and close the tab', 1],
      ],
      tiny: [
        ['Open only that one app or email thread', 1],
        ['Type "Hi [Name]," and leave it there a second', 1],
        ['Write the main point in ugly plain English', 2],
        ['Add one friendly closing line ("Thanks!")', 1],
        ['Confirm date/time/recipient once', 1],
        ['Send it — done is better than polished', 1],
      ],
    },
  },
  {
    match: /\b(form|forms|tax|taxes|bill|bills|pay|bank|insurance|renew|application|submit|paperwork|admin)\b/i,
    steps: {
      gentle: [
        ['Open the portal and gather needed ID/numbers', 5],
        ['Fill in the basic required fields', 15],
        ['Double-check once and save confirmation', 5],
      ],
      smaller: [
        ['Open the exact website/PDF (bookmark it)', 2],
        ['Find just the 1 document or number it asks for', 4],
        ['Fill out name/address/easy fields first', 5],
        ['Tackle the remaining required fields one line at a time', 10],
        ['Review before hitting submit', 4],
        ['Screenshot or save the confirmation number', 2],
      ],
      tiny: [
        ['Open the login page or PDF file only', 1],
        ['Log in (or click "Forgot password" — still progress!)', 2],
        ['Read just the required checklist on screen', 2],
        ['Locate one needed document or account number', 3],
        ['Fill in the first 3 easy fields only', 3],
        ['Pause if stuck — write the exact missing piece down', 2],
        ['Finish the rest when ready and submit', 8],
        ['Save confirmation screenshot to one folder', 2],
      ],
    },
  },
  {
    match: /\b(bug|bugs|debug|debugging|code|coding|pr|pull request|feature|refactor|implement|api|endpoint|unit test|database|deploy|git|typescript|javascript|navbar|glitch|redirect|crash)\b|\bfix\s+(?:the\s+|a\s+)?(?:bug|error|crash|glitch|api|ui|layout|test|build|lint|issue|redirect|navbar|button|form)\b/i,
    steps: {
      gentle: [
        ['Reproduce or locate the exact file involved', 5],
        ['Write down one hypothesis for the cause', 5],
        ['Make the smallest working fix + test', 20],
        ['Verify result and write a quick note/commit', 5],
      ],
      smaller: [
        ['Open the editor and pull up the relevant file', 2],
        ['Write down what happens vs. what should happen in 1 line', 3],
        ['Add a log line or run the single failing check', 5],
        ['Apply the smallest possible change', 15],
        ['Re-run the check or reproduce steps', 5],
        ['Clean up temp logs and leave a clear commit message', 5],
      ],
      tiny: [
        ['Close extra unrelated tabs except the repo', 1],
        ['Open the terminal or editor on the project folder', 1],
        ['Read just the error message or ticket title', 2],
        ['Locate and open the single most likely file', 3],
        ['Run the one failing test or reproduce once', 4],
        ['Leave a 1-line comment stating your best guess', 2],
        ['Edit only one small piece to test that guess', 10],
        ['Re-run the check and observe output', 3],
        ['Save a clean commit or breadcrumb note', 2],
      ],
    },
  },
  {
    match: /^(?!.*\b(?:inbox|emails?|files?|desktop|downloads?|tabs?|browser|photos?|folder|folders|code)\b).*\b(clean|cleaning|kitchen|room|bedroom|bathroom|desk|house|apartment|tidy|vacuum|dishes|laundry|spill|wipe)\b/i,
    steps: {
      gentle: [
        ['Clear visible trash into one bag', 5],
        ['Gather dishes or laundry into one spot', 8],
        ['Do one quick wipe or put-away pass', 10],
      ],
      smaller: [
        ['Put on music or set a 2-minute visual timer', 1],
        ['Grab a bag and collect only obvious trash', 4],
        ['Move all dishes/cups to the sink (do not wash yet)', 4],
        ['Put stray clothes into a single hamper/chair pile', 4],
        ['Clear one flat surface (table or desk corner)', 5],
        ['Stop when timer ends — good enough counts', 2],
      ],
      tiny: [
        ['Walk into the room and put away just 1 thing', 1],
        ['Grab one trash bag or bin', 1],
        ['Pick up only paper/wrappers you can see right now', 2],
        ['Carry cups/dishes to the sink counter', 3],
        ['Toss loose laundry into one basket', 2],
        ['Put 5 misplaced items back in their zone', 4],
        ['Wipe just the main counter or desk spot', 3],
        ['Take the bag to the main bin if full', 2],
      ],
    },
  },
  {
    match: /\b(essay|paper|assignment|report|write|writing|article|blog|thesis|draft|document|resume)\b/i,
    steps: {
      gentle: [
        ['Open the prompt and pick one rough angle', 5],
        ['Jot down a messy 3-bullet outline', 10],
        ['Write an ugly first draft (no editing yet)', 25],
        ['Quick read-through and submit/save', 10],
      ],
      smaller: [
        ['Open a blank document and type the title + due date', 2],
        ['Paste or read the key requirement line only', 3],
        ['List 3 main points in rough phrases', 8],
        ['Write 1 messy intro sentence (skip perfection)', 5],
        ['Draft one short paragraph per point', 20],
        ['Spellcheck once and save/upload the draft', 8],
      ],
      tiny: [
        ['Open the document app and create one file named "Draft"', 1],
        ['Read just the first 2 lines of the instructions', 2],
        ['Copy the question prompt into the top of the file', 1],
        ['Write 3 ugly words about your main idea (bullets)', 2],
        ['Pick the easiest bullet and type 2 rough sentences', 5],
        ['Add 2 rough sentences for the next bullet', 5],
        ['Write a plain 1-sentence conclusion ("In short...")', 4],
        ['Do a 3-minute skim for obvious typos only', 3],
        ['Save, export, or upload your finished version', 2],
      ],
    },
  },
  {
    match: /\b(study|studying|exam|chapter|read|reading|lecture|quiz|review|notes|learn|course)\b/i,
    steps: {
      gentle: [
        ['Gather the material and pick one section only', 3],
        ['Skim headings and bold terms first', 7],
        ['Write 3 quick bullets from memory', 10],
        ['Check what you missed and pause', 5],
      ],
      smaller: [
        ['Open the PDF/book to the target page only', 2],
        ['Close distracting tabs and grab scrap paper', 2],
        ['Skim headings to see the big picture', 5],
        ['Read just 1–2 short paragraphs or slides', 8],
        ['Summarize the key idea in 1 plain sentence', 5],
        ['Pick 1 practice question or flashcard to try', 5],
      ],
      tiny: [
        ['Put the book or tab open in front of you', 1],
        ['Write the topic title at the top of a blank note', 1],
        ['Skim only the bold headings on the first page', 2],
        ['Read one single paragraph or slide', 3],
        ['Underline or copy 1 sentence that matters', 2],
        ['Close your eyes and recall 1 idea aloud or on paper', 2],
        ['Jot down 1 question to check next', 2],
      ],
    },
  },
];

export function breakDownTaskLocal(
  title: string,
  granularity: GranularityLevel,
  notes?: string,
): TaskStep[] {
  if (isMedicalQuery(title) || (notes && isMedicalQuery(notes))) {
    return [
      {
        id: uid('step'),
        text: 'Write down the question you want to ask a qualified healthcare professional',
        done: false,
        minutesHint: 3,
        isStartHere: true,
      },
      {
        id: uid('step'),
        text: 'Decide whether to message your clinic or bring it to your next visit',
        done: false,
        minutesHint: 2,
      },
    ];
  }

  const combined = `${title} ${notes ?? ''}`;
  const recipe = DOMAIN_RECIPES.find((r) => r.match.test(combined));

  let rawSteps: Array<[string, number]>;
  if (recipe) {
    rawSteps =
      granularity === 1
        ? recipe.steps.gentle
        : granularity === 2
          ? recipe.steps.smaller
          : recipe.steps.tiny;
  } else {
    const clean = makeCleanTitle(title);
    if (granularity === 1) {
      rawSteps = [
        [`Set up what you need for "${clean}"`, 3],
        ['Do a short starter pass (first chunk only)', 12],
        ['Wrap up or leave a quick note where to continue', 5],
      ];
    } else if (granularity === 2) {
      rawSteps = [
        [`Open/gather the single thing needed to start "${clean}"`, 2],
        ['Write down in 1 line what "good enough" looks like', 3],
        ['Start a 5-minute starter timer and begin chunk 1', 5],
        ['Continue with the next small visible piece', 12],
        ['Save progress or pause with a breadcrumb note', 3],
      ];
    } else {
      rawSteps = [
        ['Clear one small spot in front of you', 1],
        [`Put "${clean}" in front of you (open tab, app, or object)`, 1],
        ['Set a 2-minute timer — you can stop after 2 minutes', 2],
        ['Do the easiest physical first motion', 2],
        ['List 2 quick sub-pieces if it still feels big', 2],
        ['Finish just the first sub-piece', 8],
        ['Check how your energy feels — keep going or park cleanly', 2],
      ];
    }
  }

  return rawSteps.map(([text, minutesHint], index) => ({
    id: uid('step'),
    text: sanitizeAssistantText(text).text,
    done: false,
    minutesHint,
    isStartHere: index === 0,
  }));
}

export function simplifyInstructionsLocal(raw: string): TaskStep[] {
  const cleaned = raw.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];
  if (isMedicalQuery(cleaned)) {
    return breakDownTaskLocal(cleaned, 1);
  }
  const pieces = cleaned
    .split(/(?:\n+|(?<=[.!?])\s+(?=[A-Z]))/)
    .map((p) => p.replace(/^\s*(?:(?:[-*•]+|\d+[.)]|\[\s?[xX]?\s?\])\s*)+/, '').trim())
    .filter((p) => p.length > 5 && !/^(?:please note|in order to|keep in mind|remember that)/i.test(p))
    .slice(0, 10);

  if (pieces.length === 0) {
    return breakDownTaskLocal(cleaned.slice(0, 80), 2);
  }

  return pieces.map((text, idx) => {
    const concise = text.length > 110 ? `${text.slice(0, 107).trim()}...` : text;
    return {
      id: uid('step'),
      text: sanitizeAssistantText(concise).text,
      done: false,
      minutesHint: idx === 0 ? 3 : 5,
      isStartHere: idx === 0,
    };
  });
}

export function suggestDailyPlanLocal(
  tasks: Task[],
  energy: EnergyLevel,
  maxPicks: number,
): { anchorId?: string; lightIds: string[]; rationale: string } {
  const candidates = tasks.filter((t) => t.status === 'active');
  if (candidates.length === 0) {
    return { lightIds: [], rationale: 'No active tasks waiting — enjoy the breathing room.' };
  }

  const scoreTask = (t: Task): number => {
    let score = 0;
    if (t.todaySlot === 'anchor') score += 4;
    if (t.todaySlot === 'light') score += 2;
    if (t.startedAt) score += 2; // momentum matters
    if (t.dueDate) score += 2;
    if (energy === 'low') {
      if (t.effort === 'light' || t.estimatedMinutes <= 15) score += 5;
      if (t.effort === 'heavy') score -= 4;
    } else if (energy === 'high') {
      if (t.effort === 'heavy' || t.effort === 'medium') score += 3;
    } else {
      if (t.effort === 'medium') score += 2;
    }
    return score;
  };

  const sorted = [...candidates].sort((a, b) => scoreTask(b) - scoreTask(a));
  const anchor = sorted[0];
  const lightCount = Math.max(0, maxPicks - 1);

  const remaining = sorted.slice(1).sort((a, b) => a.estimatedMinutes - b.estimatedMinutes);
  const lights = remaining.slice(0, lightCount);

  const rationale =
    energy === 'low'
      ? 'Low-energy mode: prioritizing gentler, smaller wins first so starting feels lighter.'
      : energy === 'high'
        ? 'High-energy mode: leading with one meaningful anchor plus lighter follow-ups.'
        : 'Steady mode: 1 main anchor paired with lighter picks so your day stays manageable.';

  return {
    anchorId: anchor?.id,
    lightIds: lights.map((l) => l.id),
    rationale,
  };
}

export function suggestResumeStepLocal(task: Task, stepIndex: number): string {
  const current = task.steps[stepIndex];
  if (current && !current.done) {
    return current.text;
  }
  const nextUnchecked = task.steps.find((s) => !s.done);
  if (nextUnchecked) {
    return nextUnchecked.text;
  }
  return `Re-open "${task.title}" and spend 2 minutes checking where you left off`;
}

export function draftRoutineLocal(
  goal: string,
): { title: string; anchor: RoutineAnchor; anchorLabel: string; steps: RoutineStep[] } {
  const safeGoal = isMedicalQuery(goal)
    ? 'Gentle Health Check-In'
    : sanitizeAssistantText(goal).text;
  const s = safeGoal.toLowerCase();
  if (/(sleep|bed|night|evening|wind)/.test(s)) {
    return {
      title: makeCleanTitle(safeGoal),
      anchor: 'evening',
      anchorLabel: 'When starting to wind down',
      steps: [
        { id: uid('rstep'), text: 'Dump lingering thoughts into Quick Capture so brain can rest', isEssential: true, minutesHint: 2 },
        { id: uid('rstep'), text: 'Dim bright overhead lights or switch screen warmer', isEssential: false, minutesHint: 1 },
        { id: uid('rstep'), text: 'Drink a sip of water and brush teeth', isEssential: true, minutesHint: 3 },
        { id: uid('rstep'), text: 'Plug phone in away from the pillow', isEssential: false, minutesHint: 1 },
      ],
    };
  }
  if (/(morning|wake|start day)/.test(s)) {
    return {
      title: makeCleanTitle(safeGoal),
      anchor: 'morning',
      anchorLabel: 'After waking up (no fixed clock time)',
      steps: [
        { id: uid('rstep'), text: 'Drink a glass of water', isEssential: true, minutesHint: 1 },
        { id: uid('rstep'), text: 'Open blinds or step near natural daylight', isEssential: true, minutesHint: 2 },
        { id: uid('rstep'), text: 'Eat something simple or make a warm drink', isEssential: false, minutesHint: 10 },
        { id: uid('rstep'), text: 'Pick just 1 Anchor pebble for Today', isEssential: false, minutesHint: 2 },
      ],
    };
  }
  return {
    title: makeCleanTitle(safeGoal || 'Gentle Reset'),
    anchor: 'custom',
    anchorLabel: 'Whenever you need a reset',
    steps: [
      { id: uid('rstep'), text: 'Drink water and drop shoulders for 10 seconds', isEssential: true, minutesHint: 1 },
      { id: uid('rstep'), text: 'Clear one cup or wrapper within reach', isEssential: true, minutesHint: 2 },
      { id: uid('rstep'), text: 'Check Today and pick just 1 small step', isEssential: false, minutesHint: 2 },
    ],
  };
}
