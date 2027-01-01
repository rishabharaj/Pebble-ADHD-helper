import { GOOGLE_CALENDAR_SCOPES, supabase } from './supabaseClient';
import type {
  ActivityDay,
  Breadcrumb,
  ExternalCalendarEvent,
  FocusSession,
  Routine,
  RoutineLog,
  Task,
  Thought,
  UserSettings,
} from '../types';

export interface CloudSnapshot {
  tasks: Task[];
  routines: Routine[];
  routineLogs: RoutineLog[];
  focusSessions: FocusSession[];
  thoughts: Thought[];
  breadcrumbs: Breadcrumb[];
  activityDays: ActivityDay[];
  settings: UserSettings;
}

export interface CalendarStatusResult {
  ok: boolean;
  connected: boolean;
  pebbleCalendarId: string | null;
  hasRefreshToken?: boolean;
  canAutoRefresh?: boolean;
  needsReconnect?: boolean;
  error?: string;
}

export interface CalendarTaskSyncResult {
  ok: boolean;
  googleCalendarId?: string | null;
  googleEventId?: string | null;
  needsReconnect?: boolean;
  error?: string;
}

export interface CalendarEventsResult {
  ok: boolean;
  events: ExternalCalendarEvent[];
  needsReconnect?: boolean;
  error?: string;
}

/**
 * Step 1: Google ID Sign-In ONLY (openid email profile).
 * Does NOT request Google Calendar permission.
 */
export async function signInWithGoogleId(): Promise<{ error?: string }> {
  if (!supabase) return { error: 'Supabase is not configured.' };
  const redirectTo = `${window.location.origin}/?view=settings`;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });
  return error ? { error: error.message } : {};
}

/**
 * Step 2: Optional incremental OAuth requesting Google Calendar permission.
 * Uses access_type=offline + prompt=consent so Supabase returns provider_refresh_token
 * for server-side storage in public.google_calendar_connections.
 */
export async function connectGoogleCalendarOAuth(): Promise<{ error?: string }> {
  if (!supabase) return { error: 'Supabase is not configured.' };
  const redirectTo = `${window.location.origin}/?view=settings&cal_connect=1`;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      scopes: GOOGLE_CALENDAR_SCOPES,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'true',
      },
    },
  });
  return error ? { error: error.message } : {};
}

