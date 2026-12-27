import React from 'react';
import { formatTimer } from '../lib/utils';

interface VisualTimerArcProps {
  remainingSeconds: number;
  totalSeconds: number;
  showNumbers: boolean;
  label?: string;
}

/**
 * Spatial disappearing-arc visual timer (inspired by Time Timer hardware).
 * Makes remaining time perceptually obvious without requiring mental clock subtraction.
 */
export const VisualTimerArc: React.FC<VisualTimerArcProps> = ({
  remainingSeconds,
  totalSeconds,
  showNumbers,
  label,
}) => {
  const safeTotal = Math.max(1, totalSeconds);
  const fraction = Math.max(0, Math.min(1, remainingSeconds / safeTotal));
  const size = 240;
  const center = size / 2;
  const radius = 92;

  // Build SVG wedge path sweeping clockwise from 12 o'clock based on remaining fraction.
  const angle = fraction * Math.PI * 2;
  const startX = center;
  const startY = center - radius;
  const endX = center + radius * Math.sin(angle);
  const endY = center - radius * Math.cos(angle);
  const largeArc = fraction > 0.5 ? 1 : 0;

  const wedgePath =
    fraction >= 0.999
      ? `M ${center} ${center - radius} A ${radius} ${radius} 0 1 1 ${center - 0.01} ${center - radius} Z`
      : fraction <= 0.001
        ? ''
        : `M ${center} ${center} L ${startX} ${startY} A ${radius} ${radius} 0 ${largeArc} 1 ${endX} ${endY} Z`;

  // Subtle 12 tick marks around rim for spatial anchoring.
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const rad = (i / 12) * Math.PI * 2;
    const inner = i % 3 === 0 ? radius + 6 : radius + 10;
    const outer = radius + 16;
    return {
      x1: center + inner * Math.sin(rad),
      y1: center - inner * Math.cos(rad),
      x2: center + outer * Math.sin(rad),
      y2: center - outer * Math.cos(rad),
      major: i % 3 === 0,
    };
  });

  const percentLeft = Math.round(fraction * 100);

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={label ?? `Visual timer: ${percentLeft} percent remaining`}
        >
          {/* Base disk */}
          <circle cx={center} cy={center} r={radius} fill="var(--bg-subtle)" stroke="var(--border-strong)" strokeWidth="2" />

          {/* Disappearing remaining-time wedge */}
          {wedgePath ? (
            <path d={wedgePath} fill={fraction <= 0.15 ? 'var(--warm)' : 'var(--accent)'} fillOpacity="0.82" />
          ) : null}

          {/* Inner calm hole for readability when numbers shown */}
          {showNumbers ? (
            <circle cx={center} cy={center} r={48} fill="var(--surface)" stroke="var(--border)" strokeWidth="1" />
          ) : (
            <circle cx={center} cy={center} r={8} fill="var(--surface)" stroke="var(--border-strong)" strokeWidth="1.5" />
          )}

          {/* Spatial rim ticks */}
          {ticks.map((t, i) => (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke="var(--text-muted)"
              strokeWidth={t.major ? 2.5 : 1.2}
              strokeLinecap="round"
            />
          ))}
        </svg>

        {showNumbers ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span className="text-2xl font-semibold tabular-nums" aria-live="off">
              {formatTimer(remainingSeconds)}
            </span>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              remaining
            </span>
          </div>
        ) : (
          <span className="sr-only">{formatTimer(remainingSeconds)} remaining</span>
        )}
      </div>
    </div>
  );
};
