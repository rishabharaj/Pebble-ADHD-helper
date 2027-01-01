import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Cloud,
  Download,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { useCloudSync } from '../context/CloudSyncContext';
import { checkProxyHealth } from '../lib/aiClient';
import { NON_MEDICAL_DISCLAIMER } from '../lib/safety';
import { isAllowedAIBaseUrl } from '../lib/utils';
import type { AIMode, ThemeMode, UserSettings } from '../types';
import { Badge, Button, Card, PageCanopy, SheetBody } from '../components/ui/Primitives';

type AIFieldKey = 'aiBaseUrl' | 'aiModel' | 'aiApiKey';

const THEME_OPTIONS: Array<{ value: ThemeMode; label: string; icon: React.FC<{ size?: number }> }> = [
  { value: 'system', label: 'system', icon: Monitor },
  { value: 'light', label: 'light', icon: Sun },
  { value: 'dark', label: 'dark', icon: Moon },
];

export const SettingsView: React.FC = () => {
  const {
    settings,
    updateSettings,
    exportJsonString,
    importJsonString,
    loadSampleScenarios,
    deleteAllUserData,
    notify,
  } = usePebble();

  const {
    configured: cloudConfigured,
    user: cloudUser,
    authLoading,
    authError,
    syncStatus,
    lastSyncedAt,
    calendarConnected,
    calendarBusy,
    calendarNeedsReconnect,
    calendarError,
    signInWithGoogle,
    signOut,
    syncNow,
    connectGoogleCalendar,
    disconnectGoogleCalendar,
  } = useCloudSync();

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [proxyStatus, setProxyStatus] = useState<{
    checked: boolean;
    available: boolean;
    configured: boolean;
    model?: string;
  }>({ checked: false, available: false, configured: false });
  const [importError, setImportError] = useState<string | null>(null);
  const [aiDrafts, setAiDrafts] = useState<Partial<Pick<UserSettings, AIFieldKey>>>({});
  const aiDraftsRef = useRef<Partial<Pick<UserSettings, AIFieldKey>>>({});
  const aiDraftTimerRef = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  const updateSettingsRef = useRef(updateSettings);

  useEffect(() => {
    settingsRef.current = settings;
    updateSettingsRef.current = updateSettings;
  }, [settings, updateSettings]);

  const clearAiDrafts = () => {
    if (aiDraftTimerRef.current !== null) {
      window.clearTimeout(aiDraftTimerRef.current);
      aiDraftTimerRef.current = null;
    }
    aiDraftsRef.current = {};
    setAiDrafts({});
  };

  const flushAiDrafts = () => {
    if (aiDraftTimerRef.current !== null) {
      window.clearTimeout(aiDraftTimerRef.current);
      aiDraftTimerRef.current = null;
    }
    const pending = aiDraftsRef.current;
    const keys = Object.keys(pending) as AIFieldKey[];
    if (keys.length === 0) return;
    aiDraftsRef.current = {};
    const patch: Partial<Pick<UserSettings, AIFieldKey>> = {};
    for (const key of keys) {
      const value = pending[key];
      if (value !== undefined && value !== settingsRef.current[key]) {
        patch[key] = value;
      }
    }
    setAiDrafts({});
    if (Object.keys(patch).length > 0) {
      void updateSettingsRef.current(patch);
    }
  };

  const handleAiFieldChange = (key: AIFieldKey, value: string) => {
    aiDraftsRef.current = { ...aiDraftsRef.current, [key]: value };
    setAiDrafts((prev) => ({ ...prev, [key]: value }));
    if (aiDraftTimerRef.current !== null) {
      window.clearTimeout(aiDraftTimerRef.current);
    }
    aiDraftTimerRef.current = window.setTimeout(() => {
      flushAiDrafts();
    }, 300);
  };

  useEffect(() => {
    return () => {
      if (aiDraftTimerRef.current !== null) {
        window.clearTimeout(aiDraftTimerRef.current);
        aiDraftTimerRef.current = null;
      }
      const pending = aiDraftsRef.current;
      const keys = Object.keys(pending) as AIFieldKey[];
      if (keys.length === 0) return;
      aiDraftsRef.current = {};
      const patch: Partial<Pick<UserSettings, AIFieldKey>> = {};
      for (const key of keys) {
        const value = pending[key];
        if (value !== undefined && value !== settingsRef.current[key]) {
          patch[key] = value;
        }
      }
      if (Object.keys(patch).length > 0) {
        void updateSettingsRef.current(patch);
      }
    };
  }, []);

  useEffect(() => {
    if (settings.aiMode !== 'proxy') return undefined;
    let active = true;
    void checkProxyHealth().then((res) => {
      if (active) setProxyStatus({ checked: true, ...res });
    });
    return () => {
      active = false;
    };
  }, [settings.aiMode]);

  const handleExport = async () => {
    flushAiDrafts();
    const json = await exportJsonString();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pebble-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Backup exported (API keys excluded for safety).');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
    if (file.size > MAX_IMPORT_BYTES) {
      setImportError('Backup file is larger than 5 MB. Please choose a valid Pebble JSON export.');
      e.target.value = '';
      return;
    }
    if (aiDraftTimerRef.current !== null) {
      window.clearTimeout(aiDraftTimerRef.current);
      aiDraftTimerRef.current = null;
    }
    try {
      const text = await file.text();
      await importJsonString(text);
      clearAiDrafts();
    } catch (err) {
      if (Object.keys(aiDraftsRef.current).length > 0 && aiDraftTimerRef.current === null) {
        aiDraftTimerRef.current = window.setTimeout(() => {
          flushAiDrafts();
        }, 300);
      }
      setImportError(
        err instanceof Error ? `Could not import file: ${err.message}` : 'Invalid backup JSON file.',
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleCheckProxy = async () => {
    const res = await checkProxyHealth();
    setProxyStatus({ checked: true, ...res });
    notify(
      res.configured
        ? `Server AI proxy ready (${res.model ?? 'configured'}).`
        : res.available
          ? 'Proxy reachable, no AI_API_KEY set — local engine active.'
          : 'Proxy not running — offline local engine active.',
    );
  };

  return (
    <div className="space-y-6">
      <PageCanopy
        title="Settings & Privacy"
        subtitle="Tune sensory comfort, inspect how data stays local, and control optional AI transparently."
      >
        <div className="pebble-glass p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="type-body font-semibold">Theme</p>
            <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
              Unified frosted glass in both Light Dawn and Dark Obsidian modes.
            </p>
          </div>
          <div className="pebble-segment self-start sm:self-center">
            {THEME_OPTIONS.map((t) => {
              const Icon = t.icon;
              const active = settings.theme === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  data-active={active}
                  onClick={() => void updateSettings({ theme: t.value })}
                  className="pebble-segment-item type-meta inline-flex items-center gap-1 px-3 capitalize cursor-pointer"
                >
                  <Icon size={14} />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </PageCanopy>

      <SheetBody>
      {/* Appearance & Accessibility */}
      <Card className="space-y-6">
        <h2 className="type-heading">Appearance &amp; accessibility</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            {
              key: 'reducedMotion' as const,
              title: 'Reduce motion',
              desc: 'Disables transitions regardless of OS setting.',
            },
            {
              key: 'readingFont' as const,
              title: 'Comfortable reading font',
              desc: 'Wider spacing and clearer letter shapes.',
            },
            {
              key: 'highContrast' as const,
              title: 'Higher border & text contrast',
              desc: 'Strengthens card outlines and muted labels.',
            },
            {
              key: 'soundEnabled' as const,
              title: 'Gentle timer chime',
              desc: 'Soft Web Audio tone when focus ends (off by default).',
            },
            {
              key: 'showTimerNumbers' as const,
              title: 'Show digits inside timer',
              desc: 'Turn off for a spatial disappearing arc only.',
            },
          ].map((item) => {
            const checked = settings[item.key];
            return (
              <label
                key={item.key}
                className="flex items-start gap-3 rounded-[12px] p-4 cursor-pointer transition-colors"
                style={{
                  backgroundColor: checked ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  border: `1px solid ${checked ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => void updateSettings({ [item.key]: e.target.checked })}
                  className="pebble-checkbox mt-0.5"
                />
                <div className="space-y-1">
                  <p className="type-body font-semibold leading-snug">{item.title}</p>
                  <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                    {item.desc}
                  </p>
                </div>
              </label>
            );
          })}
          <label
            className="flex items-start gap-3 rounded-[12px] p-4 cursor-pointer transition-colors"
            style={{
              backgroundColor: settings.density === 'compact' ? 'var(--accent-soft)' : 'var(--bg-subtle)',
              border: `1px solid ${settings.density === 'compact' ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
            }}
          >
            <input
              type="checkbox"
              checked={settings.density === 'compact'}
              onChange={(e) =>
                void updateSettings({ density: e.target.checked ? 'compact' : 'spacious' })
              }
              className="pebble-checkbox mt-0.5"
            />
            <div className="space-y-1">
              <p className="type-body font-semibold leading-snug">Compact spacing</p>
              <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                Tightens card padding when you want more on one screen.
              </p>
            </div>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t pebble-divider">
          <label className="type-meta space-y-2 block">
            <span className="font-semibold flex items-center justify-between">
              <span>Max Today picks</span>
              <span className="tabular-nums" style={{ color: 'var(--accent)' }}>
                {settings.maxTodayPicks}
              </span>
            </span>
            <input
              type="range"
              min={1}
              max={5}
              value={settings.maxTodayPicks}
              onChange={(e) => void updateSettings({ maxTodayPicks: Number(e.target.value) })}
              className="pebble-range"
            />
            <span className="block" style={{ color: 'var(--text-muted)' }}>
              Default is 3 (1 anchor + 2 light) to avoid decision fatigue.
            </span>
          </label>

          <label className="type-meta space-y-2 block">
            <span className="font-semibold block">
              Quiet Focus check-in: {settings.checkInMinutes === 0 ? 'Off' : `every ${settings.checkInMinutes}m`}
            </span>
            <select
              value={settings.checkInMinutes}
              onChange={(e) => void updateSettings({ checkInMinutes: Number(e.target.value) })}
              className="pebble-input w-full px-3 py-2"
            >
              <option value={0}>Off (silent timer only)</option>
              <option value={5}>Every 5 minutes</option>
              <option value={10}>Every 10 minutes</option>
              <option value={15}>Every 15 minutes</option>
              <option value={25}>Every 25 minutes</option>
            </select>
            <span className="block" style={{ color: 'var(--text-muted)' }}>
              Zero push notifications — check-ins only appear inside active Focus sessions.
            </span>
          </label>
        </div>
      </Card>

      {/* AI Transparency */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="pebble-medallion pebble-medallion-sage" style={{ width: 32, height: 32 }} aria-hidden="true">
              <Sparkles size={16} strokeWidth={1.85} />
            </span>
            <h2 className="type-heading">AI assistant &amp; transparency</h2>
          </div>
          <Badge tone={settings.aiMode === 'local' ? 'accent' : 'warm'}>
            {settings.aiMode === 'local' ? '100% offline' : settings.aiMode === 'proxy' ? 'Server proxy' : 'Custom BYO key'}
          </Badge>
        </div>

        <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
          By default, Pebble runs a deterministic <strong>Local Smart Engine</strong> entirely in your browser — zero cost, zero network calls, zero data leaves your device. If you opt into a remote AI provider, text is sent <em>only</em> when you explicitly click Break down, Simplify, Sort, or Guess time, and outputs are always previewed and screened to exclude medical advice.
        </p>

        <div className="space-y-2">
          {[
            {
              value: 'local' as AIMode,
              title: 'Local Smart Engine (Recommended default)',
              desc: 'Offline heuristics. Works everywhere with $0 cost and full privacy.',
            },
            {
              value: 'proxy' as AIMode,
              title: 'Local Server Proxy (/api/ai/assist)',
              desc: (
                <>
                  Keeps API keys in server{' '}
                  <code
                    className="px-1 py-0.5 rounded-[4px]"
                    style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
                  >
                    .env
                  </code>{' '}
                  (run{' '}
                  <code
                    className="px-1 py-0.5 rounded-[4px]"
                    style={{ backgroundColor: 'var(--surface)', border: '1px solid var(--border)' }}
                  >
                    npm run dev:server
                  </code>
                  ).
                </>
              ),
            },
            {
              value: 'byo' as AIMode,
              title: 'Bring Your Own OpenAI-compatible Endpoint',
              desc: 'Stores API key only in your browser IndexedDB (never sent to Pebble servers).',
            },
          ].map((opt) => {
            const active = settings.aiMode === opt.value;
            return (
              <label
                key={opt.value}
                className="flex items-start gap-3 rounded-[12px] p-4 cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  border: `1px solid ${active ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
                }}
              >
                <input
                  type="radio"
                  name="aiMode"
                  checked={active}
                  onChange={() => {
                    flushAiDrafts();
                    void updateSettings({ aiMode: opt.value });
                  }}
                  className="pebble-radio mt-0.5"
                />
                <div className="space-y-1">
                  <p className="type-body font-semibold leading-snug">{opt.title}</p>
                  <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                    {opt.desc}
                  </p>
                </div>
              </label>
            );
          })}
        </div>

        {settings.aiMode === 'proxy' ? (
          <div
            className="rounded-[12px] p-4 flex flex-wrap items-center justify-between gap-2"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
              {proxyStatus.checked
                ? proxyStatus.configured
                  ? `Proxy online · Model: ${proxyStatus.model ?? 'configured'}`
                  : proxyStatus.available
                    ? 'Proxy running, but AI_API_KEY is empty in .env — offline fallback active.'
                    : 'Proxy not detected on localhost:8787 — offline fallback active.'
                : 'Checking proxy status...'}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void handleCheckProxy()}>
              <RefreshCw size={14} />
              Check proxy
            </Button>
          </div>
        ) : null}

        {settings.aiMode === 'byo' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <label className="type-meta space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Base URL (HTTPS or localhost)
              </span>
              <input
                type="url"
                value={aiDrafts.aiBaseUrl ?? settings.aiBaseUrl}
                onChange={(e) => handleAiFieldChange('aiBaseUrl', e.target.value)}
                onBlur={flushAiDrafts}
                placeholder="https://api.openai.com/v1"
                className="pebble-input w-full px-3 py-2"
              />
              {(aiDrafts.aiBaseUrl ?? settings.aiBaseUrl).trim() &&
              !isAllowedAIBaseUrl(aiDrafts.aiBaseUrl ?? settings.aiBaseUrl) ? (
                <span className="block" style={{ color: 'var(--warm)' }}>
                  Must use HTTPS (or http://localhost / 127.0.0.1) — otherwise Pebble falls back offline.
                </span>
              ) : null}
            </label>
            <label className="type-meta space-y-1">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                Model name
              </span>
              <input
                type="text"
                value={aiDrafts.aiModel ?? settings.aiModel}
                onChange={(e) => handleAiFieldChange('aiModel', e.target.value)}
                onBlur={flushAiDrafts}
                placeholder="gpt-4o-mini"
                className="pebble-input w-full px-3 py-2"
              />
            </label>
            <label className="type-meta space-y-1 sm:col-span-2">
              <span className="block font-medium" style={{ color: 'var(--text-muted)' }}>
                API key (stored locally only, omitted from backups)
              </span>
              <input
                type="password"
                value={aiDrafts.aiApiKey ?? settings.aiApiKey}
                onChange={(e) => handleAiFieldChange('aiApiKey', e.target.value)}
                onBlur={flushAiDrafts}
                placeholder="sk-..."
                autoComplete="off"
                className="pebble-input w-full px-3 py-2"
              />
            </label>
          </div>
        ) : null}
      </Card>

      {/* Optional Cloud Sync & Google Calendar */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <h2 className="type-heading flex items-center gap-2">
              <Cloud size={18} style={{ color: 'var(--accent)' }} aria-hidden="true" />
              Cloud Sync &amp; Google Calendar (Optional)
            </h2>
            <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
              Pebble always works 100% offline. Sign in with Google ID to sync across devices, and optionally connect Google Calendar to mirror scheduled tasks into a dedicated &ldquo;Pebble&rdquo; calendar.
            </p>
          </div>
          {cloudUser ? (
            <Badge tone="accent">
              {syncStatus === 'syncing'
                ? 'Syncing…'
                : syncStatus === 'error'
                  ? 'Offline safe'
                  : 'Signed in'}
            </Badge>
          ) : (
            <Badge tone="neutral">Local guest mode</Badge>
          )}
        </div>

        {!cloudConfigured ? (
          <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
            Cloud sync is not configured in this environment. Add{' '}
            <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> to{' '}
            <code>.env.local</code> to enable Google sign-in and calendar sync.
          </p>
        ) : authLoading ? (
          <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
            Checking session…
          </p>
        ) : !cloudUser ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size="sm" onClick={() => void signInWithGoogle()}>
                <LogIn size={14} />
                Sign in with Google
              </Button>
            </div>
            <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
              Uses Google ID sign-in only (email &amp; name). Google Calendar permission is never asked until you explicitly toggle it on below.
            </p>
            {authError ? (
              <p className="type-meta font-semibold" style={{ color: 'var(--warm)' }}>
                {authError}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <div
              className="rounded-[12px] p-3.5 flex flex-wrap items-center justify-between gap-3"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div className="min-w-0 space-y-0.5">
                <p className="type-body font-semibold truncate">
                  {cloudUser.name || cloudUser.email}
                </p>
                <p className="type-meta truncate" style={{ color: 'var(--text-muted)' }}>
                  {cloudUser.email}
                  {lastSyncedAt
                    ? ` · Synced ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void syncNow()}
                  disabled={syncStatus === 'syncing'}
                >
                  <RefreshCw size={14} />
                  Sync now
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void signOut()}>
                  <LogOut size={14} />
                  Sign out
                </Button>
              </div>
            </div>

            {/* Step 2: Optional Google Calendar Sync */}
            <div
              className="rounded-[12px] p-4 space-y-3"
              style={{
                backgroundColor: calendarConnected ? 'var(--accent-soft)' : 'var(--surface)',
                border: `1px solid ${calendarConnected ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
              }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="type-body font-semibold flex items-center gap-1.5">
                    <Calendar size={15} style={{ color: 'var(--accent)' }} aria-hidden="true" />
                    Google Calendar task sync
                  </p>
                  <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
                    {calendarConnected
                      ? 'Connected to your dedicated "Pebble" secondary calendar. Editing, completing, or deleting a scheduled task updates the exact calendar event automatically.'
                      : 'Creates a separate "Pebble" calendar for scheduled tasks (never clutters your main calendar) and reads primary appointments into your Option C Day Timeline.'}
                  </p>
                </div>
                {calendarConnected ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {calendarNeedsReconnect ? (
                      <Button
                        variant="warm"
                        size="sm"
                        onClick={() => void connectGoogleCalendar()}
                        disabled={calendarBusy}
                      >
                        Reconnect Calendar
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void disconnectGoogleCalendar()}
                      disabled={calendarBusy}
                    >
                      Disconnect
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void connectGoogleCalendar()}
                    disabled={calendarBusy}
                  >
                    <Calendar size={14} />
                    {calendarBusy ? 'Connecting…' : 'Connect Google Calendar'}
                  </Button>
                )}
              </div>

              {calendarNeedsReconnect ? (
                <p className="type-meta" style={{ color: 'var(--warm)' }}>
                  Google Calendar token expired. Click Reconnect Calendar to refresh permission cleanly.
                </p>
              ) : null}

              {calendarError ? (
                <p className="type-meta" style={{ color: 'var(--danger)' }}>
                  {calendarError}
                </p>
              ) : null}
            </div>
          </div>
        )}
      </Card>

      {/* Data Ownership */}
      <Card className="space-y-4">
        <div className="space-y-1">
          <h2 className="type-heading">Your data &amp; controls</h2>
          <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
            Everything lives in your browser’s local IndexedDB database. Zero accounts, zero analytics cookies, zero external telemetry.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => void handleExport()}>
            <Download size={14} />
            Export JSON backup
          </Button>
          <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload size={14} />
            Import backup
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <Button
            variant="warm"
            size="sm"
            onClick={() => {
              flushAiDrafts();
              void loadSampleScenarios();
            }}
          >
            <Sparkles size={14} />
            Load sample scenarios (A–E)
          </Button>
        </div>

        {importError ? (
          <p className="type-meta font-semibold" style={{ color: 'var(--danger)' }}>
            {importError}
          </p>
        ) : null}

        <div
          className="rounded-[12px] p-4 flex flex-wrap items-center justify-between gap-4"
          style={{
            backgroundColor: 'var(--danger-soft)',
            border: '1px solid var(--danger-border)',
          }}
        >
          <div className="space-y-1">
            <p className="type-body font-semibold" style={{ color: 'var(--danger)' }}>
              Delete all local data
            </p>
            <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
              Permanently wipes tasks, thoughts, breadcrumbs, focus logs, and custom settings from this device.
            </p>
          </div>
          {!confirmDelete ? (
            <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} />
              Delete all data
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  clearAiDrafts();
                  void deleteAllUserData();
                  setConfirmDelete(false);
                  setImportError(null);
                  setProxyStatus({ checked: false, available: false, configured: false });
                }}
              >
                Confirm wipe
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Non-Medical Commitment */}
      <Card tone="accent" className="flex items-start gap-4">
        <span className="pebble-medallion" style={{ backgroundColor: 'var(--surface)', color: 'var(--accent)', border: '1px solid var(--accent-border)' }} aria-hidden="true">
          <ShieldCheck size={18} strokeWidth={1.85} />
        </span>
        <div className="space-y-1">
          <h2 className="type-body font-semibold">Non-medical &amp; ethics commitment</h2>
          <p className="type-meta" style={{ color: 'var(--text-muted)' }}>
            {NON_MEDICAL_DISCLAIMER}
          </p>
        </div>
      </Card>
      </SheetBody>
    </div>
  );
};