export async function signOutCloud(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function pushSnapshotToCloud(userId: string, snapshot: CloudSnapshot): Promise<void> {
  if (!supabase) return;

  const settingsRow = {
    user_id: userId,
    theme: snapshot.settings.theme,
    reduced_motion: snapshot.settings.reducedMotion,
    reading_font: snapshot.settings.readingFont,
    high_contrast: snapshot.settings.highContrast,
    density: snapshot.settings.density,
    show_timer_numbers: snapshot.settings.showTimerNumbers,
    sound_enabled: snapshot.settings.soundEnabled,
    check_in_minutes: snapshot.settings.checkInMinutes,
    max_today_picks: snapshot.settings.maxTodayPicks,
    energy_level: snapshot.settings.energyLevel,
    last_active_date: snapshot.settings.lastActiveDate ?? null,
    updated_at: new Date().toISOString(),
  };

  const ops: Array<PromiseLike<unknown>> = [
    supabase.from('user_settings').upsert(settingsRow, { onConflict: 'user_id' }),
  ];

  if (snapshot.tasks.length > 0) {
    ops.push(
      supabase.from('tasks').upsert(
        snapshot.tasks.map((t) => ({
          id: t.id,
          user_id: userId,
          title: t.title,
          notes: t.notes ?? null,
          category: t.category,
          status: t.status,
          effort: t.effort,
          today_slot: t.todaySlot,
          estimated_minutes: t.estimatedMinutes,
          do_when: t.doWhen ?? null,
          due_date: t.dueDate ?? null,
          steps: t.steps,
          google_calendar_id: t.googleCalendarId ?? null,
          google_event_id: t.googleEventId ?? null,
          created_at: t.createdAt,
          updated_at: t.updatedAt,
          started_at: t.startedAt ?? null,
          completed_at: t.completedAt ?? null,
          deleted_at: null,
        })),
        { onConflict: 'user_id,id' },
      ),
    );
  }

  if (snapshot.activityDays.length > 0) {
    ops.push(
      supabase.from('activity_days').upsert(
        snapshot.activityDays.map((d) => ({
          user_id: userId,
          date: d.date,
          tasks_started: d.tasksStarted,
          steps_completed: d.stepsCompleted,
          sessions_resumed: d.sessionsResumed,
          thoughts_captured: d.thoughtsCaptured,
          routines_touched: d.routinesTouched,
          updated_at: new Date().toISOString(),
        })),
        { onConflict: 'user_id,date' },
      ),
    );
  }

  if (snapshot.routines.length > 0) {
    ops.push(
      supabase.from('routines').upsert(
        snapshot.routines.map((r) => ({
          id: r.id,
          user_id: userId,
          title: r.title,
          anchor: r.anchor,
          anchor_label: r.anchorLabel,
          steps: r.steps,
          created_at: r.createdAt,
          updated_at: new Date().toISOString(),
          deleted_at: null,
        })),
        { onConflict: 'user_id,id' },
      ),
    );
  }

  if (snapshot.routineLogs.length > 0) {
    ops.push(
      supabase.from('routine_logs').upsert(
        snapshot.routineLogs.map((l) => ({
          id: l.id,
          user_id: userId,
          routine_id: l.routineId,
          date: l.date,
          mode: l.mode,
          completed_step_ids: l.completedStepIds,
          skipped: l.skipped,
          updated_at: l.updatedAt,
        })),
        { onConflict: 'user_id,id' },
      ),
    );
  }

  if (snapshot.focusSessions.length > 0) {
    ops.push(
      supabase.from('focus_sessions').upsert(
        snapshot.focusSessions.map((s) => ({
          id: s.id,
          user_id: userId,
          task_id: s.taskId ?? null,
          task_title: s.taskTitle,
          category: s.category,
          mode: s.mode,
          planned_minutes: s.plannedMinutes,
          estimated_minutes: s.estimatedMinutes ?? null,
          actual_minutes: s.actualMinutes,
          confirmed_for_calibration: s.confirmedForCalibration,
          outcome: s.outcome,
          thoughts_parked: s.thoughtsParked,
          started_at: s.startedAt,
          ended_at: s.endedAt,
        })),
        { onConflict: 'user_id,id' },
      ),
    );
  }

  if (snapshot.thoughts.length > 0) {
    ops.push(
      supabase.from('thoughts').upsert(
        snapshot.thoughts.map((th) => ({
          id: th.id,
          user_id: userId,
          text: th.text,
          category: th.category,
          status: th.status,
          linked_task_id: th.linkedTaskId ?? null,
          created_at: th.createdAt,
          deleted_at: null,
        })),
        { onConflict: 'user_id,id' },
      ),
    );
  }

  if (snapshot.breadcrumbs.length > 0) {
    ops.push(
      supabase.from('breadcrumbs').upsert(
        snapshot.breadcrumbs.map((b) => ({
          id: b.id,
          user_id: userId,
          task_id: b.taskId,
          task_title: b.taskTitle,
          step_index: b.stepIndex,
          where_stopped: b.whereStopped,
          next_micro_step: b.nextMicroStep,
          context_note: b.contextNote ?? null,
          paused_at: b.pausedAt,
          active: b.active,
        })),
        { onConflict: 'user_id,id' },
      ),
    );
  }

  await Promise.all(ops);
}

export async function softDeleteTaskInCloud(userId: string, taskId: string): Promise<void> {
  if (!supabase) return;
  await supabase
    .from('tasks')
    .update({ deleted_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('id', taskId);
}

export async function pullSnapshotFromCloud(
  userId: string,
): Promise<Partial<CloudSnapshot> | null> {
  if (!supabase) return null;

  const [tasksRes, actRes, routRes, logRes, focusRes, thoughtRes, crumbRes] = await Promise.all([
    supabase.from('tasks').select('*').eq('user_id', userId).is('deleted_at', null),
    supabase.from('activity_days').select('*').eq('user_id', userId),
    supabase.from('routines').select('*').eq('user_id', userId).is('deleted_at', null),
    supabase.from('routine_logs').select('*').eq('user_id', userId),
    supabase.from('focus_sessions').select('*').eq('user_id', userId),
    supabase.from('thoughts').select('*').eq('user_id', userId).is('deleted_at', null),
    supabase.from('breadcrumbs').select('*').eq('user_id', userId),
  ]);

  const tasks: Task[] = (tasksRes.data ?? []).map((row) => ({
    id: row.id as string,
    title: row.title as string,
    notes: (row.notes as string | null) ?? undefined,
    category: row.category as Task['category'],
    status: row.status as Task['status'],
    effort: row.effort as Task['effort'],
    todaySlot: row.today_slot as Task['todaySlot'],
    estimatedMinutes: row.estimated_minutes as number,
    doWhen: (row.do_when as string | null) ?? undefined,
    dueDate: (row.due_date as string | null) ?? undefined,
    googleCalendarId: (row.google_calendar_id as string | null) ?? undefined,
    googleEventId: (row.google_event_id as string | null) ?? undefined,
    steps: (row.steps as Task['steps']) ?? [],
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    startedAt: (row.started_at as string | null) ?? undefined,
    completedAt: (row.completed_at as string | null) ?? undefined,
  }));

  const activityDays: ActivityDay[] = (actRes.data ?? []).map((row) => ({
    date: row.date as string,
    tasksStarted: row.tasks_started as number,
    stepsCompleted: row.steps_completed as number,
    sessionsResumed: row.sessions_resumed as number,
    thoughtsCaptured: row.thoughts_captured as number,
    routinesTouched: row.routines_touched as number,
  }));

  const routines: Routine[] = (routRes.data ?? []).map((row) => ({
    id: row.id as string,
    title: row.title as string,
    anchor: row.anchor as Routine['anchor'],
    anchorLabel: row.anchor_label as string,
    steps: (row.steps as Routine['steps']) ?? [],
    createdAt: row.created_at as string,
  }));

  const routineLogs: RoutineLog[] = (logRes.data ?? []).map((row) => ({
    id: row.id as string,
    routineId: row.routine_id as string,
    date: row.date as string,
    mode: row.mode as RoutineLog['mode'],
    completedStepIds: (row.completed_step_ids as string[]) ?? [],
    skipped: row.skipped as boolean,
    updatedAt: row.updated_at as string,
  }));

  const focusSessions: FocusSession[] = (focusRes.data ?? []).map((row) => ({
    id: row.id as string,
    taskId: (row.task_id as string | null) ?? undefined,
    taskTitle: row.task_title as string,
    category: row.category as FocusSession['category'],
    mode: row.mode as FocusSession['mode'],
    plannedMinutes: row.planned_minutes as number,
    estimatedMinutes: (row.estimated_minutes as number | null) ?? undefined,
    actualMinutes: Number(row.actual_minutes),
    confirmedForCalibration: row.confirmed_for_calibration as boolean,
    outcome: row.outcome as FocusSession['outcome'],
    thoughtsParked: row.thoughts_parked as number,
    startedAt: row.started_at as string,
    endedAt: row.ended_at as string,
  }));

  const thoughts: Thought[] = (thoughtRes.data ?? []).map((row) => ({
    id: row.id as string,
    text: row.text as string,
    category: row.category as Thought['category'],
    status: row.status as Thought['status'],
    linkedTaskId: (row.linked_task_id as string | null) ?? undefined,
    createdAt: row.created_at as string,
  }));

  const breadcrumbs: Breadcrumb[] = (crumbRes.data ?? []).map((row) => ({
    id: row.id as string,
    taskId: row.task_id as string,
    taskTitle: row.task_title as string,
    stepIndex: row.step_index as number,
    whereStopped: row.where_stopped as string,
    nextMicroStep: row.next_micro_step as string,
    contextNote: (row.context_note as string | null) ?? undefined,
    pausedAt: row.paused_at as string,
    active: row.active as boolean,
  }));

  return {
    tasks,
    activityDays,
    routines,
    routineLogs,
    focusSessions,
    thoughts,
    breadcrumbs,
  };
}

async function invokeCalendarFn<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) {
    return { ok: false, error: 'Supabase not configured' } as T;
  }
  const { data, error } = await supabase.functions.invoke<T>('google-calendar-sync', {
    body,
  });
  if (error) {
    return { ok: false, error: error.message } as T;
  }
  return (data ?? { ok: false, error: 'Empty response from calendar sync' }) as T;
}

export async function invokeCalendarStatus(): Promise<CalendarStatusResult> {
  return invokeCalendarFn<CalendarStatusResult>({ action: 'status' });
}

export async function invokeCalendarConnect(params: {
  providerToken: string;
  providerRefreshToken?: string;
}): Promise<CalendarStatusResult> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return invokeCalendarFn<CalendarStatusResult>({
    action: 'connect',
    providerToken: params.providerToken,
    providerRefreshToken: params.providerRefreshToken,
    scopes: GOOGLE_CALENDAR_SCOPES,
    timeZone,
  });
}

