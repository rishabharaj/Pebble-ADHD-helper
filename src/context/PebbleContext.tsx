import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type ActivityDay,
  type AppView,
  type Breadcrumb,
  type EnergyLevel,
  type FocusSession,
  type Routine,
  type RoutineLog,
  type Task,
  type TaskCategory,
  type TaskEffort,
  type TaskStatus,
  type TaskStep,
  type Thought,
  type ThoughtCategory,
  type TodaySlot,
  type UserSettings,
} from '../types';
import {
  deleteRecord,
  exportAllData,
  importAllData,
  loadAllData,
  putRecord,
  saveSettings,
  wipeAllData,
} from '../lib/db';
import { daysBetween, toLocalDateKey } from '../lib/dates';
import { breakDownTaskLocal, estimateTaskMinutesLocal, inferCategory, splitBrainDump } from '../lib/localAssistant';
import { buildScenarioSampleData, createDefaultRoutines } from '../lib/sampleData';
import { uid } from '../lib/utils';

export interface ActiveFocusLaunch {
  taskId?: string;
  taskTitle: string;
  category: TaskCategory;
  mode: 'starter' | 'focus' | 'custom';
  plannedMinutes: number;
  estimatedMinutes?: number;
  stepIndex: number;
  fromBreadcrumbId?: string;
}

export interface ToastNotice {
  id: string;
  message: string;
  action?: {
    label: string;
    onAction: () => void;
  };
}

interface AddTaskInput {
  title: string;
  notes?: string;
  category?: TaskCategory;
  effort?: TaskEffort;
  estimatedMinutes?: number;
  todaySlot?: TodaySlot;
  doWhen?: string;
  dueDate?: string;
  steps?: TaskStep[];
}

interface PebbleContextValue {
  loaded: boolean;
  loadError: string | null;
  view: AppView;
  setView: (v: AppView) => void;
  quickCaptureOpen: boolean;
  setQuickCaptureOpen: (open: boolean) => void;
  focusLaunch: ActiveFocusLaunch | null;
  clearFocusLaunch: () => void;
  timerResetKey: number;
  startFocusForTask: (
    task: Task,
    opts?: { minutes?: number; mode?: 'starter' | 'focus'; stepIndex?: number; fromBreadcrumbId?: string },
  ) => void;
  startQuickTimer: (title: string, minutes: number, mode?: 'starter' | 'focus' | 'custom') => void;

  thoughts: Thought[];
  tasks: Task[];
  breadcrumbs: Breadcrumb[];
  focusSessions: FocusSession[];
  routines: Routine[];
  routineLogs: RoutineLog[];
  activityDays: ActivityDay[];
  settings: UserSettings;
  daysSinceLastActive: number;
  dismissWelcomeBack: () => void;
  toasts: ToastNotice[];
  dismissToast: (id: string) => void;
  notify: (message: string, action?: ToastNotice['action']) => void;

  // Thoughts
  captureThoughts: (rawText: string) => Promise<number>;
  quickStartFromThought: (rawText: string) => Promise<Task | null>;
  updateThought: (id: string, patch: Partial<Thought>) => Promise<void>;
  applyThoughtCategories: (updates: Array<{ id: string; category: ThoughtCategory }>) => Promise<void>;
  archiveStaleThoughts: (olderThanDays?: number) => Promise<number>;
  deleteThought: (id: string) => Promise<void>;
  promoteThoughtToTask: (
    thought: Thought,
    opts?: { title?: string; todaySlot?: TodaySlot; estimatedMinutes?: number },
  ) => Promise<Task>;

  // Tasks
  addTask: (input: AddTaskInput) => Promise<Task>;
  updateTask: (id: string, patch: Partial<Task>) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  setTaskTodaySlot: (id: string, slot: TodaySlot) => Promise<void>;
  applyDailyPlanSelection: (anchorId: string | undefined, lightIds: string[]) => Promise<void>;
  freshStartToday: () => Promise<{ tuckedTasks: number; tuckedSpots: number }>;
  toggleTaskStep: (taskId: string, stepId: string) => Promise<void>;
  replaceTaskSteps: (taskId: string, steps: TaskStep[]) => Promise<void>;
  markTaskDone: (id: string) => Promise<void>;
  reopenTask: (id: string) => Promise<void>;

  // Breadcrumbs (Task Recovery)
  saveBreadcrumb: (input: Omit<Breadcrumb, 'id' | 'pausedAt' | 'active'>) => Promise<Breadcrumb>;
  updateBreadcrumb: (id: string, patch: Partial<Pick<Breadcrumb, 'whereStopped' | 'nextMicroStep' | 'contextNote'>>) => Promise<void>;
  dismissBreadcrumb: (id: string) => Promise<void>;
  resumeBreadcrumb: (crumb: Breadcrumb) => Promise<void>;

  // Focus sessions
  logFocusSession: (input: Omit<FocusSession, 'id'>) => Promise<FocusSession>;

  // Routines
  addRoutine: (input: Omit<Routine, 'id' | 'createdAt'>) => Promise<Routine>;
  updateRoutine: (id: string, patch: Partial<Routine>) => Promise<void>;
  deleteRoutine: (id: string) => Promise<void>;
  toggleRoutineStep: (routineId: string, stepId: string, mode: 'full' | 'essential') => Promise<void>;
  setRoutineMode: (routineId: string, mode: 'full' | 'essential') => Promise<void>;
  setAllRoutinesMode: (mode: 'full' | 'essential') => Promise<void>;
  skipRoutineToday: (routineId: string, skipped: boolean) => Promise<void>;
  restartRoutineToday: (routineId: string) => Promise<void>;

  // Settings & Data
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  setEnergyLevel: (energy: EnergyLevel) => Promise<void>;
  mergeCloudSnapshot: (cloud: {
    tasks?: Task[];
    routines?: Routine[];
    routineLogs?: RoutineLog[];
    focusSessions?: FocusSession[];
    thoughts?: Thought[];
    breadcrumbs?: Breadcrumb[];
    activityDays?: ActivityDay[];
  }) => Promise<void>;
  loadSampleScenarios: () => Promise<void>;
  exportJsonString: () => Promise<string>;
  importJsonString: (raw: string) => Promise<void>;
  deleteAllUserData: () => Promise<void>;
}

const PebbleContext = createContext<PebbleContextValue | null>(null);

