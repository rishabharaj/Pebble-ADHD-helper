import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import {
  connectGoogleCalendarOAuth,
  invokeCalendarConnect,
  invokeCalendarDeleteTask,
  invokeCalendarDisconnect,
  invokeCalendarListEvents,
  invokeCalendarStatus,
  invokeCalendarUpsertTask,
  pullSnapshotFromCloud,
  pushSnapshotToCloud,
  signInWithGoogleId,
  signOutCloud,
  softDeleteTaskInCloud,
} from '../lib/cloudSync';
import { usePebble } from './PebbleContext';
import type { ExternalCalendarEvent, Task } from '../types';

export interface CloudUserInfo {
  id: string;
  email: string;
  name?: string;
  avatarUrl?: string;
}

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface CloudSyncContextValue {
  configured: boolean;
  user: CloudUserInfo | null;
  authLoading: boolean;
  authError: string | null;
  syncStatus: CloudSyncStatus;
  lastSyncedAt: string | null;
  calendarConnected: boolean;
  pebbleCalendarId: string | null;
  calendarBusy: boolean;
  calendarNeedsReconnect: boolean;
  calendarError: string | null;
  googleEvents: ExternalCalendarEvent[];
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
  connectGoogleCalendar: () => Promise<void>;
  disconnectGoogleCalendar: () => Promise<void>;
  refreshGoogleEvents: (timeMin?: string, timeMax?: string) => Promise<void>;
}

const CloudSyncContext = createContext<CloudSyncContextValue | null>(null);

function taskCalendarFingerprint(task: Task): string {
  return [
    task.title,
    task.notes ?? '',
    task.dueDate ?? '',
    task.estimatedMinutes,
    task.status,
    task.doWhen ?? '',
  ].join('|');
}

function sessionToUser(session: Session | null): CloudUserInfo | null {
  const u = session?.user;
  if (!u) return null;
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  return {
    id: u.id,
    email: u.email ?? '',
    name: typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : undefined,
    avatarUrl: typeof meta.avatar_url === 'string' ? meta.avatar_url : undefined,
  };
}