export async function invokeCalendarDisconnect(): Promise<CalendarStatusResult> {
  return invokeCalendarFn<CalendarStatusResult>({ action: 'disconnect' });
}

export async function invokeCalendarUpsertTask(
  task: Task,
  providerToken?: string,
): Promise<CalendarTaskSyncResult> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return invokeCalendarFn<CalendarTaskSyncResult>({
    action: 'upsert_task',
    providerToken,
    timeZone,
    task: {
      id: task.id,
      title: task.title,
      notes: task.notes,
      dueDate: task.dueDate,
      estimatedMinutes: task.estimatedMinutes,
      status: task.status,
      doWhen: task.doWhen,
      googleEventId: task.googleEventId,
      googleCalendarId: task.googleCalendarId,
    },
  });
}

export async function invokeCalendarDeleteTask(
  task: Pick<Task, 'id' | 'googleEventId' | 'googleCalendarId'>,
  providerToken?: string,
): Promise<{ ok: boolean; error?: string }> {
  return invokeCalendarFn<{ ok: boolean; error?: string }>({
    action: 'delete_task',
    providerToken,
    taskId: task.id,
    googleEventId: task.googleEventId,
    googleCalendarId: task.googleCalendarId,
  });
}

export async function invokeCalendarListEvents(
  timeMin: string,
  timeMax: string,
  providerToken?: string,
): Promise<CalendarEventsResult> {
  return invokeCalendarFn<CalendarEventsResult>({
    action: 'list_events',
    providerToken,
    timeMin,
    timeMax,
  });
}
