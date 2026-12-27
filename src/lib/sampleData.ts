import type {
  ActivityDay,
  Breadcrumb,
  FocusSession,
  Routine,
  Task,
  Thought,
} from '../types';
import { toLocalDateKey } from './dates';
import { uid } from './utils';

export function createDefaultRoutines(): Routine[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'routine_morning',
      title: 'Morning Anchor',
      anchor: 'morning',
      anchorLabel: 'After waking (whenever that is)',
      createdAt: now,
      steps: [
        { id: 'ms_1', text: 'Drink a glass of water', isEssential: true, minutesHint: 1 },
        { id: 'ms_2', text: 'Open blinds or look toward daylight for 1 min', isEssential: true, minutesHint: 2 },
        { id: 'ms_3', text: 'Eat something simple or make a warm drink', isEssential: false, minutesHint: 10 },
        { id: 'ms_4', text: 'Open Today and pick just 1 Anchor pebble', isEssential: false, minutesHint: 2 },
      ],
    },
    {
      id: 'routine_midday',
      title: 'Midday Reset',
      anchor: 'midday',
      anchorLabel: 'Around your afternoon transition',
      createdAt: now,
      steps: [
        { id: 'md_1', text: 'Stand up, stretch shoulders, refill water', isEssential: true, minutesHint: 2 },
        { id: 'md_2', text: 'Grab a snack or proper bite to eat', isEssential: true, minutesHint: 10 },
        { id: 'md_3', text: 'Park stray thoughts in Quick Capture', isEssential: false, minutesHint: 2 },
      ],
    },
    {
      id: 'routine_evening',
      title: 'Evening Wind-Down',
      anchor: 'evening',
      anchorLabel: 'When starting to wind down for rest',
      createdAt: now,
      steps: [
        { id: 'ev_1', text: 'Brain-dump racing tomorrow thoughts into Capture', isEssential: true, minutesHint: 2 },
        { id: 'ev_2', text: 'Brush teeth and wash face', isEssential: true, minutesHint: 3 },
        { id: 'ev_3', text: 'Dim bright lights or lower screen brightness', isEssential: false, minutesHint: 1 },
        { id: 'ev_4', text: 'Put keys/bag/water where morning-you will spot them', isEssential: false, minutesHint: 2 },
      ],
    },
  ];
}

/**
 * Optional realistic sample bundle illustrating Scenarios A–E:
 * A: Assignment due in 3 days waiting to be started
 * B: Chaotic captured thoughts waiting for gentle sorting
 * C: Interrupted coding task with a saved resume breadcrumb
 * D: Last active 4 days ago (triggers zero-guilt welcome back banner)
 * E: Timed study sessions showing underestimation calibration (1.6× ratio)
 */
