# 09 — Improvements, Bug Fixes & Final Polish Changelog

> Summarizes every change layered on top of Pebble v1.0 across the ADHD-friendly UX redesign (`docs/08-adhd-ux-audit-and-redesign.md`), the adversarial review & bug-fix pass, and the final polish round.

---

## 1. UX & Friction-Reduction Redesign (`docs/08-adhd-ux-audit-and-redesign.md`)

- **1-tap task initiation:** Removed `GettingStartedModal.tsx`. Clicking **`Start 2 min`** launches the 2-minute Focus timer immediately without a confirmation dialog.
- **Quiet running Focus Mode (`src/views/FocusView.tsx`):** Automatically collapses setup chrome while a timer is running, keeping only the current step, visual disappearing arc, pause/save spot, and inline distraction scratchpad (with optional *Adjust* disclosure).
- **1-tap interruption recovery:** **`Pause & save spot`** creates a resume breadcrumb immediately with an auto-suggested next step and returns to Today; optional context notes can be added post-hoc on the Resume Card.
- **Low-friction wrap-up calibration:** Replaced the mandatory wrap-up timesheet with 3 one-tap feelings (`Finished sooner` / `About right` / `Took longer`) plus *Skip* (exact minutes tucked under *Adjust minutes*). Starter blocks (`2m`) and freeform sessions skip calibration homework.
- **Direct Capture → Focus path (`src/components/QuickCaptureModal.tsx`, `src/views/CaptureView.tsx`):** Added **`Start 2m now`** for single-thought quick captures and **`Start 2m`** on inbox thoughts. Removed numeric inbox badge counts from desktop and mobile navigation (`src/components/AppShell.tsx`).
- **Low-energy & return-after-absence helpers (`src/views/TodayView.tsx`, `src/views/RoutinesView.tsx`):** Added **`I’m stuck — pick 1`**, **`Fresh slate today`** (reversible park of stale picks/spots), **`Tuck older away`** for stale inbox items, **`Switch anchor`** when energy is low and anchor is heavy, **`Low-energy day`** toggle across all routines, current-anchor-only default expansion in Routines, and collapsed-by-default history panels (*Time reality history* and *Quiet progress history*).
- **Calm task cards (`src/views/TasksView.tsx`):** Defaulted breakdown granularity to `3` (*Tiny steps*), trimmed collapsed active task cards to 3 calm actions, added inline task details editing, and showed the search filter only when 6+ tasks exist in the active tab.
- **Appearance & accessibility (`src/views/SettingsView.tsx`, `src/index.css`):** Wired **Compact spacing** density toggle, inline `<code>` styling for proxy commands, synchronous `pebble-theme-hint` dark-mode bootstrap in `index.html`, and Undo toasts with action restoration (`src/context/PebbleContext.tsx`).

---

## 2. Adversarial Review & Bug Fixes

1. **Compact spacing Tailwind v4 override (`src/index.css`):** Changed compact `.space-y-6` spacing to set `margin-block-end` on `:not(:last-child)` so gap shrinks `24px → 16px` instead of expanding to `40px`.
2. **Mid-run focus timer switch & launch flash (`src/context/FocusTimerContext.tsx`, `src/views/FocusView.tsx`):** Reset `tickAnchorRef` + `sessionEpoch` on `focusLaunch` and switched to `useLayoutEffect` so launching another task mid-run cleanly switches countdown duration without a single-frame flash or overwriting the new duration; cleared `activeCrumbId` on manual task switch; added atomic `startDuration` for `Keep going (5m)`; reset Quiet/Exact view state on new launch.
3. **Freeform calibration bug (`src/views/FocusView.tsx`):** Restricted `completeQuickOutcome` calibration eligibility to `Boolean(task) && mode !== 'starter'` so freeform sessions do not pollute task calibration.
4. **Undo toast safety & data integrity (`src/context/PebbleContext.tsx`):** Cleared stale Undo toasts on wipe/load/import; prevented duplicate active Today anchors on Undo (demoting restored conflict to `light`) and in `TodayView`; decremented `stepsCompleted` when undoing `markTaskDone`.
5. **Capture & QuickCapture fixes (`src/views/CaptureView.tsx`, `src/components/QuickCaptureModal.tsx`):** Closed empty preview card after promoting the last suggestion; kept `Make task` time estimation consistent; cleared stale preview state on archive; reset category filter when appropriate; stripped leading bullets in `QuickCaptureModal` `Start 2m now`.
6. **Tasks & Routines state cleanup (`src/views/TasksView.tsx`, `src/views/RoutinesView.tsx`):** Reset search filter on adding a task; isolated `Simplify text` draft per task; cleared orphaned edit/simplify state on collapse/park/done; fixed `RoutinesView` Collapse-while-editing no-op; auto-expanded newly drafted routines; hid `Low-energy day` toggle when 0 routines exist; added `block` spacing on inline metadata labels.
7. **Strict URL validation for AI endpoints (`src/lib/utils.ts`, `src/lib/aiClient.ts`, `src/views/SettingsView.tsx`, `server/index.mjs`):** Replaced substring `startsWith` checks with strict `URL`-parsed `isAllowedAIBaseUrl` / `isAllowedBaseUrl` validation allowing only `https:` (with non-empty hostname) or `http:` on `localhost`, `127.0.0.1`, or `[::1]`.
8. **Full-circle timer seam (`src/components/VisualTimerArc.tsx`):** Rendered a solid `<circle>` when `fraction >= 0.999` (or while displayed digits still equal the full duration) to eliminate the 12 o'clock SVG path seam.

