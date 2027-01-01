import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Clock,
  Coffee,
  Hourglass,
  Inbox,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { computeCalibration } from '../lib/calibration';
import {
  daysBetween,
  formatFriendlyDate,
  formatRelativeTime,
  getLastNDays,
  greetingForHour,
  toLocalDateKey,
} from '../lib/dates';
import { suggestDailyPlanLocal } from '../lib/localAssistant';
import { computeWaitingWindow, offsetHHMM } from '../lib/waitingMode';
import { formatMinutes } from '../lib/utils';
import { CATEGORY_LABELS, type Breadcrumb, type EnergyLevel, type Task, type TaskCategory } from '../types';
import { Badge, Button, Card } from '../components/ui/Primitives';

const ENERGY_OPTIONS: Array<{ value: EnergyLevel; label: string; icon: React.FC<{ size?: number }> }> = [
  { value: 'low', label: 'Low', icon: Coffee },
  { value: 'steady', label: 'Steady', icon: Sun },
  { value: 'high', label: 'High', icon: Zap },
];

function medallionTone(category: TaskCategory): string {
  switch (category) {
    case 'study':
    case 'personal':
      return 'pebble-medallion-slate';
    case 'work':
    case 'admin':
      return 'pebble-medallion-mist';
    case 'home':
    case 'errand':
      return 'pebble-medallion-sand';
    default:
      return 'pebble-medallion-sage';
  }
}

