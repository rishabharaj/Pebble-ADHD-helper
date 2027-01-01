import React, { useEffect } from 'react';
import {
  CheckSquare,
  Compass,
  Inbox,
  Leaf,
  Plus,
  Settings,
  ShieldCheck,
  Timer,
  X,
} from 'lucide-react';
import type { AppView } from '../types';
import { usePebble } from '../context/PebbleContext';
import { useFocusTimer } from '../context/FocusTimerContext';
import { cn } from '../lib/utils';
import { PebbleMark } from './ui/Primitives';

function formatTimerChip(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: React.FC<{ size?: number; strokeWidth?: number }>;
}> = [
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
    breadcrumbs,
    toasts,
    dismissToast,
  } = usePebble();

  const activeCrumbCount = breadcrumbs.filter((b) => b.active).length;

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [view]);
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
    <div className="min-h-dvh flex flex-col lg:flex-row pebble-ambient-canvas">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop Left Rail (fixed so it never scrolls away with long pages) */}
      <aside
        className="hidden lg:flex lg:flex-col lg:w-[256px] lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:overflow-y-auto p-4 justify-between pebble-rail"
        aria-label="Primary navigation"
      >
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2 pt-2">
            <PebbleMark size={36} />
            <div className="min-w-0">
              <div className="type-heading leading-none">Pebble</div>
              <div className="type-meta mt-1 truncate" style={{ color: 'var(--text-muted)' }}>
                One small step at a time
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setQuickCaptureOpen(true)}
            className="pebble-btn pebble-btn-primary type-body w-full flex items-center justify-between gap-2 px-4 min-h-[44px] font-medium cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Plus size={18} strokeWidth={2} />
              Quick capture
            </span>
            <kbd className="pebble-kbd">Q</kbd>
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
                    'pebble-nav-item type-body w-full flex items-center justify-between px-3 cursor-pointer',
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Icon size={18} strokeWidth={active ? 2.2 : 1.75} />
                    {item.label}
                  </span>
                  {item.id === 'today' && activeCrumbCount > 0 ? (
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: 'var(--warm)' }}
                      title="Paused spot waiting to resume"
                    >
                      <span className="sr-only">Paused spot waiting to resume</span>
                    </span>
                  ) : null}
                  {item.id === 'focus' && showTimerIndicator ? (
                    <span
                      className="type-meta px-2 py-0.5 rounded-full tabular-nums font-semibold"
                      style={{
                        backgroundColor: timerFinished || !timerRunning ? 'var(--warm-soft)' : 'var(--surface)',
                        color: timerFinished || !timerRunning ? 'var(--warm)' : 'var(--accent)',
                        border: `1px solid ${timerFinished || !timerRunning ? 'var(--warm-border)' : 'var(--accent-border)'}`,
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

        <div className="space-y-3 pt-4 border-t pebble-divider">
          <button
            type="button"
            onClick={() => setView('settings')}
            aria-current={view === 'settings' ? 'page' : undefined}
            className="pebble-nav-item type-body w-full flex items-center gap-3 px-3 cursor-pointer"
          >
            <Settings size={18} strokeWidth={view === 'settings' ? 2.2 : 1.75} />
            Settings &amp; Privacy
          </button>
          <div
            className="flex items-start gap-2 p-3 rounded-[12px] type-meta"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-muted)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <ShieldCheck size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
            <span>Local-first &amp; non-medical. Notes stay on this device unless you opt into AI.</span>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-[256px]">
        {/* Mobile & Tablet Header (unified frosted glass across ALL views & themes) */}
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between gap-2 px-4 h-[64px] pebble-mobile-header">
          <div className="flex items-center gap-2 min-w-0">
            <PebbleMark size={32} />
            <span
              className={cn(
                'type-heading truncate',
                showTimerIndicator && 'hidden min-[380px]:inline',
              )}
            >
              Pebble
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {showTimerIndicator ? (
              <button
                type="button"
                onClick={() => setView('focus')}
                aria-label={timerAriaLabel}
                className="pebble-glass-action type-meta inline-flex items-center gap-1 rounded-full px-3 h-[36px] font-semibold tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Timer size={14} strokeWidth={2} />
                {timerBadgeText}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setQuickCaptureOpen(true)}
              aria-label="Quick capture"
              className="pebble-btn pebble-btn-primary type-meta font-semibold inline-flex items-center justify-center gap-1 rounded-full px-3 h-[44px] min-w-[44px] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus size={18} strokeWidth={2} />
              <span className="hidden sm:inline">Capture</span>
            </button>
            <button
              type="button"
              onClick={() => setView('settings')}
              aria-label="Settings and privacy"
              className="pebble-glass-action rounded-full w-[44px] h-[44px] flex items-center justify-center shrink-0 cursor-pointer"
              style={
                view === 'settings'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent)',
                    }
                  : undefined
              }
            >
              <Settings size={18} strokeWidth={1.85} />
            </button>
          </div>
        </header>

        <main
          id="main-content"
          className="flex-1 w-full mx-auto pb-safe-nav px-0 lg:max-w-[896px] lg:px-8 lg:pt-6"
        >
          <div key={view}>{children}</div>
        </main>
      </div>

      {/* Floating Glass Pill Dock (Mobile & Tablet < 1024px) */}
      <div
        className="lg:hidden fixed inset-x-3 sm:inset-x-4 z-30 flex justify-center pointer-events-none"
        style={{ bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
      >
        <nav
          className="pebble-dock pointer-events-auto flex items-center justify-between gap-1 p-1.5 w-full max-w-[440px]"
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
                aria-label={item.label}
                className={cn(
                  'pebble-dock-item relative flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 rounded-full h-[50px] px-1 cursor-pointer transition-colors',
                  active && 'pebble-dock-item-active',
                )}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon size={19} strokeWidth={active ? 2.2 : 1.75} />
                  {item.id === 'today' && activeCrumbCount > 0 && !active ? (
                    <span
                      className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full"
                      style={{ backgroundColor: 'var(--warm)' }}
                    >
                      <span className="sr-only">Paused spot waiting to resume</span>
                    </span>
                  ) : null}
                  {item.id === 'focus' && showTimerIndicator && !active ? (
                    <span
                      className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full"
                      style={{
                        backgroundColor: timerFinished || !timerRunning ? 'var(--warm)' : 'var(--accent)',
                      }}
                      aria-hidden="true"
                    />
                  ) : null}
                </span>
                {active ? (
                  <span className="text-[11px] leading-none font-semibold whitespace-nowrap">
                    {item.label}
                  </span>
                ) : (
                  <span className="sr-only">{item.label}</span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Calm Non-Intrusive Toasts (top-right on desktop, above dock on mobile) */}
      <div
        className="fixed bottom-[84px] lg:top-6 lg:bottom-auto right-3 left-3 sm:left-auto sm:right-4 z-50 flex flex-col gap-2 pointer-events-none sm:min-w-[280px] sm:max-w-sm"
        aria-live="polite"
        aria-atomic="true"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pebble-modal-enter pebble-modal-glass pointer-events-auto flex items-center justify-between gap-4 rounded-[16px] px-4 py-3 type-body"
            style={{
              color: 'var(--text)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <span className="flex-1 min-w-0">{toast.message}</span>
            <div className="flex items-center gap-2 shrink-0">
              {toast.action ? (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onAction();
                    dismissToast(toast.id);
                  }}
                  className="pebble-btn type-meta font-semibold px-3 min-h-[36px] cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    border: '1px solid var(--accent-border)',
                  }}
                >
                  {toast.action.label}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notice"
                className="pebble-icon-btn w-8 h-8 flex items-center justify-center cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
