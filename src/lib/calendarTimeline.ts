import { toLocalDateKey } from './dates';
import type {
  ActivityDay,
  ExternalCalendarEvent,
  FocusSession,
  Routine,
  RoutineLog,
  Task,
  Thought,
} from '../types';

export type TimelineFilter = 'all' | 'pebble' | 'google';

export interface MonthCell {
  dateKey: string;
  dayNumber: number;
  inMonth: boolean;
}

export interface DayPresence {
  score: number;
  level: 0 | 1 | 2 | 3;
  usedEssentials: boolean;
  hasScheduledItem: boolean;
}

export interface DayTimelineItem {
  id: string;
  source: 'pebble' | 'google';
  tone: 'accent' | 'warm' | 'calendar';
  timeLabel: string;
  sortMinutes: number;
  title: string;
  subtitle?: string;
  taskId?: string;
}

export const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function formatMonthTitle(year: number, monthIndex: number): string {
  return new Date(year, monthIndex, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
}

export function formatShortDateHeading(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
  });
}

function formatClockTime(iso: string): { label: string; sortMinutes: number } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return { label: 'Today', sortMinutes: 12 * 60 };
  }
  const sortMinutes = date.getHours() * 60 + date.getMinutes();
  const label = date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return { label, sortMinutes };
}

/**
 * Builds a Monday-first calendar grid for a given year & 0-indexed month.
 */
export function buildMonthGrid(year: number, monthIndex: number): MonthCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstOfMonth.getDay() + 6) % 7;

  const cells: MonthCell[] = [];
  for (let i = startOffset - 1; i >= 0; i -= 1) {
    const prevDate = new Date(year, monthIndex, -i);
    cells.push({
      dateKey: toLocalDateKey(prevDate),
      dayNumber: prevDate.getDate(),
      inMonth: false,
    });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const d = new Date(year, monthIndex, day);
    cells.push({
      dateKey: toLocalDateKey(d),
      dayNumber: day,
      inMonth: true,
    });
  }

  const trailing = (7 - (cells.length % 7)) % 7;
  for (let i = 1; i <= trailing; i += 1) {
    const nextDate = new Date(year, monthIndex + 1, i);
    cells.push({
      dateKey: toLocalDateKey(nextDate),
      dayNumber: nextDate.getDate(),
      inMonth: false,
    });
  }

  return cells;
}

export function computeDayPresenceMap(params: {
  activityDays: ActivityDay[];
  routineLogs: RoutineLog[];
  focusSessions: FocusSession[];
  tasks: Task[];
  thoughts: Thought[];
  googleEvents?: ExternalCalendarEvent[];
}): Map<string, DayPresence> {
  const map = new Map<string, DayPresence>();

  const ensure = (dateKey: string): DayPresence => {
    const existing = map.get(dateKey);
    if (existing) return existing;
    const created: DayPresence = {
      score: 0,
      level: 0,
      usedEssentials: false,
      hasScheduledItem: false,
    };
    map.set(dateKey, created);
    return created;
  };

  for (const day of params.activityDays) {
    const entry = ensure(day.date);
    entry.score +=
      day.tasksStarted +
      day.stepsCompleted +
      day.sessionsResumed +
      day.thoughtsCaptured +
      day.routinesTouched;
  }

  for (const log of params.routineLogs) {
    const entry = ensure(log.date);
    if (log.mode === 'essential' && log.completedStepIds.length > 0) {
      entry.usedEssentials = true;
    }
    if (entry.score === 0 && log.completedStepIds.length > 0) {
      entry.score += log.completedStepIds.length;
    }
  }

  for (const sess of params.focusSessions) {
    const dateKey = toLocalDateKey(new Date(sess.startedAt));
    const entry = ensure(dateKey);
    if (entry.score === 0) entry.score += 1;
  }

  for (const task of params.tasks) {
    if (task.dueDate && task.status !== 'parked') {
      const entry = ensure(task.dueDate);
      entry.hasScheduledItem = true;
    }
    if (task.completedAt) {
      const completedKey = toLocalDateKey(new Date(task.completedAt));
      const entry = ensure(completedKey);
      if (entry.score === 0) entry.score += 1;
    }
  }

  for (const thought of params.thoughts) {
    const key = toLocalDateKey(new Date(thought.createdAt));
    const entry = ensure(key);
    if (entry.score === 0) entry.score += 1;
  }

  for (const ev of params.googleEvents ?? []) {
    const evDateKey = ev.allDay
      ? ev.start.slice(0, 10)
      : toLocalDateKey(new Date(ev.start));
    if (evDateKey && evDateKey.length === 10) {
      const entry = ensure(evDateKey);
      entry.hasScheduledItem = true;
    }
  }

  for (const entry of map.values()) {
    entry.level = entry.score >= 6 ? 3 : entry.score >= 3 ? 2 : entry.score > 0 ? 1 : 0;
  }

  return map;
}

