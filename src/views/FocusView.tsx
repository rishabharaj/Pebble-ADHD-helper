import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Headphones,
  Pause,
  PauseCircle,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import type { AmbientSoundType } from '../lib/audio';
import { assistBreakDown } from '../lib/aiClient';
import { computeCalibration, getCategoryCalibrationStats } from '../lib/calibration';
import { suggestResumeStepLocal } from '../lib/localAssistant';
import { formatRelativeTime } from '../lib/dates';
import { formatMinutes } from '../lib/utils';
import { CATEGORY_LABELS } from '../types';
import { VisualTimerArc } from '../components/VisualTimerArc';
import { Button, Card, PageCanopy, SheetBody } from '../components/ui/Primitives';

const PRESETS = [
  { label: '2m start', minutes: 2, mode: 'starter' as const },
  { label: '5m', minutes: 5, mode: 'focus' as const },
  { label: '10m', minutes: 10, mode: 'focus' as const },
  { label: '15m', minutes: 15, mode: 'focus' as const },
  { label: '25m', minutes: 25, mode: 'focus' as const },
  { label: '45m', minutes: 45, mode: 'focus' as const },
];

const AMBIENT_SOUNDS: Array<{ id: AmbientSoundType; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'brown', label: 'Brown noise' },
  { id: 'pink', label: 'Pink noise' },
  { id: 'rain', label: 'Soft rain' },
];

