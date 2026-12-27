import { beforeEach, describe, expect, it } from 'vitest';
import {
  exportAllData,
  importAllData,
  loadAllData,
  putRecord,
  saveSettings,
  wipeAllData,
} from '../lib/db';
import { DEFAULT_SETTINGS, type Task } from '../types';

beforeEach(async () => {
  await wipeAllData();
});

describe('IndexedDB persistence, export/import & wipe', () => {
  it('persists and reloads tasks across read calls', async () => {
    const task: Task = {
      id: 'task_1',
      title: 'Draft outline',
      category: 'study',
      status: 'active',
      effort: 'medium',
      todaySlot: 'anchor',
      estimatedMinutes: 25,
      steps: [{ id: 's1', text: 'Open doc', done: false }],
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
    };
    await putRecord('tasks', task);
    const loaded = await loadAllData();
    expect(loaded.tasks).toHaveLength(1);
    expect(loaded.tasks[0].title).toBe('Draft outline');
  });

  it('strips API keys on export and restores validated backups on import', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, aiApiKey: 'sk-secret-value', theme: 'dark' });
    await putRecord('thoughts', {
      id: 'th_1',
      text: 'Buy tea',
      category: 'quick_win',
      status: 'inbox',
      createdAt: '2026-01-01T10:00:00.000Z',
    });

    const bundle = await exportAllData();
    expect(bundle.settings?.aiApiKey).toBe('');
    expect(bundle.settings?.theme).toBe('dark');
    expect(bundle.thoughts).toHaveLength(1);

    await wipeAllData();
    expect((await loadAllData()).thoughts).toHaveLength(0);

    const restored = await importAllData(bundle);
    expect(restored.thoughts).toHaveLength(1);
    expect(restored.settings.theme).toBe('dark');
  });

  it('preserves existing local API key when importing a sanitized backup with blank key', async () => {
    await saveSettings({ ...DEFAULT_SETTINGS, aiApiKey: 'sk-local-keep', theme: 'light' });
    const bundle = await exportAllData();
    expect(bundle.settings?.aiApiKey).toBe('');
    const restored = await importAllData({
      ...bundle,
      settings: { ...bundle.settings, theme: 'dark', aiApiKey: '' },
    });
    expect(restored.settings.theme).toBe('dark');
    expect(restored.settings.aiApiKey).toBe('sk-local-keep');
  });

  it('rejects malformed backup JSON via Zod validation', async () => {
    await expect(importAllData({ app: 'other-app', version: 99 })).rejects.toThrow();
  });
});
