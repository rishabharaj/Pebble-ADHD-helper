import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { assistBreakDown, assistEstimate, assistSimplify } from '../lib/aiClient';
import { computeCalibration } from '../lib/calibration';
import { formatFriendlyDate } from '../lib/dates';
import { inferCategory } from '../lib/localAssistant';
import { uid } from '../lib/utils';
import {
  CATEGORY_LABELS,
  type GranularityLevel,
  type Task,
  type TaskCategory,
  type TaskEffort,
  type TaskStep,
} from '../types';
import { GettingStartedModal } from '../components/GettingStartedModal';
import { Badge, Button, Card, EmptyState } from '../components/ui/Primitives';

const GRANULARITY_LABELS: Record<GranularityLevel, string> = {
  1: 'Gentle (3–4 steps)',
  2: 'Smaller (5–6 steps)',
  3: 'Tiny steps (7–9)',
};

export const TasksView: React.FC = () => {
  const {
    tasks,
    focusSessions,
    settings,
    addTask,
    updateTask,
    deleteTask,
    setTaskTodaySlot,
    toggleTaskStep,
    replaceTaskSteps,
    markTaskDone,
    reopenTask,
    notify,
  } = usePebble();

  const [tab, setTab] = useState<'active' | 'parked' | 'done'>('active');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<TaskCategory>('other');
  const [effort, setEffort] = useState<TaskEffort>('medium');
  const [estimatedMinutes, setEstimatedMinutes] = useState(20);
  const [dueDate, setDueDate] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [granularity, setGranularity] = useState<GranularityLevel>(2);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<Record<string, string>>({});
  const [newStepText, setNewStepText] = useState<Record<string, string>>({});
  const [stepDrafts, setStepDrafts] = useState<Record<string, string>>({});
  const stepDraftTimersRef = useRef<Map<string, number>>(new Map());
  const stepDraftsRef = useRef<Record<string, { taskId: string; text: string }>>({});
  const tasksRef = useRef<Task[]>(tasks);
  const replaceTaskStepsRef = useRef(replaceTaskSteps);
  const [simplifyOpenId, setSimplifyOpenId] = useState<string | null>(null);
  const [simplifyInput, setSimplifyInput] = useState('');
  const [starterTask, setStarterTask] = useState<Task | null>(null);

  useEffect(() => {
    tasksRef.current = tasks;
    replaceTaskStepsRef.current = replaceTaskSteps;
  }, [tasks, replaceTaskSteps]);

  useEffect(() => {
    const timers = stepDraftTimersRef.current;
    const pending = stepDraftsRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
      const byTask = new Map<string, Array<{ stepId: string; text: string }>>();
      for (const [stepId, entry] of Object.entries(pending)) {
        const trimmed = entry.text.trim();
        if (!trimmed) continue;
        const list = byTask.get(entry.taskId) ?? [];
        list.push({ stepId, text: trimmed });
        byTask.set(entry.taskId, list);
      }
      for (const [taskId, edits] of byTask.entries()) {
        const task = tasksRef.current.find((t) => t.id === taskId);
        if (!task) continue;
        const editMap = new Map(edits.map((e) => [e.stepId, e.text]));
        const changed = task.steps.some((s) => editMap.has(s.id) && editMap.get(s.id) !== s.text);
        if (!changed) continue;
        void replaceTaskStepsRef.current(
          taskId,
          task.steps.map((s) => (editMap.has(s.id) ? { ...s, text: editMap.get(s.id)! } : s)),
        );
      }
    };
  }, []);

  const filteredTasks = useMemo(() => tasks.filter((t) => t.status === tab), [tasks, tab]);
  const counts = useMemo(
    () => ({
      active: tasks.filter((t) => t.status === 'active').length,
      parked: tasks.filter((t) => t.status === 'parked').length,
      done: tasks.filter((t) => t.status === 'done').length,
    }),
    [tasks],
  );

  const liveCal = useMemo(
    () => computeCalibration(focusSessions, estimatedMinutes, category === 'other' && title ? inferCategory(title) : category),
    [category, estimatedMinutes, focusSessions, title],
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const inferred = category === 'other' ? inferCategory(title) : category;
    const created = await addTask({
      title,
      notes: notes || undefined,
      category: inferred,
      effort,
      estimatedMinutes: Math.max(1, estimatedMinutes),
      dueDate: dueDate || undefined,
    });
    setTitle('');
    setNotes('');
    setDueDate('');
    setCategory('other');
    setEstimatedMinutes(20);
    setShowAdvanced(false);
    setTab('active');
    setExpandedId(created.id);
    notify('Task added — tap Break down anytime.');
  };

  const handleSuggestEstimate = async () => {
    if (!title.trim()) return;
    const res = await assistEstimate(title, settings);
    setEstimatedMinutes(res.data.minutes);
    notify(`Suggested ${res.data.minutes}m (${res.modelLabel})`);
  };

  const flushTaskDrafts = (task: Task): { task: Task; changed: boolean } => {
    const latest = tasksRef.current.find((t) => t.id === task.id) ?? task;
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
    if (updates.size === 0) return { task: latest, changed: false };
    return {
      task: {
        ...latest,
        steps: latest.steps.map((s) => (updates.has(s.id) ? { ...s, text: updates.get(s.id)! } : s)),
      },
      changed: true,
    };
  };

  const clearTaskDraftState = (task: Task) => {
    const clearedIds: string[] = [];
    for (const s of task.steps) {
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
  };

  const handleBreakDown = async (task: Task, level: GranularityLevel = granularity) => {
    clearTaskDraftState(task);
    setBusyTaskId(task.id);
    try {
      const res = await assistBreakDown(task.title, level, settings, task.notes);
      await replaceTaskSteps(task.id, res.data);
      setExpandedId(task.id);
      setAiNotice((prev) => ({
        ...prev,
        [task.id]: res.notice ? `${res.modelLabel} · ${res.notice}` : `Generated by ${res.modelLabel}`,
      }));
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleSimplify = async (task: Task) => {
    if (!simplifyInput.trim()) return;
    clearTaskDraftState(task);
    setBusyTaskId(task.id);
    try {
      const res = await assistSimplify(simplifyInput, settings);
      await replaceTaskSteps(task.id, res.data);
      setSimplifyOpenId(null);
      setSimplifyInput('');
      setAiNotice((prev) => ({
        ...prev,
        [task.id]: `Simplified into ${res.data.length} plain steps (${res.modelLabel}).`,
      }));
    } finally {
      setBusyTaskId(null);
    }
  };

  const moveStep = async (task: Task, index: number, dir: -1 | 1) => {
    const { task: flushed } = flushTaskDrafts(task);
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= flushed.steps.length) return;
    const next = [...flushed.steps];
    const [item] = next.splice(index, 1);
    next.splice(targetIdx, 0, item);
    await replaceTaskSteps(flushed.id, next);
  };

  const deleteStep = async (task: Task, stepId: string) => {
    const timer = stepDraftTimersRef.current.get(stepId);
    if (timer) {
      window.clearTimeout(timer);
      stepDraftTimersRef.current.delete(stepId);
    }
    delete stepDraftsRef.current[stepId];
    setStepDrafts((prev) => {
      if (!(stepId in prev)) return prev;
      const copy = { ...prev };
      delete copy[stepId];
      return copy;
    });
    const { task: flushed } = flushTaskDrafts(task);
    await replaceTaskSteps(
      flushed.id,
      flushed.steps.filter((s) => s.id !== stepId),
    );
  };

  const commitStepDraft = async (task: Task, stepId: string, text: string) => {
    const timer = stepDraftTimersRef.current.get(stepId);
    if (timer) {
      window.clearTimeout(timer);
      stepDraftTimersRef.current.delete(stepId);
    }
    delete stepDraftsRef.current[stepId];
    const latest = tasksRef.current.find((t) => t.id === task.id) ?? task;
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
    await replaceTaskSteps(
      latest.id,
      latest.steps.map((s) => (s.id === stepId ? { ...s, text: trimmed } : s)),
    );
    setStepDrafts((prev) => {
      if (!(stepId in prev)) return prev;
      const copy = { ...prev };
      delete copy[stepId];
      return copy;
    });
  };

  const handleStepDraftChange = (task: Task, stepId: string, text: string) => {
    stepDraftsRef.current[stepId] = { taskId: task.id, text };
    setStepDrafts((prev) => ({ ...prev, [stepId]: text }));
    const existingTimer = stepDraftTimersRef.current.get(stepId);
    if (existingTimer) window.clearTimeout(existingTimer);
    const id = window.setTimeout(() => {
      const latest = tasksRef.current.find((t) => t.id === task.id) ?? task;
      void commitStepDraft(latest, stepId, text);
    }, 300);
    stepDraftTimersRef.current.set(stepId, id);
  };

  const addCustomStep = async (task: Task) => {
    const raw = (newStepText[task.id] ?? '').trim();
    if (!raw) return;
    const { task: flushed } = flushTaskDrafts(task);
    const nextStep: TaskStep = {
      id: uid('step'),
      text: raw,
      done: false,
      isStartHere: flushed.steps.length === 0,
    };
    await replaceTaskSteps(flushed.id, [...flushed.steps, nextStep]);
    setNewStepText((prev) => ({ ...prev, [flushed.id]: '' }));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Tasks &amp; Steps</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
          Break intimidating blobs into concrete, tiny first motions. No overdue alarms here.
        </p>
      </div>

      {/* Add Task Form */}
      <Card>
        <form onSubmit={handleAdd} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What feels big or needs a small next step?"
              aria-label="New task title"
              className="flex-1 rounded-xl px-3.5 py-2.5 text-sm"
              style={{
                backgroundColor: 'var(--bg)',
                color: 'var(--text)',
                border: '1px solid var(--border-strong)',
              }}
            />
            <Button type="submit" variant="primary" disabled={!title.trim()}>
              <Plus size={16} />
              Add task
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowAdvanced((s) => !s)}
              className="text-xs inline-flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              {showAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              Optional details (category, time guess, deadline)
            </button>

            {title.trim() ? (
              <button
                type="button"
                onClick={() => void handleSuggestEstimate()}
                className="text-xs inline-flex items-center gap-1 cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                <Sparkles size={12} />
                Guess time for me
              </button>
            ) : null}
          </div>

          {showAdvanced ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t">
              <label className="text-xs space-y-1 block">
                <span style={{ color: 'var(--text-muted)' }}>Category</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as TaskCategory)}
                  className="w-full rounded-lg px-2.5 py-2 text-sm"
                  style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
                >
                  {(Object.keys(CATEGORY_LABELS) as TaskCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs space-y-1 block">
                <span style={{ color: 'var(--text-muted)' }}>Effort</span>
                <select
                  value={effort}
                  onChange={(e) => setEffort(e.target.value as TaskEffort)}
                  className="w-full rounded-lg px-2.5 py-2 text-sm"
                  style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
                >
                  <option value="light">Light</option>
                  <option value="medium">Medium</option>
                  <option value="heavy">Heavy</option>
                </select>
              </label>

              <label className="text-xs space-y-1 block">
                <span style={{ color: 'var(--text-muted)' }}>Your guess (minutes)</span>
                <input
                  type="number"
                  min={1}
                  max={480}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-lg px-2.5 py-2 text-sm tabular-nums"
                  style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
                />
              </label>

              <label className="text-xs space-y-1 block">
                <span style={{ color: 'var(--text-muted)' }}>Target deadline (optional)</span>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-lg px-2.5 py-2 text-sm"
                  style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
                />
              </label>

              <label className="text-xs space-y-1 block sm:col-span-2 lg:col-span-4">
                <span style={{ color: 'var(--text-muted)' }}>Notes or messy instructions (optional)</span>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={2}
                  placeholder="Paste context so Break down can tailor steps..."
                  className="w-full rounded-lg px-2.5 py-2 text-sm"
                  style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
                />
              </label>

              {liveCal.scope !== 'none' ? (
                <p className="text-xs sm:col-span-2 lg:col-span-4" style={{ color: 'var(--accent)' }}>
                  Calibration insight: {liveCal.explanation} Suggested buffer: ~{liveCal.suggestedMinutes}m.
                </p>
              ) : null}
            </div>
          ) : null}
        </form>
      </Card>

      {/* Tabs + Granularity Dial */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-xl p-1"
          style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border)' }}
        >
          {(['active', 'parked', 'done'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className="rounded-lg px-3 py-1.5 text-xs font-medium capitalize cursor-pointer"
              style={{
                backgroundColor: tab === t ? 'var(--surface)' : 'transparent',
                color: tab === t ? 'var(--text)' : 'var(--text-muted)',
              }}
            >
              {t} ({counts[t]})
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>Step size:</span>
          <select
            value={granularity}
            onChange={(e) => setGranularity(Number(e.target.value) as GranularityLevel)}
            aria-label="Breakdown step granularity"
            className="rounded-lg px-2.5 py-1.5 text-xs"
            style={{ backgroundColor: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
          >
            <option value={1}>{GRANULARITY_LABELS[1]}</option>
            <option value={2}>{GRANULARITY_LABELS[2]}</option>
            <option value={3}>{GRANULARITY_LABELS[3]}</option>
          </select>
        </label>
      </div>

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <EmptyState
          icon={<Check size={20} />}
          title={tab === 'active' ? 'No active tasks yet' : tab === 'parked' ? 'Nothing parked' : 'No completed tasks yet'}
          description="Keep things light — add one task above whenever something deserves a small step."
        />
      ) : (
        <div className="space-y-3">
          {filteredTasks.map((task) => {
            const isExpanded = expandedId === task.id;
            const doneCount = task.steps.filter((s) => s.done).length;
            const cal = computeCalibration(focusSessions, task.estimatedMinutes, task.category);
            return (
              <Card key={task.id} className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone="neutral">{CATEGORY_LABELS[task.category]}</Badge>
                      {task.todaySlot === 'anchor' ? <Badge tone="accent">Today · Anchor</Badge> : null}
                      {task.todaySlot === 'light' ? <Badge tone="accent">Today · Light</Badge> : null}
                      <Badge tone="neutral">
                        <Clock size={11} />
                        <span className="tabular-nums">
                          {cal.scope !== 'none' && cal.suggestedMinutes !== task.estimatedMinutes
                            ? `~${cal.suggestedMinutes}m (est. ${task.estimatedMinutes}m)`
                            : `${task.estimatedMinutes}m`}
                        </span>
                      </Badge>
                      {task.dueDate ? (
                        <Badge tone="warm">Target: {formatFriendlyDate(task.dueDate)}</Badge>
                      ) : null}
                      {task.steps.length > 0 ? (
                        <Badge tone="neutral">
                          {doneCount}/{task.steps.length} steps
                        </Badge>
                      ) : null}
                    </div>
                    <h3 className={`text-base font-semibold break-words ${task.status === 'done' ? 'line-through opacity-70' : ''}`}>
                      {task.title}
                    </h3>
                    {task.notes ? (
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {task.notes}
                      </p>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : task.id)}
                    aria-expanded={isExpanded}
                    aria-label={isExpanded ? `Collapse ${task.title}` : `Expand steps for ${task.title}`}
                    className="p-2 rounded-lg cursor-pointer shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </button>
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center gap-2">
                  {task.status === 'active' ? (
                    <>
                      <Button variant="primary" size="sm" onClick={() => setStarterTask(task)}>
                        <Play size={13} />
                        Just start
                      </Button>
                      <Button
                        variant="warm"
                        size="sm"
                        disabled={busyTaskId === task.id}
                        onClick={() => void handleBreakDown(task)}
                      >
                        <Sparkles size={13} />
                        {busyTaskId === task.id ? 'Breaking down...' : task.steps.length > 0 ? 'Re-break steps' : 'Break down'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setExpandedId(task.id);
                          setSimplifyOpenId(simplifyOpenId === task.id ? null : task.id);
                        }}
                      >
                        <FileText size={13} />
                        Simplify text
                      </Button>
                      {task.todaySlot === 'none' ? (
                        <>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void setTaskTodaySlot(task.id, 'anchor')}
                          >
                            Set Anchor
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void setTaskTodaySlot(task.id, 'light')}
                          >
                            Add to Today
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void setTaskTodaySlot(task.id, 'none')}
                        >
                          Remove from Today
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void updateTask(task.id, { status: 'parked', todaySlot: 'none' })}
                      >
                        Park
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void markTaskDone(task.id)}>
                        <Check size={14} />
                        Done
                      </Button>
                    </>
                  ) : null}

                  {task.status === 'parked' ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void updateTask(task.id, { status: 'active' })}
                    >
                      Move back to Active
                    </Button>
                  ) : null}

                  {task.status === 'done' ? (
                    <Button variant="secondary" size="sm" onClick={() => void reopenTask(task.id)}>
                      Reopen
                    </Button>
                  ) : null}

                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Delete task "${task.title}"`}
                    onClick={() => void deleteTask(task.id)}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>

                {/* Expanded Steps & Simplify Drawer */}
                {isExpanded ? (
                  <div className="pt-3 border-t space-y-3">
                    {aiNotice[task.id] ? (
                      <p className="text-xs" style={{ color: 'var(--accent)' }}>
                        {aiNotice[task.id]}
                      </p>
                    ) : null}

                    {simplifyOpenId === task.id ? (
                      <div className="rounded-xl p-3 space-y-2" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                        <label className="text-xs font-medium block">
                          Paste dense instructions or syllabus text to turn into short steps:
                        </label>
                        <textarea
                          rows={3}
                          value={simplifyInput}
                          onChange={(e) => setSimplifyInput(e.target.value)}
                          placeholder="Paste a wall of text here..."
                          className="w-full rounded-lg p-2.5 text-sm"
                          style={{ backgroundColor: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
                        />
                        <div className="flex gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={!simplifyInput.trim() || busyTaskId === task.id}
                            onClick={() => void handleSimplify(task)}
                          >
                            Convert to plain steps
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setSimplifyOpenId(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {cal.scope !== 'none' ? (
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {cal.explanation}
                      </p>
                    ) : null}

                    {task.steps.length === 0 ? (
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        No steps yet. Tap “Break down” above or add one tiny action below.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {task.steps.map((step, idx) => (
                          <li
                            key={step.id}
                            className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl px-3 py-2.5"
                            style={{ backgroundColor: 'var(--bg-subtle)' }}
                          >
                            <div className="flex items-center gap-2.5 w-full sm:flex-1 sm:min-w-0">
                              <input
                                type="checkbox"
                                checked={step.done}
                                onChange={() => {
                                  const { task: flushed, changed } = flushTaskDrafts(task);
                                  if (changed) {
                                    void replaceTaskSteps(flushed.id, flushed.steps).then(() =>
                                      toggleTaskStep(flushed.id, step.id),
                                    );
                                  } else {
                                    void toggleTaskStep(task.id, step.id);
                                  }
                                }}
                                aria-label={`Mark step "${step.text}" ${step.done ? 'incomplete' : 'done'}`}
                                className="w-4 h-4 accent-[var(--accent)] shrink-0 cursor-pointer"
                              />
                              <input
                                type="text"
                                value={stepDrafts[step.id] ?? step.text}
                                onChange={(e) => handleStepDraftChange(task, step.id, e.target.value)}
                                onBlur={(e) => void commitStepDraft(task, step.id, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void commitStepDraft(task, step.id, (e.target as HTMLInputElement).value);
                                  }
                                }}
                                aria-label={`Step ${idx + 1} text`}
                                className={`flex-1 min-w-0 bg-transparent text-sm focus:outline-none ${step.done ? 'line-through opacity-60' : ''}`}
                                style={{ color: 'var(--text)' }}
                              />
                            </div>
                            <div className="flex items-center justify-end gap-1.5 shrink-0">
                              {step.minutesHint ? (
                                <span className="text-[11px] tabular-nums shrink-0" style={{ color: 'var(--text-muted)' }}>
                                  ~{step.minutesHint}m
                                </span>
                              ) : null}
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => void moveStep(task, idx, -1)}
                                aria-label={`Move step ${idx + 1} up`}
                                className="p-1 rounded disabled:opacity-30 cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <ArrowUp size={13} />
                              </button>
                              <button
                                type="button"
                                disabled={idx === task.steps.length - 1}
                                onClick={() => void moveStep(task, idx, 1)}
                                aria-label={`Move step ${idx + 1} down`}
                                className="p-1 rounded disabled:opacity-30 cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <ArrowDown size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteStep(task, step.id)}
                                aria-label={`Remove step ${idx + 1}`}
                                className="p-1 rounded cursor-pointer"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}

                    {/* Add custom step */}
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newStepText[task.id] ?? ''}
                        onChange={(e) =>
                          setNewStepText((prev) => ({ ...prev, [task.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void addCustomStep(task);
                          }
                        }}
                        placeholder="Add a tiny step..."
                        aria-label={`Add step to ${task.title}`}
                        className="flex-1 rounded-xl px-3 py-2 text-sm"
                        style={{
                          backgroundColor: 'var(--bg)',
                          color: 'var(--text)',
                          border: '1px solid var(--border-strong)',
                        }}
                      />
                      <Button variant="secondary" size="sm" onClick={() => void addCustomStep(task)}>
                        Add
                      </Button>
                    </div>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      )}

      <GettingStartedModal task={starterTask} onClose={() => setStarterTask(null)} />
    </div>
  );
};