export const FocusView: React.FC = () => {
  const {
    tasks,
    focusSessions,
    settings,
    updateSettings,
    captureThoughts,
    toggleTaskStep,
    replaceTaskSteps,
    markTaskDone,
    saveBreadcrumb,
    logFocusSession,
    setView,
    notify,
  } = usePebble();

  const {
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
    showCheckIn,
    dismissCheckIn,
    showFinishCard,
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
  } = useFocusTimer();

  const activeTasks = useMemo(() => tasks.filter((t) => t.status === 'active'), [tasks]);

  const [customMinutes, setCustomMinutes] = useState<string>('20');
  const [scratchInput, setScratchInput] = useState('');
  const [showControlsWhileRunning, setShowControlsWhileRunning] = useState(false);
  const [showExactMinutes, setShowExactMinutes] = useState(false);
  const [estMinDraft, setEstMinDraft] = useState<string>(String(estMinInput));
  const [actualMinDraft, setActualMinDraft] = useState<string>(String(actualMinInput));
  const [showHistory, setShowHistory] = useState(false);
  const [breakingDown, setBreakingDown] = useState(false);

  const parsedCustomMinutes = Number(customMinutes);
  const customMinutesValid =
    customMinutes.trim() !== '' && Number.isFinite(parsedCustomMinutes) && parsedCustomMinutes >= 1;

  useEffect(() => {
    setEstMinDraft(String(estMinInput));
  }, [estMinInput]);

  useEffect(() => {
    setActualMinDraft(String(actualMinInput));
  }, [actualMinInput]);

  useEffect(() => {
    setShowControlsWhileRunning(false);
    setShowExactMinutes(false);
  }, [sessionEpoch]);

  const currentTask = useMemo(
    () => activeTasks.find((t) => t.id === selectedTaskId) ?? null,
    [activeTasks, selectedTaskId],
  );

  const currentStep = currentTask?.steps[stepIndex] ?? null;
  const totalSeconds = Math.max(60, durationMinutes * 60);
  const calibrationStats = useMemo(() => getCategoryCalibrationStats(focusSessions), [focusSessions]);
  const taskCal = useMemo(() => {
    if (!currentTask) return null;
    return computeCalibration(focusSessions, currentTask.estimatedMinutes, currentTask.category);
  }, [currentTask, focusSessions]);

  const isQuiet = running && !showControlsWhileRunning;

  const handleParkThought = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scratchInput.trim()) return;
    const count = await captureThoughts(scratchInput);
    setScratchInput('');
    incrementParkedInSession(count);
  };

  const handleInstantPauseAndSave = async () => {
    pauseTimer();
    setAmbientSound('off');
    const titleToSave = currentTask?.title ?? (freeformLabel.trim() || 'Quiet focus');
    const suggestedNext = currentTask
      ? suggestResumeStepLocal(currentTask, stepIndex)
      : `Continue "${titleToSave}" for 2 quick minutes`;
    await saveBreadcrumb({
      taskId: currentTask?.id ?? `freeform_${Date.now()}`,
      taskTitle: titleToSave,
      stepIndex,
      whereStopped: currentStep && currentTask
        ? `Step ${stepIndex + 1} of ${currentTask.steps.length}`
        : 'Paused mid-session',
      nextMicroStep: suggestedNext,
    });
    if (elapsedSeconds >= 30) {
      await logFocusSession({
        taskId: currentTask?.id,
        taskTitle: titleToSave,
        category: currentTask?.category ?? 'other',
        mode,
        plannedMinutes: durationMinutes,
        estimatedMinutes: currentTask?.estimatedMinutes,
        actualMinutes: Math.max(1, Math.round((elapsedSeconds / 60) * 10) / 10),
        confirmedForCalibration: false,
        outcome: 'paused',
        thoughtsParked: parkedInSession,
        startedAt: sessionStartedAt ?? new Date().toISOString(),
        endedAt: new Date().toISOString(),
      });
    }
    resetSessionAfterPause();
    setShowControlsWhileRunning(false);
    setView('today');
  };

  const handleQuickCalOutcome = async (feeling: 'shorter' | 'right' | 'longer') => {
    await completeQuickOutcome(feeling);
    setShowExactMinutes(false);
  };

  const handleBreakDownCurrentTask = async () => {
    if (!currentTask) return;
    setBreakingDown(true);
    try {
      const res = await assistBreakDown(currentTask.title, 3, settings, currentTask.notes);
      await replaceTaskSteps(currentTask.id, res.data);
      setStepIndex(0);
      notify(`Broke into ${res.data.length} tiny steps (${res.modelLabel}).`);
    } finally {
      setBreakingDown(false);
    }
  };

  const allStepsChecked = Boolean(
    currentTask && currentTask.steps.length > 0 && currentTask.steps.every((s) => s.done),
  );
  const canPauseAndSave =
    running || elapsedSeconds > 0 || parkedInSession > 0 || Boolean(selectedTaskId);

  const handleSaveExactLog = async () => {
    await saveSessionLog();
    setShowExactMinutes(false);
  };

  return (
    <div className="space-y-4">
      <PageCanopy
        compact
        title="Focus & Time"
        action={
          <div className="flex items-center gap-2">
            {running ? (
              <Button
                variant="glass"
                size="sm"
                onClick={() => setShowControlsWhileRunning((v) => !v)}
              >
                <SlidersHorizontal size={14} />
                {showControlsWhileRunning ? 'Quiet view' : 'Adjust'}
              </Button>
            ) : null}
            <Button
              variant="glass"
              size="sm"
              onClick={() => void updateSettings({ soundEnabled: !settings.soundEnabled })}
              aria-pressed={settings.soundEnabled}
            >
              {settings.soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              {settings.soundEnabled ? 'Chime on' : 'Chime off'}
            </Button>
          </div>
        }
      >
        <div className="pebble-glass p-4 min-h-[76px] flex flex-col justify-center">
          {!isQuiet ? (
            <div className="flex flex-col sm:flex-row gap-2">
              <label className="flex-1 min-w-0">
                <span className="sr-only">Working on</span>
                <select
                  value={selectedTaskId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedTaskId(id);
                    setActiveCrumbId(undefined);
                    const t = activeTasks.find((item) => item.id === id);
                    if (t) {
                      setFreeformLabel(t.title);
                      setStepIndex(Math.max(0, t.steps.findIndex((s) => !s.done)));
                    } else {
                      setFreeformLabel('Quiet focus');
                      setStepIndex(0);
                    }
                  }}
                  aria-label="Choose task for focus session"
                  className="pebble-glass-input w-full px-3 py-2"
                >
                  <option value="">Freeform quiet session</option>
                  {activeTasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>

              {!selectedTaskId ? (
                <label className="flex-1 min-w-0">
                  <span className="sr-only">Session label</span>
                  <input
                    type="text"
                    value={freeformLabel}
                    onChange={(e) => setFreeformLabel(e.target.value)}
                    placeholder="Session label"
                    className="pebble-glass-input w-full px-3 py-2"
                  />
                </label>
              ) : null}
            </div>
          ) : null}

          {isBreak ? (
            <div className="text-center space-y-1">
              <p className="type-heading inline-flex items-center justify-center gap-2">
                <Coffee size={18} style={{ color: 'var(--accent)' }} />
                Gentle transition break
              </p>
              <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                Sip water, drop your shoulders, look away from the screen — no scroll trap.
              </p>
            </div>
          ) : currentTask ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="type-meta font-semibold" style={{ color: 'var(--accent)' }}>
                  {mode === 'starter' ? '2-minute starter — just this step' : 'Current step'}
                </span>
                {!isQuiet && taskCal && taskCal.scope !== 'none' ? (
                  <span className="type-meta tabular-nums inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                    <Clock size={12} />
                    {taskCal.suggestedMinutes}m calibrated
                  </span>
                ) : null}
              </div>
              {currentStep ? (
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={currentStep.done}
                    onChange={() => {
                      const wasDone = currentStep.done;
                      void toggleTaskStep(currentTask.id, currentStep.id);
                      if (!wasDone) {
                        const nextIdx = currentTask.steps.findIndex((s, i) => i > stepIndex && !s.done);
                        if (nextIdx >= 0) setStepIndex(nextIdx);
                      }
                    }}
                    aria-label={`Complete step "${currentStep.text}"`}
                    className="pebble-checkbox mt-0.5"
                  />
                  <p className="type-body font-medium">{currentStep.text}</p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="type-body font-medium">{currentTask.title}</p>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={breakingDown}
                    onClick={() => void handleBreakDownCurrentTask()}
                  >
                    <Sparkles size={14} />
                    {breakingDown ? 'Breaking down...' : 'Stuck? Break into tiny steps'}
                  </Button>
                </div>
              )}
              {allStepsChecked && currentTask ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t pebble-divider">
                  <span className="type-meta font-semibold" style={{ color: 'var(--accent)' }}>
                    All steps checked off.
                  </span>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      void markTaskDone(currentTask.id);
                      resetSessionAfterPause();
                    }}
                  >
                    <Check size={14} />
                    Mark task done
                  </Button>
                </div>
              ) : null}
              {currentTask.steps.length > 1 ? (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={stepIndex <= 0}
                    onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                    className="type-meta font-medium disabled:opacity-40 cursor-pointer underline underline-offset-2"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Previous step
                  </button>
                  <span className="type-meta tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {stepIndex + 1}/{currentTask.steps.length}
                  </span>
                  <button
                    type="button"
                    disabled={stepIndex >= currentTask.steps.length - 1}
                    onClick={() => setStepIndex((i) => Math.min(currentTask.steps.length - 1, i + 1))}
                    className="type-meta font-medium disabled:opacity-40 cursor-pointer underline underline-offset-2"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Next step
                  </button>
                </div>
              ) : null}
            </div>
          ) : isQuiet ? (
            <p className="text-center type-heading leading-[44px] truncate">{freeformLabel}</p>
          ) : null}
        </div>
      </PageCanopy>

      <SheetBody className="space-y-4">
        {/* Frosted Tactile Visual Timer + Controls (locked geometry: zero layout shift on Start) */}
        <Card className="p-4 sm:p-6 space-y-4">
          <div className="flex flex-col items-center gap-4">
            <VisualTimerArc
              remainingSeconds={remainingSeconds}
              totalSeconds={totalSeconds}
              showNumbers={settings.showTimerNumbers}
            />

            <div className="min-h-[36px] flex flex-wrap justify-center items-center gap-2">
              {!isQuiet ? (
                <>
                  {PRESETS.map((preset) => {
                    const selected = durationMinutes === preset.minutes;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => selectDuration(preset.minutes, preset.mode)}
                        className="type-meta rounded-full px-3 min-h-[36px] font-medium cursor-pointer transition-colors"
                        style={{
                          backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          color: selected ? 'var(--accent)' : 'var(--text-muted)',
                          border: `1px solid ${selected ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
                        }}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  <form
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!customMinutesValid) return;
                      const clamped = Math.max(1, Math.min(180, Math.round(parsedCustomMinutes)));
                      selectDuration(clamped, 'custom');
                      setCustomMinutes(String(clamped));
                    }}
                    className="inline-flex items-center gap-1"
                  >
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={customMinutes}
                      onChange={(e) => setCustomMinutes(e.target.value)}
                      aria-label="Custom minutes"
                      className="pebble-input w-16 px-2 py-1 text-center tabular-nums"
                      style={{ minHeight: 36, fontSize: 'var(--text-meta)' }}
                    />
                    <Button type="submit" variant="ghost" size="sm" disabled={!customMinutesValid}>
                      Set
                    </Button>
                  </form>
                </>
              ) : (
                <span
                  className="type-meta text-center"
                  role={endingSoon ? 'status' : undefined}
                  style={{ color: endingSoon ? 'var(--warm)' : 'var(--text-muted)' }}
                >
                  {isBreak
                    ? 'Resting — timer will chime gently when break wraps up'
                    : endingSoon
                      ? 'About 1 minute left — start wrapping up this step gently'
                      : 'Quiet mode active — tap Adjust above to change time'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" size="lg" onClick={toggleRun}>
                {running ? <Pause size={18} /> : <Play size={18} />}
                {running ? 'Pause' : elapsedSeconds > 0 && remainingSeconds > 0 ? 'Continue' : 'Start timer'}
              </Button>
              {canPauseAndSave ? (
                <Button variant="warm" size="lg" onClick={() => void handleInstantPauseAndSave()}>
                  <PauseCircle size={18} />
                  Pause &amp; save spot
                </Button>
              ) : null}
              {!isQuiet ? (
                elapsedSeconds >= 10 ? (
                  <Button variant="secondary" size="md" onClick={prepareWrapUp}>
                    <Check size={16} />
                    Wrap up
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="md"
                    onClick={() => selectDuration(durationMinutes, mode)}
                    aria-label="Reset timer"
                  >
                    <RotateCcw size={16} />
                    Reset
                  </Button>
                )
              ) : null}
            </div>

            <div className="min-h-[20px] flex items-center justify-center">
              {!isQuiet ? (
                <button
                  type="button"
                  onClick={() => void updateSettings({ showTimerNumbers: !settings.showTimerNumbers })}
                  className="type-meta underline underline-offset-4 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {settings.showTimerNumbers ? 'Hide digits (visual arc only)' : 'Show countdown digits'}
                </button>
              ) : null}
            </div>
          </div>

          {showCheckIn ? (
            <div
              className="pebble-surface-warm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              role="status"
            >
              <p className="type-body font-medium">
                Gentle check-in: still on this step, or want to save your spot?
              </p>
              <div className="flex gap-2 shrink-0">
                <Button variant="primary" size="sm" onClick={dismissCheckIn}>
                  Still with it
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    dismissCheckIn();
                    void handleInstantPauseAndSave();
                  }}
                >
                  Save spot
                </Button>
              </div>
            </div>
          ) : null}

          {/* 100% Offline Web Audio Ambient Focus Soundscapes */}
          <div className="pt-4 border-t pebble-divider space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className="type-meta font-medium inline-flex items-center gap-1.5"
                style={{ color: 'var(--text-muted)' }}
              >
                <Headphones size={14} aria-hidden="true" />
                Offline focus audio (Web Audio, $0)
              </span>
              {ambientSound !== 'off' ? (
                <label className="inline-flex items-center gap-2 type-meta" style={{ color: 'var(--text-muted)' }}>
                  <span>Volume</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={ambientVolume}
                    onChange={(e) => setAmbientVolume(Number(e.target.value))}
                    aria-label="Focus audio volume"
                    className="pebble-range w-24"
                  />
                </label>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Ambient focus sound">
              {AMBIENT_SOUNDS.map((sound) => {
                const active = ambientSound === sound.id;
                return (
                  <button
                    key={sound.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAmbientSound(sound.id)}
                    className="type-meta rounded-full px-3 min-h-[36px] font-medium cursor-pointer transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      color: active ? 'var(--accent)' : 'var(--text-muted)',
                      border: `1px solid ${active ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
                    }}
                  >
                    {sound.label}
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleParkThought} className="pt-4 border-t pebble-divider space-y-2">
            <label
              htmlFor="focus-scratch"
              className="type-meta font-medium block"
              style={{ color: 'var(--text-muted)' }}
            >
              Distraction scratchpad — park a stray thought without leaving focus
              {parkedInSession > 0 ? ` (${parkedInSession} parked this session)` : ''}
            </label>
            <div className="flex gap-2">
              <input
                id="focus-scratch"
                type="text"
                value={scratchInput}
                onChange={(e) => setScratchInput(e.target.value)}
                placeholder="Remember to buy soap"
                className="pebble-input flex-1 min-w-0 px-3 sm:px-4 py-2"
              />
              <Button type="submit" variant="secondary" size="md" disabled={!scratchInput.trim()}>
                <Plus size={16} />
                Park
              </Button>
            </div>
          </form>
        </Card>

      {/* Wrap-Up Card */}
      {showFinishCard ? (
        isBreak ? (
          <Card tone="accent" className="space-y-4">
            <div className="space-y-1">
              <h2 className="type-heading">Break complete — nice reset.</h2>
              <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                Ready for one tiny 2-minute step, or done for now?
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm" onClick={() => startDuration(2, 'starter')}>
                <Play size={14} />
                Start 2m starter
              </Button>
              <Button variant="secondary" size="sm" onClick={skipFinishCard}>
                Done for now
              </Button>
            </div>
          </Card>
        ) : mode === 'starter' ? (
          <Card tone="accent" className="space-y-4">
            <div className="space-y-1">
              <h2 className="type-heading">You crossed the starting line.</h2>
              <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                Stopping right here completely counts — or keep going if momentum kicked in.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm" onClick={() => startDuration(5, 'focus')}>
                <Play size={14} />
                Keep going (5m)
              </Button>
              <Button variant="warm" size="sm" onClick={() => startBreak(3)}>
                <Coffee size={14} />
                3m stretch break
              </Button>
              <Button variant="secondary" size="sm" onClick={skipFinishCard}>
                Done for now
              </Button>
            </div>
          </Card>
        ) : (
          <Card tone="anchor" className="space-y-4">
            <div className="space-y-1">
              <h2 className="type-heading">Nice pause — how did that time feel?</h2>
              <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                One tap helps Pebble suggest kinder time buffers later — or take a bounded 3m break.
              </p>
            </div>
            {!showExactMinutes ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" onClick={() => void handleQuickCalOutcome('shorter')}>
                  Finished sooner
                </Button>
                <Button variant="primary" size="sm" onClick={() => void handleQuickCalOutcome('right')}>
                  About right
                </Button>
                <Button variant="warm" size="sm" onClick={() => void handleQuickCalOutcome('longer')}>
                  Took longer
                </Button>
                <Button variant="secondary" size="sm" onClick={() => startBreak(3)}>
                  <Coffee size={14} />
                  3m stretch break
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setShowExactMinutes(true)}>
                  Adjust minutes
                </Button>
                <Button variant="ghost" size="sm" onClick={skipFinishCard}>
                  Skip
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <label className="type-meta space-y-1 block">
                    <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
                      Original guess (min)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={360}
                      value={estMinDraft}
                      onChange={(e) => {
                        setEstMinDraft(e.target.value);
                        const n = Number(e.target.value);
                        if (Number.isFinite(n) && n >= 1) setEstMinInput(Math.min(360, Math.round(n)));
                      }}
                      onBlur={() => {
                        const clamped = Math.max(1, Math.min(360, Math.round(Number(estMinDraft)) || 1));
                        setEstMinInput(clamped);
                        setEstMinDraft(String(clamped));
                      }}
                      className="pebble-input w-full px-3 py-2 tabular-nums"
                    />
                  </label>
                  <label className="type-meta space-y-1 block">
                    <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
                      Actual time (min)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={360}
                      value={actualMinDraft}
                      onChange={(e) => {
                        setActualMinDraft(e.target.value);
                        const n = Number(e.target.value);
                        if (Number.isFinite(n) && n >= 1) setActualMinInput(Math.min(360, Math.round(n)));
                      }}
                      onBlur={() => {
                        const clamped = Math.max(1, Math.min(360, Math.round(Number(actualMinDraft)) || 1));
                        setActualMinInput(clamped);
                        setActualMinDraft(String(clamped));
                      }}
                      className="pebble-input w-full px-3 py-2 tabular-nums"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 type-meta cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmCal}
                    onChange={(e) => setConfirmCal(e.target.checked)}
                    className="pebble-checkbox"
                  />
                  Use this pair to gently calibrate future estimates
                </label>
                <div className="flex gap-2">
                  <Button variant="primary" size="sm" onClick={() => void handleSaveExactLog()}>
                    Save session
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setShowExactMinutes(false)}>
                    Back
                  </Button>
                </div>
              </div>
            )}
          </Card>
        )
      ) : null}

      {/* Collapsed-by-default Time Reality Calibration History */}
      {!isQuiet ? (
        <Card tone="subtle" className="space-y-4">
          <button
            type="button"
            onClick={() => setShowHistory((open) => !open)}
            aria-expanded={showHistory}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div>
              <h2 className="type-body font-semibold">Time reality history</h2>
              <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                {calibrationStats.length > 0
                  ? `${calibrationStats.reduce((n, s) => n + s.sampleCount, 0)} calibrated sessions saved`
                  : 'Optional — quiet insights appear after 2 confirmed sessions.'}
              </p>
            </div>
            {showHistory ? (
              <ChevronUp size={18} style={{ color: 'var(--text-muted)' }} />
            ) : (
              <ChevronDown size={18} style={{ color: 'var(--text-muted)' }} />
            )}
          </button>

          {showHistory ? (
            <div className="space-y-4 pt-4 border-t pebble-divider">
              {calibrationStats.length === 0 ? (
                <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                  No calibrated sessions yet. Tap one quick feeling after a focus session whenever you like.
                </p>
              ) : (
                <div className="space-y-4">
                  {calibrationStats.map((stat) => {
                    const maxBar = Math.max(stat.avgEstimated, stat.avgActual, 1);
                    return (
                      <div key={stat.category} className="space-y-2">
                        <div className="flex items-center justify-between type-meta">
                          <span className="font-semibold">
                            {CATEGORY_LABELS[stat.category]} ({stat.sampleCount} logged)
                          </span>
                          <span className="tabular-nums font-semibold" style={{ color: 'var(--accent)' }}>
                            {stat.medianRatio.toFixed(2)}× typical pace
                          </span>
                        </div>
                        <div className="space-y-1 type-meta tabular-nums" style={{ color: 'var(--text-muted)' }}>
                          <div className="flex items-center gap-2">
                            <span className="w-12">Guess</span>
                            <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface)' }}>
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${(stat.avgEstimated / maxBar) * 100}%`,
                                  backgroundColor: 'var(--border-strong)',
                                }}
                              />
                            </div>
                            <span className="w-12 text-right">{stat.avgEstimated}m</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="w-12">Actual</span>
                            <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface)' }}>
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${(stat.avgActual / maxBar) * 100}%`,
                                  backgroundColor: 'var(--accent)',
                                }}
                              />
                            </div>
                            <span className="w-12 text-right">{stat.avgActual}m</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {focusSessions.length > 0 ? (
                <div className="pt-4 border-t pebble-divider space-y-2">
                  <p className="type-meta font-semibold" style={{ color: 'var(--text-muted)' }}>
                    Recent sessions
                  </p>
                  {focusSessions.slice(0, 4).map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-2 type-meta rounded-[12px] px-4 py-2"
                      style={{ backgroundColor: 'var(--surface)' }}
                    >
                      <span className="truncate font-medium">{s.taskTitle}</span>
                      <span className="shrink-0 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        {formatMinutes(s.actualMinutes)}
                        {s.estimatedMinutes ? ` vs ${formatMinutes(s.estimatedMinutes)}` : ''} · {formatRelativeTime(s.startedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </Card>
      ) : null}
      </SheetBody>
    </div>
  );
};
