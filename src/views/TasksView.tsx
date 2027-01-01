import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Pencil,
  Play,
  Plus,
  Search,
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
import { AutoResizeTextarea, Badge, Button, Card, EmptyState, PageCanopy, SheetBody } from '../components/ui/Primitives';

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
    startFocusForTask,
    notify,
  } = usePebble();

  const [tab, setTab] = useState<'active' | 'parked' | 'done'>('active');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<TaskCategory>('other');
  const [effort, setEffort] = useState<TaskEffort>('medium');
  const [estimatedMinutesInput, setEstimatedMinutesInput] = useState('20');
  const [dueDate, setDueDate] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const estimatedMinutes = Math.max(1, Math.min(480, Math.round(Number(estimatedMinutesInput)) || 20));

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [granularity, setGranularity] = useState<GranularityLevel>(3);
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
  const [searchQuery, setSearchQuery] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    notes: string;
    category: TaskCategory;
    effort: TaskEffort;
    estimatedMinutes: string;
    dueDate: string;
  } | null>(null);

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

  const tabTasks = useMemo(() => tasks.filter((t) => t.status === tab), [tasks, tab]);
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tabTasks;
    return tabTasks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        (t.notes ?? '').toLowerCase().includes(q) ||
        CATEGORY_LABELS[t.category].toLowerCase().includes(q),
    );
  }, [searchQuery, tabTasks]);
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
    setEstimatedMinutesInput('20');
    setShowAdvanced(false);
    setTab('active');
    setSearchQuery('');
    setExpandedId(created.id);
    notify('Task added — tap Break down anytime.');
  };

  const handleSuggestEstimate = async () => {
    if (!title.trim()) return;
    const res = await assistEstimate(title, settings);
    setEstimatedMinutesInput(String(res.data.minutes));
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
    const savePromise = replaceTaskSteps(
      latest.id,
      latest.steps.map((s) => (s.id === stepId ? { ...s, text: trimmed } : s)),
    );
    setStepDrafts((prev) => {
      if (!(stepId in prev) || stepId in stepDraftsRef.current) return prev;
      const copy = { ...prev };
      delete copy[stepId];
      return copy;
    });
    await savePromise;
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

  const openEditDetails = (task: Task) => {
    setEditingTaskId(task.id);
    setEditDraft({
      title: task.title,
      notes: task.notes ?? '',
      category: task.category,
      effort: task.effort,
      estimatedMinutes: String(task.estimatedMinutes),
      dueDate: task.dueDate ?? '',
    });
  };

  const saveEditDetails = async (e: React.FormEvent, taskId: string) => {
    e.preventDefault();
    if (!editDraft || !editDraft.title.trim()) return;
    await updateTask(taskId, {
      title: editDraft.title.trim(),
      notes: editDraft.notes.trim() || undefined,
      category: editDraft.category,
      effort: editDraft.effort,
      estimatedMinutes: Math.max(1, Math.min(480, Math.round(Number(editDraft.estimatedMinutes)) || 1)),
      dueDate: editDraft.dueDate || undefined,
    });
    setEditingTaskId(null);
    setEditDraft(null);
    notify('Task details updated.');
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
      <PageCanopy
        title="Tasks & Steps"
        subtitle="Break intimidating blobs into concrete, tiny first motions. No overdue alarms here."
        action={
          <div className="pebble-segment-dark">
            {(['active', 'parked', 'done'] as const).map((t) => {
              const active = tab === t;
              return (
                <button
                  key={t}
                  type="button"
                  data-active={active}
                  onClick={() => {
                    setTab(t);
                    setSearchQuery('');
                  }}
                  className="pebble-segment-dark-item type-meta px-3 capitalize cursor-pointer"
                >
                  {t} ({counts[t]})
                </button>
              );
            })}
          </div>
        }
      >
        <div className="pebble-glass p-4 sm:p-6">
          <form onSubmit={handleAdd} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What feels big or needs a small next step?"
                aria-label="New task title"
                className="pebble-input flex-1 px-4 py-2 min-h-[44px]"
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
                className="type-meta font-medium inline-flex items-center gap-1 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                {showAdvanced ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                Optional details (category, time guess, deadline)
              </button>

              {title.trim() ? (
                <button
                  type="button"
                  onClick={() => void handleSuggestEstimate()}
                  className="type-meta font-semibold inline-flex items-center gap-1 cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  <Sparkles size={14} />
                  Guess time for me
                </button>
              ) : null}
            </div>

            {showAdvanced ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t pebble-divider">
                <label className="type-meta space-y-1 block">
                  <span className="font-medium" style={{ color: 'var(--text-muted)' }}>Category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TaskCategory)}
                    className="pebble-input w-full px-3 py-2"
                  >
                    {(Object.keys(CATEGORY_LABELS) as TaskCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="type-meta space-y-1 block">
                  <span className="font-medium" style={{ color: 'var(--text-muted)' }}>Effort</span>
                  <select
                    value={effort}
                    onChange={(e) => setEffort(e.target.value as TaskEffort)}
                    className="pebble-input w-full px-3 py-2"
                  >
                    <option value="light">Light</option>
                    <option value="medium">Medium</option>
                    <option value="heavy">Heavy</option>
                  </select>
                </label>

                <label className="type-meta space-y-1 block">
                  <span className="font-medium" style={{ color: 'var(--text-muted)' }}>Your guess (minutes)</span>
                  <input
                    type="number"
                    min={1}
                    max={480}
                    value={estimatedMinutesInput}
                    onChange={(e) => setEstimatedMinutesInput(e.target.value)}
                    onBlur={() => setEstimatedMinutesInput(String(estimatedMinutes))}
                    className="pebble-input w-full px-3 py-2 tabular-nums"
                  />
                </label>

                <label className="type-meta space-y-1 block">
                  <span className="font-medium" style={{ color: 'var(--text-muted)' }}>Target deadline (optional)</span>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="pebble-input w-full px-3 py-2"
                  />
                </label>

                <label className="type-meta space-y-1 block sm:col-span-2 lg:col-span-4">
                  <span className="font-medium" style={{ color: 'var(--text-muted)' }}>
                    Notes or messy instructions (optional)
                  </span>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                    placeholder="Paste context so Break down can tailor steps"
                    className="pebble-input w-full px-3 py-2"
                  />
                </label>

                {liveCal.scope !== 'none' ? (
                  <p className="type-meta sm:col-span-2 lg:col-span-4" style={{ color: 'var(--accent)' }}>
                    Calibration insight: {liveCal.explanation} Suggested buffer: ~{liveCal.suggestedMinutes}m.
                  </p>
                ) : null}
              </div>
            ) : null}
          </form>
        </div>
      </PageCanopy>

      <SheetBody>
        {tabTasks.length >= 6 ? (
          <div className="flex justify-end">
            <div className="relative flex-1 sm:flex-initial sm:w-64">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter tasks"
                aria-label="Filter tasks"
                className="pebble-input w-full rounded-full pl-9 pr-3 py-2"
                style={{ minHeight: 40 }}
              />
            </div>
          </div>
        ) : null}

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <EmptyState
          icon={<Check size={20} />}
          title={
            searchQuery.trim()
              ? 'No matching tasks'
              : tab === 'active'
                ? 'No active tasks yet'
                : tab === 'parked'
                  ? 'Nothing parked'
                  : 'No completed tasks yet'
          }
          description={
            searchQuery.trim()
              ? 'Try another word or clear the filter.'
              : 'Keep things light — add one task above whenever something deserves a small step.'
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredTasks.map((task) => {
            const isExpanded = expandedId === task.id;
            const doneCount = task.steps.filter((s) => s.done).length;
            const progressPct =
              task.steps.length > 0 ? Math.round((doneCount / task.steps.length) * 100) : 0;
            const cal = computeCalibration(focusSessions, task.estimatedMinutes, task.category);
            return (
              <Card
                key={task.id}
                tone={task.todaySlot === 'anchor' && task.status === 'active' ? 'anchor' : 'default'}
                className="space-y-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="neutral">{CATEGORY_LABELS[task.category]}</Badge>
                      {task.todaySlot === 'anchor' ? <Badge tone="accent">Today · Anchor</Badge> : null}
                      {task.todaySlot === 'light' ? <Badge tone="accent">Today · Light</Badge> : null}
                      <Badge tone="neutral">
                        <Clock size={12} />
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
                    <h3
                      className={`type-heading break-words ${
                        task.status === 'done' ? 'line-through opacity-65' : ''
                      }`}
                    >
                      {task.title}
                    </h3>
                    {task.notes ? (
                      <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                        {task.notes}
                      </p>
                    ) : null}
                    {task.steps.length > 0 && task.status === 'active' ? (
                      <div
                        className="h-1 w-full max-w-xs rounded-full overflow-hidden"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(progressPct, doneCount > 0 ? 6 : 0)}%`,
                            backgroundColor: 'var(--accent)',
                          }}
                        />
                      </div>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (isExpanded) {
                        setExpandedId(null);
                        if (editingTaskId === task.id) {
                          setEditingTaskId(null);
                          setEditDraft(null);
                        }
                        if (simplifyOpenId === task.id) {
                          setSimplifyOpenId(null);
                          setSimplifyInput('');
                        }
                      } else {
                        setExpandedId(task.id);
                      }
                    }}
                    aria-expanded={isExpanded}
                    aria-label={isExpanded ? `Collapse ${task.title}` : `Expand steps for ${task.title}`}
                    className="pebble-icon-btn w-10 h-10 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </button>
                </div>

                {/* Calm Action Row (max 3 actions on collapsed cards) */}
                <div className="flex flex-wrap items-center gap-2">
                  {task.status === 'active' ? (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => startFocusForTask(task, { minutes: 2, mode: 'starter' })}
                      >
                        <Play size={14} />
                        Start 2 min
                      </Button>
                      {task.steps.length === 0 ? (
                        <Button
                          variant="warm"
                          size="sm"
                          disabled={busyTaskId === task.id}
                          onClick={() => void handleBreakDown(task)}
                        >
                          <Sparkles size={14} />
                          {busyTaskId === task.id ? 'Breaking down...' : 'Break down'}
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (editingTaskId === task.id) {
                            setEditingTaskId(null);
                            setEditDraft(null);
                          }
                          if (simplifyOpenId === task.id) {
                            setSimplifyOpenId(null);
                            setSimplifyInput('');
                          }
                          void markTaskDone(task.id);
                        }}
                      >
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

                  {isExpanded || task.status !== 'active' ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete task "${task.title}"`}
                      onClick={() => {
                        clearTaskDraftState(task);
                        if (editingTaskId === task.id) {
                          setEditingTaskId(null);
                          setEditDraft(null);
                        }
                        if (simplifyOpenId === task.id) {
                          setSimplifyOpenId(null);
                          setSimplifyInput('');
                        }
                        void deleteTask(task.id);
                      }}
                    >
                      <Trash2 size={16} />
                    </Button>
                  ) : null}
                </div>

                {/* Expanded Steps & Organizer Drawer */}
                {isExpanded ? (
                  <div className="pt-4 border-t pebble-divider space-y-4">
                    {task.status === 'active' ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-2 type-meta" style={{ color: 'var(--text-muted)' }}>
                            <span className="font-medium">Step size:</span>
                            <select
                              value={granularity}
                              onChange={(e) => setGranularity(Number(e.target.value) as GranularityLevel)}
                              aria-label="Breakdown step granularity"
                              className="pebble-input px-3 py-1.5"
                              style={{ fontSize: 'var(--text-meta)', minHeight: 36 }}
                            >
                              <option value={1}>{GRANULARITY_LABELS[1]}</option>
                              <option value={2}>{GRANULARITY_LABELS[2]}</option>
                              <option value={3}>{GRANULARITY_LABELS[3]}</option>
                            </select>
                          </label>
                          {task.steps.length > 0 ? (
                            <Button
                              variant="warm"
                              size="sm"
                              disabled={busyTaskId === task.id}
                              onClick={() => void handleBreakDown(task)}
                            >
                              <Sparkles size={14} />
                              {busyTaskId === task.id ? 'Breaking down...' : 'Re-break steps'}
                            </Button>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              if (editingTaskId === task.id) {
                                setEditingTaskId(null);
                                setEditDraft(null);
                              } else {
                                openEditDetails(task);
                              }
                            }}
                          >
                            <Pencil size={14} />
                            {editingTaskId === task.id ? 'Close edit' : 'Edit details'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              if (simplifyOpenId === task.id) {
                                setSimplifyOpenId(null);
                                setSimplifyInput('');
                              } else {
                                setSimplifyOpenId(task.id);
                                setSimplifyInput('');
                              }
                            }}
                          >
                            <FileText size={14} />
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
                            onClick={() => {
                              if (editingTaskId === task.id) {
                                setEditingTaskId(null);
                                setEditDraft(null);
                              }
                              if (simplifyOpenId === task.id) {
                                setSimplifyOpenId(null);
                                setSimplifyInput('');
                              }
                              void updateTask(task.id, { status: 'parked', todaySlot: 'none' });
                            }}
                          >
                            Park
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {aiNotice[task.id] ? (
                      <p className="type-meta font-medium" style={{ color: 'var(--accent)' }}>
                        {aiNotice[task.id]}
                      </p>
                    ) : null}

                    {editingTaskId === task.id && editDraft ? (
                      <form
                        onSubmit={(e) => void saveEditDetails(e, task.id)}
                        className="pebble-surface-subtle p-4 space-y-4"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                          <label className="block type-meta space-y-1 sm:col-span-2 lg:col-span-4">
                            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Title</span>
                            <input
                              type="text"
                              value={editDraft.title}
                              onChange={(e) =>
                                setEditDraft((d) => (d ? { ...d, title: e.target.value } : d))
                              }
                              aria-label="Edit task title"
                              className="pebble-input w-full px-3 py-2"
                            />
                          </label>
                          <label className="block type-meta space-y-1">
                            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Category</span>
                            <select
                              value={editDraft.category}
                              onChange={(e) =>
                                setEditDraft((d) => (d ? { ...d, category: e.target.value as TaskCategory } : d))
                              }
                              className="pebble-input w-full px-3 py-2"
                            >
                              {(Object.keys(CATEGORY_LABELS) as TaskCategory[]).map((cat) => (
                                <option key={cat} value={cat}>
                                  {CATEGORY_LABELS[cat]}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="block type-meta space-y-1">
                            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Effort</span>
                            <select
                              value={editDraft.effort}
                              onChange={(e) =>
                                setEditDraft((d) => (d ? { ...d, effort: e.target.value as TaskEffort } : d))
                              }
                              className="pebble-input w-full px-3 py-2"
                            >
                              <option value="light">Light</option>
                              <option value="medium">Medium</option>
                              <option value="heavy">Heavy</option>
                            </select>
                          </label>
                          <label className="block type-meta space-y-1">
                            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Estimate (min)</span>
                            <input
                              type="number"
                              min={1}
                              max={480}
                              value={editDraft.estimatedMinutes}
                              onChange={(e) =>
                                setEditDraft((d) =>
                                  d ? { ...d, estimatedMinutes: e.target.value } : d,
                                )
                              }
                              onBlur={() =>
                                setEditDraft((d) =>
                                  d
                                    ? {
                                        ...d,
                                        estimatedMinutes: String(
                                          Math.max(1, Math.min(480, Math.round(Number(d.estimatedMinutes)) || 1)),
                                        ),
                                      }
                                    : d,
                                )
                              }
                              className="pebble-input w-full px-3 py-2 tabular-nums"
                            />
                          </label>
                          <label className="block type-meta space-y-1">
                            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Target date</span>
                            <input
                              type="date"
                              value={editDraft.dueDate}
                              onChange={(e) =>
                                setEditDraft((d) => (d ? { ...d, dueDate: e.target.value } : d))
                              }
                              className="pebble-input w-full px-3 py-2"
                            />
                          </label>
                          <label className="block type-meta space-y-1 sm:col-span-2 lg:col-span-4">
                            <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>Notes</span>
                            <textarea
                              rows={2}
                              value={editDraft.notes}
                              onChange={(e) =>
                                setEditDraft((d) => (d ? { ...d, notes: e.target.value } : d))
                              }
                              aria-label="Edit task notes"
                              className="pebble-input w-full px-3 py-2"
                            />
                          </label>
                        </div>
                        <div className="flex gap-2">
                          <Button type="submit" variant="primary" size="sm" disabled={!editDraft.title.trim()}>
                            Save details
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingTaskId(null);
                              setEditDraft(null);
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </form>
                    ) : null}

                    {simplifyOpenId === task.id ? (
                      <div className="pebble-surface-subtle p-4 space-y-2">
                        <label htmlFor={`simplify-${task.id}`} className="type-meta font-semibold block">
                          Paste dense instructions or syllabus text to turn into short steps:
                        </label>
                        <textarea
                          id={`simplify-${task.id}`}
                          rows={3}
                          value={simplifyInput}
                          onChange={(e) => setSimplifyInput(e.target.value)}
                          placeholder="Paste a wall of text here"
                          className="pebble-input w-full p-3"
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
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSimplifyOpenId(null);
                              setSimplifyInput('');
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {cal.scope !== 'none' ? (
                      <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                        {cal.explanation}
                      </p>
                    ) : null}

                    {task.steps.length === 0 ? (
                      <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                        No steps yet. Tap “Break down” above or add one tiny action below.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {task.steps.map((step, idx) => (
                          <li
                            key={step.id}
                            className="flex flex-col sm:flex-row sm:items-start gap-2 rounded-[12px] px-4 py-3"
                            style={{
                              backgroundColor: 'var(--bg-subtle)',
                              border: '1px solid var(--border-subtle)',
                            }}
                          >
                            <div className="flex items-start gap-3 w-full sm:flex-1 sm:min-w-0">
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
                                className="pebble-checkbox mt-0.5"
                              />
                              <AutoResizeTextarea
                                value={stepDrafts[step.id] ?? step.text}
                                onValueChange={(text) => handleStepDraftChange(task, step.id, text)}
                                onBlur={(e) => void commitStepDraft(task, step.id, e.target.value)}
                                onCommit={(text) => void commitStepDraft(task, step.id, text)}
                                aria-label={`Step ${idx + 1} text`}
                                className={`type-body flex-1 min-w-0 ${step.done ? 'line-through opacity-60' : ''}`}
                                style={{ color: 'var(--text)' }}
                              />
                            </div>
                            <div className="flex items-center justify-end gap-1 shrink-0">
                              {step.minutesHint ? (
                                <span className="type-meta tabular-nums mr-1" style={{ color: 'var(--text-muted)' }}>
                                  ~{step.minutesHint}m
                                </span>
                              ) : null}
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => void moveStep(task, idx, -1)}
                                aria-label={`Move step ${idx + 1} up`}
                                className="pebble-icon-btn w-8 h-8 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp size={14} />
                              </button>
                              <button
                                type="button"
                                disabled={idx === task.steps.length - 1}
                                onClick={() => void moveStep(task, idx, 1)}
                                aria-label={`Move step ${idx + 1} down`}
                                className="pebble-icon-btn w-8 h-8 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteStep(task, step.id)}
                                aria-label={`Remove step ${idx + 1}`}
                                className="pebble-icon-btn w-8 h-8 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}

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
                        placeholder="Add a tiny step"
                        aria-label={`Add step to ${task.title}`}
                        className="pebble-input flex-1 min-w-0 px-3 sm:px-4 py-2"
                      />
                      <Button variant="secondary" size="md" onClick={() => void addCustomStep(task)}>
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
      </SheetBody>
    </div>
  );
};