export function buildScenarioSampleData(now: Date = new Date()): {
  thoughts: Thought[];
  tasks: Task[];
  breadcrumbs: Breadcrumb[];
  focusSessions: FocusSession[];
  routines: Routine[];
  activityDays: ActivityDay[];
  lastActiveDate: string;
} {
  const daysAgoIso = (days: number, hours = 14) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, hours, 0, 0);
    return d.toISOString();
  };
  const daysAgoKey = (days: number) =>
    toLocalDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
  const daysAheadKey = (days: number) =>
    toLocalDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));

  const taskAssignmentId = uid('task');
  const taskCodeId = uid('task');
  const taskKitchenId = uid('task');
  const taskEmailId = uid('task');

  const tasks: Task[] = [
    {
      id: taskAssignmentId,
      title: 'Write modern history essay (intro + outline)',
      notes: 'Prompt asks for 1,200 words comparing two primary sources. Do not need to finish it all today.',
      category: 'study',
      status: 'active',
      effort: 'heavy',
      todaySlot: 'anchor',
      estimatedMinutes: 30,
      dueDate: daysAheadKey(3),
      doWhen: 'Whenever steady',
      steps: [
        { id: uid('step'), text: 'Open blank doc and name it "History Essay Draft"', done: false, minutesHint: 1, isStartHere: true },
        { id: uid('step'), text: 'Paste the 2 sentence prompt at the top', done: false, minutesHint: 2 },
        { id: uid('step'), text: 'List 3 rough bullet ideas comparing the two sources', done: false, minutesHint: 6 },
        { id: uid('step'), text: 'Write 2 messy intro sentences (skip perfection)', done: false, minutesHint: 8 },
      ],
      createdAt: daysAgoIso(5),
      updatedAt: daysAgoIso(4),
    },
    {
      id: taskCodeId,
      title: 'Fix login redirect bug on mobile Safari',
      notes: 'Was checking auth callback query params before standup interrupted.',
      category: 'work',
      status: 'active',
      effort: 'medium',
      todaySlot: 'light',
      estimatedMinutes: 25,
      steps: [
        { id: uid('step'), text: 'Reproduce redirect loop in dev tools', done: true, minutesHint: 5 },
        { id: uid('step'), text: 'Inspect callback URL parsing in auth.ts line 42', done: false, minutesHint: 8, isStartHere: true },
        { id: uid('step'), text: 'Apply smallest fix and add 1 unit test', done: false, minutesHint: 15 },
      ],
      createdAt: daysAgoIso(6),
      updatedAt: daysAgoIso(4),
      startedAt: daysAgoIso(4, 11),
    },
    {
      id: taskEmailId,
      title: 'Reply to Maya about Saturday study group',
      category: 'admin',
      status: 'active',
      effort: 'light',
      todaySlot: 'light',
      estimatedMinutes: 5,
      steps: [
        { id: uid('step'), text: 'Open chat thread and confirm 2pm works', done: false, minutesHint: 2, isStartHere: true },
      ],
      createdAt: daysAgoIso(4),
      updatedAt: daysAgoIso(4),
    },
    {
      id: taskKitchenId,
      title: 'Reset kitchen counter and sink',
      category: 'home',
      status: 'parked',
      effort: 'light',
      todaySlot: 'none',
      estimatedMinutes: 20,
      steps: [
        { id: uid('step'), text: 'Move stray cups to sink (don’t wash yet)', done: false, minutesHint: 3, isStartHere: true },
        { id: uid('step'), text: 'Toss obvious wrappers in trash', done: false, minutesHint: 2 },
        { id: uid('step'), text: 'Wipe the open spot near the kettle', done: false, minutesHint: 2 },
      ],
      createdAt: daysAgoIso(7),
      updatedAt: daysAgoIso(5),
    },
  ];

  const breadcrumbs: Breadcrumb[] = [
    {
      id: uid('crumb'),
      taskId: taskCodeId,
      taskTitle: 'Fix login redirect bug on mobile Safari',
      stepIndex: 1,
      whereStopped: 'Interrupted by standup meeting while checking query params',
      nextMicroStep: 'Open auth.ts line 42 and log the parsed redirect URL',
      contextNote: 'Tab: localhost:5173/login · Branch: fix/safari-callback',
      pausedAt: daysAgoIso(4, 11),
      active: true,
    },
  ];

  const rawThoughts = [
    'Buy oat milk and apples',
    'Email advisor about registration pin',
    'Cancel unused music trial before renewal',
    'Idea: dark desk lamp for late studying',
    'Waiting on Alex to send slide deck link',
    'Maybe learn sourdough someday',
    'Text mom Happy Sunday',
    'Read chapter 4 summary notes',
    'Return library book on way to campus',
    'Water plant on bookshelf',
  ];

  const thoughts: Thought[] = rawThoughts.map((text, idx) => ({
    id: uid('thought'),
    text,
    category: 'unsorted',
    status: 'inbox',
    createdAt: daysAgoIso(4, 16 - Math.floor(idx / 3)),
  }));

  const focusSessions: FocusSession[] = [
    {
      id: uid('sess'),
      taskTitle: 'Outline biology lab summary',
      category: 'study',
      mode: 'focus',
      plannedMinutes: 25,
      estimatedMinutes: 20,
      actualMinutes: 34,
      confirmedForCalibration: true,
      outcome: 'completed',
      thoughtsParked: 2,
      startedAt: daysAgoIso(9, 14),
      endedAt: daysAgoIso(9, 14.5),
    },
    {
      id: uid('sess'),
      taskTitle: 'Read seminar article & take notes',
      category: 'study',
      mode: 'focus',
      plannedMinutes: 30,
      estimatedMinutes: 25,
      actualMinutes: 40,
      confirmedForCalibration: true,
      outcome: 'completed',
      thoughtsParked: 1,
      startedAt: daysAgoIso(6, 15),
      endedAt: daysAgoIso(6, 15.6),
    },
    {
      id: uid('sess'),
      taskTitle: 'Tidy laundry chair & desk corner',
      category: 'home',
      mode: 'focus',
      plannedMinutes: 15,
      estimatedMinutes: 15,
      actualMinutes: 22,
      confirmedForCalibration: true,
      outcome: 'completed',
      thoughtsParked: 0,
      startedAt: daysAgoIso(5, 18),
      endedAt: daysAgoIso(5, 18.4),
    },
  ];

  const activityDays: ActivityDay[] = [
    { date: daysAgoKey(10), tasksStarted: 1, stepsCompleted: 3, sessionsResumed: 0, thoughtsCaptured: 2, routinesTouched: 1 },
    { date: daysAgoKey(9), tasksStarted: 2, stepsCompleted: 4, sessionsResumed: 1, thoughtsCaptured: 3, routinesTouched: 2 },
    { date: daysAgoKey(6), tasksStarted: 1, stepsCompleted: 3, sessionsResumed: 0, thoughtsCaptured: 4, routinesTouched: 1 },
    { date: daysAgoKey(5), tasksStarted: 1, stepsCompleted: 2, sessionsResumed: 1, thoughtsCaptured: 1, routinesTouched: 1 },
    { date: daysAgoKey(4), tasksStarted: 1, stepsCompleted: 1, sessionsResumed: 0, thoughtsCaptured: 10, routinesTouched: 1 },
  ];

  return {
    thoughts,
    tasks,
    breadcrumbs,
    focusSessions,
    routines: createDefaultRoutines(),
    activityDays,
    lastActiveDate: daysAgoKey(4),
  };
}
