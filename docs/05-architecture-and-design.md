# 05 — Technical Architecture, Database Schema & UI/UX Design System

## 1. High-Level Architecture

Pebble uses a **local-first, privacy-preserving architecture** with an **optional lightweight AI proxy**:

```
┌─────────────────────────────────────────────────────────────┐
│  Browser (React 19 + TypeScript + Vite + Tailwind CSS v4)   │
│                                                             │
│  Views: Today | Capture | Tasks | Focus | Routines | Set.   │
│  State: React Context + useReducer/store synced to IDB      │
│  Engines (Pure TS, 100% testable):                          │
│    • localAssistant.ts  (offline breakdown/sort/estimate)   │
│    • calibration.ts     (median ratio time calibration)     │
│    • aiClient.ts        (proxy OR BYO OpenAI-compatible)    │
│    • safety.ts          (non-medical output guardrails)     │
│    • audio.ts           (optional gentle Web Audio chime)   │
│  Persistence: IndexedDB (`pebble-db` v1 via `idb`)          │
│    + Zod-validated JSON export/import + one-click wipe      │
└────────────────────────────┬────────────────────────────────┘
                             │ (Optional, user-triggered only)
                             ▼
┌─────────────────────────────────────────────────────────────┐
│  Optional AI Proxy (Node HTTP — `server/index.mjs`)         │
│  • GET  /api/health  (reports if server AI env configured)  │
│  • POST /api/ai/assist (validates action, builds safe       │
│    system prompt, calls OpenAI-compatible endpoint,         │
│    validates JSON response, strips medical claims)          │
│  • Env vars: AI_BASE_URL, AI_API_KEY, AI_MODEL, PORT        │
│  • Zero user data persisted on server!                      │
└─────────────────────────────────────────────────────────────┘
```

### Why Local-First IndexedDB?
1. **Instant offline reliability**: Works in airplanes, basements, and zero-credential reviews with zero spinner latency.
2. **True privacy by construction**: Everyday thoughts, struggles, and routines never leave the user's device unless the user explicitly enables an AI endpoint and clicks a button.
3. **Zero account friction**: Honors our research finding (*zero setup tax*)—no signup wall before saving your first thought!
4. **Effortless data deletion & portability**: Single JSON export/import and true local wipe.

---

## 2. Database Schema (Live IndexedDB `pebble-db` v1)

Every store maps cleanly to a normalized relational schema (and can migrate directly to PostgreSQL/SQLite if opt-in cloud sync is added on the v2 roadmap).

### Object Stores & Type Definitions

1. **`thoughts`** (keyPath: `id`, index: `status`, `createdAt`)
   - `id`: string (UUID)
   - `text`: string
   - `category`: `'unsorted' | 'action' | 'quick_win' | 'idea' | 'waiting' | 'maybe'`
   - `status`: `'inbox' | 'promoted' | 'archived'`
   - `linkedTaskId?`: string
   - `createdAt`: ISO string

