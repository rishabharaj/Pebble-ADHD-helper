import React from 'react';
import {
  CheckSquare,
  Compass,
  Inbox,
  Leaf,
  Plus,
  Settings,
  Timer,
  X,
} from 'lucide-react';
import type { AppView } from '../types';
import { usePebble } from '../context/PebbleContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { cn } from '../lib/utils';

function formatTimerChip(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const NAV_ITEMS: Array<{ id: AppView; label: string; icon: React.FC<{ size?: number }> }> = [
  { id: 'today', label: 'Today', icon: Compass },
  { id: 'capture', label: 'Capture', icon: Inbox },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'focus', label: 'Focus', icon: Timer },
  { id: 'routines', label: 'Routines', icon: Leaf },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    view,
    setView,
    setQuickCaptureOpen,
    thoughts,
    breadcrumbs,
    toasts,
    dismissToast,
  } = usePebble();

  const unsortedCount = thoughts.filter((t) => t.status === 'inbox').length;
  const activeCrumbCount = breadcrumbs.filter((b) => b.active).length;
  const {
    hasActiveSession,
    running: timerRunning,
    remainingSeconds: timerRemaining,
    showFinishCard: timerFinished,
  } = useFocusTimer();
  const showTimerIndicator = view !== 'focus' && hasActiveSession;
  const timerBadgeText = timerFinished
    ? 'Done'
    : timerRunning
      ? formatTimerChip(timerRemaining)
      : 'Paused';
  const timerAriaLabel = timerFinished
    ? 'Focus timer finished — return to Focus'
    : timerRunning
      ? `Focus timer running, ${formatTimerChip(timerRemaining)} remaining — return to Focus`
      : `Focus timer paused at ${formatTimerChip(timerRemaining)} — return to Focus`;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop Left Rail */}
      <aside
        className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen p-4 justify-between"
        style={{ backgroundColor: 'var(--surface-elevated)', borderRight: '1px solid var(--border)' }}
        aria-label="Primary navigation"
      >
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              aria-hidden="true"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <ellipse cx="12" cy="13" rx="9" ry="7" />
              </svg>
            </div>
            <div>
              <div className="font-semibold tracking-tight leading-none">Pebble</div>
              <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                One small step at a time
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setQuickCaptureOpen(true)}
            className="w-full flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium cursor-pointer hover:brightness-95"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            <span className="flex items-center gap-2">
              <Plus size={16} />
              Quick capture
            </span>
            <kbd className="text-[11px] opacity-80 px-1.5 py-0.5 rounded bg-black/15">Q</kbd>
          </button>

          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.id === 'focus' && showTimerIndicator ? timerAriaLabel : undefined}
                  className={cn(
                    'w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium cursor-pointer transition-colors',
                  )}
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--text-muted)',
                  }}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon size={18} />
                    {item.label}
                  </span>
                  {item.id === 'capture' && unsortedCount > 0 ? (
                    <span
                      className="text-xs px-2 py-0.5 rounded-full tabular-nums"
                      style={{ backgroundColor: 'var(--bg)', color: 'var(--text-muted)' }}
                    >
                      {unsortedCount}
                    </span>
                  ) : null}
                  {item.id === 'today' && activeCrumbCount > 0 ? (
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: 'var(--warm)' }}
                      title="Paused spot waiting to resume"
                    />
                  ) : null}
                  {item.id === 'focus' && showTimerIndicator ? (
                    <span
                      className="text-[11px] px-2 py-0.5 rounded-full tabular-nums font-medium"
                      style={{
                        backgroundColor: timerFinished || !timerRunning ? 'var(--warm-soft)' : 'var(--accent-soft)',
                        color: timerFinished || !timerRunning ? 'var(--warm)' : 'var(--accent)',
                      }}
                      title={timerAriaLabel}
                    >
                      {timerBadgeText}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setView('settings')}
            aria-current={view === 'settings' ? 'page' : undefined}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium cursor-pointer"
            style={{
              backgroundColor: view === 'settings' ? 'var(--accent-soft)' : 'transparent',
              color: view === 'settings' ? 'var(--accent)' : 'var(--text-muted)',
            }}
          >
            <Settings size={18} />
            Settings &amp; Privacy
          </button>
          <p className="px-3 text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Non-medical local-first tool. Your data stays on this device unless you opt into AI.
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Header */}
        <header
          className="lg:hidden sticky top-0 z-30 flex items-center justify-between gap-2 px-3 sm:px-4 py-3"
          style={{
            backgroundColor: 'var(--bg)',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              aria-hidden="true"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <ellipse cx="12" cy="13" rx="9" ry="7" />
              </svg>
            </div>
            <span className="font-semibold tracking-tight truncate">Pebble</span>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {showTimerIndicator ? (
              <button
                type="button"
                onClick={() => setView('focus')}
                aria-label={timerAriaLabel}
                className="inline-flex items-center gap-1 rounded-full px-2 sm:px-2.5 py-1 text-[11px] font-medium tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
                style={{
                  backgroundColor: timerFinished || !timerRunning ? 'var(--warm-soft)' : 'var(--accent-soft)',
                  color: timerFinished || !timerRunning ? 'var(--warm)' : 'var(--accent)',
                }}
              >
                <Timer size={12} />
                {timerBadgeText}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setQuickCaptureOpen(true)}
              aria-label="Quick capture"
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              <Plus size={15} />
              Capture
            </button>
            <button
              type="button"
              onClick={() => setView('settings')}
              aria-label="Settings and privacy"
              className="rounded-xl p-2 cursor-pointer"
              style={{
                backgroundColor: view === 'settings' ? 'var(--accent-soft)' : 'transparent',
                color: view === 'settings' ? 'var(--accent)' : 'var(--text-muted)',
              }}
            >
              <Settings size={18} />
            </button>
          </div>
        </header>

        <main
          id="main-content"
          className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 lg:px-10 pt-6 pb-safe-nav"
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-5 px-1 pt-1.5"
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderTop: '1px solid var(--border)',
          paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom, 0px))',
        }}
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              aria-current={active ? 'page' : undefined}
              className="relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-medium cursor-pointer min-h-[48px]"
              style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
            >
              <span className="relative inline-flex">
                <Icon size={20} />
                {item.id === 'capture' && unsortedCount > 0 ? (
                  <span
                    className="absolute -top-1.5 -right-2.5 text-[10px] leading-none px-1.5 py-0.5 rounded-full tabular-nums font-semibold"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                  >
                    {unsortedCount > 9 ? '9+' : unsortedCount}
                  </span>
                ) : null}
                {item.id === 'focus' && showTimerIndicator ? (
                  <span
                    className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full"
                    style={{
                      backgroundColor: timerFinished || !timerRunning ? 'var(--warm)' : 'var(--accent)',
                    }}
                    aria-hidden="true"
                  />
                ) : null}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Calm Non-Intrusive Toasts */}
      <div
        className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto z-50 flex flex-col gap-2 pointer-events-none"
        aria-live="polite"
        aria-atomic="true"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-sm shadow-lg"
            style={{
              backgroundColor: 'var(--surface)',
              color: 'var(--text)',
              border: '1px solid var(--border-strong)',
            }}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notice"
              className="p-0.5 rounded cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
