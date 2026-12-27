import React from 'react';
import { cn } from '../../lib/utils';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'warm' | 'danger';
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
    'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed select-none';
  const sizes: Record<ButtonSize, string> = {
    sm: 'text-sm px-3 py-1.5 min-h-[36px]',
    md: 'text-sm px-4 py-2 min-h-[42px]',
    lg: 'text-base px-5 py-2.5 min-h-[48px]',
  };
  const variantStyles: Record<ButtonVariant, React.CSSProperties> = {
    primary: {
      backgroundColor: 'var(--accent)',
      color: 'var(--accent-contrast)',
    },
    secondary: {
      backgroundColor: 'var(--surface)',
      color: 'var(--text)',
      border: '1px solid var(--border-strong)',
    },
    ghost: {
      backgroundColor: 'transparent',
      color: 'var(--text-muted)',
    },
    warm: {
      backgroundColor: 'var(--warm-soft)',
      color: 'var(--warm)',
      border: '1px solid transparent',
    },
    danger: {
      backgroundColor: 'var(--danger-soft)',
      color: 'var(--danger)',
      border: '1px solid transparent',
    },
  };

  return (
    <button
      ref={ref}
      type={type}
      style={variantStyles[variant]}
      className={cn(base, sizes[size], 'hover:brightness-95 active:brightness-90', className)}
      {...props}
    />
  );
});

export const Card: React.FC<{
  children: React.ReactNode;
  className?: string;
  subtle?: boolean;
}> = ({ children, className, subtle }) => (
  <div
    className={cn(
      'rounded-2xl p-4 sm:p-5',
      subtle ? 'pebble-surface-subtle' : 'pebble-surface',
      className,
    )}
  >
    {children}
  </div>
);

export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: 'neutral' | 'accent' | 'warm';
  className?: string;
}> = ({ children, tone = 'neutral', className }) => {
  const styles: Record<string, React.CSSProperties> = {
    neutral: { backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' },
    accent: { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' },
    warm: { backgroundColor: 'var(--warm-soft)', color: 'var(--warm)' },
  };
  return (
    <span
      style={styles[tone]}
      className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium', className)}
    >
      {children}
    </span>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <Card subtle className="flex flex-col items-center text-center py-10 px-6 gap-3">
    <div style={{ color: 'var(--accent)', backgroundColor: 'var(--accent-soft)' }} className="rounded-2xl p-3">
      {icon}
    </div>
    <h3 className="text-base font-semibold">{title}</h3>
    <p style={{ color: 'var(--text-muted)' }} className="max-w-sm text-sm">
      {description}
    </p>
    {action ? <div className="mt-2">{action}</div> : null}
  </Card>
);
