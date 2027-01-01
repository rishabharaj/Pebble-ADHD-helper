import { z } from 'zod';

export type TaskCategory =
  | 'work'
  | 'study'
  | 'home'
  | 'admin'
  | 'errand'
  | 'personal'
  | 'other';

export type TaskStatus = 'active' | 'parked' | 'done';
export type TaskEffort = 'light' | 'medium' | 'heavy';
export type TodaySlot = 'none' | 'anchor' | 'light';
export type ThoughtCategory =
  | 'unsorted'
  | 'action'
  | 'quick_win'
  | 'idea'
  | 'waiting'
  | 'maybe';
export type ThoughtStatus = 'inbox' | 'promoted' | 'archived';
export type EnergyLevel = 'low' | 'steady' | 'high';
export type RoutineAnchor = 'morning' | 'midday' | 'evening' | 'custom';
export type ThemeMode = 'system' | 'light' | 'dark';
export type AIMode = 'local' | 'proxy' | 'byo';
export type GranularityLevel = 1 | 2 | 3;

export const TaskStepSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  done: z.boolean(),
  minutesHint: z.number().int().min(1).max(240).optional(),
  isStartHere: z.boolean().optional(),
});
export type TaskStep = z.infer<typeof TaskStepSchema>;

export const TaskCategorySchema = z.enum([
  'work',
  'study',
  'home',
  'admin',
  'errand',
  'personal',
  'other',
]);

export const TaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  notes: z.string().optional(),
  category: TaskCategorySchema,
  status: z.enum(['active', 'parked', 'done']),
  effort: z.enum(['light', 'medium', 'heavy']),
  todaySlot: z.enum(['none', 'anchor', 'light']),
  estimatedMinutes: z.number().int().min(1).max(480),
  doWhen: z.string().optional(),
  dueDate: z.string().optional(),
  googleCalendarId: z.string().optional(),
  googleEventId: z.string().optional(),
  steps: z.array(TaskStepSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
});
export type Task = z.infer<typeof TaskSchema>;

export interface ExternalCalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location?: string;
  htmlLink?: string;
}

export const ThoughtSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  category: z.enum(['unsorted', 'action', 'quick_win', 'idea', 'waiting', 'maybe']),
  status: z.enum(['inbox', 'promoted', 'archived']),
  linkedTaskId: z.string().optional(),
  createdAt: z.string(),
});
export type Thought = z.infer<typeof ThoughtSchema>;

export const BreadcrumbSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  taskTitle: z.string().min(1),
  stepIndex: z.number().int().min(0),
  whereStopped: z.string(),
  nextMicroStep: z.string(),
  contextNote: z.string().optional(),
  pausedAt: z.string(),
  active: z.boolean(),
});
export type Breadcrumb = z.infer<typeof BreadcrumbSchema>;

export const FocusSessionSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().optional(),
  taskTitle: z.string().min(1),
  category: TaskCategorySchema,
  mode: z.enum(['starter', 'focus', 'custom']),
  plannedMinutes: z.number().int().min(1).max(240),
  estimatedMinutes: z.number().int().min(1).max(480).optional(),
  actualMinutes: z.number().min(0.1).max(480),
  confirmedForCalibration: z.boolean(),
  outcome: z.enum(['completed', 'paused', 'switched']),
  thoughtsParked: z.number().int().min(0),
  startedAt: z.string(),
  endedAt: z.string(),
});
export type FocusSession = z.infer<typeof FocusSessionSchema>;

export const RoutineStepSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  isEssential: z.boolean(),
  minutesHint: z.number().int().min(1).max(120).optional(),
});
export type RoutineStep = z.infer<typeof RoutineStepSchema>;

export const RoutineSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  anchor: z.enum(['morning', 'midday', 'evening', 'custom']),
  anchorLabel: z.string().min(1),
  steps: z.array(RoutineStepSchema),
  createdAt: z.string(),
});
export type Routine = z.infer<typeof RoutineSchema>;