2. **`tasks`** (keyPath: `id`, index: `status`, `category`)
   - `id`: string (UUID)
   - `title`: string
   - `notes?`: string
   - `category`: `'work' | 'study' | 'home' | 'admin' | 'errand' | 'personal' | 'other'`
   - `status`: `'active' | 'parked' | 'done'`
   - `effort`: `'light' | 'medium' | 'heavy'`
   - `todaySlot`: `'none' | 'anchor' | 'light'` (enforces max 1 Anchor + configurable Light cap)
   - `estimatedMinutes`: number (user's original gut estimate)
   - `calibratedMinutes?`: number (computed at render/save from personal history)
   - `doWhen?`: string (optional flexible anchor or YYYY-MM-DD, *not* a deadline)
   - `dueDate?`: string (optional neutral deadline YYYY-MM-DD)
   - `steps`: `TaskStep[]` — `{ id, text, done, minutesHint?, isStartHere? }` (ordered array; normalized `task_steps` table in SQL equivalent)
   - `createdAt`: ISO string
   - `updatedAt`: ISO string
   - `startedAt?`: ISO string
   - `completedAt?`: ISO string

3. **`breadcrumbs`** (keyPath: `id`, index: `by-taskId`) — *Task Recovery Store*
   - `id`: string (UUID)
   - `taskId`: string
   - `taskTitle`: string
   - `stepIndex`: number
   - `whereStopped`: string
   - `nextMicroStep`: string
   - `contextNote?`: string (e.g., open tabs, file/line, page number)
   - `pausedAt`: ISO string
   - `active`: boolean (`true` until resumed/dismissed)

4. **`focus_sessions`** (keyPath: `id`, index: `taskId`, `startedAt`)
   - `id`: string (UUID)
   - `taskId?`: string
   - `taskTitle`: string
   - `category`: TaskCategory
   - `mode`: `'starter' | 'focus' | 'custom'`
   - `plannedMinutes`: number
   - `estimatedMinutes?`: number (task's baseline guess for calibration)
   - `actualMinutes`: number
   - `confirmedForCalibration`: boolean (user explicitly confirmed!)
   - `outcome`: `'completed' | 'paused' | 'switched'`
   - `thoughtsParked`: number
   - `startedAt`: ISO string
   - `endedAt`: ISO string

5. **`routines`** (keyPath: `id`, index: `anchor`)
   - `id`: string (UUID)
   - `title`: string
   - `anchor`: `'morning' | 'midday' | 'evening' | 'custom'`
   - `anchorLabel`: string (e.g., `"After waking"`, `"Before winding down"`)
   - `steps`: `{ id, text, isEssential: boolean, minutesHint?: number }[]`
   - `createdAt`: ISO string

6. **`routine_logs`** (keyPath: `id`, index: `date`, `routineId`)
   - `id`: string (UUID) (`${routineId}:${date}`)
   - `routineId`: string
   - `date`: string (`YYYY-MM-DD`, local time)
   - `mode`: `'full' | 'essential'`
   - `completedStepIds`: string[]
   - `skipped`: boolean (gentle "skip today, no pressure")
   - `updatedAt`: ISO string

7. **`activity_days`** (keyPath: `date`) — *Progress Without Pressure (cumulative, zero streaks!)*
   - `date`: string (`YYYY-MM-DD`, local time)
   - `tasksStarted`: number
   - `stepsCompleted`: number
   - `sessionsResumed`: number
   - `thoughtsCaptured`: number
   - `routinesTouched`: number

8. **`meta`** (keyPath: `key`) — *Singleton settings & state*
   - `'settings'`: `UserSettings` (theme, reducedMotion, readingFont, highContrast, density, showTimerNumbers, soundEnabled, checkInMinutes, maxTodayPicks, aiMode, aiBaseUrl, aiModel, aiApiKey, energyLevel, lastActiveDate, hasDismissedDemoHint)

### Equivalent SQL Schema (Future Cloud Sync Reference)
```sql
CREATE TABLE tasks (
  id UUID PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT,
  category TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','parked','done')),
  effort TEXT NOT NULL CHECK (effort IN ('light','medium','heavy')),
  today_slot TEXT NOT NULL CHECK (today_slot IN ('none','anchor','light')),
  estimated_minutes INT NOT NULL,
  do_when TEXT,
  due_date DATE,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);
CREATE TABLE task_steps (
  id UUID PRIMARY KEY,
  task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  sort_order INT NOT NULL,
  text TEXT NOT NULL,
  done BOOLEAN NOT NULL DEFAULT FALSE,
  minutes_hint INT,
  is_start_here BOOLEAN NOT NULL DEFAULT FALSE
);
-- thoughts, breadcrumbs, focus_sessions, routines, routine_logs, activity_days mirror IDB stores 1:1.
```

---

## 3. UI/UX Design System

### Aesthetic Direction: Calm Paper & Sage
Low sensory overload, warm organic surfaces (zero harsh `#000`/`#FFF` glare), generous breathing room, crisp accessible contrast (targeting WCAG AA ≥4.5:1 on body text and controls).

- **Light Theme** ("Warm Stone & Sage"):
  - Canvas background: `#F6F4EF` (soft warm paper)
  - Surface card: `#FFFFFF` / subtle elevated `#FCFBF8`
  - Border: `#E3DFD6`
  - Primary text: `#1F2421` (deep charcoal-forest)
  - Muted text: `#545f59` (high-contrast sage-slate; ≥5.5:1 on light surfaces)
  - Primary accent: `#356756` (calm moss/sage green; ≥5.6:1 on soft tint/white)
  - Secondary warm accent (gentle highlight/anchor): `#8c4f17` (deep muted amber — passes WCAG AA ≥5.5:1 on `--warm-soft`, *never* alarm red!)
  - Soft info tint: `#e7f0ec`
  - Destructive actions (delete data only, inside Settings): `#9e3f38` (muted clay red, *never* used for overdue tasks!)
- **Dark Theme** ("Quiet Slate"):
  - Canvas background: `#151817` (deep charcoal-moss, no pure black glare)
  - Surface card: `#1d2220`
  - Border: `#2f3834`
  - Primary text: `#eceeeb`
  - Muted text: `#a6b2ab`
  - Primary accent: `#74b09b`
  - Warm accent: `#dda061`
  - Soft info tint: `#21322c`

### Typography
- Default: Clean humanist sans stack (`'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif`) — crisp legibility with clear digit distinction (`tabular-nums` on timers and time stats).
- Optional **Comfortable Reading Mode** (Settings toggle): Wider letter-spacing (`0.025em`), taller line height (`1.65`), and OpenDyslexic / Atkinson-friendly fallback stack (`'Atkinson Hyperlegible', 'Verdana', 'Trebuchet MS', sans-serif`).
- Clear visual hierarchy: max 1 primary heading per view, short scannable cards, generous padding (`16–24px`), **zero cramped 12-widget dashboards**.

### Interaction & Motion Principles
- **No unnecessary animations** — subtle 150ms opacity/color transitions only; immediately disabled when `prefers-reduced-motion: reduce` OR the user's Reduced Motion toggle is active.
- **Mobile-first**: Bottom navigation bar (5 compact icon+label tabs) on small screens; slim persistent left rail (`224px`) on desktop (`lg+`).
- **One primary action per card** — keeps executive choice load low.
- **Accessible by default**: Semantic landmarks (`<header>`, `<nav>`, `<main>`), skip-to-content link, `aria-live="polite"` toast/status notices (timer digits keep `aria-live="off"` to avoid screen-reader spam every second), `role="status"` check-in prompts, modal focus trapping + `Escape` close + trigger focus restoration (`useDialogFocus`), keyboard shortcut (`Q` for Quick Capture), visible focus rings, `44px+` touch targets on mobile.
