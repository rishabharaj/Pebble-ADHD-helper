import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  playGentleChime,
  setAmbientSoundVolume,
  startAmbientSound,
  stopAmbientSound,
  type AmbientSoundType,
} from '../lib/audio';
import { formatTimer } from '../lib/utils';
import { usePebble } from './PebbleContext';
import type { TaskCategory } from '../types';

const DEFAULT_DOCUMENT_TITLE = 'Pebble — One small step at a time';

export interface FocusTimerContextValue {
  selectedTaskId: string;
  setSelectedTaskId: (id: string) => void;
  freeformLabel: string;
  setFreeformLabel: (label: string) => void;
  stepIndex: number;
  setStepIndex: React.Dispatch<React.SetStateAction<number>>;
  durationMinutes: number;
  mode: 'starter' | 'focus' | 'custom';
  isBreak: boolean;
  endingSoon: boolean;
  activeCrumbId: string | undefined;
  setActiveCrumbId: (id: string | undefined) => void;

  ambientSound: AmbientSoundType;
  ambientVolume: number;
  setAmbientSound: (sound: AmbientSoundType) => void;
  setAmbientVolume: (volume: number) => void;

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

  sessionEpoch: number;
  selectDuration: (mins: number, nextMode: 'starter' | 'focus' | 'custom') => void;
  startDuration: (mins: number, nextMode: 'starter' | 'focus' | 'custom') => void;
  startBreak: (mins?: number) => void;
  toggleRun: () => void;
  pauseTimer: () => void;
  prepareWrapUp: () => void;
  saveSessionLog: () => Promise<void>;
  completeQuickOutcome: (feeling: 'shorter' | 'right' | 'longer') => Promise<void>;
  skipFinishCard: () => void;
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
  const [isBreak, setIsBreak] = useState<boolean>(false);
  const [endingSoon, setEndingSoon] = useState<boolean>(false);
  const [activeCrumbId, setActiveCrumbId] = useState<string | undefined>(undefined);

  const [ambientSound, setAmbientSoundState] = useState<AmbientSoundType>('off');
  const [ambientVolume, setAmbientVolumeState] = useState<number>(0.45);

