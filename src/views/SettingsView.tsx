import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { usePebble } from '../context/PebbleContext';
import { checkProxyHealth } from '../lib/aiClient';
import { NON_MEDICAL_DISCLAIMER } from '../lib/safety';
import type { AIMode, ThemeMode } from '../types';
import { Badge, Button, Card } from '../components/ui/Primitives';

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

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [proxyStatus, setProxyStatus] = useState<{
    checked: boolean;
    available: boolean;
    configured: boolean;
    model?: string;
  }>({ checked: false, available: false, configured: false });
  const [importError, setImportError] = useState<string | null>(null);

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
    try {
      const text = await file.text();
      await importJsonString(text);
    } catch (err) {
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
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Settings &amp; Privacy</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
          Tune sensory comfort, inspect how data stays local, and control optional AI transparently.
        </p>
      </div>

      {/* Appearance & Sensory Comfort */}
      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Appearance &amp; accessibility</h2>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Theme</p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Muted low-glare palettes designed to stay calm in light or dark rooms.
            </p>
          </div>
          <div className="inline-flex rounded-xl p-1" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            {(['system', 'light', 'dark'] as ThemeMode[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => void updateSettings({ theme: t })}
                className="rounded-lg px-3 py-1.5 text-xs font-medium capitalize cursor-pointer"
                style={{
                  backgroundColor: settings.theme === t ? 'var(--surface)' : 'transparent',
                  color: settings.theme === t ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t">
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
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-start gap-3 rounded-xl p-3 cursor-pointer"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <input
                type="checkbox"
                checked={settings[item.key]}
                onChange={(e) => void updateSettings({ [item.key]: e.target.checked })}
                className="mt-1 w-4 h-4 accent-[var(--accent)]"
              />
              <div>
                <p className="text-sm font-medium">{item.title}</p>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {item.desc}
                </p>
              </div>
            </label>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t">
          <label className="text-xs space-y-1.5 block">
            <span className="font-medium">Max Today picks: {settings.maxTodayPicks}</span>
            <input
              type="range"
              min={1}
              max={5}
              value={settings.maxTodayPicks}
              onChange={(e) => void updateSettings({ maxTodayPicks: Number(e.target.value) })}
              className="w-full accent-[var(--accent)]"
            />
            <span className="block" style={{ color: 'var(--text-muted)' }}>
              Default is 3 (1 anchor + 2 light) to avoid decision fatigue.
            </span>
          </label>

          <label className="text-xs space-y-1.5 block">
            <span className="font-medium">
              Quiet Focus check-in: {settings.checkInMinutes === 0 ? 'Off' : `every ${settings.checkInMinutes}m`}
            </span>
            <select
              value={settings.checkInMinutes}
              onChange={(e) => void updateSettings({ checkInMinutes: Number(e.target.value) })}
              className="w-full rounded-xl px-3 py-2 text-sm"
              style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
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
            <Sparkles size={18} style={{ color: 'var(--accent)' }} />
            <h2 className="text-base font-semibold">AI assistant &amp; transparency</h2>
          </div>
          <Badge tone={settings.aiMode === 'local' ? 'accent' : 'warm'}>
            {settings.aiMode === 'local' ? '100% offline' : settings.aiMode === 'proxy' ? 'Server proxy' : 'Custom BYO key'}
          </Badge>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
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
              desc: 'Keeps API keys in server `.env` (run `npm run dev:server`).',
            },
            {
              value: 'byo' as AIMode,
              title: 'Bring Your Own OpenAI-compatible Endpoint',
              desc: 'Stores API key only in your browser IndexedDB (never sent to Pebble servers).',
            },
          ].map((opt) => (
            <label
              key={opt.value}
              className="flex items-start gap-3 rounded-xl p-3 cursor-pointer"
              style={{
                backgroundColor: settings.aiMode === opt.value ? 'var(--accent-soft)' : 'var(--bg-subtle)',
              }}
            >
              <input
                type="radio"
                name="aiMode"
                checked={settings.aiMode === opt.value}
                onChange={() => void updateSettings({ aiMode: opt.value })}
                className="mt-1 accent-[var(--accent)]"
              />
              <div>
                <p className="text-sm font-medium">{opt.title}</p>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {opt.desc}
                </p>
              </div>
            </label>
          ))}
        </div>

        {settings.aiMode === 'proxy' ? (
          <div className="rounded-xl p-3 flex flex-wrap items-center justify-between gap-2" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {proxyStatus.checked
                ? proxyStatus.configured
                  ? `Proxy online · Model: ${proxyStatus.model ?? 'configured'}`
                  : proxyStatus.available
                    ? 'Proxy running, but AI_API_KEY is empty in .env — offline fallback active.'
                    : 'Proxy not detected on localhost:8787 — offline fallback active.'
                : 'Checking proxy status...'}
            </p>
            <Button variant="secondary" size="sm" onClick={() => void handleCheckProxy()}>
              <RefreshCw size={13} />
              Check proxy
            </Button>
          </div>
        ) : null}

        {settings.aiMode === 'byo' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <label className="text-xs space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>Base URL (HTTPS or localhost)</span>
              <input
                type="url"
                value={settings.aiBaseUrl}
                onChange={(e) => void updateSettings({ aiBaseUrl: e.target.value })}
                placeholder="https://api.openai.com/v1"
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
              />
            </label>
            <label className="text-xs space-y-1">
              <span style={{ color: 'var(--text-muted)' }}>Model name</span>
              <input
                type="text"
                value={settings.aiModel}
                onChange={(e) => void updateSettings({ aiModel: e.target.value })}
                placeholder="gpt-4o-mini"
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
              />
            </label>
            <label className="text-xs space-y-1 sm:col-span-2">
              <span style={{ color: 'var(--text-muted)' }}>API key (stored locally only, omitted from backups)</span>
              <input
                type="password"
                value={settings.aiApiKey}
                onChange={(e) => void updateSettings({ aiApiKey: e.target.value })}
                placeholder="sk-..."
                autoComplete="off"
                className="w-full rounded-xl px-3 py-2 text-sm"
                style={{ backgroundColor: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}
              />
            </label>
          </div>
        ) : null}
      </Card>

      {/* Data Ownership & Demo Scenarios */}
      <Card className="space-y-4">
        <h2 className="text-base font-semibold">Your data &amp; controls</h2>
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Everything lives in your browser’s local IndexedDB database. Zero accounts, zero analytics cookies, zero external telemetry.
        </p>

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
          <Button variant="warm" size="sm" onClick={() => void loadSampleScenarios()}>
            <Sparkles size={14} />
            Load sample scenarios (A–E)
          </Button>
        </div>

        {importError ? (
          <p className="text-xs" style={{ color: 'var(--danger)' }}>
            {importError}
          </p>
        ) : null}

        <div className="pt-3 border-t flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Delete all local data</p>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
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
                  void deleteAllUserData();
                  setConfirmDelete(false);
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

      {/* Non-Medical Notice */}
      <Card subtle className="flex items-start gap-3">
        <ShieldCheck size={20} className="shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
        <div className="space-y-1">
          <h2 className="text-sm font-semibold">Non-medical &amp; ethics commitment</h2>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            {NON_MEDICAL_DISCLAIMER}
          </p>
        </div>
      </Card>
    </div>
  );
};
