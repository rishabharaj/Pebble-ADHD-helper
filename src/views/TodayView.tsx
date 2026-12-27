import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Coffee,
  PauseCircle,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { computeCalibration } from '../lib/calibration';
import { formatFriendlyDate, formatRelativeTime, greetingForHour } from '../lib/dates';
import { suggestDailyPlanLocal } from '../lib/localAssistant';
import { formatMinutes } from '../lib/utils';
import type { EnergyLevel, Task } from '../types';
import { GettingStartedModal } from '../components/GettingStartedModal';
import { Badge, Button, Card, EmptyState } from '../components/ui/Primitives';

const ENERGY_OPTIONS: Array<{ value: EnergyLevel; label: string; icon: React.FC<{ size?: number }> }> = [
  { value: 'low', label: 'Low', icon: Coffee },
  { value: 'steady', label: 'Steady', icon: Sun },
  { value: 'high', label: 'High', icon: Zap },
];

export const TodayView: React.FC = () => {
  const {
    tasks,
    thoughts,
    breadcrumbs,
    focusSessions,
    settings,
    daysSinceLastActive,
    setEnergyLevel,
    setTaskTodaySlot,
    applyDailyPlanSelection,
    markTaskDone,
    resumeBreadcrumb,
    dismissBreadcrumb,
    setQuickCaptureOpen,
    setView,
    loadSampleScenarios,
    updateSettings,
    notify,
  } = usePebble();

  const [starterTask, setStarterTask] = useState<Task | null>(null);
  const [suggestedPlanIds, setSuggestedPlanIds] = useState<{ anchorId?: string; lightIds: string[]; rationale: string } | null>(null);

  const activeBreadcrumbs = useMemo(() => breadcrumbs.filter((b) => b.active), [breadcrumbs]);
  const activeTasks = useMemo(() => tasks.filter((t) => t.status === 'active'), [tasks]);
  const anchorTask = useMemo(
    () => activeTasks.find((t) => t.todaySlot === 'anchor') ?? null,
    [activeTasks],
  );
  // Never silently hide tasks explicitly placed in Today; show a gentle note if over the soft cap.
  const lightTasks = useMemo(
    () => activeTasks.filter((t) => t.todaySlot === 'light'),
    [activeTasks],
  );
  const todayList = useMemo(
    () => [...(anchorTask ? [anchorTask] : []), ...lightTasks],
    [anchorTask, lightTasks],
  );
  const overSoftCap = todayList.length > settings.maxTodayPicks;
  const visibleSuggestion = useMemo(() => {
    if (!suggestedPlanIds) return null;
    const validIds = new Set(activeTasks.map((t) => t.id));
    const anchorId =
      suggestedPlanIds.anchorId && validIds.has(suggestedPlanIds.anchorId)
        ? suggestedPlanIds.anchorId
        : undefined;
    const lightIds = suggestedPlanIds.lightIds.filter((id) => validIds.has(id) && id !== anchorId);
    if (!anchorId && lightIds.length === 0) return null;
    return { anchorId, lightIds, rationale: suggestedPlanIds.rationale };
  }, [activeTasks, suggestedPlanIds]);
  const waitingPool = useMemo(
    () => activeTasks.filter((t) => t.todaySlot === 'none'),
    [activeTasks],
  );
  const inboxCount = useMemo(
    () => thoughts.filter((t) => t.status === 'inbox').length,
    [thoughts],
  );

  const totalEstimate = useMemo(() => {
    let raw = 0;
    let calibrated = 0;
    for (const t of todayList) {
      raw += t.estimatedMinutes;
      calibrated += computeCalibration(focusSessions, t.estimatedMinutes, t.category).suggestedMinutes;
    }
    return { raw, calibrated };
  }, [focusSessions, todayList]);

  const handleSuggestPlan = () => {
    const plan = suggestDailyPlanLocal(tasks, settings.energyLevel, settings.maxTodayPicks);
    setSuggestedPlanIds(plan);
  };

  const applySuggestedPlan = async () => {
    if (!visibleSuggestion) return;
    await applyDailyPlanSelection(visibleSuggestion.anchorId, visibleSuggestion.lightIds);
    setSuggestedPlanIds(null);
    notify('Today picks updated calmly.');
  };

  const showFreshEmpty =
    tasks.length === 0 && thoughts.length === 0 && focusSessions.length === 0;

  return (
    <div className="space-y-6">
      {/* Header + Energy check-in */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">{greetingForHour()}</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
            Keep today small — 1 anchor and a couple of light pebbles is plenty.
          </p>
        </div>

        <div
          className="inline-flex items-center rounded-xl p-1 self-start"
          style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border)' }}
          role="group"
          aria-label="Current energy level"
        >
          {ENERGY_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = settings.energyLevel === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => void setEnergyLevel(opt.value)}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--surface)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-muted)',
                  boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
              >
                <Icon size={14} />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Zero-guilt return banner after multi-day absence */}
      {daysSinceLastActive >= 2 ? (
        <Card
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          subtle
        >
          <div className="space-y-1">
            <p className="text-sm font-medium">
              Welcome back. Nothing is lost or overdue.
            </p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              It’s been {daysSinceLastActive} days since your last check-in — pick one tiny pebble whenever you feel ready, or switch routines to essentials mode.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="secondary" size="sm" onClick={() => setView('routines')}>
              <RotateCcw size={14} />
              Routines
            </Button>
          </div>
        </Card>
      ) : null}

      {/* Task Recovery: Active Resume Breadcrumb */}
      {activeBreadcrumbs.length > 0 ? (
        <section aria-label="Resume where you left off" className="space-y-2.5">
          {activeBreadcrumbs.slice(0, 2).map((crumb) => (
            <div
              key={crumb.id}
              className="rounded-2xl p-4 sm:p-5 space-y-3"
              style={{
                backgroundColor: 'var(--warm-soft)',
                border: '1px solid var(--border)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--warm)' }}>
                  <PauseCircle size={15} />
                  <span>Saved spot · {formatRelativeTime(crumb.pausedAt)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void dismissBreadcrumb(crumb.id)}
                  aria-label={`Dismiss saved spot for ${crumb.taskTitle}`}
                  className="p-1 rounded-lg cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={15} />
                </button>
              </div>

              <div>
                <h2 className="font-semibold text-base">{crumb.taskTitle}</h2>
                {crumb.whereStopped ? (
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    Stopped at: {crumb.whereStopped}
                  </p>
                ) : null}
                <p className="text-sm mt-2">
                  <span className="font-medium">Next tiny step:</span> {crumb.nextMicroStep}
                </p>
                {crumb.contextNote ? (
                  <p className="text-xs mt-1 font-mono" style={{ color: 'var(--text-muted)' }}>
                    {crumb.contextNote}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={() => void resumeBreadcrumb(crumb)}>
                  <Play size={14} />
                  Resume in 1 tap
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void dismissBreadcrumb(crumb.id)}>
                  Let this spot go
                </Button>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      {/* Fresh workspace welcome (optional demo loader) */}
      {showFreshEmpty && !settings.hasDismissedDemoHint ? (
        <EmptyState
          icon={<Sparkles size={22} />}
          title="A quiet place to start"
          description="Dump a few racing thoughts, add one task, or explore with realistic sample scenarios (easy to clear anytime)."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => setQuickCaptureOpen(true)}>
                <Plus size={16} />
                Capture a thought
              </Button>
              <Button variant="secondary" onClick={() => void loadSampleScenarios()}>
                Try sample scenarios (A–E)
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void updateSettings({ hasDismissedDemoHint: true })}
              >
                Start blank
              </Button>
            </div>
          }
        />
      ) : null}

      {/* Curated Today Slate */}
      {!showFreshEmpty || settings.hasDismissedDemoHint ? (
        <section aria-label="Today's small slate" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-semibold">
                Right now ({todayList.length}/{settings.maxTodayPicks})
              </h2>
              {todayList.length > 0 ? (
                <Badge tone="neutral">
                  <Clock size={12} />
                  <span className="tabular-nums">
                    {totalEstimate.calibrated !== totalEstimate.raw
                      ? `~${formatMinutes(totalEstimate.calibrated)} realistic (guess ${formatMinutes(totalEstimate.raw)})`
                      : `~${formatMinutes(totalEstimate.raw)}`}
                  </span>
                </Badge>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {activeTasks.length > 0 ? (
                <Button variant="ghost" size="sm" onClick={handleSuggestPlan}>
                  <Sparkles size={14} />
                  Help me pick
                </Button>
              ) : null}
              <Button variant="secondary" size="sm" onClick={() => setView('tasks')}>
                Manage tasks
              </Button>
            </div>
          </div>

          {overSoftCap ? (
            <p className="text-xs" style={{ color: 'var(--warm)' }}>
              A bit above your gentle soft cap ({settings.maxTodayPicks}) — totally fine, or tap “Move to later” on anything that can wait.
            </p>
          ) : null}

          {visibleSuggestion ? (
            <Card subtle className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">Gentle suggestion</p>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {visibleSuggestion.rationale}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSuggestedPlanIds(null)}
                  aria-label="Dismiss suggestion"
                  className="p-1 rounded cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X size={15} />
                </button>
              </div>
              <ul className="text-sm space-y-1">
                {visibleSuggestion.anchorId ? (
                  <li>
                    <Badge tone="accent" className="mr-2">Anchor</Badge>
                    {activeTasks.find((t) => t.id === visibleSuggestion.anchorId)?.title}
                  </li>
                ) : null}
                {visibleSuggestion.lightIds.map((id) => (
                  <li key={id}>
                    <Badge tone="neutral" className="mr-2">Light</Badge>
                    {activeTasks.find((t) => t.id === id)?.title}
                  </li>
                ))}
              </ul>
              <div className="flex gap-2">
                <Button variant="primary" size="sm" onClick={() => void applySuggestedPlan()}>
                  Use these picks
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSuggestedPlanIds(null)}>
                  Keep current
                </Button>
              </div>
            </Card>
          ) : null}

          {todayList.length === 0 ? (
            <EmptyState
              icon={<Check size={20} />}
              title="Clear slate for right now"
              description={
                waitingPool.length > 0
                  ? `You have ${waitingPool.length} active task${waitingPool.length === 1 ? '' : 's'} waiting calmly. Pick just 1 to start.`
                  : 'Add one small task or capture what is on your mind.'
              }
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {waitingPool.length > 0 ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void setTaskTodaySlot(waitingPool[0].id, 'anchor')}
                    >
                      Bring “{waitingPool[0].title.slice(0, 28)}
                      {waitingPool[0].title.length > 28 ? '…' : ''}” to Today
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" onClick={() => setView('tasks')}>
                      <Plus size={15} />
                      Add a task
                    </Button>
                  )}
                </div>
              }
            />
          ) : (
            <div className="space-y-3">
              {todayList.map((task) => {
                const isAnchor = task.todaySlot === 'anchor';
                const cal = computeCalibration(focusSessions, task.estimatedMinutes, task.category);
                const nextStep = task.steps.find((s) => !s.done);
                const doneSteps = task.steps.filter((s) => s.done).length;
                return (
                  <Card
                    key={task.id}
                    className="space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={isAnchor ? 'accent' : 'neutral'}>
                            {isAnchor ? 'Anchor' : 'Light'}
                          </Badge>
                          <Badge tone="neutral">
                            <Clock size={11} />
                            <span className="tabular-nums">
                              {cal.scope !== 'none' && cal.suggestedMinutes !== task.estimatedMinutes
                                ? `~${cal.suggestedMinutes}m (est. ${task.estimatedMinutes}m)`
                                : `${task.estimatedMinutes}m`}
                            </span>
                          </Badge>
                          {task.dueDate ? (
                            <Badge tone="warm">
                              Target: {formatFriendlyDate(task.dueDate)}
                            </Badge>
                          ) : null}
                        </div>
                        <h3 className="text-base font-semibold leading-snug break-words">{task.title}</h3>
                        {nextStep ? (
                          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                            Next step: {nextStep.text}
                            {task.steps.length > 0 ? ` (${doneSteps}/${task.steps.length} done)` : ''}
                          </p>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() => void markTaskDone(task.id)}
                        aria-label={`Mark "${task.title}" done`}
                        className="shrink-0 w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
                        style={{
                          border: '1.5px solid var(--border-strong)',
                          color: 'var(--text-muted)',
                        }}
                        title="Check off"
                      >
                        <Check size={16} />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="primary" size="sm" onClick={() => setStarterTask(task)}>
                        <Sparkles size={14} />
                        Just start (2 min)
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void setTaskTodaySlot(task.id, 'none')}
                      >
                        Move to later
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* Gentle Capture Inbox Pointer */}
      {inboxCount > 0 ? (
        <Card subtle className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">
              {inboxCount} captured thought{inboxCount === 1 ? '' : 's'} parked safely
            </p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Sort them later — or tap once for calm category suggestions.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setView('capture')}>
            Open inbox
            <ArrowRight size={14} />
          </Button>
        </Card>
      ) : null}

      <GettingStartedModal task={starterTask} onClose={() => setStarterTask(null)} />
    </div>
  );
};
