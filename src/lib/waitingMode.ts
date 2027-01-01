import { computeCalibration } from './calibration';
import type { FocusSession, Task } from '../types';

export interface WaitingFitTask {
  task: Task;
  calibratedMinutes: number;
}

export interface WaitingWindowResult {
  status: 'ok' | 'too_soon' | 'passed';
  targetLabel: string;
  minutesUntil: number;
  bufferMinutes: number;
  usableMinutes: number;
  fittingTasks: WaitingFitTask[];
}

export function formatTime12h(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':');
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return hhmm;
  }
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function offsetHHMM(minutesFromNow: number, now: Date = new Date()): string {
  const target = new Date(now.getTime() + minutesFromNow * 60_000);
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Calculates how much calm, buffer-protected time remains before a target clock time today,
 * and surfaces up to 3 active tasks whose calibrated estimates fit comfortably inside it.
 */
export function computeWaitingWindow(
  targetTimeHHMM: string,
  tasks: Task[],
  focusSessions: FocusSession[],
  now: Date = new Date(),
  preferredBuffer = 15,
): WaitingWindowResult | null {
  const match = /^(\d{2}):(\d{2})$/.exec(targetTimeHHMM.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;

  const target = new Date(now);
  target.setHours(hours, minutes, 0, 0);

  const minutesUntil = Math.floor((target.getTime() - now.getTime()) / 60_000);
  const targetLabel = formatTime12h(targetTimeHHMM);

  if (minutesUntil <= 0) {
    return {
      status: 'passed',
      targetLabel,
      minutesUntil: 0,
      bufferMinutes: 0,
      usableMinutes: 0,
      fittingTasks: [],
    };
  }

  const bufferMinutes =
    minutesUntil >= 30
      ? Math.max(5, Math.min(preferredBuffer, Math.floor(minutesUntil / 3)))
      : Math.min(5, Math.floor(minutesUntil * 0.3));
  const usableMinutes = Math.max(0, minutesUntil - bufferMinutes);

  if (usableMinutes < 5) {
    return {
      status: 'too_soon',
      targetLabel,
      minutesUntil,
      bufferMinutes,
      usableMinutes,
      fittingTasks: [],
    };
  }

  const slotRank = { anchor: 0, light: 1, none: 2 } as const;
  const fittingTasks = tasks
    .filter((t) => t.status === 'active')
    .map((task) => ({
      task,
      calibratedMinutes: computeCalibration(focusSessions, task.estimatedMinutes, task.category)
        .suggestedMinutes,
    }))
    .filter((entry) => entry.calibratedMinutes <= usableMinutes)
    .sort((a, b) => {
      const slotDiff = slotRank[a.task.todaySlot] - slotRank[b.task.todaySlot];
      if (slotDiff !== 0) return slotDiff;
      return a.calibratedMinutes - b.calibratedMinutes;
    })
    .slice(0, 3);

  return {
    status: 'ok',
    targetLabel,
    minutesUntil,
    bufferMinutes,
    usableMinutes,
    fittingTasks,
  };
}
