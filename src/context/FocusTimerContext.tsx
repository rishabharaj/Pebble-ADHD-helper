import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { playGentleChime } from '../lib/audio';
import { usePebble } from './PebbleContext';
import type { TaskCategory } from '../types';

export interface FocusTimerContextValue {
  selectedTaskId: string;
  setSelectedTaskId: (id: string) => void;
  freeformLabel: string;
  setFreeformLabel: (label: string) => void;
  stepIndex: number;
  setStepIndex: React.Dispatch<React.SetStateAction<number>>;
  durationMinutes: number;
  mode: 'starter' | 'focus' | 'custom';
  activeCrumbId: string | undefined;
  setActiveCrumbId: (id: string | undefined) => void;

  running: boolean;
  remainingSeconds: number;
  elapsedSeconds: number;
  sessionStartedAt: string | null;
  parkedInSession: number;
  incrementParkedInSession: (delta: number) => void;
  hasActiveSession: boolean;

  showCheckIn: boolean;
  dismissCheckIn: () => void;

  showFinishCard: boolean;
  setShowFinishCard: (open: boolean) => void;
  confirmCal: boolean;
  setConfirmCal: (val: boolean) => void;
  actualMinInput: number;
  setActualMinInput: (val: number) => void;
  estMinInput: number;
  setEstMinInput: (val: number) => void;

  selectDuration: (mins: number, nextMode: 'starter' | 'focus' | 'custom') => void;
  toggleRun: () => void;
  pauseTimer: () => void;
  prepareWrapUp: () => void;
  saveSessionLog: () => Promise<void>;
  resetSessionAfterPause: () => void;
}

const FocusTimerContext = createContext<FocusTimerContextValue | null>(null);

