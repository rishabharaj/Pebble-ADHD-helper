import type { FocusSession, TaskCategory } from '../types';
import { clamp } from './utils';

export interface CalibrationEstimate {
  multiplier: number;
  sampleCount: number;
  scope: 'category' | 'overall' | 'none';
  suggestedMinutes: number;
  explanation: string;
}

export interface CategoryCalibrationStat {
  category: TaskCategory;
  sampleCount: number;
  medianRatio: number;
  avgEstimated: number;
  avgActual: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function validCalibrationSessions(sessions: FocusSession[]): FocusSession[] {
  return sessions.filter(
    (s) =>
      s.confirmedForCalibration &&
      typeof s.estimatedMinutes === 'number' &&
      s.estimatedMinutes >= 1 &&
      s.actualMinutes >= 1,
  );
}

export function computeCalibration(
  sessions: FocusSession[],
  estimatedMinutes: number,
  category: TaskCategory,
): CalibrationEstimate {
  const safeEst = Math.max(1, Math.round(estimatedMinutes));
  const valid = validCalibrationSessions(sessions);
  const categorySessions = valid.filter((s) => s.category === category);

  // Prefer category-specific history once we have at least 2 confirmed data points.
  if (categorySessions.length >= 2) {
    const ratios = categorySessions.map((s) => s.actualMinutes / (s.estimatedMinutes as number));
    const rawMedian = median(ratios);
    const multiplier = Math.round(clamp(rawMedian, 0.6, 3.0) * 100) / 100;
    const suggestedMinutes = Math.max(2, Math.round((safeEst * multiplier) / 5) * 5 || Math.round(safeEst * multiplier));
    return {
      multiplier,
      sampleCount: categorySessions.length,
      scope: 'category',
      suggestedMinutes,
      explanation: `Based on ${categorySessions.length} timed ${category} sessions (median ${multiplier.toFixed(2)}× your first guess).`,
    };
  }

  // Fallback to overall history if at least 2 confirmed sessions exist across categories.
  if (valid.length >= 2) {
    const ratios = valid.map((s) => s.actualMinutes / (s.estimatedMinutes as number));
    const rawMedian = median(ratios);
    const multiplier = Math.round(clamp(rawMedian, 0.6, 3.0) * 100) / 100;
    const suggestedMinutes = Math.max(2, Math.round((safeEst * multiplier) / 5) * 5 || Math.round(safeEst * multiplier));
    return {
      multiplier,
      sampleCount: valid.length,
      scope: 'overall',
      suggestedMinutes,
      explanation: `Based on ${valid.length} timed sessions overall (median ${multiplier.toFixed(2)}× your first guess).`,
    };
  }

  return {
    multiplier: 1,
    sampleCount: valid.length,
    scope: 'none',
    suggestedMinutes: safeEst,
    explanation:
      valid.length === 0
        ? 'Log 2 confirmed timed sessions to unlock personal time calibration.'
        : '1 timed session logged — 1 more will unlock personal calibration.',
  };
}

export function getCategoryCalibrationStats(sessions: FocusSession[]): CategoryCalibrationStat[] {
  const valid = validCalibrationSessions(sessions);
  const byCategory = new Map<TaskCategory, FocusSession[]>();
  for (const s of valid) {
    const list = byCategory.get(s.category) ?? [];
    list.push(s);
    byCategory.set(s.category, list);
  }
  const stats: CategoryCalibrationStat[] = [];
  for (const [category, list] of byCategory.entries()) {
    const ratios = list.map((s) => s.actualMinutes / (s.estimatedMinutes as number));
    const avgEstimated = list.reduce((sum, s) => sum + (s.estimatedMinutes as number), 0) / list.length;
    const avgActual = list.reduce((sum, s) => sum + s.actualMinutes, 0) / list.length;
    stats.push({
      category,
      sampleCount: list.length,
      medianRatio: Math.round(clamp(median(ratios), 0.6, 3.0) * 100) / 100,
      avgEstimated: Math.round(avgEstimated),
      avgActual: Math.round(avgActual),
    });
  }
  return stats.sort((a, b) => b.sampleCount - a.sampleCount);
}
