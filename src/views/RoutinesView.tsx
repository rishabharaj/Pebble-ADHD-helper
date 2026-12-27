import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Leaf,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { getLastNDays, toLocalDateKey } from '../lib/dates';
import { draftRoutineLocal } from '../lib/localAssistant';
import { uid } from '../lib/utils';
import type { Routine } from '../types';
import { Badge, Button, Card } from '../components/ui/Primitives';

export const RoutinesView: React.FC = () => {
  const {
    routines,
    routineLogs,
    activityDays,
    daysSinceLastActive,
    addRoutine,
    updateRoutine,
    deleteRoutine,
    toggleRoutineStep,
    setRoutineMode,
    skipRoutineToday,
    restartRoutineToday,
    setQuickCaptureOpen,
    notify,
  } = usePebble();

  const [newGoal, setNewGoal] = useState('');
  const [range, setRange] = useState<14 | 30>(14);
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const [newStepInputs, setNewStepInputs] = useState<Record<string, string>>({});
  const [stepDrafts, setStepDrafts] = useState<Record<string, string>>({});
  const stepDraftTimersRef = useRef<Map<string, number>>(new Map());
  const stepDraftsRef = useRef<Record<string, { routineId: string; text: string }>>({});
  const routinesRef = useRef<Routine[]>(routines);
  const updateRoutineRef = useRef(updateRoutine);
  const todayKey = toLocalDateKey();

  useEffect(() => {
    routinesRef.current = routines;
    updateRoutineRef.current = updateRoutine;
  }, [routines, updateRoutine]);

  useEffect(() => {
    const timers = stepDraftTimersRef.current;
    const pending = stepDraftsRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
      const byRoutine = new Map<string, Array<{ stepId: string; text: string }>>();
      for (const [stepId, entry] of Object.entries(pending)) {
        const trimmed = entry.text.trim();
        if (!trimmed) continue;
        const list = byRoutine.get(entry.routineId) ?? [];
        list.push({ stepId, text: trimmed });
        byRoutine.set(entry.routineId, list);
      }
      for (const [routineId, edits] of byRoutine.entries()) {
        const routine = routinesRef.current.find((r) => r.id === routineId);
        if (!routine) continue;
        const editMap = new Map(edits.map((e) => [e.stepId, e.text]));
        const changed = routine.steps.some((s) => editMap.has(s.id) && editMap.get(s.id) !== s.text);
        if (!changed) continue;
        void updateRoutineRef.current(routineId, {
          steps: routine.steps.map((s) => (editMap.has(s.id) ? { ...s, text: editMap.get(s.id)! } : s)),
        });
      }
    };
  }, []);

  const commitRoutineStepDraft = async (routine: Routine, stepId: string, text: string) => {
    const timer = stepDraftTimersRef.current.get(stepId);
    if (timer) {
      window.clearTimeout(timer);
      stepDraftTimersRef.current.delete(stepId);
    }
    delete stepDraftsRef.current[stepId];
    const latest = routinesRef.current.find((r) => r.id === routine.id) ?? routine;
    const existing = latest.steps.find((s) => s.id === stepId);
    const trimmed = text.trim();
    if (!existing || !trimmed || existing.text === trimmed) {
      setStepDrafts((prev) => {
        if (!(stepId in prev)) return prev;
        const copy = { ...prev };
        delete copy[stepId];
        return copy;
      });
      return;
    }
    await updateRoutine(latest.id, {
      steps: latest.steps.map((s) => (s.id === stepId ? { ...s, text: trimmed } : s)),
    });
    setStepDrafts((prev) => {
      if (!(stepId in prev)) return prev;
      const copy = { ...prev };
      delete copy[stepId];
      return copy;
    });
  };

  const handleRoutineStepDraftChange = (routine: Routine, stepId: string, text: string) => {
    stepDraftsRef.current[stepId] = { routineId: routine.id, text };
    setStepDrafts((prev) => ({ ...prev, [stepId]: text }));
    const existingTimer = stepDraftTimersRef.current.get(stepId);
    if (existingTimer) window.clearTimeout(existingTimer);
    const id = window.setTimeout(() => {
      const latest = routinesRef.current.find((r) => r.id === routine.id) ?? routine;
      void commitRoutineStepDraft(latest, stepId, text);
    }, 300);
    stepDraftTimersRef.current.set(stepId, id);
  };

  const flushRoutineDrafts = (routine: Routine): Routine => {
    const latest = routinesRef.current.find((r) => r.id === routine.id) ?? routine;
    const updates = new Map<string, string>();
    const clearedIds: string[] = [];
    for (const s of latest.steps) {
      const timer = stepDraftTimersRef.current.get(s.id);
      if (timer) {
        window.clearTimeout(timer);
        stepDraftTimersRef.current.delete(s.id);
      }
      const pending = stepDraftsRef.current[s.id];
      if (pending) {
        delete stepDraftsRef.current[s.id];
        clearedIds.push(s.id);
        const trimmed = pending.text.trim();
        if (trimmed && trimmed !== s.text) updates.set(s.id, trimmed);
      }
    }
    if (clearedIds.length > 0) {
      setStepDrafts((prev) => {
        const copy = { ...prev };
        for (const stepId of clearedIds) delete copy[stepId];
        return copy;
      });
    }
    if (updates.size === 0) return latest;
    const nextSteps = latest.steps.map((s) =>
      updates.has(s.id) ? { ...s, text: updates.get(s.id)! } : s,
    );
    return { ...latest, steps: nextSteps };
  };

  const moveRoutineStep = async (routine: Routine, index: number, dir: -1 | 1) => {
    const flushed = flushRoutineDrafts(routine);
    const target = index + dir;
    if (target < 0 || target >= flushed.steps.length) return;
    const next = [...flushed.steps];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    await updateRoutine(flushed.id, { steps: next });
  };

  const addRoutineStep = async (routine: Routine) => {
    const text = (newStepInputs[routine.id] ?? '').trim();
    if (!text) return;
    const flushed = flushRoutineDrafts(routine);
    await updateRoutine(flushed.id, {
      steps: [...flushed.steps, { id: uid('rstep'), text, isEssential: false, minutesHint: 2 }],
    });
    setNewStepInputs((prev) => ({ ...prev, [routine.id]: '' }));
  };

  const recentDates = useMemo(() => getLastNDays(range), [range]);
  const activityByDate = useMemo(
    () => new Map(activityDays.map((d) => [d.date, d])),
    [activityDays],
  );

  const totals = useMemo(() => {
    let tasksStarted = 0;
    let stepsCompleted = 0;
    let sessionsResumed = 0;
    let thoughtsCaptured = 0;
    let activeDays = 0;
    for (const d of activityDays) {
      tasksStarted += d.tasksStarted;
      stepsCompleted += d.stepsCompleted;
      sessionsResumed += d.sessionsResumed;
      thoughtsCaptured += d.thoughtsCaptured;
      if (d.tasksStarted + d.stepsCompleted + d.sessionsResumed + d.thoughtsCaptured + d.routinesTouched > 0) {
        activeDays += 1;
      }
    }
    return { tasksStarted, stepsCompleted, sessionsResumed, thoughtsCaptured, activeDays };
  }, [activityDays]);

  const handleDraftRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoal.trim()) return;
    const drafted = draftRoutineLocal(newGoal);
    await addRoutine(drafted);
    setNewGoal('');
    notify('Added gentle anchor routine.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Routines &amp; Progress</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
          Anchored to moments, not strict clock alarms. Missed days never erase your progress.
        </p>
      </div>

      {/* Flexible Anchor Routines */}
      <section aria-label="Flexible anchor routines" className="space-y-4">
        {routines.map((routine) => {
          const log = routineLogs.find((l) => l.routineId === routine.id && l.date === todayKey);
          const mode = log?.mode ?? 'full';
          const skipped = log?.skipped ?? false;
          const completedIds = new Set(log?.completedStepIds ?? []);
          const visibleSteps =
            mode === 'essential' ? routine.steps.filter((s) => s.isEssential) : routine.steps;
          const doneCount = visibleSteps.filter((s) => completedIds.has(s.id)).length;

          return (
            <Card key={routine.id} className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold">{routine.title}</h2>
                    <Badge tone="neutral">{routine.anchorLabel}</Badge>
                    {skipped ? <Badge tone="warm">Resting today</Badge> : null}
                  </div>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {skipped
                      ? 'Skipped gently for today — no catch-up required.'
                      : `${doneCount}/${visibleSteps.length} done in ${mode === 'essential' ? 'essentials' : 'full'} mode`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    className="inline-flex rounded-lg p-0.5"
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                    role="group"
                    aria-label={`${routine.title} intensity`}
                  >
                    <button
                      type="button"
                      onClick={() => void setRoutineMode(routine.id, 'essential')}
                      className="rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: mode === 'essential' ? 'var(--surface)' : 'transparent',
                        color: mode === 'essential' ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      Essentials
                    </button>
                    <button
                      type="button"
                      onClick={() => void setRoutineMode(routine.id, 'full')}
                      className="rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer"
                      style={{
                        backgroundColor: mode === 'full' ? 'var(--surface)' : 'transparent',
                        color: mode === 'full' ? 'var(--accent)' : 'var(--text-muted)',
                      }}
                    >
                      Full
                    </button>
                  </div>
                  <Button
                    variant={editingRoutineId === routine.id ? 'warm' : 'ghost'}
                    size="sm"
                    onClick={() => {
                      if (editingRoutineId === routine.id) {
                        const flushed = flushRoutineDrafts(routine);
                        if (flushed !== routine) {
                          void updateRoutine(flushed.id, { steps: flushed.steps });
                        }
                        setEditingRoutineId(null);
                      } else {
                        setEditingRoutineId(routine.id);
                      }
                    }}
                    aria-expanded={editingRoutineId === routine.id}
                    aria-label={`Edit steps for ${routine.title}`}
                  >
                    <Pencil size={14} />
                    {editingRoutineId === routine.id ? 'Done' : 'Edit'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      for (const s of routine.steps) {
                        const timer = stepDraftTimersRef.current.get(s.id);
                        if (timer) {
                          window.clearTimeout(timer);
                          stepDraftTimersRef.current.delete(s.id);
                        }
                        delete stepDraftsRef.current[s.id];
                      }
                      void deleteRoutine(routine.id);
                    }}
                    aria-label={`Delete routine ${routine.title}`}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              </div>

              {editingRoutineId === routine.id ? (
                <div className="space-y-2.5 pt-2 border-t">
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Mark Core steps so Essentials mode stays doable on low-energy days.
                  </p>
                  <ul className="space-y-2">
                    {routine.steps.map((step, idx) => (
                      <li
                        key={step.id}
                        className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl px-3 py-2.5"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      >
                        <input
                          type="text"
                          value={stepDrafts[step.id] ?? step.text}
                          onChange={(e) => handleRoutineStepDraftChange(routine, step.id, e.target.value)}
                          onBlur={(e) => void commitRoutineStepDraft(routine, step.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void commitRoutineStepDraft(
                                routine,
                                step.id,
                                (e.target as HTMLInputElement).value,
                              );
                            }
                          }}
                          aria-label={`Routine step ${idx + 1} text`}
                          className="w-full sm:flex-1 sm:min-w-[140px] bg-transparent text-sm focus:outline-none"
                          style={{ color: 'var(--text)' }}
                        />
                        <div className="flex items-center justify-end gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const flushed = flushRoutineDrafts(routine);
                              void updateRoutine(flushed.id, {
                                steps: flushed.steps.map((s) =>
                                  s.id === step.id ? { ...s, isEssential: !s.isEssential } : s,
                                ),
                              });
                            }}
                            className="rounded-lg px-2 py-1 text-[11px] font-medium cursor-pointer"
                            style={{
                              backgroundColor: step.isEssential ? 'var(--accent-soft)' : 'var(--surface)',
                              color: step.isEssential ? 'var(--accent)' : 'var(--text-muted)',
                              border: '1px solid var(--border)',
                            }}
                          >
                            {step.isEssential ? 'Core' : 'Optional'}
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void moveRoutineStep(routine, idx, -1)}
                            aria-label={`Move routine step ${idx + 1} up`}
                            className="p-1 rounded disabled:opacity-30 cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === routine.steps.length - 1}
                            onClick={() => void moveRoutineStep(routine, idx, 1)}
                            aria-label={`Move routine step ${idx + 1} down`}
                            className="p-1 rounded disabled:opacity-30 cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const timer = stepDraftTimersRef.current.get(step.id);
                              if (timer) {
                                window.clearTimeout(timer);
                                stepDraftTimersRef.current.delete(step.id);
                              }
                              delete stepDraftsRef.current[step.id];
                              setStepDrafts((prev) => {
                                if (!(step.id in prev)) return prev;
                                const copy = { ...prev };
                                delete copy[step.id];
                                return copy;
                              });
                              const flushed = flushRoutineDrafts(routine);
                              void updateRoutine(flushed.id, {
                                steps: flushed.steps.filter((s) => s.id !== step.id),
                              });
                            }}
                            aria-label={`Delete routine step ${idx + 1}`}
                            className="p-1 rounded cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newStepInputs[routine.id] ?? ''}
                      onChange={(e) =>
                        setNewStepInputs((prev) => ({ ...prev, [routine.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void addRoutineStep(routine);
                        }
                      }}
                      placeholder="Add a step to this routine..."
                      aria-label={`Add step to ${routine.title}`}
                      className="flex-1 rounded-xl px-3 py-2 text-sm"
                      style={{
                        backgroundColor: 'var(--bg)',
                        color: 'var(--text)',
                        border: '1px solid var(--border-strong)',
                      }}
                    />
                    <Button variant="secondary" size="sm" onClick={() => void addRoutineStep(routine)}>
                      Add
                    </Button>
                  </div>
                </div>
              ) : !skipped ? (
                <ul className="space-y-2">
                  {visibleSteps.map((step) => {
                    const checked = completedIds.has(step.id);
                    return (
                      <li
                        key={step.id}
                        className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      >
                        <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer text-sm">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => void toggleRoutineStep(routine.id, step.id, mode)}
                            className="w-4 h-4 accent-[var(--accent)] shrink-0"
                          />
                          <span className={checked ? 'line-through opacity-60' : ''}>{step.text}</span>
                        </label>
                        {step.isEssential ? (
                          <Badge tone="accent">Core</Badge>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                {daysSinceLastActive >= 2 || doneCount > 0 ? (
                  <Button variant="secondary" size="sm" onClick={() => void restartRoutineToday(routine.id)}>
                    <RotateCcw size={13} />
                    Restart gently from step 1
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void skipRoutineToday(routine.id, !skipped)}
                >
                  {skipped ? 'Bring back today' : 'Skip today, no pressure'}
                </Button>
                {routine.anchor === 'evening' ? (
                  <Button variant="warm" size="sm" onClick={() => setQuickCaptureOpen(true)}>
                    Unload bedtime thoughts
                  </Button>
                ) : null}
              </div>
            </Card>
          );
        })}

        {/* Create custom flexible routine */}
        <Card subtle>
          <form onSubmit={handleDraftRoutine} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newGoal}
              onChange={(e) => setNewGoal(e.target.value)}
              placeholder="Draft a new anchor routine (e.g., Sunday desk reset, gentle wind-down)..."
              aria-label="New routine goal"
              className="flex-1 rounded-xl px-3.5 py-2 text-sm"
              style={{
                backgroundColor: 'var(--surface)',
                color: 'var(--text)',
                border: '1px solid var(--border-strong)',
              }}
            />
            <Button type="submit" variant="primary" size="sm" disabled={!newGoal.trim()}>
              <Plus size={14} />
              Draft routine
            </Button>
          </form>
        </Card>
      </section>

      {/* Progress Without Pressure */}
      <section aria-label="Progress without pressure" className="space-y-3">
        <Card className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Leaf size={18} style={{ color: 'var(--accent)' }} />
                <h2 className="text-lg font-semibold">Progress without pressure</h2>
              </div>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                No streaks, no resets, no red marks. Empty circles are just rest days — they never erase the ones you showed up for.
              </p>
            </div>
            <div
              className="inline-flex rounded-lg p-0.5"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              {([14, 30] as const).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRange(days)}
                  className="rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: range === days ? 'var(--surface)' : 'transparent',
                    color: range === days ? 'var(--text)' : 'var(--text-muted)',
                  }}
                >
                  {days}d
                </button>
              ))}
            </div>
          </div>

          {/* Rolling presence dots */}
          <div
            className="flex flex-wrap gap-2"
            role="list"
            aria-label={`Presence over the last ${range} days`}
          >
            {recentDates.map((dateKey) => {
              const entry = activityByDate.get(dateKey);
              const score = entry
                ? entry.tasksStarted +
                  entry.stepsCompleted +
                  entry.sessionsResumed +
                  entry.thoughtsCaptured +
                  entry.routinesTouched
                : 0;
              const isToday = dateKey === todayKey;
              return (
                <div
                  key={dateKey}
                  role="listitem"
                  title={score > 0 ? `${dateKey}: showed up (${score} actions)` : `${dateKey}: rest day`}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] tabular-nums"
                  style={{
                    backgroundColor: score >= 5 ? 'var(--accent)' : score > 0 ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                    color: score >= 5 ? 'var(--accent-contrast)' : score > 0 ? 'var(--accent)' : 'var(--text-muted)',
                    border: isToday ? '2px solid var(--warm)' : '1px solid var(--border)',
                  }}
                >
                  {Number(dateKey.slice(-2))}
                </div>
              );
            })}
          </div>

          {/* Cumulative Milestones celebrating starting & resuming */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            {[
              { label: 'Tasks started', value: totals.tasksStarted },
              { label: 'Steps completed', value: totals.stepsCompleted },
              { label: 'Spots resumed', value: totals.sessionsResumed },
              { label: 'Thoughts parked', value: totals.thoughtsCaptured },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl p-3 space-y-0.5"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <div className="text-2xl font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                  {stat.value}
                </div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {stat.label}
                </div>
              </div>
            ))}
          </div>

          <p className="text-xs flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
            <Sparkles size={13} style={{ color: 'var(--accent)' }} />
            You showed up on {totals.activeDays} day{totals.activeDays === 1 ? '' : 's'} total. Resting never deletes them.
          </p>
        </Card>
      </section>
    </div>
  );
};
