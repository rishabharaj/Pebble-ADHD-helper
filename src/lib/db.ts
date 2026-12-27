import { openDB, type DBSchema, type IDBPDatabase, type StoreNames } from 'idb';
import {
  DEFAULT_SETTINGS,
  ExportBundleSchema,
  type ActivityDay,
  type Breadcrumb,
  type ExportBundle,
  type FocusSession,
  type Routine,
  type RoutineLog,
  type Task,
  type Thought,
  type UserSettings,
} from '../types';

export interface PebbleDB extends DBSchema {
  thoughts: {
    key: string;
    value: Thought;
    indexes: { 'by-status': string; 'by-createdAt': string };
  };
  tasks: {
    key: string;
    value: Task;
    indexes: { 'by-status': string; 'by-category': string };
  };
  breadcrumbs: {
    key: string;
    value: Breadcrumb;
    indexes: { 'by-taskId': string };
  };
  focus_sessions: {
    key: string;
    value: FocusSession;
    indexes: { 'by-taskId': string; 'by-startedAt': string };
  };
  routines: {
    key: string;
    value: Routine;
    indexes: { 'by-anchor': string };
  };
  routine_logs: {
    key: string;
    value: RoutineLog;
    indexes: { 'by-date': string; 'by-routineId': string };
  };
  activity_days: {
    key: string;
    value: ActivityDay;
  };
  meta: {
    key: string;
    value: { key: string; value: unknown };
  };
}

const DB_NAME = 'pebble-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<PebbleDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<PebbleDB>> {
  if (!dbPromise) {
    dbPromise = openDB<PebbleDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const thoughts = db.createObjectStore('thoughts', { keyPath: 'id' });
        thoughts.createIndex('by-status', 'status');
        thoughts.createIndex('by-createdAt', 'createdAt');

        const tasks = db.createObjectStore('tasks', { keyPath: 'id' });
        tasks.createIndex('by-status', 'status');
        tasks.createIndex('by-category', 'category');

        const breadcrumbs = db.createObjectStore('breadcrumbs', { keyPath: 'id' });
        breadcrumbs.createIndex('by-taskId', 'taskId');

        const sessions = db.createObjectStore('focus_sessions', { keyPath: 'id' });
        sessions.createIndex('by-taskId', 'taskId');
        sessions.createIndex('by-startedAt', 'startedAt');

        const routines = db.createObjectStore('routines', { keyPath: 'id' });
        routines.createIndex('by-anchor', 'anchor');

        const routineLogs = db.createObjectStore('routine_logs', { keyPath: 'id' });
        routineLogs.createIndex('by-date', 'date');
        routineLogs.createIndex('by-routineId', 'routineId');

        db.createObjectStore('activity_days', { keyPath: 'date' });
        db.createObjectStore('meta', { keyPath: 'key' });
      },
    });
  }
  return dbPromise;
}

export async function resetDBConnection(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise;
    db.close();
    dbPromise = null;
  }
}

export interface HydratedState {
  thoughts: Thought[];
  tasks: Task[];
  breadcrumbs: Breadcrumb[];
  focusSessions: FocusSession[];
  routines: Routine[];
  routineLogs: RoutineLog[];
  activityDays: ActivityDay[];
  settings: UserSettings;
}

export async function loadAllData(): Promise<HydratedState> {
  const db = await getDB();
  const [thoughts, tasks, breadcrumbs, focusSessions, routines, routineLogs, activityDays, metaSettings] =
    await Promise.all([
      db.getAll('thoughts'),
      db.getAll('tasks'),
      db.getAll('breadcrumbs'),
      db.getAll('focus_sessions'),
      db.getAll('routines'),
      db.getAll('routine_logs'),
      db.getAll('activity_days'),
      db.get('meta', 'settings'),
    ]);

  const mergedSettings: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...((metaSettings?.value as Partial<UserSettings>) ?? {}),
  };

  return {
    thoughts: thoughts.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    tasks: tasks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    breadcrumbs: breadcrumbs.sort((a, b) => b.pausedAt.localeCompare(a.pausedAt)),
    focusSessions: focusSessions.sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    routines,
    routineLogs,
    activityDays: activityDays.sort((a, b) => a.date.localeCompare(b.date)),
    settings: mergedSettings,
  };
}

