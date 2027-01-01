import React from 'react';
import { formatTimer } from '../lib/utils';

interface VisualTimerArcProps {
  remainingSeconds: number;
  totalSeconds: number;
  showNumbers: boolean;
  label?: string;
}

/**
 * Tactile disappearing-arc visual timer (inspired by Time Timer hardware
 * and Braun desk dials). Uses 60 radial ticks (pure <line> elements) and a
 * full <circle> when remaining == 100% so there is zero 12 o'clock seam.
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
  const bezelRadius = 112;
  const radius = 84;

  const angle = fraction * Math.PI * 2;
  const startX = center;
  const startY = center - radius;
  const endX = center + radius * Math.sin(angle);
  const endY = center - radius * Math.cos(angle);
  const largeArc = fraction > 0.5 ? 1 : 0;

  const isFull =
    fraction >= 0.996 || (showNumbers && Math.ceil(remainingSeconds) >= safeTotal);
  const isLow = fraction <= 0.15;
  const wedgePath =
    isFull || fraction <= 0.001
      ? ''
      : `M ${center} ${center} L ${startX} ${startY} A ${radius} ${radius} 0 ${largeArc} 1 ${endX} ${endY} Z`;

  // 60 radial ticks (4 cardinal, 8 hour, 48 quiet minute ticks) — zero <path> elements.
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const rad = (i / 60) * Math.PI * 2;
    const isQuarter = i % 15 === 0;
    const isHour = i % 5 === 0;
    const inner = isQuarter ? radius + 7 : isHour ? radius + 9 : radius + 11;
    const outer = isQuarter ? radius + 16 : isHour ? radius + 15 : radius + 14;
    return {
      x1: center + inner * Math.sin(rad),
      y1: center - inner * Math.cos(rad),
      x2: center + outer * Math.sin(rad),
      y2: center - outer * Math.cos(rad),
      isQuarter,
      isHour,
    };
  });

  const percentLeft = Math.round(fraction * 100);
  const gradId = `pebble-arc-${React.useId().replace(/:/g, '')}`;

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative aspect-square flex items-center justify-center rounded-full"
        style={{
          width: 'clamp(184px, 30vh, 232px)',
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <svg
          className="w-full h-full"
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={label ?? `Visual timer: ${percentLeft} percent remaining`}
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop
                offset="0%"
                stopColor={isLow ? 'var(--warm)' : 'var(--accent)'}
                stopOpacity="0.94"
              />
              <stop
                offset="100%"
                stopColor={isLow ? 'var(--warm)' : 'var(--accent-hover)'}
                stopOpacity="0.78"
              />
            </linearGradient>
          </defs>

          {/* Outer dial ring */}
          <circle
            cx={center}
            cy={center}
            r={bezelRadius}
            fill="var(--dial-face)"
            stroke="var(--border)"
            strokeWidth="1"
          />

          {/* Base recessed disk */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="var(--bg-inset)"
            stroke="var(--border)"
            strokeWidth="1"
          />

          {/* Disappearing remaining-time wedge (solid circle when full to prevent 12 o'clock seam) */}
          {isFull ? (
            <circle cx={center} cy={center} r={radius} fill={`url(#${gradId})`} />
          ) : wedgePath ? (
            <path d={wedgePath} fill={`url(#${gradId})`} />
          ) : null}

          {/* Inner hub disk (opaque so remaining digits stay razor sharp) */}
          {showNumbers ? (
            <circle
              cx={center}
              cy={center}
              r={50}
              fill="var(--dial-hub)"
              stroke="var(--border)"
              strokeWidth="1"
            />
          ) : (
            <circle
              cx={center}
              cy={center}
              r={8}
              fill="var(--dial-hub)"
              stroke="var(--border-strong)"
              strokeWidth="1.5"
            />
          )}

          {/* 60 spatial rim ticks */}
          {ticks.map((t, i) => (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.isQuarter ? 'var(--text)' : t.isHour ? 'var(--text-muted)' : 'var(--border-strong)'}
              strokeWidth={t.isQuarter ? 2 : t.isHour ? 1.5 : 1}
              strokeOpacity={t.isQuarter ? 0.72 : t.isHour ? 0.65 : 0.7}
              strokeLinecap="round"
            />
          ))}
        </svg>

        {showNumbers ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
            <span
              className="type-display tabular-nums leading-none"
              style={{
                fontSize: 'clamp(1.375rem, 3.6vh, 1.875rem)',
                color: isLow ? 'var(--warm)' : 'var(--text)',
              }}
              aria-live="off"
            >
              {formatTimer(remainingSeconds)}
            </span>
            <span className="type-meta mt-1" style={{ color: 'var(--text-muted)' }}>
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