export const TodayView: React.FC = () => {
  const {
    tasks,
    thoughts,
    breadcrumbs,
    focusSessions,
    activityDays,
    settings,
    daysSinceLastActive,
    dismissWelcomeBack,
    setEnergyLevel,
    setTaskTodaySlot,
    applyDailyPlanSelection,
    freshStartToday,
    markTaskDone,
    startFocusForTask,
    startQuickTimer,
    updateBreadcrumb,
    resumeBreadcrumb,
    dismissBreadcrumb,
    setQuickCaptureOpen,
    setView,
    loadSampleScenarios,
    notify,
  } = usePebble();

  const [suggestedPlanIds, setSuggestedPlanIds] = useState<{
    anchorId?: string;
    lightIds: string[];
    rationale: string;
  } | null>(null);
  const [editingCrumbId, setEditingCrumbId] = useState<string | null>(null);
  const [crumbNoteDraft, setCrumbNoteDraft] = useState('');
  const [crumbNextDraft, setCrumbNextDraft] = useState('');
  const [showAllBreadcrumbs, setShowAllBreadcrumbs] = useState(false);
  const [waitingOpen, setWaitingOpen] = useState(false);
  const [waitingUntil, setWaitingUntil] = useState('');
  const [waitingTick, setWaitingTick] = useState(0);

  useEffect(() => {
    if (!waitingUntil) return undefined;
    const id = window.setInterval(() => setWaitingTick((t) => t + 1), 30_000);
    return () => window.clearInterval(id);
  }, [waitingUntil]);

  const waitingWindow = useMemo(() => {
    if (!waitingUntil) return null;
    void waitingTick;
    return computeWaitingWindow(waitingUntil, tasks, focusSessions);
  }, [focusSessions, tasks, waitingTick, waitingUntil]);

  const todayKey = toLocalDateKey();
  const activeBreadcrumbs = useMemo(() => breadcrumbs.filter((b) => b.active), [breadcrumbs]);
  const staleBreadcrumbs = useMemo(
    () => activeBreadcrumbs.filter((b) => daysBetween(toLocalDateKey(new Date(b.pausedAt)), todayKey) >= 3),
    [activeBreadcrumbs, todayKey],
  );
  const activeTasks = useMemo(() => tasks.filter((t) => t.status === 'active'), [tasks]);
  const anchorTasks = useMemo(
    () => activeTasks.filter((t) => t.todaySlot === 'anchor'),
    [activeTasks],
  );
  const anchorTask = anchorTasks[0] ?? null;
  const lightTasks = useMemo(
    () => activeTasks.filter((t) => t.todaySlot === 'light'),
    [activeTasks],
  );
  const todayList = useMemo(
    () => [...anchorTasks, ...lightTasks],
    [anchorTasks, lightTasks],
  );
  const secondaryToday = useMemo(
    () => (anchorTask ? todayList.filter((t) => t.id !== anchorTask.id) : todayList.slice(1)),
    [anchorTask, todayList],
  );
  const heroTask = anchorTask ?? todayList[0] ?? null;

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

  const waitingPool = useMemo(() => {
    const pool = activeTasks.filter((t) => t.todaySlot === 'none');
    if (settings.energyLevel !== 'low') return pool;
    const effortRank = { light: 0, medium: 1, heavy: 2 };
    return [...pool].sort((a, b) => {
      const diff = effortRank[a.effort] - effortRank[b.effort];
      return diff !== 0 ? diff : a.estimatedMinutes - b.estimatedMinutes;
    });
  }, [activeTasks, settings.energyLevel]);

  const lighterSwapCandidate = useMemo(() => {
    if (settings.energyLevel !== 'low' || !anchorTask || anchorTask.effort !== 'heavy') return null;
    const candidates = activeTasks
      .filter((t) => t.id !== anchorTask.id && (t.effort === 'light' || t.effort === 'medium'))
      .sort((a, b) => {
        const rank = { light: 0, medium: 1, heavy: 2 };
        const diff = rank[a.effort] - rank[b.effort];
        return diff !== 0 ? diff : a.estimatedMinutes - b.estimatedMinutes;
      });
    return candidates[0] ?? null;
  }, [activeTasks, anchorTask, settings.energyLevel]);

  const hasInboxThoughts = useMemo(
    () => thoughts.some((t) => t.status === 'inbox'),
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

  // Quiet 7-bar activity sparkline (non-punitive visual rhythm inspired by reference summary)
  const sparkBars = useMemo(() => {
    const days = getLastNDays(7);
    const byDate = new Map(activityDays.map((d) => [d.date, d]));
    const scores = days.map((k) => {
      const e = byDate.get(k);
      return e
        ? e.tasksStarted + e.stepsCompleted + e.sessionsResumed + e.thoughtsCaptured + e.routinesTouched
        : 0;
    });
    const max = Math.max(...scores, 4);
    return days.map((dateKey, idx) => ({
      dateKey,
      isToday: dateKey === todayKey,
      pct: scores[idx] === 0 ? 18 : Math.max(28, Math.round((scores[idx] / max) * 100)),
      active: scores[idx] > 0,
    }));
  }, [activityDays, todayKey]);

  const handlePickOneForMe = () => {
    const candidates = todayList.length > 0 ? todayList : activeTasks;
    if (candidates.length === 0) {
      startQuickTimer('Just 2 calm minutes (pick one tiny thing)', 2, 'starter');
      return;
    }
    const effortRank = { light: 0, medium: 1, heavy: 2 };
    const sorted = [...candidates].sort((a, b) => {
      const aDiff = effortRank[a.effort] - effortRank[b.effort];
      if (settings.energyLevel === 'low' && aDiff !== 0) return aDiff;
      if (a.estimatedMinutes !== b.estimatedMinutes) return a.estimatedMinutes - b.estimatedMinutes;
      return aDiff;
    });
    startFocusForTask(sorted[0], { minutes: 2, mode: 'starter' });
  };

  const handleStartTwoMin = (task: Task) => {
    startFocusForTask(task, { minutes: 2, mode: 'starter' });
  };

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

  const openCrumbEdit = (crumb: Breadcrumb) => {
    setEditingCrumbId(crumb.id);
    setCrumbNextDraft(crumb.nextMicroStep);
    setCrumbNoteDraft(crumb.contextNote ?? '');
  };

  const saveCrumbEdit = async (e: React.FormEvent, crumb: Breadcrumb) => {
    e.preventDefault();
    await updateBreadcrumb(crumb.id, {
      nextMicroStep: crumbNextDraft.trim() || crumb.nextMicroStep,
      contextNote: crumbNoteDraft.trim() || undefined,
    });
    setEditingCrumbId(null);
  };

  const clearStaleBreadcrumbs = async () => {
    await Promise.all(staleBreadcrumbs.map((b) => dismissBreadcrumb(b.id)));
    notify('Old saved spots tucked away.');
  };

  const showFreshEmpty =
    tasks.length === 0 && thoughts.length === 0 && focusSessions.length === 0;

  const heroCal = heroTask
    ? computeCalibration(focusSessions, heroTask.estimatedMinutes, heroTask.category)
    : null;
  const heroNextStep = heroTask ? heroTask.steps.find((s) => !s.done) : null;
  const heroDoneSteps = heroTask ? heroTask.steps.filter((s) => s.done).length : 0;
  const heroProgressPct =
    heroTask && heroTask.steps.length > 0
      ? Math.round((heroDoneSteps / heroTask.steps.length) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Unified Frosted Glass Hero Panel */}
      <section className="pebble-canopy pebble-canopy-mobile-edge px-4 pt-4 pb-8 sm:px-6 lg:p-8">
        <div className="max-w-[896px] mx-auto space-y-6">
        {/* Greeting + Energy Check-in */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h1 className="type-display">
              {greetingForHour()}
            </h1>
            <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
              {settings.energyLevel === 'low'
                ? 'Low energy — one tiny step counts.'
                : settings.energyLevel === 'high'
                  ? 'High energy — one anchor plus light follow-ups.'
                  : 'One small step now. Everything else can wait.'}
            </p>
          </div>

          <div
            className="pebble-segment self-start sm:self-center"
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
                  data-active={active}
                  onClick={() => void setEnergyLevel(opt.value)}
                  className="pebble-segment-item type-meta inline-flex items-center gap-1 px-3 cursor-pointer"
                >
                  <Icon size={14} />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Single Focal Point Glass Hero Card */}
        {showFreshEmpty && !settings.hasDismissedDemoHint ? (
          <div className="pebble-glass p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2 max-w-md">
                <span className="pebble-glass-chip type-meta font-medium inline-flex items-center gap-1 px-3 py-1">
                  <Sparkles size={14} />
                  Ready when you are
                </span>
                <h2 className="type-heading">
                  A quiet place to start
                </h2>
                <p className="type-body" style={{ color: 'var(--text-muted)' }}>
                  No setup needed. Start 2 calm minutes right now or unload whatever is on your mind.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button variant="primary" size="md" onClick={handlePickOneForMe}>
                <Play size={16} />
                Start 2 calm minutes
              </Button>
              <Button variant="glass" size="md" onClick={() => setQuickCaptureOpen(true)}>
                <Plus size={16} />
                Unload a thought
              </Button>
            </div>
            <div>
              <button
                type="button"
                onClick={() => void loadSampleScenarios()}
                className="type-meta underline underline-offset-4 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                Or try sample scenarios (A–E)
              </button>
            </div>
          </div>
        ) : heroTask ? (
          <div className="pebble-glass p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={heroTask.todaySlot === 'anchor' ? 'accent' : 'neutral'}>
                  {heroTask.todaySlot === 'anchor' ? 'Anchor' : 'Light'}
                </Badge>
                <span className="type-meta tabular-nums inline-flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  <Clock size={14} />
                  {heroCal && heroCal.scope !== 'none' && heroCal.suggestedMinutes !== heroTask.estimatedMinutes
                    ? `~${heroCal.suggestedMinutes}m (est. ${heroTask.estimatedMinutes}m)`
                    : `${heroTask.estimatedMinutes}m`}
                </span>
                {heroTask.dueDate ? (
                  <span className="type-meta font-semibold" style={{ color: 'var(--accent)' }}>
                    Target: {formatFriendlyDate(heroTask.dueDate)}
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => void markTaskDone(heroTask.id)}
                aria-label={`Mark "${heroTask.title}" done`}
                className="pebble-check-circle cursor-pointer"
                title="Check off"
              >
                <Check size={18} strokeWidth={2} />
              </button>
            </div>

            <div className="space-y-2">
              <h2 className="type-heading break-words">
                {heroTask.title}
              </h2>
              {heroNextStep ? (
                <p className="type-body" style={{ color: 'var(--text-muted)' }}>
                  Next step: {heroNextStep.text}
                  {heroTask.steps.length > 0 ? ` (${heroDoneSteps}/${heroTask.steps.length})` : ''}
                </p>
              ) : (
                <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                  {CATEGORY_LABELS[heroTask.category]}
                </p>
              )}
              {heroTask.steps.length > 0 ? (
                <div
                  className="h-1 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--border)' }}
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(heroProgressPct, heroDoneSteps > 0 ? 8 : 0)}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Button variant="primary" size="md" onClick={() => handleStartTwoMin(heroTask)}>
                <Play size={16} />
                Start 2 min
              </Button>
              <Button
                variant="glass"
                size="md"
                onClick={() => void setTaskTodaySlot(heroTask.id, 'none')}
              >
                Later
              </Button>
            </div>
          </div>
        ) : (
          <div className="pebble-glass p-6 space-y-4">
            <div className="space-y-2">
              <h2 className="type-heading">
                Clear slate for right now
              </h2>
              <p className="type-body" style={{ color: 'var(--text-muted)' }}>
                {waitingPool.length > 0
                  ? 'Everything is tucked safely in waiting — pick one small thing when you are ready.'
                  : 'Nothing queued. Start 2 quiet minutes or unload a thought.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {waitingPool.length > 0 ? (
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => void setTaskTodaySlot(waitingPool[0].id, 'anchor')}
                >
                  Bring “{waitingPool[0].title.slice(0, 28)}
                  {waitingPool[0].title.length > 28 ? '…' : ''}” to Today
                </Button>
              ) : (
                <Button variant="primary" size="md" onClick={handlePickOneForMe}>
                  <Play size={16} />
                  Start 2 calm minutes
                </Button>
              )}
              <Button variant="glass" size="md" onClick={() => setView('tasks')}>
                Open tasks
              </Button>
            </div>
          </div>
        )}

        {/* 3 Circular Glass Quick Actions */}
        {!showFreshEmpty || settings.hasDismissedDemoHint ? (
          <div className="grid grid-cols-3 gap-4 max-w-sm mx-auto pt-2">
            <button
              type="button"
              onClick={handlePickOneForMe}
              aria-label="I’m stuck — pick 1"
              className="flex flex-col items-center gap-2 cursor-pointer group"
            >
              <span className="pebble-glass-action w-12 h-12 rounded-full flex items-center justify-center">
                <Sparkles size={18} strokeWidth={1.85} />
              </span>
              <span className="type-meta font-medium">
                Pick 1
              </span>
            </button>

            <button
              type="button"
              onClick={() => setQuickCaptureOpen(true)}
              aria-label="Capture thought"
              className="flex flex-col items-center gap-2 cursor-pointer group"
            >
              <span className="pebble-glass-action w-12 h-12 rounded-full flex items-center justify-center">
                <Plus size={18} strokeWidth={2} />
              </span>
              <span className="type-meta font-medium">
                Capture
              </span>
            </button>

            {activeTasks.length > 0 ? (
              <button
                type="button"
                onClick={handleSuggestPlan}
                className="flex flex-col items-center gap-2 cursor-pointer group"
              >
                <span className="pebble-glass-action w-12 h-12 rounded-full flex items-center justify-center">
                  <SlidersHorizontal size={18} strokeWidth={1.85} />
                </span>
                <span className="type-meta font-medium">
                  Swap picks
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setView('tasks')}
                className="flex flex-col items-center gap-2 cursor-pointer group"
              >
                <span className="pebble-glass-action w-12 h-12 rounded-full flex items-center justify-center">
                  <ChevronRight size={18} strokeWidth={1.85} />
                </span>
                <span className="type-meta font-medium">
                  Open tasks
                </span>
              </button>
            )}
          </div>
        ) : null}
        </div>
      </section>

      {/* Calm Working Sheet Below Canopy */}
      <div className="max-w-[896px] mx-auto px-4 sm:px-6 lg:px-0 space-y-6">
        {/* Zero-guilt return banner with 1-tap Fresh slate */}
        {daysSinceLastActive >= 2 ? (
          <Card tone="subtle" className="space-y-4">
            <div className="space-y-1">
              <p className="type-body font-semibold">
                Welcome back. Nothing is lost or overdue.
              </p>
              <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                It’s been {daysSinceLastActive} days since your last check-in. Tuck old picks aside for a clean slate — nothing gets deleted.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" onClick={() => void freshStartToday()}>
                <RotateCcw size={14} />
                Fresh slate today
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setView('routines')}>
                Low-energy routines
              </Button>
              <Button variant="ghost" size="sm" onClick={dismissWelcomeBack}>
                Keep current picks
              </Button>
            </div>
          </Card>
        ) : null}

        {/* Low-energy heavy anchor swap nudge */}
        {lighterSwapCandidate ? (
          <Card tone="subtle" className="flex flex-wrap items-center justify-between gap-2 p-4">
            <span className="type-meta" style={{ color: 'var(--text-muted)' }}>
              Heavy anchor on a low-energy day? Start with “{lighterSwapCandidate.title}” instead?
            </span>
            <button
              type="button"
              onClick={() => void setTaskTodaySlot(lighterSwapCandidate.id, 'anchor')}
              className="type-meta font-semibold underline underline-offset-4 cursor-pointer shrink-0 whitespace-nowrap"
              style={{ color: 'var(--accent)' }}
            >
              Switch anchor
            </button>
          </Card>
        ) : null}

        {/* Gentle Plan Suggestion Drawer */}
        {visibleSuggestion ? (
          <Card className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <p className="type-heading">Gentle suggestion</p>
                <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                  {visibleSuggestion.rationale}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSuggestedPlanIds(null)}
                aria-label="Dismiss suggestion"
                className="pebble-icon-btn w-9 h-9 flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <ul className="space-y-2">
              {visibleSuggestion.anchorId ? (
                <li className="flex items-center gap-2 type-body">
                  <Badge tone="accent">Anchor</Badge>
                  <span className="font-medium">
                    {activeTasks.find((t) => t.id === visibleSuggestion.anchorId)?.title}
                  </span>
                </li>
              ) : null}
              {visibleSuggestion.lightIds.map((id) => (
                <li key={id} className="flex items-center gap-2 type-body">
                  <Badge tone="neutral">Light</Badge>
                  <span>{activeTasks.find((t) => t.id === id)?.title}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" size="sm" onClick={() => void applySuggestedPlan()}>
                Use these picks
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setSuggestedPlanIds(null)}>
                Keep current
              </Button>
            </div>
          </Card>
        ) : null}

        {/* Task Recovery: Active Resume Breadcrumbs */}
        {activeBreadcrumbs.length > 0 ? (
          <section aria-label="Resume where you left off" className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="type-heading">Resume spot</h2>
              {staleBreadcrumbs.length > 0 && daysSinceLastActive < 2 ? (
                <button
                  type="button"
                  onClick={() => void clearStaleBreadcrumbs()}
                  className="type-meta font-semibold cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  Tuck old spots away
                </button>
              ) : null}
            </div>
            {(showAllBreadcrumbs ? activeBreadcrumbs : activeBreadcrumbs.slice(0, 2)).map((crumb) => (
              <Card key={crumb.id} tone="warm" className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="pebble-medallion" style={{ backgroundColor: 'var(--surface)', color: 'var(--warm)', border: '1px solid var(--warm-border)' }}>
                      <PauseCircle size={18} strokeWidth={1.85} />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <h3 className="type-body font-semibold break-words">{crumb.taskTitle}</h3>
                      <p className="type-meta" style={{ color: 'var(--warm)' }}>
                        Saved spot · {formatRelativeTime(crumb.pausedAt)}
                        {crumb.whereStopped ? ` · ${crumb.whereStopped}` : ''}
                      </p>
                      <p className="type-body pt-1">
                        <span className="font-medium">Next tiny step:</span> {crumb.nextMicroStep}
                      </p>
                      {crumb.contextNote ? (
                        <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                          {crumb.contextNote}
                        </p>
                      ) : null}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void dismissBreadcrumb(crumb.id)}
                    aria-label={`Dismiss saved spot for ${crumb.taskTitle}`}
                    className="pebble-icon-btn w-9 h-9 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                {editingCrumbId === crumb.id ? (
                  <form onSubmit={(e) => void saveCrumbEdit(e, crumb)} className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--warm-border)' }}>
                    <input
                      type="text"
                      value={crumbNextDraft}
                      onChange={(e) => setCrumbNextDraft(e.target.value)}
                      placeholder="Next tiny step"
                      aria-label="Edit next tiny step"
                      className="pebble-input w-full px-3 py-2"
                    />
                    <input
                      type="text"
                      value={crumbNoteDraft}
                      onChange={(e) => setCrumbNoteDraft(e.target.value)}
                      placeholder="Optional note (file, line, page, tab)"
                      aria-label="Optional context note"
                      className="pebble-input w-full px-3 py-2"
                    />
                    <div className="flex gap-2">
                      <Button type="submit" variant="primary" size="sm">Save note</Button>
                      <Button variant="ghost" size="sm" onClick={() => setEditingCrumbId(null)}>Cancel</Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="primary" size="sm" onClick={() => void resumeBreadcrumb(crumb)}>
                      <Play size={14} />
                      Resume in 1 tap
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => openCrumbEdit(crumb)}>
                      <Pencil size={14} />
                      {crumb.contextNote ? 'Edit note' : 'Add note'}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => void dismissBreadcrumb(crumb.id)}>
                      Let go
                    </Button>
                  </div>
                )}
              </Card>
            ))}
            {activeBreadcrumbs.length > 2 ? (
              <button
                type="button"
                onClick={() => setShowAllBreadcrumbs((v) => !v)}
                className="type-meta font-semibold underline underline-offset-4 px-1 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                {showAllBreadcrumbs
                  ? 'Show fewer saved spots'
                  : `Show ${activeBreadcrumbs.length - 2} more saved spot${activeBreadcrumbs.length - 2 === 1 ? '' : 's'}`}
              </button>
            ) : null}
          </section>
        ) : null}

        {/* Summary Metric Row + Quiet 7-bar sparkline (mirrors reference layout) */}
        {!showFreshEmpty || settings.hasDismissedDemoHint ? (
          <section aria-label="Today's small slate" className="space-y-4">
            <div className="flex items-end justify-between gap-4 px-1">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="type-heading">
                    Right now ({todayList.length}/{settings.maxTodayPicks})
                  </h2>
                </div>
                {todayList.length > 0 ? (
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="type-display tabular-nums">
                      ~{formatMinutes(totalEstimate.calibrated)}
                    </span>
                    <span className="type-meta" style={{ color: 'var(--text-muted)' }}>
                      {totalEstimate.calibrated !== totalEstimate.raw
                        ? `realistic (guess ${formatMinutes(totalEstimate.raw)})`
                        : 'gentle estimate'}
                    </span>
                  </div>
                ) : (
                  <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                    Light pace for today
                  </p>
                )}
              </div>

              {/* Quiet 7-day presence sparkline */}
              <div
                className="flex items-end gap-1.5 h-12 pb-1 shrink-0"
                role="img"
                aria-label="Recent 7-day gentle presence bars"
              >
                {sparkBars.map((bar) => (
                  <span
                    key={bar.dateKey}
                    className="w-1.5 rounded-full transition-opacity"
                    style={{
                      height: `${bar.pct}%`,
                      backgroundColor: bar.isToday
                        ? 'var(--accent)'
                        : bar.active
                          ? 'var(--border-strong)'
                          : 'var(--border)',
                      opacity: bar.isToday ? 1 : bar.active ? 0.9 : 0.65,
                    }}
                  />
                ))}
              </div>
            </div>

            {overSoftCap ? (
              <p className="type-meta px-1" style={{ color: 'var(--warm)' }}>
                A bit above your gentle soft cap ({settings.maxTodayPicks}) — totally fine, or tap Later on anything that can wait.
              </p>
            ) : null}

            {/* Secondary Today Rows (grouped list cards with soft category medallions) */}
            {secondaryToday.length > 0 ? (
              <div className="space-y-2">
                {secondaryToday.map((task) => {
                  const isAnchor = task.todaySlot === 'anchor';
                  const cal = computeCalibration(focusSessions, task.estimatedMinutes, task.category);
                  const nextStep = task.steps.find((s) => !s.done);
                  return (
                    <Card key={task.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className={`pebble-medallion ${medallionTone(task.category)}`} aria-hidden="true">
                          <Clock size={18} strokeWidth={1.85} />
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <h3 className="type-body font-semibold break-words">{task.title}</h3>
                          <p className="type-meta truncate" style={{ color: 'var(--text-muted)' }}>
                            {isAnchor ? 'Anchor' : 'Light'} ·{' '}
                            {nextStep ? `Next: ${nextStep.text}` : CATEGORY_LABELS[task.category]}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <span className="type-meta font-semibold tabular-nums mr-1" style={{ color: 'var(--text-muted)' }}>
                          {cal.scope !== 'none' && cal.suggestedMinutes !== task.estimatedMinutes
                            ? `~${cal.suggestedMinutes}m`
                            : `${task.estimatedMinutes}m`}
                        </span>
                        <Button variant="secondary" size="sm" onClick={() => handleStartTwoMin(task)}>
                          <Play size={14} />
                          Start 2 min
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void setTaskTodaySlot(task.id, 'none')}
                        >
                          Later
                        </Button>
                        <button
                          type="button"
                          onClick={() => void markTaskDone(task.id)}
                          aria-label={`Mark "${task.title}" done`}
                          className="pebble-check-circle cursor-pointer"
                          title="Check off"
                        >
                          <Check size={16} strokeWidth={2.2} />
                        </button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Waiting-Mode Time-Window Helper (dissolves "waiting for an appointment" paralysis) */}
        {!showFreshEmpty || settings.hasDismissedDemoHint ? (
          <Card tone="subtle" className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setWaitingOpen((o) => !o)}
                aria-expanded={waitingOpen || Boolean(waitingUntil)}
                className="flex items-center gap-2 text-left cursor-pointer"
              >
                <Hourglass size={16} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <span className="type-meta font-semibold">
                  {waitingWindow && waitingWindow.status === 'ok'
                    ? `Waiting mode: ${formatMinutes(waitingWindow.usableMinutes)} usable before ${waitingWindow.targetLabel}`
                    : 'In waiting mode? Set your next appointment time'}
                </span>
              </button>
              {waitingUntil ? (
                <button
                  type="button"
                  onClick={() => {
                    setWaitingUntil('');
                    setWaitingOpen(false);
                  }}
                  className="type-meta underline underline-offset-4 cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Clear
                </button>
              ) : null}
            </div>

            {waitingOpen || waitingUntil ? (
              <div className="space-y-3 pt-2 border-t pebble-divider">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 type-meta" style={{ color: 'var(--text-muted)' }}>
                    <span>Next thing at</span>
                    <input
                      type="time"
                      value={waitingUntil}
                      onChange={(e) => setWaitingUntil(e.target.value)}
                      aria-label="Next appointment or event time"
                      className="pebble-input px-3 py-1.5 tabular-nums"
                      style={{ minHeight: 36, fontSize: 'var(--text-meta)' }}
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { label: '+45m', mins: 45 },
                      { label: '+1h', mins: 60 },
                      { label: '+2h', mins: 120 },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setWaitingUntil(offsetHHMM(preset.mins))}
                        className="type-meta rounded-full px-2.5 min-h-[32px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: 'var(--surface)',
                          color: 'var(--text-muted)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {waitingWindow ? (
                  waitingWindow.status === 'passed' ? (
                    <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                      {waitingWindow.targetLabel} has already passed today — pick a later time or clear it.
                    </p>
                  ) : waitingWindow.status === 'too_soon' ? (
                    <p className="type-meta" style={{ color: 'var(--warm)' }}>
                      Only ~{formatMinutes(waitingWindow.minutesUntil)} until {waitingWindow.targetLabel}. Totally fine to just breathe, grab water, and get ready.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                        {formatMinutes(waitingWindow.minutesUntil)} until {waitingWindow.targetLabel} ·{' '}
                        <strong style={{ color: 'var(--text)' }}>
                          ~{formatMinutes(waitingWindow.usableMinutes)} comfortable window
                        </strong>{' '}
                        (includes a {waitingWindow.bufferMinutes}m transition buffer).
                      </p>
                      {waitingWindow.fittingTasks.length > 0 ? (
                        <ul className="space-y-2">
                          {waitingWindow.fittingTasks.map(({ task, calibratedMinutes }) => (
                            <li
                              key={task.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] px-3 py-2"
                              style={{
                                backgroundColor: 'var(--surface)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="type-body font-medium truncate">{task.title}</p>
                                <p className="type-meta tabular-nums" style={{ color: 'var(--text-muted)' }}>
                                  Fits easily (~{formatMinutes(calibratedMinutes)})
                                </p>
                              </div>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handleStartTwoMin(task)}
                              >
                                <Play size={14} />
                                Start 2 min
                              </Button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                          No full active task fits in ~{formatMinutes(waitingWindow.usableMinutes)} — you can still do a 2-minute starter or rest guilt-free.
                        </p>
                      )}
                    </div>
                  )
                ) : (
                  <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                    Pick a clock time or quick preset to see what comfortably fits before you need to leave.
                  </p>
                )}
              </div>
            ) : null}
          </Card>
        ) : null}

        {/* Gentle Parked Thoughts Pointer (count-free) */}
        {hasInboxThoughts ? (
          <Card className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="pebble-medallion pebble-medallion-slate" aria-hidden="true">
                <Inbox size={18} strokeWidth={1.85} />
              </span>
              <div className="min-w-0">
                <p className="type-body font-semibold">A few thoughts are parked safely</p>
                <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                  No rush — peek whenever you want, or leave them for later.
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="self-start sm:self-center shrink-0"
              onClick={() => setView('capture')}
            >
              Open notes
              <ChevronRight size={14} />
            </Button>
          </Card>
        ) : null}
      </div>
    </div>
  );
};