  const [running, setRunning] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(600);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null);
  const [parkedInSession, setParkedInSession] = useState(0);

  const [showCheckIn, setShowCheckIn] = useState(false);
  const lastCheckInSecRef = useRef(0);
  const endingSoonChimedRef = useRef(false);
  const [sessionEpoch, setSessionEpoch] = useState(0);

  const [showFinishCard, setShowFinishCard] = useState(false);
  const [confirmCal, setConfirmCal] = useState(true);
  const [actualMinInput, setActualMinInput] = useState(10);
  const [estMinInput, setEstMinInput] = useState(10);

  // Mirror live mutable values in refs so timer loop never reads stale closures.
  const activeTasksRef = useRef(activeTasks);
  const selectedTaskIdRef = useRef(selectedTaskId);
  const durationMinutesRef = useRef(durationMinutes);
  const modeRef = useRef(mode);
  const isBreakRef = useRef(isBreak);
  const remainingRef = useRef(remainingSeconds);
  const elapsedRef = useRef(elapsedSeconds);
  const ambientVolumeRef = useRef(ambientVolume);
  useEffect(() => {
    activeTasksRef.current = activeTasks;
    selectedTaskIdRef.current = selectedTaskId;
    durationMinutesRef.current = durationMinutes;
    modeRef.current = mode;
    isBreakRef.current = isBreak;
    remainingRef.current = remainingSeconds;
    elapsedRef.current = elapsedSeconds;
    ambientVolumeRef.current = ambientVolume;
  }, [activeTasks, selectedTaskId, durationMinutes, mode, isBreak, remainingSeconds, elapsedSeconds, ambientVolume]);

  const setAmbientSound = useCallback((sound: AmbientSoundType) => {
    setAmbientSoundState(sound);
    startAmbientSound(sound, ambientVolumeRef.current);
  }, []);

  const setAmbientVolume = useCallback((vol: number) => {
    const clamped = Math.max(0.05, Math.min(1, vol));
    setAmbientVolumeState(clamped);
    ambientVolumeRef.current = clamped;
    setAmbientSoundVolume(clamped);
  }, []);

  useEffect(() => {
    return () => {
      stopAmbientSound(0.05);
    };
  }, []);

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
    setIsBreak(false);
    setEndingSoon(false);
    endingSoonChimedRef.current = false;
    setAmbientSoundState('off');
    stopAmbientSound(0.2);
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

  const tickAnchorRef = useRef<{ atMs: number; remaining: number; elapsed: number } | null>(null);

  // Sync incoming launch request before paint so entering Focus never flashes stale state.
  useLayoutEffect(() => {
    if (!focusLaunch) return;
    const nextSeconds = focusLaunch.plannedMinutes * 60;
    setSelectedTaskId(focusLaunch.taskId ?? '');
    setFreeformLabel(focusLaunch.taskTitle);
    setStepIndex(focusLaunch.stepIndex);
    setDurationMinutes(focusLaunch.plannedMinutes);
    setRemainingSeconds(nextSeconds);
    remainingRef.current = nextSeconds;
    setMode(focusLaunch.mode);
    setIsBreak(false);
    setEndingSoon(false);
    endingSoonChimedRef.current = false;
    setActiveCrumbId(focusLaunch.fromBreadcrumbId);
    setElapsedSeconds(0);
    elapsedRef.current = 0;
    setParkedInSession(0);
    setShowFinishCard(false);
    setShowCheckIn(false);
    lastCheckInSecRef.current = 0;
    setSessionStartedAt(new Date().toISOString());
    tickAnchorRef.current = { atMs: Date.now(), remaining: nextSeconds, elapsed: 0 };
    setSessionEpoch((e) => e + 1);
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
        !isBreakRef.current &&
        settings.checkInMinutes > 0 &&
        nextRem > 20 &&
        nextElap - lastCheckInSecRef.current >= settings.checkInMinutes * 60
      ) {
        lastCheckInSecRef.current = nextElap;
        setShowCheckIn(true);
        if (settings.soundEnabled) playGentleChime('checkin');
      }

      // Gentle 1-minute transition heads-up for 5m+ focus blocks (never abrupt).
      if (
        !isBreakRef.current &&
        durationMinutesRef.current >= 5 &&
        nextRem > 0 &&
        nextRem <= 60 &&
        !endingSoonChimedRef.current
      ) {
        endingSoonChimedRef.current = true;
        setEndingSoon(true);
        if (settings.soundEnabled) playGentleChime('endingSoon');
      }

      if (nextRem <= 0) {
        setRunning(false);
        setEndingSoon(false);
        setAmbientSoundState('off');
        stopAmbientSound(1.2);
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
  }, [running, sessionEpoch, settings.checkInMinutes, settings.soundEnabled]);

  const selectDuration = useCallback((mins: number, nextMode: 'starter' | 'focus' | 'custom') => {
    const safe = Math.max(1, Math.min(180, Math.round(mins)));
    setRunning(false);
    setIsBreak(false);
    setEndingSoon(false);
    endingSoonChimedRef.current = false;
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

  const startDuration = useCallback((mins: number, nextMode: 'starter' | 'focus' | 'custom') => {
    const safe = Math.max(1, Math.min(180, Math.round(mins)));
    const nextSeconds = safe * 60;
    setIsBreak(false);
    setEndingSoon(false);
    endingSoonChimedRef.current = false;
    setDurationMinutes(safe);
    setMode(nextMode);
    setRemainingSeconds(nextSeconds);
    remainingRef.current = nextSeconds;
    setElapsedSeconds(0);
    elapsedRef.current = 0;
    setParkedInSession(0);
    setSessionStartedAt(new Date().toISOString());
    setShowFinishCard(false);
    setShowCheckIn(false);
    lastCheckInSecRef.current = 0;
    tickAnchorRef.current = { atMs: Date.now(), remaining: nextSeconds, elapsed: 0 };
    setSessionEpoch((e) => e + 1);
    setRunning(true);
  }, []);

  const startBreak = useCallback((mins = 3) => {
    const safe = Math.max(1, Math.min(30, Math.round(mins)));
    const nextSeconds = safe * 60;
    setIsBreak(true);
    setEndingSoon(false);
    endingSoonChimedRef.current = false;
    setDurationMinutes(safe);
    setMode('custom');
    setRemainingSeconds(nextSeconds);
    remainingRef.current = nextSeconds;
    setElapsedSeconds(0);
    elapsedRef.current = 0;
    setParkedInSession(0);
    setSessionStartedAt(new Date().toISOString());
    setShowFinishCard(false);
    setShowCheckIn(false);
    lastCheckInSecRef.current = 0;
    tickAnchorRef.current = { atMs: Date.now(), remaining: nextSeconds, elapsed: 0 };
    setSessionEpoch((e) => e + 1);
    setRunning(true);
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

  const completeQuickOutcome = useCallback(
    async (feeling: 'shorter' | 'right' | 'longer') => {
      const task = activeTasksRef.current.find((t) => t.id === selectedTaskIdRef.current);
      const titleToSave = task?.title ?? (freeformLabel.trim() || 'Quiet focus');
      const baseEst = Math.max(
        1,
        Math.round(estMinInput || task?.estimatedMinutes || durationMinutesRef.current),
      );
      const roundedElapsed = Math.max(1, Math.round(elapsedRef.current / 60));
      const adjustedActual =
        feeling === 'shorter'
          ? roundedElapsed < baseEst
            ? roundedElapsed
            : Math.max(1, Math.round(baseEst * 0.75))
          : feeling === 'longer'
            ? Math.max(baseEst + 5, Math.round(baseEst * 1.4), roundedElapsed)
            : baseEst;
      const shouldCalibrate = Boolean(task) && modeRef.current !== 'starter';

      await logFocusSession({
        taskId: task?.id,
        taskTitle: titleToSave,
        category: task?.category ?? 'other',
        mode: modeRef.current,
        plannedMinutes: durationMinutesRef.current,
        estimatedMinutes: baseEst,
        actualMinutes: adjustedActual,
        confirmedForCalibration: shouldCalibrate,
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
      const resetSec = durationMinutesRef.current * 60;
      setRemainingSeconds(resetSec);
      remainingRef.current = resetSec;
      setSessionStartedAt(null);
      setParkedInSession(0);
      lastCheckInSecRef.current = 0;
      notify(
        shouldCalibrate
          ? `Saved (~${adjustedActual}m) — future guesses will gently adapt.`
          : 'Session saved cleanly.',
      );
    },
    [activeCrumbId, dismissBreadcrumb, estMinInput, freeformLabel, logFocusSession, notify, parkedInSession, sessionStartedAt],
  );

  const skipFinishCard = useCallback(() => {
    setShowFinishCard(false);
    setIsBreak(false);
    setEndingSoon(false);
    endingSoonChimedRef.current = false;
    setElapsedSeconds(0);
    elapsedRef.current = 0;
    const resetSec = durationMinutesRef.current * 60;
    setRemainingSeconds(resetSec);
    remainingRef.current = resetSec;
    setSessionStartedAt(null);
    setParkedInSession(0);
    lastCheckInSecRef.current = 0;
  }, []);

  // Keep browser tab title quietly informative while a timer is active or finished.
  const lastTitleRef = useRef<string>('');
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const nextTitle = running
      ? `${formatTimer(remainingSeconds)} · Pebble`
      : showFinishCard
        ? 'Time’s up · Pebble'
        : DEFAULT_DOCUMENT_TITLE;
    if (nextTitle !== lastTitleRef.current) {
      lastTitleRef.current = nextTitle;
      document.title = nextTitle;
    }
  }, [running, remainingSeconds, showFinishCard]);

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined') {
        document.title = DEFAULT_DOCUMENT_TITLE;
      }
    };
  }, []);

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
      isBreak,
      endingSoon,
      activeCrumbId,
      setActiveCrumbId,
      ambientSound,
      ambientVolume,
      setAmbientSound,
      setAmbientVolume,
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
      sessionEpoch,
      selectDuration,
      startDuration,
      startBreak,
      toggleRun,
      pauseTimer,
      prepareWrapUp,
      saveSessionLog,
      completeQuickOutcome,
      skipFinishCard,
      resetSessionAfterPause,
    }),
    [
      selectedTaskId,
      freeformLabel,
      stepIndex,
      durationMinutes,
      mode,
      isBreak,
      endingSoon,
      activeCrumbId,
      ambientSound,
      ambientVolume,
      setAmbientSound,
      setAmbientVolume,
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
      sessionEpoch,
      selectDuration,
      startDuration,
      startBreak,
      toggleRun,
      pauseTimer,
      prepareWrapUp,
      saveSessionLog,
      completeQuickOutcome,
      skipFinishCard,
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