export const RoutineLogSchema = z.object({
  id: z.string().min(1),
  routineId: z.string().min(1),
  date: z.string(),
  mode: z.enum(['full', 'essential']),
  completedStepIds: z.array(z.string()),
  skipped: z.boolean(),
  updatedAt: z.string(),
});
export type RoutineLog = z.infer<typeof RoutineLogSchema>;

export const ActivityDaySchema = z.object({
  date: z.string(),
  tasksStarted: z.number().int().min(0),
  stepsCompleted: z.number().int().min(0),
  sessionsResumed: z.number().int().min(0),
  thoughtsCaptured: z.number().int().min(0),
  routinesTouched: z.number().int().min(0),
});
export type ActivityDay = z.infer<typeof ActivityDaySchema>;

export const UserSettingsSchema = z.object({
  theme: z.enum(['system', 'light', 'dark']),
  reducedMotion: z.boolean(),
  readingFont: z.boolean(),
  highContrast: z.boolean(),
  density: z.enum(['spacious', 'compact']),
  showTimerNumbers: z.boolean(),
  soundEnabled: z.boolean(),
  checkInMinutes: z.number().int().min(0).max(60),
  maxTodayPicks: z.number().int().min(1).max(5),
  energyLevel: z.enum(['low', 'steady', 'high']),
  aiMode: z.enum(['local', 'proxy', 'byo']),
  aiBaseUrl: z.string(),
  aiModel: z.string(),
  aiApiKey: z.string(),
  lastActiveDate: z.string().optional(),
  hasDismissedDemoHint: z.boolean(),
});
export type UserSettings = z.infer<typeof UserSettingsSchema>;

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'system',
  reducedMotion: false,
  readingFont: false,
  highContrast: false,
  density: 'spacious',
  showTimerNumbers: true,
  soundEnabled: false,
  checkInMinutes: 10,
  maxTodayPicks: 3,
  energyLevel: 'steady',
  aiMode: 'local',
  aiBaseUrl: 'https://api.openai.com/v1',
  aiModel: 'gpt-4o-mini',
  aiApiKey: '',
  hasDismissedDemoHint: false,
};

export const ExportBundleSchema = z.object({
  app: z.literal('pebble'),
  version: z.literal(1),
  exportedAt: z.string(),
  thoughts: z.array(ThoughtSchema),
  tasks: z.array(TaskSchema),
  breadcrumbs: z.array(BreadcrumbSchema),
  focusSessions: z.array(FocusSessionSchema),
  routines: z.array(RoutineSchema),
  routineLogs: z.array(RoutineLogSchema),
  activityDays: z.array(ActivityDaySchema),
  settings: UserSettingsSchema.partial().optional(),
});
export type ExportBundle = z.infer<typeof ExportBundleSchema>;

export type AssistantSource = 'local' | 'proxy' | 'byo';

export interface OrganizedThoughtSuggestion {
  thoughtId: string;
  originalText: string;
  suggestedCategory: Exclude<ThoughtCategory, 'unsorted'>;
  cleanTitle: string;
  reason: string;
  estimatedMinutes?: number;
}

export interface AssistantResult<T> {
  data: T;
  source: AssistantSource;
  modelLabel: string;
  notice?: string;
}

export type AppView = 'today' | 'capture' | 'tasks' | 'focus' | 'routines' | 'settings';

export const CATEGORY_LABELS: Record<TaskCategory, string> = {
  work: 'Work',
  study: 'Study',
  home: 'Home',
  admin: 'Admin',
  errand: 'Errands',
  personal: 'Personal',
  other: 'General',
};

export const THOUGHT_CATEGORY_LABELS: Record<ThoughtCategory, string> = {
  unsorted: 'Unsorted',
  action: 'Actionable task',
  quick_win: 'Quick win (≤5 min)',
  idea: 'Idea / note',
  waiting: 'Waiting / reference',
  maybe: 'Maybe later',
};
