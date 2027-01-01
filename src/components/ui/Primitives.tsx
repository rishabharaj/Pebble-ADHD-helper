import React from 'react';
import { cn } from '../../lib/utils';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'warm' | 'danger' | 'glass' | 'onDark';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', className, type = 'button', ...props },
  ref,
) {
  const base =
    'pebble-btn inline-flex items-center justify-center gap-2 font-medium cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed select-none whitespace-nowrap';
  const sizes: Record<ButtonSize, string> = {
    sm: 'type-meta font-semibold px-3 min-h-[36px]',
    md: 'type-body font-medium px-4 min-h-[44px]',
    lg: 'type-body font-semibold px-6 min-h-[48px]',
  };
  const variantClass: Record<ButtonVariant, string> = {
    primary: 'pebble-btn-primary',
    secondary: 'pebble-btn-secondary',
    ghost: 'pebble-btn-ghost',
    warm: 'pebble-btn-warm',
    danger: 'pebble-btn-danger',
    glass: 'pebble-btn-glass',
    onDark: 'pebble-btn-on-dark',
  };

  return (
    <button
      ref={ref}
      type={type}
      className={cn(base, sizes[size], variantClass[variant], className)}
      {...props}
    />
  );
});

type CardTone = 'default' | 'subtle' | 'warm' | 'accent' | 'anchor';

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
  subtle?: boolean;
  tone?: CardTone;
}> = ({ children, className, subtle, tone }) => {
  const resolved: CardTone = tone ?? (subtle ? 'subtle' : 'default');
  const surfaceClass: Record<CardTone, string> = {
    default: 'pebble-surface',
    subtle: 'pebble-surface-subtle',
    warm: 'pebble-surface pebble-surface-warm',
    accent: 'pebble-surface pebble-surface-accent',
    anchor: 'pebble-surface pebble-surface-anchor',
  };
  return (
    <div className={cn('p-4 sm:p-6', surfaceClass[resolved], className)}>
      {children}
    </div>
  );
};

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'neutral' | 'accent' | 'warm';
  className?: string;
}> = ({ children, tone = 'neutral', className }) => {
  const styles: Record<string, React.CSSProperties> = {
    neutral: {
      backgroundColor: 'var(--bg-subtle)',
      color: 'var(--text-muted)',
      border: '1px solid var(--border-subtle)',
    },
    accent: {
      backgroundColor: 'var(--accent-soft)',
      color: 'var(--accent)',
      border: '1px solid var(--accent-border)',
    },
    warm: {
      backgroundColor: 'var(--warm-soft)',
      color: 'var(--warm)',
      border: '1px solid var(--warm-border)',
    },
  };
  return (
    <span
      style={styles[tone]}
      className={cn(
        'type-meta inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium whitespace-nowrap',
        className,
      )}
    >
      {children}
    </span>
  );
};

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, action }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
    <div className="space-y-1 min-w-0">
      <h1 className="type-display">{title}</h1>
      {subtitle ? (
        <p className="type-body max-w-xl" style={{ color: 'var(--text-muted)' }}>
          {subtitle}
        </p>
      ) : null}
    </div>
    {action ? <div className="shrink-0 self-start sm:self-end">{action}</div> : null}
  </div>
);

/**
 * Shared atmospheric obsidian canopy + frosted glass layout shell so EVERY
 * view carries the exact same dual-tone glassmorphic identity.
 */
export const PageCanopy: React.FC<{
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  compact?: boolean;
}> = ({ title, subtitle, action, children, footer, compact }) => (
  <section
    className={cn(
      'pebble-canopy pebble-canopy-mobile-edge px-4 sm:px-6',
      compact ? 'pt-3 pb-6 lg:p-6' : 'pt-4 pb-8 lg:p-8',
    )}
  >
    <div className={cn('max-w-[896px] mx-auto', compact ? 'space-y-4' : 'space-y-6')}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h1 className="type-display">{title}</h1>
          {subtitle ? (
            <p className="type-meta max-w-xl" style={{ color: 'var(--text-muted)' }}>
              {subtitle}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0 self-start sm:self-center">{action}</div> : null}
      </div>
      {children}
      {footer}
    </div>
  </section>
);

export const SheetBody: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className }) => (
  <div className={cn('max-w-[896px] mx-auto px-4 sm:px-6 lg:px-0 space-y-6', className)}>
    {children}
  </div>
);