export function buildDayTimeline(
  dateKey: string,
  params: {
    routines: Routine[];
    routineLogs: RoutineLog[];
    focusSessions: FocusSession[];
    tasks: Task[];
    thoughts: Thought[];
    googleEvents?: ExternalCalendarEvent[];
  },
): DayTimelineItem[] {
  const items: DayTimelineItem[] = [];
  const routineById = new Map(params.routines.map((r) => [r.id, r]));

  // 1. Routines touched on this date
  for (const log of params.routineLogs) {
    if (log.date !== dateKey) continue;
    const routine = routineById.get(log.routineId);
    const title = routine?.title ?? 'Anchor routine';
    if (log.skipped) {
      items.push({
        id: `rlog_${log.id}`,
        source: 'pebble',
        tone: 'warm',
        timeLabel: routine?.anchor === 'morning' ? 'Morning' : routine?.anchor === 'evening' ? 'Evening' : 'Midday',
        sortMinutes: routine?.anchor === 'morning' ? 8 * 60 : routine?.anchor === 'evening' ? 21 * 60 : 13 * 60,
        title: `${title} — rested gently`,
        subtitle: 'Skipped with zero penalty',
      });
      continue;
    }
    if (log.completedStepIds.length === 0) continue;
    const { label, sortMinutes } = formatClockTime(log.updatedAt);
    const total = routine
      ? log.mode === 'essential'
        ? routine.steps.filter((s) => s.isEssential).length
        : routine.steps.length
      : log.completedStepIds.length;
    items.push({
      id: `rlog_${log.id}`,
      source: 'pebble',
      tone: 'accent',
      timeLabel: label,
      sortMinutes,
      title: `${title}${log.mode === 'essential' ? ' (Essentials)' : ''}`,
      subtitle: `${log.completedStepIds.length}/${Math.max(total, log.completedStepIds.length)} steps checked off`,
    });
  }

  // 2. Focus sessions started on this date
  for (const sess of params.focusSessions) {
    if (toLocalDateKey(new Date(sess.startedAt)) !== dateKey) continue;
    const { label, sortMinutes } = formatClockTime(sess.startedAt);
    const mins = Math.max(1, Math.round(sess.actualMinutes));
    items.push({
      id: `focus_${sess.id}`,
      source: 'pebble',
      tone: 'accent',
      timeLabel: label,
      sortMinutes,
      title: `${mins}m Focus — ${sess.taskTitle}`,
      subtitle: sess.outcome === 'paused' ? 'Paused & saved spot' : 'Completed session',
    });
  }

  // 3. Tasks completed on this date
  for (const task of params.tasks) {
    if (task.status === 'done' && task.completedAt) {
      if (toLocalDateKey(new Date(task.completedAt)) === dateKey) {
        const { label, sortMinutes } = formatClockTime(task.completedAt);
        items.push({
          id: `done_${task.id}`,
          source: 'pebble',
          tone: 'accent',
          timeLabel: label,
          sortMinutes,
          title: `Finished — ${task.title}`,
          subtitle: task.steps.length > 0 ? `${task.steps.length} steps completed` : undefined,
          taskId: task.id,
        });
      }
    }

    // 4. Tasks with target dueDate on this date (calendar-syncable items)
    if (task.dueDate === dateKey && task.status !== 'parked') {
      items.push({
        id: `cal_${task.id}`,
        source: 'google',
        tone: 'calendar',
        timeLabel: 'Target date',
        sortMinutes: 15 * 60,
        title: task.title,
        subtitle:
          task.status === 'done'
            ? `Completed · ~${task.estimatedMinutes}m (Pebble Calendar)`
            : task.googleEventId
              ? `~${task.estimatedMinutes}m · Synced to Pebble Calendar`
              : `~${task.estimatedMinutes}m · Scheduled in Pebble`,
        taskId: task.id,
      });
    }
  }

  // 4b. Live primary Google Calendar events when connected
  for (const ev of params.googleEvents ?? []) {
    const evDateKey = ev.allDay ? ev.start.slice(0, 10) : toLocalDateKey(new Date(ev.start));
    if (evDateKey !== dateKey) continue;
    const timing = ev.allDay
      ? { label: 'All day', sortMinutes: 7 * 60 }
      : formatClockTime(ev.start);
    items.push({
      id: `gcal_${ev.id}`,
      source: 'google',
      tone: 'calendar',
      timeLabel: timing.label,
      sortMinutes: timing.sortMinutes,
      title: ev.title,
      subtitle: ev.location ? `Google Calendar · ${ev.location}` : 'Google Calendar',
    });
  }

  // 5. Thoughts parked safely on this date (grouped cleanly so timeline stays calm)
  const dayThoughts = params.thoughts.filter(
    (t) => toLocalDateKey(new Date(t.createdAt)) === dateKey,
  );
  if (dayThoughts.length > 0) {
    const latest = dayThoughts[0];
    const { label, sortMinutes } = formatClockTime(latest.createdAt);
    items.push({
      id: `thoughts_${dateKey}`,
      source: 'pebble',
      tone: 'warm',
      timeLabel: label,
      sortMinutes,
      title:
        dayThoughts.length === 1
          ? `1 thought parked safely`
          : `${dayThoughts.length} thoughts parked safely`,
      subtitle: dayThoughts.length === 1 ? latest.text : `Latest: ${latest.text}`,
    });
  }

  return items.sort((a, b) => a.sortMinutes - b.sortMinutes);
}