type EntityStore = Exclude<StoreNames<PebbleDB>, 'meta'>;

export async function putRecord<K extends EntityStore>(
  store: K,
  value: PebbleDB[K]['value'],
): Promise<void> {
  const db = await getDB();
  await db.put(store, value);
}

export async function deleteRecord<K extends EntityStore>(
  store: K,
  key: string,
): Promise<void> {
  const db = await getDB();
  await db.delete(store, key);
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  const db = await getDB();
  await db.put('meta', { key: 'settings', value: settings });
}

export async function exportAllData(): Promise<ExportBundle> {
  const state = await loadAllData();
  // Exclude client API key from exported files by default so backups are safe to share.
  const safeSettings = { ...state.settings, aiApiKey: '' };
  return {
    app: 'pebble',
    version: 1,
    exportedAt: new Date().toISOString(),
    thoughts: state.thoughts,
    tasks: state.tasks,
    breadcrumbs: state.breadcrumbs,
    focusSessions: state.focusSessions,
    routines: state.routines,
    routineLogs: state.routineLogs,
    activityDays: state.activityDays,
    settings: safeSettings,
  };
}

export async function importAllData(rawJson: unknown): Promise<HydratedState> {
  const parsed = ExportBundleSchema.parse(rawJson);
  const db = await getDB();
  const tx = db.transaction(
    [
      'thoughts',
      'tasks',
      'breadcrumbs',
      'focus_sessions',
      'routines',
      'routine_logs',
      'activity_days',
      'meta',
    ],
    'readwrite',
  );

  await Promise.all([
    tx.objectStore('thoughts').clear(),
    tx.objectStore('tasks').clear(),
    tx.objectStore('breadcrumbs').clear(),
    tx.objectStore('focus_sessions').clear(),
    tx.objectStore('routines').clear(),
    tx.objectStore('routine_logs').clear(),
    tx.objectStore('activity_days').clear(),
  ]);

  for (const t of parsed.thoughts) await tx.objectStore('thoughts').put(t);
  for (const t of parsed.tasks) await tx.objectStore('tasks').put(t);
  for (const b of parsed.breadcrumbs) await tx.objectStore('breadcrumbs').put(b);
  for (const s of parsed.focusSessions) await tx.objectStore('focus_sessions').put(s);
  for (const r of parsed.routines) await tx.objectStore('routines').put(r);
  for (const l of parsed.routineLogs) await tx.objectStore('routine_logs').put(l);
  for (const d of parsed.activityDays) await tx.objectStore('activity_days').put(d);

  const existing = await tx.objectStore('meta').get('settings');
  const existingSettings = (existing?.value as Partial<UserSettings>) ?? {};
  const importedSettings = parsed.settings ?? {};
  const nextSettings: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...existingSettings,
    ...importedSettings,
    // Exports omit API keys by design; preserve any locally stored key if the backup leaves it blank.
    aiApiKey:
      importedSettings.aiApiKey && importedSettings.aiApiKey.trim().length > 0
        ? importedSettings.aiApiKey
        : (existingSettings.aiApiKey ?? ''),
  };
  await tx.objectStore('meta').put({ key: 'settings', value: nextSettings });
  await tx.done;

  return loadAllData();
}

export async function wipeAllData(): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(
    [
      'thoughts',
      'tasks',
      'breadcrumbs',
      'focus_sessions',
      'routines',
      'routine_logs',
      'activity_days',
      'meta',
    ],
    'readwrite',
  );
  await Promise.all([
    tx.objectStore('thoughts').clear(),
    tx.objectStore('tasks').clear(),
    tx.objectStore('breadcrumbs').clear(),
    tx.objectStore('focus_sessions').clear(),
    tx.objectStore('routines').clear(),
    tx.objectStore('routine_logs').clear(),
    tx.objectStore('activity_days').clear(),
    tx.objectStore('meta').clear(),
  ]);
  await tx.done;
}
