import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Pause,
  PauseCircle,
  Play,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { computeCalibration, getCategoryCalibrationStats } from '../lib/calibration';
import { suggestResumeStepLocal } from '../lib/localAssistant';
import { formatRelativeTime } from '../lib/dates';
import { formatMinutes } from '../lib/utils';
import { CATEGORY_LABELS } from '../types';
import { VisualTimerArc } from '../components/VisualTimerArc';
import { Badge, Button, Card } from '../components/ui/Primitives';

const PRESETS = [
  { label: '2m start', minutes: 2, mode: 'starter' as const },
  { label: '5m', minutes: 5, mode: 'focus' as const },
  { label: '10m', minutes: 10, mode: 'focus' as const },
  { label: '15m', minutes: 15, mode: 'focus' as const },
  { label: '25m', minutes: 25, mode: 'focus' as const },
  { label: '45m', minutes: 45, mode: 'focus' as const },
];

const STOP_CHIPS = ['Interrupted', 'Reading instructions', 'Stuck on wording', 'Stepping away'];

export const FocusView: React.FC = () => {
  const {
    tasks,
    focusSessions,
    settings,
    updateSettings,
    captureThoughts,
    toggleTaskStep,
    saveBreadcrumb,
    logFocusSession,
    setView,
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
    running,
    remainingSeconds,
    elapsedSeconds,
    sessionStartedAt,
    parkedInSession,
    incrementParkedInSession,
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
  } = useFocusTimer();

  const activeTasks = useMemo(() => tasks.filter((t) => t.status === 'active'), [tasks]);

  const [customMinutes, setCustomMinutes] = useState<string>('20');
  const [scratchInput, setScratchInput] = useState('');

  // Save breadcrumb drawer state
  const [showPauseDrawer, setShowPauseDrawer] = useState(false);
  const [whereStopped, setWhereStopped] = useState('Interrupted');
  const [nextMicroStep, setNextMicroStep] = useState('');
  const [contextNote, setContextNote] = useState('');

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

  const handleToggleRun = () => {
    toggleRun();
  };

  const handleParkThought = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scratchInput.trim()) return;
    const count = await captureThoughts(scratchInput);
    setScratchInput('');
    incrementParkedInSession(count);
  };

  const openPauseBreadcrumb = () => {
    pauseTimer();
    const suggestion = currentTask
      ? suggestResumeStepLocal(currentTask, stepIndex)
      : `Continue "${freeformLabel}" for 2 quick minutes`;
    setNextMicroStep(suggestion);
    setShowPauseDrawer(true);
  };

  const handleSaveBreadcrumb = async (e: React.FormEvent) => {
    e.preventDefault();
    const titleToSave = currentTask?.title ?? freeformLabel.trim();
    if (!titleToSave) return;
    await saveBreadcrumb({
      taskId: currentTask?.id ?? `freeform_${Date.now()}`,
      taskTitle: titleToSave,
      stepIndex,
      whereStopped: whereStopped.trim() || 'Paused mid-session',
      nextMicroStep: nextMicroStep.trim() || titleToSave,
      contextNote: contextNote.trim() || undefined,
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
    setShowPauseDrawer(false);
    setContextNote('');
    setView('today');
  };

  const handleCompleteNow = () => {
    prepareWrapUp();
  };

  const handleSaveSessionLog = async () => {
    await saveSessionLog();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Focus &amp; Time</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
            See time disappear calmly, park distracting thoughts, or save your exact spot anytime.
          </p>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => void updateSettings({ soundEnabled: !settings.soundEnabled })}
          aria-pressed={settings.soundEnabled}
        >
          {settings.soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          {settings.soundEnabled ? 'Chime on' : 'Chime off'}
        </Button>
      </div>

      {/* Main Distraction-Reduced Canvas */}
      <Card className="space-y-6">
        {/* Task binding */}
        <div className="flex flex-col sm:flex-row gap-3">
          <label className="flex-1 text-xs space-y-1">
            <span style={{ color: 'var(--text-muted)' }}>Working on</span>
            <select
              value={selectedTaskId}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedTaskId(id);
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
              className="w-full rounded-xl px-3 py-2 text-sm"
              style={{
                backgroundColor: 'var(--bg)',
                color: 'var(--text)',
                border: '1px solid var(--border-strong)',
              }}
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
            <label className="flex-1 text-xs space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>Session label</span>
              <input
                type="text"
                value={freeformLabel}
                onChange={(e) => setFreeformLabel(e.target.value)}
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={{
                  backgroundColor: 'var(--bg)',
                  color: 'var(--text)',
                  border: '1px solid var(--border-strong)',
                }}
              />
            </label>
          ) : null}
        </div>

        {/* Highlighted Single Current Micro-Step */}
        {currentTask ? (
          <div
            className="rounded-xl p-4 space-y-2"
            style={{ backgroundColor: 'var(--accent-soft)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                {mode === 'starter' ? '2-minute starter — just this step' : 'Current step'}
              </span>
              {taskCal && taskCal.scope !== 'none' ? (
                <Badge tone="neutral">
                  <Clock size={11} />
                  {taskCal.suggestedMinutes}m calibrated
                </Badge>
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
                  className="mt-1 w-4 h-4 accent-[var(--accent)] cursor-pointer"
                />
                <p className="text-base font-medium leading-snug">{currentStep.text}</p>
              </div>
            ) : (
              <p className="text-base font-medium">{currentTask.title}</p>
            )}
            {currentTask.steps.length > 1 ? (
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  disabled={stepIndex <= 0}
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  className="text-xs disabled:opacity-40 cursor-pointer underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Previous step
                </button>
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {stepIndex + 1}/{currentTask.steps.length}
                </span>
                <button
                  type="button"
                  disabled={stepIndex >= currentTask.steps.length - 1}
                  onClick={() => setStepIndex((i) => Math.min(currentTask.steps.length - 1, i + 1))}
                  className="text-xs disabled:opacity-40 cursor-pointer underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Next step
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Disappearing Arc Visual Timer */}
        <div className="flex flex-col items-center gap-4">
          <VisualTimerArc
            remainingSeconds={remainingSeconds}
            totalSeconds={totalSeconds}
            showNumbers={settings.showTimerNumbers}
          />

          <div className="flex flex-wrap justify-center gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => selectDuration(preset.minutes, preset.mode)}
                className="rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: durationMinutes === preset.minutes ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  color: durationMinutes === preset.minutes ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                {preset.label}
              </button>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number(customMinutes);
                if (parsed >= 1) selectDuration(parsed, 'custom');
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
                className="w-14 rounded-lg px-2 py-1 text-xs tabular-nums"
                style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
              />
              <Button type="submit" variant="ghost" size="sm">
                Set
              </Button>
            </form>
          </div>

          {/* Primary Controls */}
          <div className="flex flex-wrap justify-center gap-2.5">
            <Button variant="primary" size="lg" onClick={handleToggleRun}>
              {running ? <Pause size={18} /> : <Play size={18} />}
              {running ? 'Pause' : elapsedSeconds > 0 && remainingSeconds > 0 ? 'Continue' : 'Start timer'}
            </Button>
            <Button variant="warm" size="lg" onClick={openPauseBreadcrumb}>
              <PauseCircle size={18} />
              Pause &amp; save spot
            </Button>
            {elapsedSeconds >= 10 ? (
              <Button variant="secondary" size="md" onClick={handleCompleteNow}>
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
            )}
          </div>

          <button
            type="button"
            onClick={() => void updateSettings({ showTimerNumbers: !settings.showTimerNumbers })}
            className="text-xs underline cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            {settings.showTimerNumbers ? 'Hide digits (visual arc only)' : 'Show countdown digits'}
          </button>
        </div>

        {/* Quiet Check-In Pacing Card */}
        {showCheckIn ? (
          <div
            className="rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{ backgroundColor: 'var(--warm-soft)' }}
            role="status"
          >
            <p className="text-sm">
              Gentle check-in: still on this step, or want to switch / take a breather?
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
                  openPauseBreadcrumb();
                }}
              >
                Save spot
              </Button>
            </div>
          </div>
        ) : null}

        {/* Inline Distraction Scratchpad */}
        <form onSubmit={handleParkThought} className="pt-4 border-t space-y-2">
          <label htmlFor="focus-scratch" className="text-xs font-medium block" style={{ color: 'var(--text-muted)' }}>
            Distraction scratchpad — park a stray thought without leaving focus
            {parkedInSession > 0 ? ` (${parkedInSession} parked this session)` : ''}
          </label>
          <div className="flex gap-2">
            <input
              id="focus-scratch"
              type="text"
              value={scratchInput}
              onChange={(e) => setScratchInput(e.target.value)}
              placeholder="e.g. remember to buy soap..."
              className="flex-1 rounded-xl px-3.5 py-2 text-sm"
              style={{
                backgroundColor: 'var(--bg)',
                color: 'var(--text)',
                border: '1px solid var(--border-strong)',
              }}
            />
            <Button type="submit" variant="secondary" size="sm" disabled={!scratchInput.trim()}>
              <Plus size={14} />
              Park
            </Button>
          </div>
        </form>
      </Card>

      {/* Pause & Leave Breadcrumb Drawer */}
      {showPauseDrawer ? (
        <Card className="space-y-4">
          <div>
            <h2 className="text-base font-semibold">Save a calm breadcrumb</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              So future-you can pick up in 1 tap instead of reconstructing everything.
            </p>
          </div>

          <form onSubmit={handleSaveBreadcrumb} className="space-y-3">
            <div className="space-y-1.5">
              <span className="text-xs font-medium block">Where I paused</span>
              <div className="flex flex-wrap gap-1.5">
                {STOP_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setWhereStopped(chip)}
                    className="rounded-lg px-2.5 py-1 text-xs cursor-pointer"
                    style={{
                      backgroundColor: whereStopped === chip ? 'var(--warm-soft)' : 'var(--bg-subtle)',
                      color: whereStopped === chip ? 'var(--warm)' : 'var(--text-muted)',
                    }}
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={whereStopped}
                onChange={(e) => setWhereStopped(e.target.value)}
                aria-label="Where I paused"
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
              />
            </div>

            <label className="text-xs space-y-1 block">
              <span className="font-medium">Exact next tiny step</span>
              <input
                type="text"
                value={nextMicroStep}
                onChange={(e) => setNextMicroStep(e.target.value)}
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
              />
            </label>

            <label className="text-xs space-y-1 block">
              <span className="font-medium">Open tabs / file / context (optional)</span>
              <input
                type="text"
                value={contextNote}
                onChange={(e) => setContextNote(e.target.value)}
                placeholder="e.g. auth.ts line 42, or PDF page 12"
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
              />
            </label>

            <div className="flex gap-2">
              <Button type="submit" variant="primary">
                Save spot &amp; return to Today
              </Button>
              <Button variant="ghost" onClick={() => setShowPauseDrawer(false)}>
                Keep going
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {/* Session Wrap-up & Time Calibration Check */}
      {showFinishCard ? (
        <Card className="space-y-4">
          <div>
            <h2 className="text-base font-semibold">Nice pause — how did time compare?</h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              No wrong answer. Logging guess vs. actual helps Pebble suggest kinder time buffers later.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>Original guess (min)</span>
              <input
                type="number"
                min={1}
                max={360}
                value={estMinInput}
                onChange={(e) => setEstMinInput(Number(e.target.value) || 1)}
                className="w-full rounded-xl px-3 py-2 text-sm tabular-nums"
                style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
              />
            </label>
            <label className="text-xs space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>Actual time (min)</span>
              <input
                type="number"
                min={1}
                max={360}
                value={actualMinInput}
                onChange={(e) => setActualMinInput(Number(e.target.value) || 1)}
                className="w-full rounded-xl px-3 py-2 text-sm tabular-nums"
                style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={confirmCal}
              onChange={(e) => setConfirmCal(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            Use this pair to gently calibrate my future time estimates
          </label>
          {mode === 'starter' && !confirmCal ? (
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              2-minute starter blocks are left out by default so they don’t skew full-task time estimates.
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => void handleSaveSessionLog()}>
              Save session
            </Button>
            <Button variant="ghost" onClick={() => setShowFinishCard(false)}>
              Discard
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Time Reality Log & Calibration Summary */}
      <Card subtle className="space-y-4">
        <div>
          <h2 className="text-base font-semibold">Time reality calibration</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Most humans underestimate tasks — seeing your own numbers removes guesswork without blame.
          </p>
        </div>

        {calibrationStats.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            No calibrated sessions yet. Complete and confirm 2 timed sessions to unlock personal multipliers.
          </p>
        ) : (
          <div className="space-y-3">
            {calibrationStats.map((stat) => {
              const maxBar = Math.max(stat.avgEstimated, stat.avgActual, 1);
              return (
                <div key={stat.category} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">
                      {CATEGORY_LABELS[stat.category]} ({stat.sampleCount} logged)
                    </span>
                    <span className="tabular-nums" style={{ color: 'var(--accent)' }}>
                      {stat.medianRatio.toFixed(2)}× typical pace
                    </span>
                  </div>
                  <div className="space-y-1 text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    <div className="flex items-center gap-2">
                      <span className="w-12">Guess</span>
                      <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface)' }}>
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${(stat.avgEstimated / maxBar) * 100}%`, backgroundColor: 'var(--border-strong)' }}
                        />
                      </div>
                      <span className="w-10 text-right">{stat.avgEstimated}m</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-12">Actual</span>
                      <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ backgroundColor: 'var(--surface)' }}>
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${(stat.avgActual / maxBar) * 100}%`, backgroundColor: 'var(--accent)' }}
                        />
                      </div>
                      <span className="w-10 text-right">{stat.avgActual}m</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {focusSessions.length > 0 ? (
          <div className="pt-2 border-t space-y-1.5">
            <p className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Recent sessions
            </p>
            {focusSessions.slice(0, 4).map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate">{s.taskTitle}</span>
                <span className="shrink-0 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {formatMinutes(s.actualMinutes)}
                  {s.estimatedMinutes ? ` vs ${formatMinutes(s.estimatedMinutes)}` : ''} · {formatRelativeTime(s.startedAt)}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    </div>
  );
};