export const FocusTimerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    tasks,
    breadcrumbs,
    focusLaunch,
    clearFocusLaunch,
    settings,
    dismissBreadcrumb,
    logFocusSession,
    notify,
    timerResetKey,
  } = usePebble();

  const activeTasks = useMemo(() => tasks.filter((t) => t.status === 'active'), [tasks]);

  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [freeformLabel, setFreeformLabel] = useState<string>('Quiet focus');
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [durationMinutes, setDurationMinutes] = useState<number>(10);
  const [mode, setMode] = useState<'starter' | 'focus' | 'custom'>('focus');
  const [activeCrumbId, setActiveCrumbId] = useState<string | undefined>(undefined);

  const [running, setRunning] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(600);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null);
  const [parkedInSession, setParkedInSession] = useState(0);

  const [showCheckIn, setShowCheckIn] = useState(false);
  const lastCheckInSecRef = useRef(0);

  const [showFinishCard, setShowFinishCard] = useState(false);
  const [confirmCal, setConfirmCal] = useState(true);
  const [actualMinInput, setActualMinInput] = useState(10);
  const [estMinInput, setEstMinInput] = useState(10);

  // Mirror live mutable values in refs so timer loop never reads stale closures.
  const activeTasksRef = useRef(activeTasks);
  const selectedTaskIdRef = useRef(selectedTaskId);
  const durationMinutesRef = useRef(durationMinutes);
  const modeRef = useRef(mode);
  const remainingRef = useRef(remainingSeconds);
  const elapsedRef = useRef(elapsedSeconds);
  useEffect(() => {
    activeTasksRef.current = activeTasks;
    selectedTaskIdRef.current = selectedTaskId;
    durationMinutesRef.current = durationMinutes;
    modeRef.current = mode;
    remainingRef.current = remainingSeconds;
    elapsedRef.current = elapsedSeconds;
  }, [activeTasks, selectedTaskId, durationMinutes, mode, remainingSeconds, elapsedSeconds]);

  // Reset running/paused timer whenever user wipes all local data.
  const prevResetKeyRef = useRef(timerResetKey);
  useEffect(() => {
    if (timerResetKey === prevResetKeyRef.current) return;
    prevResetKeyRef.current = timerResetKey;
    setRunning(false);
    setSelectedTaskId('');
    setFreeformLabel('Quiet focus');
    setStepIndex(0);
    setDurationMinutes(10);
    setMode('focus');
    setActiveCrumbId(undefined);
    setRemainingSeconds(600);
    setElapsedSeconds(0);
    remainingRef.current = 600;
    elapsedRef.current = 0;
    setSessionStartedAt(null);
    setParkedInSession(0);
    setShowCheckIn(false);
    setShowFinishCard(false);
    lastCheckInSecRef.current = 0;
  }, [timerResetKey]);

  // Sync incoming launch request (e.g., from Today "Just start" or Resume Card).
  useEffect(() => {
    if (!focusLaunch) return;
    const nextSeconds = focusLaunch.plannedMinutes * 60;
    setSelectedTaskId(focusLaunch.taskId ?? '');
    setFreeformLabel(focusLaunch.taskTitle);
    setStepIndex(focusLaunch.stepIndex);
    setDurationMinutes(focusLaunch.plannedMinutes);
    setRemainingSeconds(nextSeconds);
    remainingRef.current = nextSeconds;
    setMode(focusLaunch.mode);
    setActiveCrumbId(focusLaunch.fromBreadcrumbId);
    setElapsedSeconds(0);
    elapsedRef.current = 0;
    setParkedInSession(0);
    setShowFinishCard(false);
    setShowCheckIn(false);
    lastCheckInSecRef.current = 0;
    setSessionStartedAt(new Date().toISOString());
    setRunning(true);
    clearFocusLaunch();
  }, [clearFocusLaunch, focusLaunch]);

  // Clamp stepIndex if the selected task's steps were shortened or removed,
  // and release dangling bindings if the task or breadcrumb was deleted/completed.
  const currentTask = useMemo(
    () => activeTasks.find((t) => t.id === selectedTaskId) ?? null,
    [activeTasks, selectedTaskId],
  );
  useEffect(() => {
    if (selectedTaskId && !currentTask) {
      setSelectedTaskId('');
      setStepIndex(0);
    }
    if (!currentTask) return;
    const maxIdx = Math.max(0, currentTask.steps.length - 1);
    if (stepIndex > maxIdx) setStepIndex(maxIdx);
  }, [currentTask, selectedTaskId, stepIndex]);

  useEffect(() => {
    if (!activeCrumbId) return;
    const stillActive = breadcrumbs.some((b) => b.id === activeCrumbId && b.active);
    if (!stillActive) setActiveCrumbId(undefined);
  }, [activeCrumbId, breadcrumbs]);

  // Wall-clock accurate timer loop lives above view routing so tab switches never reset it.
  const tickAnchorRef = useRef<{ atMs: number; remaining: number; elapsed: number } | null>(null);
  useEffect(() => {
    if (!running) {
      tickAnchorRef.current = null;
      return undefined;
    }
    tickAnchorRef.current = {
      atMs: Date.now(),
      remaining: remainingRef.current,
      elapsed: elapsedRef.current,
    };
    const interval = window.setInterval(() => {
      const anchor = tickAnchorRef.current;
      if (!anchor) return;
      const deltaSec = (Date.now() - anchor.atMs) / 1000;
      const nextRem = Math.max(0, anchor.remaining - deltaSec);
      const nextElap = anchor.elapsed + deltaSec;
      remainingRef.current = nextRem;
      elapsedRef.current = nextElap;
      setRemainingSeconds(nextRem);
      setElapsedSeconds(nextElap);

      // Quiet pacing check-in prompt (if enabled and not ending right now).
      if (
        settings.checkInMinutes > 0 &&
        nextRem > 20 &&
        nextElap - lastCheckInSecRef.current >= settings.checkInMinutes * 60
      ) {
        lastCheckInSecRef.current = nextElap;
        setShowCheckIn(true);
        if (settings.soundEnabled) playGentleChime('checkin');
      }

      if (nextRem <= 0) {
        setRunning(false);
        if (settings.soundEnabled) playGentleChime('complete');
        const roundedActual = Math.max(1, Math.round(nextElap / 60));
        const task = activeTasksRef.current.find((t) => t.id === selectedTaskIdRef.current);
        const isStarter = modeRef.current === 'starter';
        setActualMinInput(roundedActual);
        setEstMinInput(
          isStarter
            ? durationMinutesRef.current
            : (task?.estimatedMinutes ?? durationMinutesRef.current),
        );
        // Never silently calibrate a full-task estimate from a 2-minute starter block.
        setConfirmCal(Boolean(task) && !isStarter);
        setShowFinishCard(true);
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [running, settings.checkInMinutes, settings.soundEnabled]);

  const selectDuration = useCallback((mins: number, nextMode: 'starter' | 'focus' | 'custom') => {
    const safe = Math.max(1, Math.min(180, Math.round(mins)));
    setRunning(false);
    setDurationMinutes(safe);
    setMode(nextMode);
    setRemainingSeconds(safe * 60);
    remainingRef.current = safe * 60;
    setElapsedSeconds(0);
    elapsedRef.current = 0;
    setSessionStartedAt(null);
    setShowFinishCard(false);
    setShowCheckIn(false);
    lastCheckInSecRef.current = 0;
  }, []);

  const toggleRun = useCallback(() => {
    if (!running && remainingRef.current <= 0) {
      const resetSec = durationMinutesRef.current * 60;
      setRemainingSeconds(resetSec);
      remainingRef.current = resetSec;
      setElapsedSeconds(0);
      elapsedRef.current = 0;
      lastCheckInSecRef.current = 0;
      setSessionStartedAt(new Date().toISOString());
      setParkedInSession(0);
    } else if (!sessionStartedAt) {
      setSessionStartedAt(new Date().toISOString());
    }
    setShowFinishCard(false);
    setRunning((r) => !r);
  }, [running, sessionStartedAt]);

  const pauseTimer = useCallback(() => setRunning(false), []);

  const dismissCheckIn = useCallback(() => setShowCheckIn(false), []);

  const incrementParkedInSession = useCallback((delta: number) => {
    setParkedInSession((c) => c + delta);
  }, []);

  const prepareWrapUp = useCallback(() => {
    setRunning(false);
    const actualMins = Math.max(1, Math.round(elapsedRef.current / 60));
    const task = activeTasksRef.current.find((t) => t.id === selectedTaskIdRef.current);
    const isStarter = modeRef.current === 'starter';
    setActualMinInput(actualMins);
    setEstMinInput(
      isStarter ? durationMinutesRef.current : (task?.estimatedMinutes ?? durationMinutesRef.current),
    );
    setConfirmCal(Boolean(task) && !isStarter);
    setShowFinishCard(true);
  }, []);

  const saveSessionLog = useCallback(async () => {
    const task = activeTasksRef.current.find((t) => t.id === selectedTaskIdRef.current);
    const titleToSave = task?.title ?? (freeformLabel.trim() || 'Quiet focus session');
    const category: TaskCategory = task?.category ?? 'other';
    await logFocusSession({
      taskId: task?.id,
      taskTitle: titleToSave,
      category,
      mode,
      plannedMinutes: durationMinutes,
      estimatedMinutes: confirmCal ? Math.max(1, Math.round(estMinInput)) : undefined,
      actualMinutes: Math.max(1, Math.round(actualMinInput)),
      confirmedForCalibration: confirmCal,
      outcome: 'completed',
      thoughtsParked: parkedInSession,
      startedAt: sessionStartedAt ?? new Date().toISOString(),
      endedAt: new Date().toISOString(),
    });
    if (activeCrumbId) {
      await dismissBreadcrumb(activeCrumbId);
      setActiveCrumbId(undefined);
    }
    setShowFinishCard(false);
    setElapsedSeconds(0);
    elapsedRef.current = 0;
    const resetSec = durationMinutes * 60;
    setRemainingSeconds(resetSec);
    remainingRef.current = resetSec;
    setSessionStartedAt(null);
    setParkedInSession(0);
    lastCheckInSecRef.current = 0;
    notify(confirmCal ? 'Logged — future time guesses will gently calibrate.' : 'Session saved cleanly.');
  }, [
    activeCrumbId,
    actualMinInput,
    confirmCal,
    dismissBreadcrumb,
    durationMinutes,
    estMinInput,
    freeformLabel,
    logFocusSession,
    mode,
    notify,
    parkedInSession,
    sessionStartedAt,
  ]);

  const resetSessionAfterPause = useCallback(() => {
    setRunning(false);
    setShowCheckIn(false);
    setShowFinishCard(false);
    setElapsedSeconds(0);
    elapsedRef.current = 0;
    const resetSec = durationMinutesRef.current * 60;
    setRemainingSeconds(resetSec);
    remainingRef.current = resetSec;
    setSessionStartedAt(null);
    setParkedInSession(0);
    lastCheckInSecRef.current = 0;
  }, []);

  const hasActiveSession = running || (elapsedSeconds > 0 && remainingSeconds > 0) || showFinishCard;

  const value = useMemo<FocusTimerContextValue>(
    () => ({
      selectedTaskId,
      setSelectedTaskId,
      freeformLabel,
      setFreeformLabel,
      stepIndex,
      setStepIndex,
      durationMinutes,
      mode,
      activeCrumbId,
      setActiveCrumbId,
      running,
      remainingSeconds,
      elapsedSeconds,
      sessionStartedAt,
      parkedInSession,
      incrementParkedInSession,
      hasActiveSession,
      showCheckIn,
      dismissCheckIn,
      showFinishCard,
      setShowFinishCard,
      confirmCal,
      setConfirmCal,
      actualMinInput,
      setActualMinInput,
      estMinInput,
      setEstMinInput,
      selectDuration,
      toggleRun,
      pauseTimer,
      prepareWrapUp,
      saveSessionLog,
      resetSessionAfterPause,
    }),
    [
      selectedTaskId,
      freeformLabel,
      stepIndex,
      durationMinutes,
      mode,
      activeCrumbId,
      running,
      remainingSeconds,
      elapsedSeconds,
      sessionStartedAt,
      parkedInSession,
      incrementParkedInSession,
      hasActiveSession,
      showCheckIn,
      dismissCheckIn,
      showFinishCard,
      confirmCal,
      actualMinInput,
      estMinInput,
      selectDuration,
      toggleRun,
      pauseTimer,
      prepareWrapUp,
      saveSessionLog,
      resetSessionAfterPause,
    ],
  );

  return <FocusTimerContext.Provider value={value}>{children}</FocusTimerContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useFocusTimer(): FocusTimerContextValue {
  const ctx = useContext(FocusTimerContext);
  if (!ctx) throw new Error('useFocusTimer must be used inside FocusTimerProvider');
  return ctx;
}