export const PebbleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<AppView>(() => {
    if (typeof window === 'undefined') return 'today';
    const v = new URLSearchParams(window.location.search).get('view');
    const valid: AppView[] = ['today', 'capture', 'tasks', 'focus', 'routines', 'settings'];
    return v && valid.includes(v as AppView) ? (v as AppView) : 'today';
  });
  const [quickCaptureOpen, setQuickCaptureOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('capture') === '1';
  });
  const [focusLaunch, setFocusLaunch] = useState<ActiveFocusLaunch | null>(null);
  const [timerResetKey, setTimerResetKey] = useState(0);

  // Strip one-shot PWA launch shortcut params so refreshing doesn't re-open the modal.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('capture') || params.has('view')) {
      params.delete('capture');
      params.delete('view');
      const next = params.toString();
      const cleanUrl = `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`;
      try {
        window.history.replaceState(null, '', cleanUrl);
      } catch {
        // Ignore in restricted history contexts.
      }
    }
  }, []);

  const [thoughts, setThoughts] = useState<Thought[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [routineLogs, setRoutineLogs] = useState<RoutineLog[]>([]);
  const [activityDays, setActivityDays] = useState<ActivityDay[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [daysSinceLastActive, setDaysSinceLastActive] = useState(0);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  // Mirror latest slices into refs so async mutations & loops never read stale closures
  // or depend on React updater side-effects before writing to IndexedDB.
  const thoughtsRef = useRef<Thought[]>([]);
  const tasksRef = useRef<Task[]>([]);
  const breadcrumbsRef = useRef<Breadcrumb[]>([]);
  const routinesRef = useRef<Routine[]>([]);
  const routineLogsRef = useRef<RoutineLog[]>([]);
  const activityDaysRef = useRef<ActivityDay[]>([]);
  const settingsRef = useRef<UserSettings>(DEFAULT_SETTINGS);
  const toastTimersRef = useRef<Map<string, number>>(new Map());

  const syncThoughts = useCallback((next: Thought[]) => {
    thoughtsRef.current = next;
    setThoughts(next);
  }, []);
  const syncTasks = useCallback((next: Task[]) => {
    tasksRef.current = next;
    setTasks(next);
  }, []);
  const syncBreadcrumbs = useCallback((next: Breadcrumb[]) => {
    breadcrumbsRef.current = next;
    setBreadcrumbs(next);
  }, []);
  const syncRoutines = useCallback((next: Routine[]) => {
    routinesRef.current = next;
    setRoutines(next);
  }, []);
  const syncRoutineLogs = useCallback((next: RoutineLog[]) => {
    routineLogsRef.current = next;
    setRoutineLogs(next);
  }, []);
  const syncActivityDays = useCallback((next: ActivityDay[]) => {
    activityDaysRef.current = next;
    setActivityDays(next);
  }, []);
  const syncSettings = useCallback((next: UserSettings) => {
    settingsRef.current = next;
    setSettings(next);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
  }, []);

  const clearAllToasts = useCallback(() => {
    toastTimersRef.current.forEach((id) => window.clearTimeout(id));
    toastTimersRef.current.clear();
    setToasts([]);
  }, []);

  const notify = useCallback(
    (message: string, action?: ToastNotice['action']) => {
      const id = uid('toast');
      setToasts((prev) => [...prev.slice(-1), { id, message, action }]);
      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, action ? 6000 : 3600);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await loadAllData();
        if (cancelled) return;
        const todayKey = toLocalDateKey();
        const prevActive = data.settings.lastActiveDate;
        const gap = prevActive ? Math.max(0, daysBetween(prevActive, todayKey)) : 0;

        let initialRoutines = data.routines;
        if (initialRoutines.length === 0) {
          initialRoutines = createDefaultRoutines();
          await Promise.all(initialRoutines.map((r) => putRecord('routines', r)));
        }

        const nextSettings: UserSettings = {
          ...data.settings,
          lastActiveDate: prevActive ?? todayKey,
        };
        if (!prevActive) {
          await saveSettings(nextSettings);
        }

        syncThoughts(data.thoughts);
        syncTasks(data.tasks);
        syncBreadcrumbs(data.breadcrumbs);
        setFocusSessions(data.focusSessions);
        syncRoutines(initialRoutines);
        syncRoutineLogs(data.routineLogs);
        syncActivityDays(data.activityDays);
        syncSettings(nextSettings);
        setDaysSinceLastActive(gap);
        setLoaded(true);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to open local storage.');
          setLoaded(true);
        }
      }
    })();

    const timers = toastTimersRef.current;
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, [syncActivityDays, syncBreadcrumbs, syncRoutineLogs, syncRoutines, syncSettings, syncTasks, syncThoughts]);

  useEffect(() => {
    const root = document.documentElement;
    const applyTheme = () => {
      const prefersDark =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const effective =
        settings.theme === 'system' ? (prefersDark ? 'dark' : 'light') : settings.theme;
      root.setAttribute('data-theme', effective);
    };
    applyTheme();
    root.setAttribute('data-reduced-motion', String(settings.reducedMotion));
    root.setAttribute('data-reading-font', String(settings.readingFont));
    root.setAttribute('data-high-contrast', String(settings.highContrast));
    root.setAttribute('data-density', settings.density);
    try {
      if (settings.theme === 'system') {
        window.localStorage.removeItem('pebble-theme-hint');
      } else {
        window.localStorage.setItem('pebble-theme-hint', settings.theme);
      }
    } catch {
      // Ignore storage restrictions in private browsing.
    }

    if (settings.theme === 'system' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', applyTheme);
      return () => mq.removeEventListener('change', applyTheme);
    }
    return undefined;
  }, [settings.theme, settings.reducedMotion, settings.readingFont, settings.highContrast, settings.density]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && quickCaptureOpen) {
        setQuickCaptureOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;
      if ((e.key === 'q' || e.key === 'Q') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setQuickCaptureOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickCaptureOpen]);

  const bumpActivity = useCallback(
    async (field: keyof Omit<ActivityDay, 'date'>, delta = 1) => {
      const todayKey = toLocalDateKey();
      const prev = activityDaysRef.current;
      const existing = prev.find((d) => d.date === todayKey) ?? {
        date: todayKey,
        tasksStarted: 0,
        stepsCompleted: 0,
        sessionsResumed: 0,
        thoughtsCaptured: 0,
        routinesTouched: 0,
      };
      const updated: ActivityDay = { ...existing, [field]: existing[field] + delta };
      const next = [...prev.filter((d) => d.date !== todayKey), updated].sort((a, b) =>
        a.date.localeCompare(b.date),
      );
      syncActivityDays(next);
      await putRecord('activity_days', updated);

      if (settingsRef.current.lastActiveDate !== todayKey) {
        const nextSettings = { ...settingsRef.current, lastActiveDate: todayKey };
        syncSettings(nextSettings);
        await saveSettings(nextSettings);
      }
    },
    [syncActivityDays, syncSettings],
  );

  const dismissWelcomeBack = useCallback(() => {
    setDaysSinceLastActive(0);
    const todayKey = toLocalDateKey();
    if (settingsRef.current.lastActiveDate !== todayKey) {
      const nextSettings = { ...settingsRef.current, lastActiveDate: todayKey };
      syncSettings(nextSettings);
      void saveSettings(nextSettings);
    }
  }, [syncSettings]);

  const captureThoughts = useCallback(
    async (rawText: string): Promise<number> => {
      const items = splitBrainDump(rawText);
      if (items.length === 0) return 0;
      const baseMs = Date.now();
      const created: Thought[] = items.map((text, idx) => ({
        id: uid('thought'),
        text,
        category: 'unsorted',
        status: 'inbox',
        createdAt: new Date(baseMs + (items.length - idx)).toISOString(),
      }));
      syncThoughts([...created, ...thoughtsRef.current]);
      await Promise.all(created.map((t) => putRecord('thoughts', t)));
      await bumpActivity('thoughtsCaptured', created.length);
      notify(created.length === 1 ? 'Captured safely.' : `Captured ${created.length} thoughts safely.`);
      return created.length;
    },
    [bumpActivity, notify, syncThoughts],
  );

  const updateThought = useCallback(
    async (id: string, patch: Partial<Thought>) => {
      const existing = thoughtsRef.current.find((t) => t.id === id);
      if (!existing) return;
      const updated: Thought = { ...existing, ...patch };
      syncThoughts(thoughtsRef.current.map((t) => (t.id === id ? updated : t)));
      await putRecord('thoughts', updated);
    },
    [syncThoughts],
  );

  const applyThoughtCategories = useCallback(
    async (updates: Array<{ id: string; category: ThoughtCategory }>) => {
      const map = new Map(updates.map((u) => [u.id, u.category]));
      const changed: Thought[] = [];
      const next = thoughtsRef.current.map((t) => {
        const cat = map.get(t.id);
        if (!cat) return t;
        const updated = { ...t, category: cat };
        changed.push(updated);
        return updated;
      });
      if (changed.length === 0) return;
      syncThoughts(next);
      await Promise.all(changed.map((t) => putRecord('thoughts', t)));
    },
    [syncThoughts],
  );

  const archiveStaleThoughts = useCallback(
    async (olderThanDays = 14): Promise<number> => {
      const todayKey = toLocalDateKey();
      const changed: Thought[] = [];
      const next = thoughtsRef.current.map((t) => {
        if (t.status !== 'inbox') return t;
        const ageDays = daysBetween(toLocalDateKey(new Date(t.createdAt)), todayKey);
        if (olderThanDays > 0 && ageDays < olderThanDays) return t;
        const archived: Thought = { ...t, status: 'archived' };
        changed.push(archived);
        return archived;
      });
      if (changed.length === 0) return 0;
      syncThoughts(next);
      await Promise.all(changed.map((t) => putRecord('thoughts', t)));
      notify(`Tucked ${changed.length} thought${changed.length === 1 ? '' : 's'} into Archived — nothing deleted.`);
      return changed.length;
    },
    [notify, syncThoughts],
  );

  const deleteThought = useCallback(
    async (id: string) => {
      const existing = thoughtsRef.current.find((t) => t.id === id);
      const index = thoughtsRef.current.findIndex((t) => t.id === id);
      syncThoughts(thoughtsRef.current.filter((t) => t.id !== id));
      await deleteRecord('thoughts', id);
      if (existing) {
        notify('Thought removed.', {
          label: 'Undo',
          onAction: () => {
            if (thoughtsRef.current.some((t) => t.id === existing.id)) return;
            const restored = [...thoughtsRef.current];
            restored.splice(Math.min(Math.max(0, index), restored.length), 0, existing);
            syncThoughts(restored);
            void putRecord('thoughts', existing);
          },
        });
      }
    },
    [notify, syncThoughts],
  );

  const addTask = useCallback(
    async (input: AddTaskInput): Promise<Task> => {
      const now = new Date().toISOString();
      const desiredSlot: TodaySlot = input.todaySlot ?? 'none';
      const toWrite: Task[] = [];

      let currentTasks = tasksRef.current;
      if (desiredSlot === 'anchor') {
        currentTasks = currentTasks.map((t) => {
          if (t.todaySlot === 'anchor' && t.status === 'active') {
            const demoted: Task = { ...t, todaySlot: 'light', updatedAt: now };
            toWrite.push(demoted);
            return demoted;
          }
          return t;
        });
      }

      const task: Task = {
        id: uid('task'),
        title: input.title.trim(),
        notes: input.notes?.trim() || undefined,
        category: input.category ?? inferCategory(input.title),
        status: 'active',
        effort: input.effort ?? (input.estimatedMinutes && input.estimatedMinutes <= 10 ? 'light' : 'medium'),
        todaySlot: desiredSlot,
        estimatedMinutes: Math.max(1, Math.round(input.estimatedMinutes ?? 20)),
        doWhen: input.doWhen?.trim() || undefined,
        dueDate: input.dueDate || undefined,
        steps: input.steps ?? [],
        createdAt: now,
        updatedAt: now,
      };
      toWrite.push(task);
      syncTasks([task, ...currentTasks]);
      await Promise.all(toWrite.map((t) => putRecord('tasks', t)));
      return task;
    },
    [syncTasks],
  );

  const promoteThoughtToTask = useCallback(
    async (
      thought: Thought,
      opts?: { title?: string; todaySlot?: TodaySlot; estimatedMinutes?: number },
    ): Promise<Task> => {
      const task = await addTask({
        title: opts?.title?.trim() || thought.text,
        todaySlot: opts?.todaySlot ?? 'none',
        estimatedMinutes: opts?.estimatedMinutes ?? 15,
      });
      const existing = thoughtsRef.current.find((t) => t.id === thought.id) ?? thought;
      const updatedThought: Thought = {
        ...existing,
        status: 'promoted',
        category: (existing.category === 'unsorted' ? 'action' : existing.category) as ThoughtCategory,
        linkedTaskId: task.id,
      };
      syncThoughts(thoughtsRef.current.map((t) => (t.id === thought.id ? updatedThought : t)));
      await putRecord('thoughts', updatedThought);
      notify('Moved into Tasks.');
      return task;
    },
    [addTask, notify, syncThoughts],
  );

  const updateTask = useCallback(
    async (id: string, patch: Partial<Task>) => {
      const existing = tasksRef.current.find((t) => t.id === id);
      if (!existing) return;
      const updated: Task = { ...existing, ...patch, updatedAt: new Date().toISOString() };
      syncTasks(tasksRef.current.map((t) => (t.id === id ? updated : t)));
      await putRecord('tasks', updated);
    },
    [syncTasks],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      const existing = tasksRef.current.find((t) => t.id === id);
      const index = tasksRef.current.findIndex((t) => t.id === id);
      const matchingCrumbs = breadcrumbsRef.current.filter((b) => b.taskId === id);
      syncTasks(tasksRef.current.filter((t) => t.id !== id));
      syncBreadcrumbs(breadcrumbsRef.current.filter((b) => b.taskId !== id));
      await deleteRecord('tasks', id);
      await Promise.all(matchingCrumbs.map((b) => deleteRecord('breadcrumbs', b.id)));
      if (existing) {
        notify('Task deleted.', {
          label: 'Undo',
          onAction: () => {
            if (!tasksRef.current.some((t) => t.id === existing.id)) {
              const hasOtherAnchor =
                existing.todaySlot === 'anchor' &&
                tasksRef.current.some((t) => t.status === 'active' && t.todaySlot === 'anchor');
              const restoredTask: Task = hasOtherAnchor
                ? { ...existing, todaySlot: 'light' }
                : existing;
              const restored = [...tasksRef.current];
              restored.splice(Math.min(Math.max(0, index), restored.length), 0, restoredTask);
              syncTasks(restored);
              void putRecord('tasks', restoredTask);
            }
            if (matchingCrumbs.length > 0) {
              const missingCrumbs = matchingCrumbs.filter(
                (mc) => !breadcrumbsRef.current.some((b) => b.id === mc.id),
              );
              if (missingCrumbs.length > 0) {
                syncBreadcrumbs([...missingCrumbs, ...breadcrumbsRef.current]);
                void Promise.all(missingCrumbs.map((mc) => putRecord('breadcrumbs', mc)));
              }
            }
          },
        });
      }
    },
    [notify, syncBreadcrumbs, syncTasks],
  );

  const setTaskTodaySlot = useCallback(
    async (id: string, slot: TodaySlot) => {
      const now = new Date().toISOString();
      const target = tasksRef.current.find((t) => t.id === id);
      if (!target) return;

      const changed: Task[] = [];
      const next = tasksRef.current.map((t) => {
        if (t.id === id) {
          const updated: Task = {
            ...t,
            todaySlot: slot,
            status: slot === 'none' ? t.status : ('active' as TaskStatus),
            updatedAt: now,
          };
          changed.push(updated);
          return updated;
        }
        if (slot === 'anchor' && t.todaySlot === 'anchor' && t.status === 'active') {
          const demoted: Task = { ...t, todaySlot: 'light', updatedAt: now };
          changed.push(demoted);
          return demoted;
        }
        return t;
      });
      syncTasks(next);
      await Promise.all(changed.map((t) => putRecord('tasks', t)));
    },
    [syncTasks],
  );

  const applyDailyPlanSelection = useCallback(
    async (anchorId: string | undefined, lightIds: string[]) => {
      const now = new Date().toISOString();
      const lightSet = new Set(lightIds);
      const changed: Task[] = [];
      const next = tasksRef.current.map((t) => {
        if (t.status !== 'active') return t;
        const nextSlot: TodaySlot =
          t.id === anchorId ? 'anchor' : lightSet.has(t.id) ? 'light' : 'none';
        if (t.todaySlot === nextSlot) return t;
        const updated: Task = { ...t, todaySlot: nextSlot, updatedAt: now };
        changed.push(updated);
        return updated;
      });
      if (changed.length === 0) return;
      syncTasks(next);
      await Promise.all(changed.map((t) => putRecord('tasks', t)));
    },
    [syncTasks],
  );

  const freshStartToday = useCallback(async () => {
    const now = new Date().toISOString();
    const changedTasks: Task[] = [];
    const nextTasks = tasksRef.current.map((t) => {
      if (t.status === 'active' && t.todaySlot !== 'none') {
        const updated: Task = { ...t, todaySlot: 'none', updatedAt: now };
        changedTasks.push(updated);
        return updated;
      }
      return t;
    });
    const changedCrumbs: Breadcrumb[] = [];
    const nextCrumbs = breadcrumbsRef.current.map((b) => {
      if (!b.active) return b;
      const cleared: Breadcrumb = { ...b, active: false };
      changedCrumbs.push(cleared);
      return cleared;
    });

    if (changedTasks.length > 0) syncTasks(nextTasks);
    if (changedCrumbs.length > 0) syncBreadcrumbs(nextCrumbs);
    await Promise.all([
      ...changedTasks.map((t) => putRecord('tasks', t)),
      ...changedCrumbs.map((b) => putRecord('breadcrumbs', b)),
    ]);

    const todayKey = toLocalDateKey();
    setDaysSinceLastActive(0);
    if (settingsRef.current.lastActiveDate !== todayKey) {
      const nextSettings = { ...settingsRef.current, lastActiveDate: todayKey };
      syncSettings(nextSettings);
      await saveSettings(nextSettings);
    }
    notify('Fresh slate ready — old picks are tucked safely in Tasks.');
    return { tuckedTasks: changedTasks.length, tuckedSpots: changedCrumbs.length };
  }, [notify, syncBreadcrumbs, syncSettings, syncTasks]);

  const toggleTaskStep = useCallback(
    async (taskId: string, stepId: string) => {
      const existing = tasksRef.current.find((t) => t.id === taskId);
      if (!existing) return;
      let becameDone = false;
      const steps = existing.steps.map((s) => {
        if (s.id !== stepId) return s;
        becameDone = !s.done;
        return { ...s, done: !s.done };
      });
      const updated: Task = {
        ...existing,
        steps,
        startedAt: existing.startedAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      syncTasks(tasksRef.current.map((t) => (t.id === taskId ? updated : t)));
      await putRecord('tasks', updated);
      if (becameDone) await bumpActivity('stepsCompleted', 1);
    },
    [bumpActivity, syncTasks],
  );

  const replaceTaskSteps = useCallback(
    async (taskId: string, steps: TaskStep[]) => {
      await updateTask(taskId, { steps });
    },
    [updateTask],
  );

  const markTaskDone = useCallback(
    async (id: string) => {
      const now = new Date().toISOString();
      const target = tasksRef.current.find((t) => t.id === id);
      if (!target) return;
      const doneTask: Task = {
        ...target,
        status: 'done',
        todaySlot: 'none',
        startedAt: target.startedAt ?? now,
        completedAt: now,
        updatedAt: now,
      };
      syncTasks(tasksRef.current.map((t) => (t.id === id ? doneTask : t)));
      await putRecord('tasks', doneTask);

      const activeCrumbs = breadcrumbsRef.current.filter((b) => b.taskId === id && b.active);
      if (activeCrumbs.length > 0) {
        const cleared = activeCrumbs.map((b) => ({ ...b, active: false }));
        const clearedIds = new Set(cleared.map((c) => c.id));
        syncBreadcrumbs(
          breadcrumbsRef.current.map((b) => (clearedIds.has(b.id) ? { ...b, active: false } : b)),
        );
        await Promise.all(cleared.map((c) => putRecord('breadcrumbs', c)));
      }
      const doneDateKey = toLocalDateKey();
      await bumpActivity('stepsCompleted', 1);
      notify('Checked off. Nice one.', {
        label: 'Undo',
        onAction: () => {
          const current = tasksRef.current.find((t) => t.id === target.id);
          if (!current || current.status !== 'done') return;
          const hasOtherAnchor =
            target.todaySlot === 'anchor' &&
            tasksRef.current.some(
              (t) => t.status === 'active' && t.id !== target.id && t.todaySlot === 'anchor',
            );
          const restoredTask: Task = hasOtherAnchor
            ? { ...target, todaySlot: 'light' }
            : target;
          syncTasks(tasksRef.current.map((t) => (t.id === target.id ? restoredTask : t)));
          void putRecord('tasks', restoredTask);
          if (activeCrumbs.length > 0) {
            const restoreIds = new Set(activeCrumbs.map((c) => c.id));
            syncBreadcrumbs(
              breadcrumbsRef.current.map((b) => (restoreIds.has(b.id) ? { ...b, active: true } : b)),
            );
            void Promise.all(activeCrumbs.map((c) => putRecord('breadcrumbs', { ...c, active: true })));
          }
          const dayEntry = activityDaysRef.current.find((d) => d.date === doneDateKey);
          if (dayEntry && dayEntry.stepsCompleted > 0) {
            const decremented: ActivityDay = {
              ...dayEntry,
              stepsCompleted: Math.max(0, dayEntry.stepsCompleted - 1),
            };
            syncActivityDays(
              activityDaysRef.current.map((d) => (d.date === doneDateKey ? decremented : d)),
            );
            void putRecord('activity_days', decremented);
          }
        },
      });
    },
    [bumpActivity, notify, syncActivityDays, syncBreadcrumbs, syncTasks],
  );

  const reopenTask = useCallback(
    async (id: string) => {
      await updateTask(id, { status: 'active', completedAt: undefined });
    },
    [updateTask],
  );

  const saveBreadcrumb = useCallback(
    async (input: Omit<Breadcrumb, 'id' | 'pausedAt' | 'active'>): Promise<Breadcrumb> => {
      const now = new Date().toISOString();
      const older = breadcrumbsRef.current.filter((b) => b.taskId === input.taskId && b.active);
      const deactivated = older.map((b) => ({ ...b, active: false }));
      const crumb: Breadcrumb = {
        ...input,
        id: uid('crumb'),
        pausedAt: now,
        active: true,
      };
      syncBreadcrumbs([
        crumb,
        ...breadcrumbsRef.current.map((b) =>
          b.taskId === input.taskId && b.active ? { ...b, active: false } : b,
        ),
      ]);
      await Promise.all([
        putRecord('breadcrumbs', crumb),
        ...deactivated.map((b) => putRecord('breadcrumbs', b)),
      ]);
      notify('Spot saved cleanly — resume anytime.');
      return crumb;
    },
    [notify, syncBreadcrumbs],
  );

  const updateBreadcrumb = useCallback(
    async (
      id: string,
      patch: Partial<Pick<Breadcrumb, 'whereStopped' | 'nextMicroStep' | 'contextNote'>>,
    ) => {
      const existing = breadcrumbsRef.current.find((b) => b.id === id);
      if (!existing) return;
      const updated: Breadcrumb = { ...existing, ...patch };
      syncBreadcrumbs(breadcrumbsRef.current.map((b) => (b.id === id ? updated : b)));
      await putRecord('breadcrumbs', updated);
      notify('Note saved to this spot.');
    },
    [notify, syncBreadcrumbs],
  );

  const dismissBreadcrumb = useCallback(
    async (id: string) => {
      const existing = breadcrumbsRef.current.find((b) => b.id === id);
      if (!existing) return;
      const updated: Breadcrumb = { ...existing, active: false };
      syncBreadcrumbs(breadcrumbsRef.current.map((b) => (b.id === id ? updated : b)));
      await putRecord('breadcrumbs', updated);
    },
    [syncBreadcrumbs],
  );

  const clearFocusLaunch = useCallback(() => setFocusLaunch(null), []);

  const startFocusForTask = useCallback(
    (
      task: Task,
      opts?: { minutes?: number; mode?: 'starter' | 'focus'; stepIndex?: number; fromBreadcrumbId?: string },
    ) => {
      const firstUnchecked = task.steps.findIndex((s) => !s.done);
      const maxIndex = Math.max(0, task.steps.length - 1);
      const rawStartIndex =
        opts?.stepIndex !== undefined
          ? opts.stepIndex
          : firstUnchecked >= 0
            ? firstUnchecked
            : 0;
      const startIndex = Math.min(Math.max(0, rawStartIndex), maxIndex);
      const mode = opts?.mode ?? 'focus';
      const plannedMinutes =
        opts?.minutes ?? (mode === 'starter' ? 2 : Math.min(25, Math.max(5, task.estimatedMinutes)));

      if (!task.startedAt) {
        void updateTask(task.id, { startedAt: new Date().toISOString() });
        void bumpActivity('tasksStarted', 1);
      }
      setFocusLaunch({
        taskId: task.id,
        taskTitle: task.title,
        category: task.category,
        mode,
        plannedMinutes,
        estimatedMinutes: task.estimatedMinutes,
        stepIndex: startIndex,
        fromBreadcrumbId: opts?.fromBreadcrumbId,
      });
      setView('focus');
    },
    [bumpActivity, updateTask],
  );

  const quickStartFromThought = useCallback(
    async (rawText: string): Promise<Task | null> => {
      const cleaned = rawText.trim();
      if (!cleaned) return null;
      const steps = breakDownTaskLocal(cleaned, 3);
      const estimatedMinutes = estimateTaskMinutesLocal(cleaned).minutes;
      const task = await addTask({
        title: cleaned,
        todaySlot: 'light',
        estimatedMinutes,
        steps,
      });
      startFocusForTask(task, { minutes: 2, mode: 'starter', stepIndex: 0 });
      return task;
    },
    [addTask, startFocusForTask],
  );

  const startQuickTimer = useCallback(
    (title: string, minutes: number, mode: 'starter' | 'focus' | 'custom' = 'custom') => {
      setFocusLaunch({
        taskTitle: title.trim() || 'Quiet focus session',
        category: inferCategory(title),
        mode,
        plannedMinutes: Math.max(1, Math.round(minutes)),
        stepIndex: 0,
      });
      setView('focus');
    },
    [],
  );

  const resumeBreadcrumb = useCallback(
    async (crumb: Breadcrumb) => {
      await bumpActivity('sessionsResumed', 1);
      const task = tasksRef.current.find((t) => t.id === crumb.taskId);
      if (task) {
        startFocusForTask(task, {
          stepIndex: crumb.stepIndex,
          mode: 'focus',
          fromBreadcrumbId: crumb.id,
        });
      } else {
        setFocusLaunch({
          taskTitle: crumb.taskTitle,
          category: inferCategory(crumb.taskTitle),
          mode: 'focus',
          plannedMinutes: 15,
          stepIndex: crumb.stepIndex,
          fromBreadcrumbId: crumb.id,
        });
        setView('focus');
      }
    },
    [bumpActivity, startFocusForTask],
  );

  const logFocusSession = useCallback(async (input: Omit<FocusSession, 'id'>): Promise<FocusSession> => {
    const record: FocusSession = { ...input, id: uid('sess') };
    setFocusSessions((prev) => [record, ...prev]);
    await putRecord('focus_sessions', record);
    return record;
  }, []);

  const addRoutine = useCallback(
    async (input: Omit<Routine, 'id' | 'createdAt'>): Promise<Routine> => {
      const routine: Routine = {
        ...input,
        id: uid('routine'),
        createdAt: new Date().toISOString(),
      };
      syncRoutines([...routinesRef.current, routine]);
      await putRecord('routines', routine);
      return routine;
    },
    [syncRoutines],
  );

  const updateRoutine = useCallback(
    async (id: string, patch: Partial<Routine>) => {
      const existing = routinesRef.current.find((r) => r.id === id);
      if (!existing) return;
      const updated: Routine = { ...existing, ...patch };
      syncRoutines(routinesRef.current.map((r) => (r.id === id ? updated : r)));
      await putRecord('routines', updated);
    },
    [syncRoutines],
  );

  const deleteRoutine = useCallback(
    async (id: string) => {
      const existing = routinesRef.current.find((r) => r.id === id);
      const index = routinesRef.current.findIndex((r) => r.id === id);
      const matchingLogs = routineLogsRef.current.filter((l) => l.routineId === id);
      syncRoutines(routinesRef.current.filter((r) => r.id !== id));
      syncRoutineLogs(routineLogsRef.current.filter((l) => l.routineId !== id));
      await deleteRecord('routines', id);
      await Promise.all(matchingLogs.map((l) => deleteRecord('routine_logs', l.id)));
      if (existing) {
        notify('Routine removed.', {
          label: 'Undo',
          onAction: () => {
            if (!routinesRef.current.some((r) => r.id === existing.id)) {
              const restored = [...routinesRef.current];
              restored.splice(Math.min(Math.max(0, index), restored.length), 0, existing);
              syncRoutines(restored);
              void putRecord('routines', existing);
            }
            if (matchingLogs.length > 0) {
              const missingLogs = matchingLogs.filter(
                (ml) => !routineLogsRef.current.some((l) => l.id === ml.id),
              );
              if (missingLogs.length > 0) {
                syncRoutineLogs([...routineLogsRef.current, ...missingLogs]);
                void Promise.all(missingLogs.map((ml) => putRecord('routine_logs', ml)));
              }
            }
          },
        });
      }
    },
    [notify, syncRoutineLogs, syncRoutines],
  );

  const upsertRoutineLog = useCallback(
    async (routineId: string, updater: (existing: RoutineLog) => RoutineLog) => {
      const todayKey = toLocalDateKey();
      const id = `${routineId}:${todayKey}`;
      const prev = routineLogsRef.current;
      const existing = prev.find((l) => l.id === id) ?? {
        id,
        routineId,
        date: todayKey,
        mode: 'full' as const,
        completedStepIds: [],
        skipped: false,
        updatedAt: new Date().toISOString(),
      };
      const saved: RoutineLog = { ...updater(existing), updatedAt: new Date().toISOString() };
      syncRoutineLogs([...prev.filter((l) => l.id !== id), saved]);
      await putRecord('routine_logs', saved);
    },
    [syncRoutineLogs],
  );

  const toggleRoutineStep = useCallback(
    async (routineId: string, stepId: string, mode: 'full' | 'essential') => {
      let touched = false;
      await upsertRoutineLog(routineId, (existing) => {
        const has = existing.completedStepIds.includes(stepId);
        touched = !has;
        return {
          ...existing,
          mode,
          skipped: false,
          completedStepIds: has
            ? existing.completedStepIds.filter((s) => s !== stepId)
            : [...existing.completedStepIds, stepId],
        };
      });
      if (touched) await bumpActivity('routinesTouched', 1);
    },
    [bumpActivity, upsertRoutineLog],
  );

  const setRoutineMode = useCallback(
    async (routineId: string, mode: 'full' | 'essential') => {
      await upsertRoutineLog(routineId, (existing) => ({ ...existing, mode }));
    },
    [upsertRoutineLog],
  );

  const setAllRoutinesMode = useCallback(
    async (mode: 'full' | 'essential') => {
      await Promise.all(
        routinesRef.current.map((routine) =>
          upsertRoutineLog(routine.id, (existing) => ({ ...existing, mode })),
        ),
      );
      notify(mode === 'essential' ? 'All routines set to Essentials.' : 'All routines set to Full.');
    },
    [notify, upsertRoutineLog],
  );

  const skipRoutineToday = useCallback(
    async (routineId: string, skipped: boolean) => {
      await upsertRoutineLog(routineId, (existing) => ({ ...existing, skipped }));
      if (skipped) notify('Skipped for today — no catch-up needed.');
    },
    [notify, upsertRoutineLog],
  );

  const restartRoutineToday = useCallback(
    async (routineId: string) => {
      await upsertRoutineLog(routineId, (existing) => ({
        ...existing,
        skipped: false,
        completedStepIds: [],
      }));
      notify('Fresh start ready whenever you are.');
    },
    [notify, upsertRoutineLog],
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      const next: UserSettings = { ...settingsRef.current, ...patch };
      syncSettings(next);
      await saveSettings(next);
    },
    [syncSettings],
  );

  const setEnergyLevel = useCallback(
    async (energy: EnergyLevel) => {
      await updateSettings({ energyLevel: energy });
    },
    [updateSettings],
  );

  const loadSampleScenarios = useCallback(async () => {
    const sample = buildScenarioSampleData();
    await wipeAllData();
    const nextSettings: UserSettings = {
      ...settingsRef.current,
      lastActiveDate: sample.lastActiveDate,
      hasDismissedDemoHint: true,
    };
    await Promise.all([
      ...sample.thoughts.map((t) => putRecord('thoughts', t)),
      ...sample.tasks.map((t) => putRecord('tasks', t)),
      ...sample.breadcrumbs.map((b) => putRecord('breadcrumbs', b)),
      ...sample.focusSessions.map((s) => putRecord('focus_sessions', s)),
      ...sample.routines.map((r) => putRecord('routines', r)),
      ...sample.activityDays.map((a) => putRecord('activity_days', a)),
      saveSettings(nextSettings),
    ]);
    syncThoughts(sample.thoughts);
    syncTasks(sample.tasks);
    syncBreadcrumbs(sample.breadcrumbs);
    setFocusSessions(sample.focusSessions);
    syncRoutines(sample.routines);
    syncRoutineLogs([]);
    syncActivityDays(sample.activityDays);
    syncSettings(nextSettings);
    setDaysSinceLastActive(Math.max(0, daysBetween(sample.lastActiveDate, toLocalDateKey())));
    setFocusLaunch(null);
    setTimerResetKey((k) => k + 1);
    clearAllToasts();
    notify('Loaded sample scenarios (A–E). You can clear them anytime in Settings.');
  }, [clearAllToasts, notify, syncActivityDays, syncBreadcrumbs, syncRoutineLogs, syncRoutines, syncSettings, syncTasks, syncThoughts]);

  const exportJsonString = useCallback(async () => {
    const bundle = await exportAllData();
    return JSON.stringify(bundle, null, 2);
  }, []);

  const importJsonString = useCallback(
    async (raw: string) => {
      const parsed = JSON.parse(raw) as unknown;
      const hydrated = await importAllData(parsed);
      syncThoughts(hydrated.thoughts);
      syncTasks(hydrated.tasks);
      syncBreadcrumbs(hydrated.breadcrumbs);
      setFocusSessions(hydrated.focusSessions);
      syncRoutines(hydrated.routines.length > 0 ? hydrated.routines : createDefaultRoutines());
      syncRoutineLogs(hydrated.routineLogs);
      syncActivityDays(hydrated.activityDays);
      syncSettings(hydrated.settings);
      const prevActive = hydrated.settings.lastActiveDate;
      setDaysSinceLastActive(prevActive ? Math.max(0, daysBetween(prevActive, toLocalDateKey())) : 0);
      setFocusLaunch(null);
      setTimerResetKey((k) => k + 1);
      clearAllToasts();
      notify('Data imported cleanly.');
    },
    [clearAllToasts, notify, syncActivityDays, syncBreadcrumbs, syncRoutineLogs, syncRoutines, syncSettings, syncTasks, syncThoughts],
  );

  const mergeCloudSnapshot = useCallback(
    async (cloud: {
      tasks?: Task[];
      routines?: Routine[];
      routineLogs?: RoutineLog[];
      focusSessions?: FocusSession[];
      thoughts?: Thought[];
      breadcrumbs?: Breadcrumb[];
      activityDays?: ActivityDay[];
    }) => {
      if (cloud.tasks && cloud.tasks.length > 0) {
        const merged = new Map<string, Task>();
        for (const t of tasksRef.current) merged.set(t.id, t);
        const toPersist: Task[] = [];
        for (const ct of cloud.tasks) {
          const local = merged.get(ct.id);
          if (!local || ct.updatedAt > local.updatedAt) {
            merged.set(ct.id, ct);
            toPersist.push(ct);
          } else if (!local.googleEventId && ct.googleEventId) {
            const patched = {
              ...local,
              googleEventId: ct.googleEventId,
              googleCalendarId: ct.googleCalendarId,
            };
            merged.set(ct.id, patched);
            toPersist.push(patched);
          }
        }
        if (toPersist.length > 0) {
          syncTasks(Array.from(merged.values()));
          await Promise.all(toPersist.map((t) => putRecord('tasks', t)));
        }
      }

      if (cloud.routines && cloud.routines.length > 0) {
        const merged = new Map<string, Routine>();
        for (const r of routinesRef.current) merged.set(r.id, r);
        const toPersist: Routine[] = [];
        for (const cr of cloud.routines) {
          if (!merged.has(cr.id)) {
            merged.set(cr.id, cr);
            toPersist.push(cr);
          }
        }
        if (toPersist.length > 0) {
          syncRoutines(Array.from(merged.values()));
          await Promise.all(toPersist.map((r) => putRecord('routines', r)));
        }
      }

      if (cloud.routineLogs && cloud.routineLogs.length > 0) {
        const merged = new Map<string, RoutineLog>();
        for (const l of routineLogsRef.current) merged.set(l.id, l);
        const toPersist: RoutineLog[] = [];
        for (const cl of cloud.routineLogs) {
          const local = merged.get(cl.id);
          if (!local || cl.updatedAt > local.updatedAt) {
            merged.set(cl.id, cl);
            toPersist.push(cl);
          }
        }
        if (toPersist.length > 0) {
          syncRoutineLogs(Array.from(merged.values()));
          await Promise.all(toPersist.map((l) => putRecord('routine_logs', l)));
        }
      }

      if (cloud.focusSessions && cloud.focusSessions.length > 0) {
        const existingIds = new Set(focusSessions.map((s) => s.id));
        const incoming = cloud.focusSessions.filter((s) => !existingIds.has(s.id));
        if (incoming.length > 0) {
          setFocusSessions((prev) => [...prev, ...incoming]);
          await Promise.all(incoming.map((s) => putRecord('focus_sessions', s)));
        }
      }

      if (cloud.thoughts && cloud.thoughts.length > 0) {
        const merged = new Map<string, Thought>();
        for (const th of thoughtsRef.current) merged.set(th.id, th);
        const toPersist: Thought[] = [];
        for (const cth of cloud.thoughts) {
          if (!merged.has(cth.id)) {
            merged.set(cth.id, cth);
            toPersist.push(cth);
          }
        }
        if (toPersist.length > 0) {
          syncThoughts(Array.from(merged.values()));
          await Promise.all(toPersist.map((th) => putRecord('thoughts', th)));
        }
      }

      if (cloud.breadcrumbs && cloud.breadcrumbs.length > 0) {
        const merged = new Map<string, Breadcrumb>();
        for (const b of breadcrumbsRef.current) merged.set(b.id, b);
        const toPersist: Breadcrumb[] = [];
        for (const cb of cloud.breadcrumbs) {
          if (!merged.has(cb.id)) {
            merged.set(cb.id, cb);
            toPersist.push(cb);
          }
        }
        if (toPersist.length > 0) {
          syncBreadcrumbs(Array.from(merged.values()));
          await Promise.all(toPersist.map((b) => putRecord('breadcrumbs', b)));
        }
      }

      if (cloud.activityDays && cloud.activityDays.length > 0) {
        const merged = new Map<string, ActivityDay>();
        for (const d of activityDaysRef.current) merged.set(d.date, d);
        const toPersist: ActivityDay[] = [];
        for (const cd of cloud.activityDays) {
          const local = merged.get(cd.date);
          if (!local) {
            merged.set(cd.date, cd);
            toPersist.push(cd);
          } else {
            const combined: ActivityDay = {
              date: cd.date,
              tasksStarted: Math.max(local.tasksStarted, cd.tasksStarted),
              stepsCompleted: Math.max(local.stepsCompleted, cd.stepsCompleted),
              sessionsResumed: Math.max(local.sessionsResumed, cd.sessionsResumed),
              thoughtsCaptured: Math.max(local.thoughtsCaptured, cd.thoughtsCaptured),
              routinesTouched: Math.max(local.routinesTouched, cd.routinesTouched),
            };
            if (
              combined.tasksStarted !== local.tasksStarted ||
              combined.stepsCompleted !== local.stepsCompleted ||
              combined.sessionsResumed !== local.sessionsResumed ||
              combined.thoughtsCaptured !== local.thoughtsCaptured ||
              combined.routinesTouched !== local.routinesTouched
            ) {
              merged.set(cd.date, combined);
              toPersist.push(combined);
            }
          }
        }
        if (toPersist.length > 0) {
          syncActivityDays(
            Array.from(merged.values()).sort((a, b) => a.date.localeCompare(b.date)),
          );
          await Promise.all(toPersist.map((d) => putRecord('activity_days', d)));
        }
      }
    },
    [
      focusSessions,
      syncActivityDays,
      syncBreadcrumbs,
      syncRoutineLogs,
      syncRoutines,
      syncTasks,
      syncThoughts,
    ],
  );

  const deleteAllUserData = useCallback(async () => {
    await wipeAllData();
    try {
      window.localStorage.removeItem('pebble-theme-hint');
    } catch {
      // Ignore storage restrictions.
    }
    const defaults = createDefaultRoutines();
    await Promise.all(defaults.map((r) => putRecord('routines', r)));
    const freshSettings: UserSettings = { ...DEFAULT_SETTINGS, lastActiveDate: toLocalDateKey() };
    await saveSettings(freshSettings);
    syncThoughts([]);
    syncTasks([]);
    syncBreadcrumbs([]);
    setFocusSessions([]);
    syncRoutines(defaults);
    syncRoutineLogs([]);
    syncActivityDays([]);
    syncSettings(freshSettings);
    setDaysSinceLastActive(0);
    setFocusLaunch(null);
    setTimerResetKey((k) => k + 1);
    clearAllToasts();
    notify('All local data deleted.');
  }, [clearAllToasts, notify, syncActivityDays, syncBreadcrumbs, syncRoutineLogs, syncRoutines, syncSettings, syncTasks, syncThoughts]);

  const value = useMemo<PebbleContextValue>(
    () => ({
      loaded,
      loadError,
      view,
      setView,
      quickCaptureOpen,
      setQuickCaptureOpen,
      focusLaunch,
      clearFocusLaunch,
      timerResetKey,
      startFocusForTask,
      startQuickTimer,
      thoughts,
      tasks,
      breadcrumbs,
      focusSessions,
      routines,
      routineLogs,
      activityDays,
      settings,
      daysSinceLastActive,
      dismissWelcomeBack,
      toasts,
      dismissToast,
      notify,
      captureThoughts,
      quickStartFromThought,
      updateThought,
      applyThoughtCategories,
      archiveStaleThoughts,
      deleteThought,
      promoteThoughtToTask,
      addTask,
      updateTask,
      deleteTask,
      setTaskTodaySlot,
      applyDailyPlanSelection,
      freshStartToday,
      toggleTaskStep,
      replaceTaskSteps,
      markTaskDone,
      reopenTask,
      saveBreadcrumb,
      updateBreadcrumb,
      dismissBreadcrumb,
      resumeBreadcrumb,
      logFocusSession,
      addRoutine,
      updateRoutine,
      deleteRoutine,
      toggleRoutineStep,
      setRoutineMode,
      setAllRoutinesMode,
      skipRoutineToday,
      restartRoutineToday,
      updateSettings,
      setEnergyLevel,
      mergeCloudSnapshot,
      loadSampleScenarios,
      exportJsonString,
      importJsonString,
      deleteAllUserData,
    }),
    [
      loaded,
      loadError,
      view,
      quickCaptureOpen,
      focusLaunch,
      clearFocusLaunch,
      timerResetKey,
      startFocusForTask,
      startQuickTimer,
      thoughts,
      tasks,
      breadcrumbs,
      focusSessions,
      routines,
      routineLogs,
      activityDays,
      settings,
      daysSinceLastActive,
      dismissWelcomeBack,
      toasts,
      dismissToast,
      notify,
      captureThoughts,
      quickStartFromThought,
      updateThought,
      applyThoughtCategories,
      archiveStaleThoughts,
      deleteThought,
      promoteThoughtToTask,
      addTask,
      updateTask,
      deleteTask,
      setTaskTodaySlot,
      applyDailyPlanSelection,
      freshStartToday,
      toggleTaskStep,
      replaceTaskSteps,
      markTaskDone,
      reopenTask,
      saveBreadcrumb,
      updateBreadcrumb,
      dismissBreadcrumb,
      resumeBreadcrumb,
      logFocusSession,
      addRoutine,
      updateRoutine,
      deleteRoutine,
      toggleRoutineStep,
      setRoutineMode,
      setAllRoutinesMode,
      skipRoutineToday,
      restartRoutineToday,
      updateSettings,
      setEnergyLevel,
      mergeCloudSnapshot,
      loadSampleScenarios,
      exportJsonString,
      importJsonString,
      deleteAllUserData,
    ],
  );

  return <PebbleContext.Provider value={value}>{children}</PebbleContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function usePebble(): PebbleContextValue {
  const ctx = useContext(PebbleContext);
  if (!ctx) throw new Error('usePebble must be used inside PebbleProvider');
  return ctx;
}