---

## 3. Final Polish Round

1. **Auto-sizing wrapping inline step editors (`src/components/ui/Primitives.tsx`, `src/views/TasksView.tsx`, `src/views/RoutinesView.tsx`):** Added `AutoResizeTextarea` (`<textarea rows={1}>`, `resize-none`, `overflow-hidden`, `break-words`, width-guarded `ResizeObserver`, `MutationObserver` on `data-reading-font` / `data-density`, and `document.fonts.ready` re-measure) replacing single-line `<input type="text">` step editors so long step descriptions and unbroken URLs wrap cleanly without clipping on `390px` mobile and dynamically reflow across viewport and typography changes. Preserved Enter-to-commit without inserting newlines (plus newline sanitization that remaps caret `selectionStart`/`selectionEnd` on mid-string multi-line paste), 300ms debounce, flush on blur/action/unmount, synchronous clear guarded against async snap-back races, empty-commit revert, and top-aligned checkboxes (`items-start` + `mt-0.5`).
2. **Debounced BYO AI settings persistence (`src/views/SettingsView.tsx`):** Debounced `aiBaseUrl`, `aiModel`, and `aiApiKey` writes (`300ms`) with immediate validation feedback (`isAllowedAIBaseUrl`), batched flush on blur / `aiMode` switch / export / sample-load / unmount, no-op diff skipping when unchanged, draft discard on `Confirm wipe` and successful backup import (preserving unsaved drafts when a backup import fails).
3. **Edit-state cleanup on delete/Undo & Tailwind `@source` scoping (`src/views/TasksView.tsx`, `src/views/RoutinesView.tsx`, `src/index.css`):** Cleared stale inline task/routine edit & simplify state when deleting (preventing stale forms on `Undo`); flushed `RoutinesView` title/anchor metadata edits on unmount alongside step text edits; scoped Tailwind v4 in `src/index.css` via `source(none)` + `@source "../index.html"`, `@source "../src"`, `@source not "../src/test"` so markdown prose and tests cannot leak utilities into production CSS. Also restored the calm light/dark token palette and `2px solid var(--ring)` `:focus-visible` outline in `src/index.css` after detecting an unexpected regression during visual review.
4. **Test warning cleanup & coverage (`src/test/scenarios.test.tsx`):** Wrapped async debounce waits in `act(...)` to eliminate the lone `act(...)` stderr warning without weakening assertions; added tests for `TEXTAREA`/`rows="1"`, newline sanitization + mid-string paste caret preservation, async step-commit snap-back protection, delete+Undo edit-state cleanup, routine metadata flush on unmount, and BYO AI debouncing/flush/wipe/failed-import behavior (`72 → 75` passing tests).
5. **Dark-mode, reading-font & mobile wrapping Chrome CDP check:** Verified production `dist/` across Today, Tasks, Focus, Routines, and Settings at `1440×900` and `390×844` in dark mode (including scrolled BYO AI inputs with validation warning, `readingFont` + `compact` + `highContrast`, unbroken URLs, live resize reflow, keyboard Tab `:focus-visible` ring, and mid-string paste caret preservation) with zero console/runtime/HTTP/ResizeObserver errors and zero horizontal overflow.

---

## 4. Still Incomplete / Unverified

- **No live third-party AI provider test** against real paid OpenAI/Anthropic/Ollama credentials (tested only against local loopback HTTP mocks and offline fallback).
- **No physical mobile device / Safari / Firefox QA** (tested in Chromium/Chrome CDP + jsdom).
- **No manual screen-reader audit** (NVDA, VoiceOver, TalkBack).
- **No real wall-clock 45+ minute background-tab throttling test** (timer logic tested via Vitest fake timers).
- **No cloud sync, PWA install manifest/service worker, or native OS widgets** (intentionally deferred — see `docs/07-limitations-and-roadmap.md`).