export const CloudSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    loaded,
    tasks,
    routines,
    routineLogs,
    focusSessions,
    thoughts,
    breadcrumbs,
    activityDays,
    settings,
    updateTask,
    mergeCloudSnapshot,
    notify,
  } = usePebble();

  const configured = isSupabaseConfigured();
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(configured);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [calendarConnected, setCalendarConnected] = useState(false);
  const [pebbleCalendarId, setPebbleCalendarId] = useState<string | null>(null);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarNeedsReconnect, setCalendarNeedsReconnect] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [googleEvents, setGoogleEvents] = useState<ExternalCalendarEvent[]>([]);

  const providerTokenRef = useRef<string | undefined>(undefined);
  const initialPulledUserRef = useRef<string | null>(null);
  const handledCalConnectRef = useRef(false);
  const pushTimerRef = useRef<number | null>(null);
  const taskFingerprintsRef = useRef<Map<string, string>>(new Map());
  const prevTasksMapRef = useRef<Map<string, Task>>(new Map());
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const snapshotRef = useRef({
    tasks,
    routines,
    routineLogs,
    focusSessions,
    thoughts,
    breadcrumbs,
    activityDays,
    settings,
  });
  snapshotRef.current = {
    tasks,
    routines,
    routineLogs,
    focusSessions,
    thoughts,
    breadcrumbs,
    activityDays,
    settings,
  };

  const user = useMemo(() => sessionToUser(session), [session]);

  const refreshGoogleEvents = useCallback(async (timeMin?: string, timeMax?: string) => {
    if (!configured || !session) return;
    const start = timeMin ?? new Date(Date.now() - 35 * 86400_000).toISOString();
    const end = timeMax ?? new Date(Date.now() + 65 * 86400_000).toISOString();
    const res = await invokeCalendarListEvents(start, end, providerTokenRef.current);
    if (res.ok) {
      setGoogleEvents(res.events);
      setCalendarNeedsReconnect(false);
      setCalendarError(null);
    } else if (res.needsReconnect) {
      setCalendarNeedsReconnect(true);
    }
  }, [configured, session]);

  // Surface OAuth callback errors (e.g. expired state or cancelled consent) and clean URL params
  useEffect(() => {
    if (!configured || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const errCode = params.get('error_code') || params.get('error');
    const errDesc = params.get('error_description');
    if (errCode || errDesc) {
      const friendly =
        errCode === 'bad_oauth_state'
          ? 'Sign-in link expired. Please click Sign in with Google again.'
          : errDesc
            ? errDesc.replace(/\+/g, ' ')
            : 'Google sign-in did not finish. Please try again.';
      setAuthError(friendly);
      notify(friendly);
      params.delete('error');
      params.delete('error_code');
      params.delete('error_description');
      const qs = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    }
  }, [configured, notify]);

  // Listen to Supabase Auth state changes
  useEffect(() => {
    if (!configured || !supabase) {
      setAuthLoading(false);
      return undefined;
    }

    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session?.provider_token) {
        providerTokenRef.current = data.session.provider_token;
      }
      if (data.session && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.has('code')) {
          params.delete('code');
          const qs = params.toString();
          window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
        }
      }
      setAuthLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession) {
        setAuthError(null);
      }
      if (nextSession?.provider_token) {
        providerTokenRef.current = nextSession.provider_token;
      }
      if (nextSession && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.has('code')) {
          params.delete('code');
          const qs = params.toString();
          window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
        }
      }
      if (!nextSession) {
        providerTokenRef.current = undefined;
        initialPulledUserRef.current = null;
        setCalendarConnected(false);
        setPebbleCalendarId(null);
        setGoogleEvents([]);
        setCalendarNeedsReconnect(false);
        setCalendarError(null);
        setSyncStatus('idle');
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [configured]);

  // Initial cloud pull + status check + optional ?cal_connect=1 handshake
  useEffect(() => {
    if (!configured || !loaded || !session?.user) return;
    const userId = session.user.id;

    let cancelled = false;

    const hydrate = async () => {
      if (initialPulledUserRef.current !== userId) {
        initialPulledUserRef.current = userId;
        setSyncStatus('syncing');
        try {
          const cloudData = await pullSnapshotFromCloud(userId);
          if (!cancelled && cloudData) {
            await mergeCloudSnapshot(cloudData);
          }
          if (!cancelled) {
            await pushSnapshotToCloud(userId, snapshotRef.current);
            setLastSyncedAt(new Date().toISOString());
            setSyncStatus('synced');
          }
        } catch {
          if (!cancelled) setSyncStatus('error');
        }
      }

      // Check if returning from incremental Google Calendar OAuth (?cal_connect=1)
      const params = new URLSearchParams(window.location.search);
      const isConnectingCalendar = params.get('cal_connect') === '1' && !handledCalConnectRef.current;

      if (isConnectingCalendar && session.provider_token) {
        handledCalConnectRef.current = true;
        setCalendarBusy(true);
        setCalendarError(null);
        try {
          const res = await invokeCalendarConnect({
            providerToken: session.provider_token,
            providerRefreshToken: session.provider_refresh_token ?? undefined,
          });
          if (!cancelled) {
            if (res.ok && res.connected) {
              setCalendarConnected(true);
              setPebbleCalendarId(res.pebbleCalendarId);
              setCalendarNeedsReconnect(false);
              notify('Google Calendar connected — dedicated "Pebble" calendar ready.');

              // Sync any existing scheduled tasks into the new Pebble calendar
              for (const task of tasksRef.current) {
                if (task.dueDate && task.status !== 'parked') {
                  const synced = await invokeCalendarUpsertTask(task, session.provider_token);
                  if (synced.ok && synced.googleEventId) {
                    taskFingerprintsRef.current.set(task.id, taskCalendarFingerprint(task));
                    await updateTask(task.id, {
                      googleCalendarId: synced.googleCalendarId ?? undefined,
                      googleEventId: synced.googleEventId,
                    });
                  }
                }
              }
              await refreshGoogleEvents();
            } else {
              setCalendarError(res.error ?? 'Could not connect Google Calendar.');
            }
          }
        } finally {
          if (!cancelled) setCalendarBusy(false);
          // Clean cal_connect from URL without reload
          params.delete('cal_connect');
          const qs = params.toString();
          const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}`;
          window.history.replaceState({}, '', cleanUrl);
        }
        return;
      }

      // Otherwise check existing server-side Google Calendar connection status
      const status = await invokeCalendarStatus();
      if (!cancelled && status.ok) {
        setCalendarConnected(status.connected);
        setPebbleCalendarId(status.pebbleCalendarId);
        if (status.connected) {
          // Baseline fingerprints so we don't needlessly re-PATCH unchanged tasks on load
          for (const t of tasksRef.current) {
            taskFingerprintsRef.current.set(t.id, taskCalendarFingerprint(t));
          }
          await refreshGoogleEvents();
        }
      }
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [configured, loaded, mergeCloudSnapshot, notify, refreshGoogleEvents, session, updateTask]);

  // Debounced cloud sync whenever local Pebble data changes while signed in
  useEffect(() => {
    if (!configured || !loaded || !session?.user) return;
    if (initialPulledUserRef.current !== session.user.id) return;

    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
    }
    pushTimerRef.current = window.setTimeout(() => {
      setSyncStatus('syncing');
      void pushSnapshotToCloud(session.user.id, snapshotRef.current)
        .then(() => {
          setLastSyncedAt(new Date().toISOString());
          setSyncStatus('synced');
        })
        .catch(() => {
          setSyncStatus('error');
        });
    }, 1500);

    return () => {
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current);
      }
    };
  }, [
    configured,
    loaded,
    session,
    tasks,
    routines,
    routineLogs,
    focusSessions,
    thoughts,
    breadcrumbs,
    activityDays,
    settings,
  ]);

  // Automatic task create/edit/complete/delete sync to Google Calendar + soft-delete in Supabase
  useEffect(() => {
    if (!configured || !loaded || !session?.user) {
      prevTasksMapRef.current = new Map(tasks.map((t) => [t.id, t]));
      return;
    }

    const prevMap = prevTasksMapRef.current;
    const nextMap = new Map(tasks.map((t) => [t.id, t]));
    prevTasksMapRef.current = nextMap;

    // 1. Detect deleted tasks
    for (const [oldId, oldTask] of prevMap.entries()) {
      if (!nextMap.has(oldId)) {
        taskFingerprintsRef.current.delete(oldId);
        void softDeleteTaskInCloud(session.user.id, oldId);
        if (calendarConnected && oldTask.googleEventId) {
          void invokeCalendarDeleteTask(oldTask, providerTokenRef.current);
        }
      }
    }

    // 2. Detect created or edited scheduled tasks for Google Calendar upsert
    if (!calendarConnected) return;

    for (const task of tasks) {
      const fp = taskCalendarFingerprint(task);
      const prevFp = taskFingerprintsRef.current.get(task.id);
      const needsSync = prevFp !== fp && (Boolean(task.dueDate) || Boolean(task.googleEventId));
      taskFingerprintsRef.current.set(task.id, fp);

      if (!needsSync) continue;

      void invokeCalendarUpsertTask(task, providerTokenRef.current).then((res) => {
        if (res.ok) {
          const nextEventId = res.googleEventId ?? undefined;
          const nextCalId = res.googleCalendarId ?? undefined;
          if (nextEventId !== task.googleEventId || nextCalId !== task.googleCalendarId) {
            void updateTask(task.id, {
              googleEventId: nextEventId,
              googleCalendarId: nextCalId,
            });
          }
        } else if (res.needsReconnect) {
          setCalendarNeedsReconnect(true);
        }
      });
    }
  }, [calendarConnected, configured, loaded, session, tasks, updateTask]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    const res = await signInWithGoogleId();
    if (res.error) {
      setAuthError(res.error);
      notify(`Could not start Google sign-in: ${res.error}`);
    }
  }, [notify]);

  const signOut = useCallback(async () => {
    await signOutCloud();
    notify('Signed out. Your local data stays safely on this device.');
  }, [notify]);

  const connectGoogleCalendar = useCallback(async () => {
    setCalendarError(null);
    const res = await connectGoogleCalendarOAuth();
    if (res.error) {
      setCalendarError(res.error);
      notify(`Could not connect Google Calendar: ${res.error}`);
    }
  }, [notify]);

  const disconnectGoogleCalendar = useCallback(async () => {
    setCalendarBusy(true);
    try {
      await invokeCalendarDisconnect();
      setCalendarConnected(false);
      setPebbleCalendarId(null);
      setGoogleEvents([]);
      setCalendarNeedsReconnect(false);
      notify('Google Calendar disconnected.');
    } finally {
      setCalendarBusy(false);
    }
  }, [notify]);

  const syncNow = useCallback(async () => {
    if (!session?.user) return;
    setSyncStatus('syncing');
    try {
      const cloudData = await pullSnapshotFromCloud(session.user.id);
      if (cloudData) await mergeCloudSnapshot(cloudData);
      await pushSnapshotToCloud(session.user.id, snapshotRef.current);

      if (calendarConnected) {
        setCalendarBusy(true);
        try {
          for (const task of tasksRef.current) {
            if (task.dueDate && task.status !== 'parked') {
              const res = await invokeCalendarUpsertTask(task, providerTokenRef.current);
              if (res.ok && res.googleEventId && res.googleEventId !== task.googleEventId) {
                taskFingerprintsRef.current.set(task.id, taskCalendarFingerprint(task));
                await updateTask(task.id, {
                  googleCalendarId: res.googleCalendarId ?? undefined,
                  googleEventId: res.googleEventId,
                });
              } else if (res.needsReconnect) {
                setCalendarNeedsReconnect(true);
              }
            }
          }
          await refreshGoogleEvents();
        } finally {
          setCalendarBusy(false);
        }
      }

      setLastSyncedAt(new Date().toISOString());
      setSyncStatus('synced');
      notify('Synced cleanly with Supabase.');
    } catch {
      setSyncStatus('error');
      notify('Cloud sync hit a network hiccup — local data is safe.');
    }
  }, [calendarConnected, mergeCloudSnapshot, notify, refreshGoogleEvents, session, updateTask]);

  const value = useMemo<CloudSyncContextValue>(
    () => ({
      configured,
      user,
      authLoading,
      authError,
      syncStatus,
      lastSyncedAt,
      calendarConnected,
      pebbleCalendarId,
      calendarBusy,
      calendarNeedsReconnect,
      calendarError,
      googleEvents,
      signInWithGoogle,
      signOut,
      syncNow,
      connectGoogleCalendar,
      disconnectGoogleCalendar,
      refreshGoogleEvents,
    }),
    [
      authError,
      authLoading,
      calendarBusy,
      calendarConnected,
      calendarError,
      calendarNeedsReconnect,
      configured,
      connectGoogleCalendar,
      disconnectGoogleCalendar,
      googleEvents,
      lastSyncedAt,
      pebbleCalendarId,
      refreshGoogleEvents,
      signInWithGoogle,
      signOut,
      syncNow,
      syncStatus,
      user,
    ],
  );

  return <CloudSyncContext.Provider value={value}>{children}</CloudSyncContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useCloudSync(): CloudSyncContextValue {
  const ctx = useContext(CloudSyncContext);
  if (!ctx) throw new Error('useCloudSync must be used inside CloudSyncProvider');
  return ctx;
}
