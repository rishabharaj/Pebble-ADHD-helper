import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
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
import { AutoResizeTextarea, Badge, Button, Card, PageCanopy, SheetBody } from '../components/ui/Primitives';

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
    setAllRoutinesMode,
    skipRoutineToday,
    restartRoutineToday,
    setQuickCaptureOpen,
    notify,
  } = usePebble();

  const [newGoal, setNewGoal] = useState('');
  const [range, setRange] = useState<14 | 30>(14);
  const [editingRoutineId, setEditingRoutineId] = useState<string | null>(null);
  const [routineMetaDraft, setRoutineMetaDraft] = useState<{ title: string; anchorLabel: string } | null>(null);
  const [showProgress, setShowProgress] = useState(false);
  const [expandedRoutineIds, setExpandedRoutineIds] = useState<Set<string> | null>(null);
  const [newStepInputs, setNewStepInputs] = useState<Record<string, string>>({});
  const [stepDrafts, setStepDrafts] = useState<Record<string, string>>({});
  const stepDraftTimersRef = useRef<Map<string, number>>(new Map());
  const stepDraftsRef = useRef<Record<string, { routineId: string; text: string }>>({});
  const routinesRef = useRef<Routine[]>(routines);
  const updateRoutineRef = useRef(updateRoutine);
  const editingRoutineIdRef = useRef<string | null>(editingRoutineId);
  const routineMetaDraftRef = useRef<{ title: string; anchorLabel: string } | null>(routineMetaDraft);
  const todayKey = toLocalDateKey();

  useEffect(() => {
    routinesRef.current = routines;
    updateRoutineRef.current = updateRoutine;
    editingRoutineIdRef.current = editingRoutineId;
    routineMetaDraftRef.current = routineMetaDraft;
  }, [routines, updateRoutine, editingRoutineId, routineMetaDraft]);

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
      const metaRoutineId = editingRoutineIdRef.current;
      const metaDraft = routineMetaDraftRef.current;
      const routineIds = new Set<string>(byRoutine.keys());
      if (metaRoutineId && metaDraft) routineIds.add(metaRoutineId);

      for (const routineId of routineIds) {
        const routine = routinesRef.current.find((r) => r.id === routineId);
        if (!routine) continue;
        const patch: Partial<Routine> = {};
        const edits = byRoutine.get(routineId);
        if (edits && edits.length > 0) {
          const editMap = new Map(edits.map((e) => [e.stepId, e.text]));
          if (routine.steps.some((s) => editMap.has(s.id) && editMap.get(s.id) !== s.text)) {
            patch.steps = routine.steps.map((s) =>
              editMap.has(s.id) ? { ...s, text: editMap.get(s.id)! } : s,
            );
          }
        }
        if (routineId === metaRoutineId && metaDraft) {
          const nextTitle = metaDraft.title.trim();
          const nextAnchor = metaDraft.anchorLabel.trim();
          if (nextTitle && nextTitle !== routine.title) patch.title = nextTitle;
          if (nextAnchor && nextAnchor !== routine.anchorLabel) patch.anchorLabel = nextAnchor;
        }
        if (Object.keys(patch).length > 0) {
          void updateRoutineRef.current(routineId, patch);
        }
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
    const savePromise = updateRoutine(latest.id, {
      steps: latest.steps.map((s) => (s.id === stepId ? { ...s, text: trimmed } : s)),
    });
    setStepDrafts((prev) => {
      if (!(stepId in prev) || stepId in stepDraftsRef.current) return prev;
      const copy = { ...prev };
      delete copy[stepId];
      return copy;
    });
    await savePromise;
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

  const flushRoutineDrafts = (routine: Routine): { routine: Routine; changed: boolean } => {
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
    if (updates.size === 0) return { routine: latest, changed: false };
    const nextSteps = latest.steps.map((s) =>
      updates.has(s.id) ? { ...s, text: updates.get(s.id)! } : s,
    );
    return { routine: { ...latest, steps: nextSteps }, changed: true };
  };

  const moveRoutineStep = async (routine: Routine, index: number, dir: -1 | 1) => {
    const { routine: flushed } = flushRoutineDrafts(routine);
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
    const { routine: flushed } = flushRoutineDrafts(routine);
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
    const prevExpanded = routinesRef.current.filter((r) => isRoutineExpanded(r)).map((r) => r.id);
    const drafted = draftRoutineLocal(newGoal);
    const created = await addRoutine(drafted);
    setExpandedRoutineIds((prev) => {
      const base = prev !== null ? new Set(prev) : new Set(prevExpanded);
      base.add(created.id);
      return base;
    });
    setNewGoal('');
    notify('Added gentle anchor routine.');
  };

  const defaultAnchor = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'morning';
    if (hour < 18) return 'midday';
    return 'evening';
  }, []);

  const allEssentialsToday = useMemo(() => {
    if (routines.length === 0) return false;
    return routines.every((r) => {
      const log = routineLogs.find((l) => l.routineId === r.id && l.date === todayKey);
      return log?.mode === 'essential';
    });
  }, [routineLogs, routines, todayKey]);

  const isRoutineExpanded = (routine: Routine) => {
    if (editingRoutineId === routine.id) return true;
    if (expandedRoutineIds !== null) return expandedRoutineIds.has(routine.id);
    if (routine.anchor === defaultAnchor) return true;
    return !routines.some((r) => r.anchor === defaultAnchor) && routines[0]?.id === routine.id;
  };

  const finishEditingRoutine = (routine: Routine) => {
    const { routine: flushed, changed } = flushRoutineDrafts(routine);
    const patch: Partial<Routine> = {};
    if (changed) patch.steps = flushed.steps;
    if (routineMetaDraft) {
      const nextTitle = routineMetaDraft.title.trim();
      const nextAnchor = routineMetaDraft.anchorLabel.trim();
      if (nextTitle && nextTitle !== routine.title) patch.title = nextTitle;
      if (nextAnchor && nextAnchor !== routine.anchorLabel) patch.anchorLabel = nextAnchor;
    }
    if (Object.keys(patch).length > 0) {
      void updateRoutine(flushed.id, patch);
    }
    setEditingRoutineId(null);
    setRoutineMetaDraft(null);
  };

  const toggleRoutineExpanded = (routine: Routine) => {
    setExpandedRoutineIds((prev) => {
      const base =
        prev !== null
          ? new Set(prev)
          : new Set(routines.filter((r) => isRoutineExpanded(r)).map((r) => r.id));
      if (base.has(routine.id)) base.delete(routine.id);
      else base.add(routine.id);
      return base;
    });
  };

  return (
    <div className="space-y-6">
      <PageCanopy
        title="Routines"
        subtitle="Only the anchor for right now is open. Missed days never erase anything."
        action={
          routines.length > 0 ? (
            <Button
              variant={allEssentialsToday ? 'primary' : 'glass'}
              size="sm"
              aria-pressed={allEssentialsToday}
              onClick={() => void setAllRoutinesMode(allEssentialsToday ? 'full' : 'essential')}
            >
              <Leaf size={14} />
              {allEssentialsToday ? 'Low-energy day on' : 'Low-energy day'}
            </Button>
          ) : undefined
        }
      >
        <div className="pebble-glass p-4 sm:p-6">
          <form onSubmit={handleDraftRoutine} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newGoal}
              onChange={(e) => setNewGoal(e.target.value)}
              placeholder="Draft a new anchor routine (e.g., Sunday desk reset)"
              aria-label="New routine goal"
              className="pebble-input flex-1 px-4 py-2 min-h-[44px]"
            />
            <Button type="submit" variant="primary" size="md" disabled={!newGoal.trim()}>
              <Plus size={16} />
              Draft routine
            </Button>
          </form>
        </div>
      </PageCanopy>

      <SheetBody>
      {/* Flexible Anchor Routines */}
      <section aria-label="Flexible anchor routines" className="space-y-4">
        {routines.length === 0 ? (
          <Card tone="subtle" className="text-center py-8 space-y-2">
            <p className="type-body font-semibold">No routines right now</p>
            <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
              Draft a gentle anchor below whenever one feels useful — or leave this space empty.
            </p>
          </Card>
        ) : null}

        {routines.map((routine) => {
          const log = routineLogs.find((l) => l.routineId === routine.id && l.date === todayKey);
          const mode = log?.mode ?? 'full';
          const skipped = log?.skipped ?? false;
          const completedIds = new Set(log?.completedStepIds ?? []);
          const visibleSteps =
            mode === 'essential' ? routine.steps.filter((s) => s.isEssential) : routine.steps;
          const doneCount = visibleSteps.filter((s) => completedIds.has(s.id)).length;
          const progressPct =
            visibleSteps.length > 0 ? Math.round((doneCount / visibleSteps.length) * 100) : 0;
          const expanded = isRoutineExpanded(routine);

          if (!expanded) {
            return (
              <Card key={routine.id} tone="subtle" className="p-4">
                <button
                  type="button"
                  onClick={() => toggleRoutineExpanded(routine)}
                  aria-expanded={false}
                  className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="type-body font-semibold">{routine.title}</span>
                    <Badge tone="neutral">{routine.anchorLabel}</Badge>
                    <span className="type-meta tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {skipped ? 'Resting today' : `${doneCount}/${visibleSteps.length} · ${mode === 'essential' ? 'essentials' : 'full'}`}
                    </span>
                  </div>
                  <ChevronDown size={18} style={{ color: 'var(--text-muted)' }} className="shrink-0" />
                </button>
              </Card>
            );
          }

          return (
            <Card key={routine.id} className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="type-heading">{routine.title}</h2>
                    <Badge tone="neutral">{routine.anchorLabel}</Badge>
                    {skipped ? <Badge tone="warm">Resting today</Badge> : null}
                  </div>
                  <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                    {skipped
                      ? 'Skipped gently for today — no catch-up required.'
                      : `${doneCount}/${visibleSteps.length} done in ${mode === 'essential' ? 'essentials' : 'full'} mode`}
                  </p>
                  {!skipped && visibleSteps.length > 0 ? (
                    <div
                      className="h-1 w-full max-w-48 rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
                      aria-hidden="true"
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(progressPct, doneCount > 0 ? 8 : 0)}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 w-full sm:w-auto shrink-0">
                  <div
                    className="pebble-segment"
                    role="group"
                    aria-label={`${routine.title} intensity`}
                  >
                    <button
                      type="button"
                      data-active={mode === 'essential'}
                      onClick={() => void setRoutineMode(routine.id, 'essential')}
                      className="pebble-segment-item type-meta px-3 cursor-pointer"
                    >
                      Essentials
                    </button>
                    <button
                      type="button"
                      data-active={mode === 'full'}
                      onClick={() => void setRoutineMode(routine.id, 'full')}
                      className="pebble-segment-item type-meta px-3 cursor-pointer"
                    >
                      Full
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                  <Button
                    variant={editingRoutineId === routine.id ? 'warm' : 'ghost'}
                    size="sm"
                    onClick={() => {
                      if (editingRoutineId === routine.id) {
                        finishEditingRoutine(routine);
                      } else {
                        setEditingRoutineId(routine.id);
                        setRoutineMetaDraft({ title: routine.title, anchorLabel: routine.anchorLabel });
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
                      const clearedIds: string[] = [];
                      for (const s of routine.steps) {
                        const timer = stepDraftTimersRef.current.get(s.id);
                        if (timer) {
                          window.clearTimeout(timer);
                          stepDraftTimersRef.current.delete(s.id);
                        }
                        if (s.id in stepDraftsRef.current) {
                          delete stepDraftsRef.current[s.id];
                          clearedIds.push(s.id);
                        }
                      }
                      if (clearedIds.length > 0) {
                        setStepDrafts((prev) => {
                          const copy = { ...prev };
                          for (const stepId of clearedIds) delete copy[stepId];
                          return copy;
                        });
                      }
                      if (editingRoutineId === routine.id) {
                        setEditingRoutineId(null);
                        setRoutineMetaDraft(null);
                      }
                      void deleteRoutine(routine.id);
                    }}
                    aria-label={`Delete routine ${routine.title}`}
                  >
                    <Trash2 size={16} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (editingRoutineId === routine.id) finishEditingRoutine(routine);
                      toggleRoutineExpanded(routine);
                    }}
                    aria-label={`Collapse ${routine.title}`}
                  >
                    <ChevronUp size={16} />
                  </Button>
                  </div>
                </div>
              </div>

              {editingRoutineId === routine.id ? (
                <div className="space-y-4 pt-4 border-t pebble-divider">
                  {routineMetaDraft ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <label className="block type-meta space-y-1">
                        <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                          Routine name
                        </span>
                        <input
                          type="text"
                          value={routineMetaDraft.title}
                          onChange={(e) =>
                            setRoutineMetaDraft((m) => (m ? { ...m, title: e.target.value } : m))
                          }
                          aria-label={`Routine title for ${routine.title}`}
                          className="pebble-input w-full px-3 py-2"
                        />
                      </label>
                      <label className="block type-meta space-y-1">
                        <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                          Anchor cue (when it fits)
                        </span>
                        <input
                          type="text"
                          value={routineMetaDraft.anchorLabel}
                          onChange={(e) =>
                            setRoutineMetaDraft((m) => (m ? { ...m, anchorLabel: e.target.value } : m))
                          }
                          aria-label={`Anchor cue for ${routine.title}`}
                          className="pebble-input w-full px-3 py-2"
                        />
                      </label>
                    </div>
                  ) : null}
                  <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                    Mark Core steps so Essentials mode stays doable on low-energy days.
                  </p>
                  <ul className="space-y-2">
                    {routine.steps.map((step, idx) => (
                      <li
                        key={step.id}
                        className="flex flex-col sm:flex-row sm:items-start gap-2 rounded-[12px] px-4 py-3"
                        style={{
                          backgroundColor: 'var(--bg-subtle)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <AutoResizeTextarea
                          value={stepDrafts[step.id] ?? step.text}
                          onValueChange={(text) => handleRoutineStepDraftChange(routine, step.id, text)}
                          onBlur={(e) => void commitRoutineStepDraft(routine, step.id, e.target.value)}
                          onCommit={(text) => void commitRoutineStepDraft(routine, step.id, text)}
                          aria-label={`Routine step ${idx + 1} text`}
                          className="type-body w-full sm:flex-1 sm:min-w-[140px]"
                          style={{ color: 'var(--text)' }}
                        />
                        <div className="flex items-center justify-end gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const { routine: flushed } = flushRoutineDrafts(routine);
                              void updateRoutine(flushed.id, {
                                steps: flushed.steps.map((s) =>
                                  s.id === step.id ? { ...s, isEssential: !s.isEssential } : s,
                                ),
                              });
                            }}
                            className="type-meta rounded-[8px] px-2.5 min-h-[32px] font-semibold cursor-pointer"
                            style={{
                              backgroundColor: step.isEssential ? 'var(--accent-soft)' : 'var(--surface)',
                              color: step.isEssential ? 'var(--accent)' : 'var(--text-muted)',
                              border: `1px solid ${step.isEssential ? 'var(--accent-border)' : 'var(--border)'}`,
                            }}
                          >
                            {step.isEssential ? 'Core' : 'Optional'}
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => void moveRoutineStep(routine, idx, -1)}
                            aria-label={`Move routine step ${idx + 1} up`}
                            className="pebble-icon-btn w-8 h-8 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === routine.steps.length - 1}
                            onClick={() => void moveRoutineStep(routine, idx, 1)}
                            aria-label={`Move routine step ${idx + 1} down`}
                            className="pebble-icon-btn w-8 h-8 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown size={14} />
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
                              const { routine: flushed } = flushRoutineDrafts(routine);
                              void updateRoutine(flushed.id, {
                                steps: flushed.steps.filter((s) => s.id !== step.id),
                              });
                            }}
                            aria-label={`Delete routine step ${idx + 1}`}
                            className="pebble-icon-btn w-8 h-8 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 size={14} />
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
                      placeholder="Add a step to this routine"
                      aria-label={`Add step to ${routine.title}`}
                      className="pebble-input flex-1 min-w-0 px-3 sm:px-4 py-2"
                    />
                    <Button variant="secondary" size="md" onClick={() => void addRoutineStep(routine)}>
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
                        className="flex items-center justify-between gap-2 rounded-[12px] px-4 py-3 transition-colors"
                        style={{
                          backgroundColor: checked ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                          border: `1px solid ${checked ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
                        }}
                      >
                        <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer type-body">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => void toggleRoutineStep(routine.id, step.id, mode)}
                            className="pebble-checkbox mt-0.5"
                          />
                          <span className={`break-words min-w-0 ${checked ? 'line-through opacity-65' : ''}`}>
                            {step.text}
                          </span>
                        </label>
                        {step.isEssential ? <Badge tone="accent">Core</Badge> : null}
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                {daysSinceLastActive >= 2 || doneCount > 0 ? (
                  <Button variant="secondary" size="sm" onClick={() => void restartRoutineToday(routine.id)}>
                    <RotateCcw size={14} />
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

      </section>

      {/* Collapsed-by-default Progress Without Pressure */}
      <section aria-label="Progress without pressure">
        <Card tone="subtle" className="space-y-4">
          <button
            type="button"
            onClick={() => setShowProgress((open) => !open)}
            aria-expanded={showProgress}
            className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <span className="pebble-medallion pebble-medallion-sage" aria-hidden="true">
                <Leaf size={18} strokeWidth={1.85} />
              </span>
              <div>
                <h2 className="type-body font-semibold">Quiet progress history</h2>
                <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                  No streaks, no resets, no red marks — open only if you feel curious.
                </p>
              </div>
            </div>
            {showProgress ? (
              <ChevronUp size={18} style={{ color: 'var(--text-muted)' }} />
            ) : (
              <ChevronDown size={18} style={{ color: 'var(--text-muted)' }} />
            )}
          </button>

          {showProgress ? (
            <div className="space-y-4 pt-4 border-t pebble-divider">
              <div className="flex items-center justify-end">
                <div className="pebble-segment">
                  {([14, 30] as const).map((days) => (
                    <button
                      key={days}
                      type="button"
                      data-active={range === days}
                      onClick={() => setRange(days)}
                      className="pebble-segment-item type-meta px-3 cursor-pointer"
                    >
                      {days}d
                    </button>
                  ))}
                </div>
              </div>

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
                      className="type-meta w-8 h-8 rounded-full flex items-center justify-center font-semibold tabular-nums"
                      style={{
                        backgroundColor:
                          score >= 5 ? 'var(--accent)' : score > 0 ? 'var(--accent-soft)' : 'var(--surface)',
                        color:
                          score >= 5 ? 'var(--accent-contrast)' : score > 0 ? 'var(--accent)' : 'var(--text-muted)',
                        border: isToday
                          ? '2px solid var(--warm)'
                          : `1px solid ${score > 0 ? 'var(--accent-border)' : 'var(--border)'}`,
                      }}
                    >
                      {Number(dateKey.slice(-2))}
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Tasks started', value: totals.tasksStarted },
                  { label: 'Steps completed', value: totals.stepsCompleted },
                  { label: 'Spots resumed', value: totals.sessionsResumed },
                  { label: 'Thoughts parked', value: totals.thoughtsCaptured },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[12px] p-4 space-y-1"
                    style={{
                      backgroundColor: 'var(--surface)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="type-display tabular-nums" style={{ color: 'var(--accent)' }}>
                      {stat.value}
                    </div>
                    <div className="type-meta" style={{ color: 'var(--text-muted)' }}>
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>

              <p className="type-meta flex items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                <Sparkles size={14} style={{ color: 'var(--accent)' }} />
                You showed up on {totals.activeDays} day{totals.activeDays === 1 ? '' : 's'} total. Resting never deletes them.
              </p>
            </div>
          ) : null}
        </Card>
      </section>
      </SheetBody>
    </div>
  );
};
