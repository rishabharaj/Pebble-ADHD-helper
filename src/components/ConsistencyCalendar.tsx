import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { useCloudSync } from '../context/CloudSyncContext';
import { toLocalDateKey } from '../lib/dates';
import {
  buildDayTimeline,
  buildMonthGrid,
  computeDayPresenceMap,
  formatMonthTitle,
  formatShortDateHeading,
  WEEKDAY_LABELS,
  type TimelineFilter,
} from '../lib/calendarTimeline';

export const ConsistencyCalendar: React.FC = () => {
  const {
    activityDays,
    routines,
    routineLogs,
    focusSessions,
    tasks,
    thoughts,
    setView,
  } = usePebble();
  const { calendarConnected, googleEvents, refreshGoogleEvents } = useCloudSync();

  const todayKey = toLocalDateKey();
  const now = useMemo(() => new Date(), []);
  const [cursorYear, setCursorYear] = useState(now.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(now.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);
  const [filter, setFilter] = useState<TimelineFilter>('all');

  useEffect(() => {
    if (!calendarConnected) return;
    const start = new Date(cursorYear, cursorMonth, 1).toISOString();
    const end = new Date(cursorYear, cursorMonth + 1, 1).toISOString();
    void refreshGoogleEvents(start, end);
  }, [calendarConnected, cursorMonth, cursorYear, refreshGoogleEvents]);

  const monthCells = useMemo(
    () => buildMonthGrid(cursorYear, cursorMonth),
    [cursorYear, cursorMonth],
  );
  const monthTitle = useMemo(
    () => formatMonthTitle(cursorYear, cursorMonth),
    [cursorYear, cursorMonth],
  );

  const presenceMap = useMemo(
    () =>
      computeDayPresenceMap({
        activityDays,
        routineLogs,
        focusSessions,
        tasks,
        thoughts,
        googleEvents,
      }),
    [activityDays, focusSessions, googleEvents, routineLogs, tasks, thoughts],
  );

  const monthStats = useMemo(() => {
    const inMonthCells = monthCells.filter((c) => c.inMonth);
    let activeDays = 0;
    for (const c of inMonthCells) {
      if ((presenceMap.get(c.dateKey)?.level ?? 0) > 0) activeDays += 1;
    }
    return { activeDays, totalDays: inMonthCells.length };
  }, [monthCells, presenceMap]);

  const rawTimeline = useMemo(
    () =>
      buildDayTimeline(selectedDateKey, {
        routines,
        routineLogs,
        focusSessions,
        tasks,
        thoughts,
        googleEvents,
      }),
    [focusSessions, googleEvents, routineLogs, routines, selectedDateKey, tasks, thoughts],
  );

  const timelineItems = useMemo(() => {
    if (filter === 'all') return rawTimeline;
    return rawTimeline.filter((item) => item.source === filter);
  }, [filter, rawTimeline]);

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
      if (
        d.tasksStarted +
          d.stepsCompleted +
          d.sessionsResumed +
          d.thoughtsCaptured +
          d.routinesTouched >
        0
      ) {
        activeDays += 1;
      }
    }
    return { tasksStarted, stepsCompleted, sessionsResumed, thoughtsCaptured, activeDays };
  }, [activityDays]);

  const shiftMonth = (delta: number) => {
    const next = new Date(cursorYear, cursorMonth + delta, 1);
    setCursorYear(next.getFullYear());
    setCursorMonth(next.getMonth());
  };

  const jumpToToday = () => {
    const d = new Date();
    setCursorYear(d.getFullYear());
    setCursorMonth(d.getMonth());
    setSelectedDateKey(toLocalDateKey(d));
  };

  const dotStyle = (level: 0 | 1 | 2 | 3, isToday: boolean, isSelected: boolean): React.CSSProperties => {
    const base: React.CSSProperties =
      level === 3
        ? {
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-contrast)',
            border: '1px solid var(--accent)',
          }
        : level === 2
          ? {
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent)',
              border: '1.5px solid var(--accent)',
            }
          : level === 1
            ? {
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
                border: '1px solid var(--accent-border)',
              }
            : {
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-muted)',
                border: '1px solid var(--border-subtle)',
              };

    if (isToday) {
      base.border = '2px solid var(--warm)';
    }
    if (isSelected) {
      base.boxShadow = '0 0 0 2px var(--text)';
    }
    return base;
  };

  return (
    <div className="space-y-4 pt-4 border-t pebble-divider">
      {/* Option C Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="type-meta font-semibold" style={{ color: 'var(--text-muted)' }}>
          Showed up{' '}
          <span className="tabular-nums" style={{ color: 'var(--accent)' }}>
            {monthStats.activeDays} of {monthStats.totalDays} days
          </span>{' '}
          in {monthTitle}
        </p>

        <div className="pebble-segment" role="group" aria-label="Filter day timeline">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'pebble', label: 'Pebble wins' },
              { id: 'google', label: 'Google Cal' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              data-active={filter === opt.id}
              aria-pressed={filter === opt.id}
              onClick={() => setFilter(opt.id)}
              className="pebble-segment-item type-meta px-3 cursor-pointer"
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Option C Dual Panel: Pebble Dots Month Grid + Day Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Month Pebble Dots */}
        <div
          className="lg:col-span-7 rounded-[16px] p-4 space-y-4"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="type-heading">{monthTitle}</h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="pebble-icon-btn w-8 h-8 flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={jumpToToday}
                className="type-meta rounded-full px-2.5 min-h-[30px] font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  color: 'var(--text-muted)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="pebble-icon-btn w-8 h-8 flex items-center justify-center cursor-pointer"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div
            role="grid"
            aria-label={`Monthly consistency calendar for ${monthTitle}`}
            className="space-y-2"
          >
            <div className="grid grid-cols-7 gap-1 text-center" role="row">
              {WEEKDAY_LABELS.map((day) => (
                <div
                  key={day}
                  role="columnheader"
                  className="type-meta font-medium py-1"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-y-2 gap-x-1" role="rowgroup">
              {monthCells.map((cell) => {
                if (!cell.inMonth) {
                  return (
                    <div
                      key={cell.dateKey}
                      aria-hidden="true"
                      className="flex items-center justify-center"
                    >
                      <span
                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-full opacity-20"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      />
                    </div>
                  );
                }

                const presence = presenceMap.get(cell.dateKey);
                const level = presence?.level ?? 0;
                const isToday = cell.dateKey === todayKey;
                const isSelected = cell.dateKey === selectedDateKey;
                const hasScheduled = Boolean(presence?.hasScheduledItem);

                return (
                  <div key={cell.dateKey} className="flex items-center justify-center" role="gridcell">
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(cell.dateKey)}
                      aria-pressed={isSelected}
                      aria-label={`${formatShortDateHeading(cell.dateKey)}${
                        level > 0
                          ? `, showed up (${presence?.score ?? 1} actions)`
                          : ', rest day'
                      }${isToday ? ', today' : ''}`}
                      className="relative type-meta w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-semibold tabular-nums cursor-pointer transition-transform active:scale-95"
                      style={dotStyle(level, isToday, isSelected)}
                    >
                      {cell.dayNumber}
                      {hasScheduled ? (
                        <span
                          className="absolute -bottom-0.5 w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: 'var(--tint-slate-fg)' }}
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t pebble-divider type-meta"
            style={{ color: 'var(--text-muted)' }}
          >
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}
              />
              Rest day
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}
              />
              Showed up
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
              />
              Full flow
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ border: '2px solid var(--warm)' }}
              />
              Today
            </span>
          </div>
        </div>

        {/* Right: Selected Day Timeline */}
        <div
          className="lg:col-span-5 rounded-[16px] p-4 flex flex-col justify-between gap-4"
          style={{
            backgroundColor: 'var(--surface)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="type-heading">{formatShortDateHeading(selectedDateKey)} · Day Timeline</h3>
              {selectedDateKey === todayKey ? (
                <span
                  className="type-meta rounded-full px-2 py-0.5 font-semibold"
                  style={{
                    backgroundColor: 'var(--warm-soft)',
                    color: 'var(--warm)',
                    border: '1px solid var(--warm-border)',
                  }}
                >
                  Today
                </span>
              ) : null}
            </div>

            {timelineItems.length === 0 ? (
              <div className="py-6 space-y-2">
                <p className="type-body font-medium">
                  {filter === 'google'
                    ? 'No calendar targets on this date'
                    : 'Rest day — quiet space counts too'}
                </p>
                <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                  {filter === 'google'
                    ? calendarConnected
                      ? 'No scheduled Pebble tasks or Google Calendar events on this date.'
                      : 'Add a target date to any task in Tasks, or connect Google Calendar in Settings.'
                    : 'Rest days never erase your progress or reset anything.'}
                </p>
                {filter === 'google' && !calendarConnected ? (
                  <button
                    type="button"
                    onClick={() => setView('settings')}
                    className="type-meta font-semibold underline underline-offset-2 cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    Open Google Calendar sync in Settings
                  </button>
                ) : null}
              </div>
            ) : (
              <ol
                className="relative pl-5 space-y-4"
                style={{ borderLeft: '1px solid var(--border-subtle)', marginLeft: 6 }}
                aria-label={`Timeline for ${formatShortDateHeading(selectedDateKey)}`}
              >
                {timelineItems.map((item) => {
                  const dotColor =
                    item.tone === 'calendar'
                      ? 'var(--tint-slate-fg)'
                      : item.tone === 'warm'
                        ? 'var(--warm)'
                        : 'var(--accent)';
                  return (
                    <li key={item.id} className="relative">
                      <span
                        className="absolute -left-[25px] top-1.5 w-2.5 h-2.5 rounded-full"
                        style={{
                          backgroundColor: dotColor,
                          boxShadow: '0 0 0 3px var(--bg)',
                        }}
                        aria-hidden="true"
                      />
                      {item.tone === 'calendar' ? (
                        <div
                          className="rounded-[12px] p-3 space-y-1"
                          style={{
                            backgroundColor: 'var(--tint-slate-bg)',
                            border: '1px solid var(--border)',
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="type-meta font-semibold inline-flex items-center gap-1"
                              style={{ color: 'var(--tint-slate-fg)' }}
                            >
                              <Calendar size={12} aria-hidden="true" />
                              {item.timeLabel}
                            </span>
                            {item.taskId ? (
                              <button
                                type="button"
                                onClick={() => setView('tasks')}
                                className="type-meta font-semibold underline underline-offset-2 cursor-pointer"
                                style={{ color: 'var(--tint-slate-fg)' }}
                              >
                                Edit task
                              </button>
                            ) : null}
                          </div>
                          <p className="type-body font-semibold break-words">{item.title}</p>
                          {item.subtitle ? (
                            <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                              {item.subtitle}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <p className="type-meta tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {item.timeLabel}
                          </p>
                          <p className="type-body font-medium break-words">{item.title}</p>
                          {item.subtitle ? (
                            <p className="type-meta break-words" style={{ color: 'var(--text-muted)' }}>
                              {item.subtitle}
                            </p>
                          ) : null}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          <p className="type-meta pt-3 border-t pebble-divider" style={{ color: 'var(--text-muted)' }}>
            Tap any date dot to inspect what happened. Tasks with target dates appear under Google Cal.
          </p>
        </div>
      </div>

      {/* Quiet All-Time Milestone Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
  );
};