export const PebbleMark: React.FC<{ size?: number; onDark?: boolean }> = ({ size = 32, onDark }) => (
  <div
    className="flex items-center justify-center shrink-0"
    style={{
      width: size,
      height: size,
      borderRadius: Math.round(size * 0.28),
      background: '#1f5c49',
      border: onDark ? '1px solid rgba(255, 255, 255, 0.2)' : '1px solid rgba(122, 208, 177, 0.28)',
      boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.16), var(--shadow-xs)',
    }}
    aria-hidden="true"
  >
    <svg
      width={Math.round(size * 0.84)}
      height={Math.round(size * 0.84)}
      viewBox="0 0 100 100"
      fill="none"
    >
      <g transform="rotate(6 50 50)">
        <path
          d="M35.5 24.5C43 24.5 46.5 35.5 47 50.5C47.5 65.5 43.2 77.5 33.5 77.5C24 77.5 21.5 65 23 49.5C24.5 34.5 28 24.5 35.5 24.5Z"
          fill="#f4f6f5"
        />
        <ellipse
          cx="64"
          cy="36.5"
          rx="16.5"
          ry="18.5"
          transform="rotate(-14 64 36.5)"
          fill="#7ad0b1"
        />
      </g>
    </svg>
  </div>
);

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <Card className="flex flex-col items-center text-center py-12 px-6 gap-4">
    <div className="pebble-medallion pebble-medallion-sage" style={{ width: 48, height: 48 }}>
      {icon}
    </div>
    <div className="space-y-2">
      <h3 className="type-heading">{title}</h3>
      <p style={{ color: 'var(--text-muted)' }} className="type-body max-w-sm">
        {description}
      </p>
    </div>
    {action ? <div className="pt-2">{action}</div> : null}
  </Card>
);

interface AutoResizeTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows' | 'onChange'> {
  value: string;
  onValueChange: (value: string) => void;
  onCommit?: (value: string) => void;
}

export const AutoResizeTextarea: React.FC<AutoResizeTextareaProps> = ({
  value,
  onValueChange,
  onCommit,
  onKeyDown,
  className,
  ...props
}) => {
  const ref = React.useRef<HTMLTextAreaElement | null>(null);
  const lastWidthRef = React.useRef<number | null>(null);
  const pendingSelectionRef = React.useRef<{ start: number; end: number } | null>(null);

  const resize = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) {
      el.style.height = `${el.scrollHeight}px`;
    }
  }, []);

  React.useLayoutEffect(() => {
    const el = ref.current;
    const pending = pendingSelectionRef.current;
    if (pending && el && document.activeElement === el) {
      pendingSelectionRef.current = null;
      el.setSelectionRange(pending.start, pending.end);
    }
    resize();
  }, [value, resize]);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const cleanups: Array<() => void> = [];

    if (typeof ResizeObserver !== 'undefined') {
      let rafId: number | null = null;
      const ro = new ResizeObserver((entries) => {
        const nextWidth = Math.round(entries[0]?.contentRect.width ?? el.clientWidth);
        if (lastWidthRef.current === null) {
          lastWidthRef.current = nextWidth;
          return;
        }
        if (nextWidth !== lastWidthRef.current) {
          lastWidthRef.current = nextWidth;
          if (rafId !== null) window.cancelAnimationFrame(rafId);
          rafId = window.requestAnimationFrame(() => {
            rafId = null;
            resize();
          });
        }
      });
      ro.observe(el);
      cleanups.push(() => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        ro.disconnect();
      });
    }

    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      const mo = new MutationObserver(() => resize());
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-reading-font', 'data-density'],
      });
      cleanups.push(() => mo.disconnect());
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      let active = true;
      void document.fonts.ready.then(() => {
        if (active) resize();
      });
      cleanups.push(() => {
        active = false;
      });
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }, [resize]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      onChange={(e) => {
        const raw = e.target.value;
        const sanitized = raw.replace(/[\r\n]+/g, ' ');
        if (sanitized !== raw && e.target.selectionStart !== null) {
          const selStart = e.target.selectionStart;
          const selEnd = e.target.selectionEnd ?? selStart;
          pendingSelectionRef.current = {
            start: raw.slice(0, selStart).replace(/[\r\n]+/g, ' ').length,
            end: raw.slice(0, selEnd).replace(/[\r\n]+/g, ' ').length,
          };
        } else {
          pendingSelectionRef.current = null;
        }
        onValueChange(sanitized);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onCommit?.(e.currentTarget.value);
          return;
        }
        onKeyDown?.(e);
      }}
      className={cn(
        'block p-0 resize-none overflow-hidden break-words leading-snug bg-transparent focus:outline-none',
        className,
      )}
      {...props}
    />
  );
};
