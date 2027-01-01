# 06 — Testing & Validation Report

## 1. 5-Tier Verification Summary (Final Run)

| Tier | Command | Result |
|------|---------|--------|
| **1. Server Syntax** | `node --check server/index.mjs` | **PASS** (exit 0) |
| **2. Type Check** | `npm run typecheck` (`tsc --noEmit`) | **PASS** (exit 0, strict mode) |
| **3. Lint Check** | `npm run lint` (`eslint .`) | **PASS** (exit 0, 0 errors, 0 warnings) |
| **4. Automated Tests** | `npm test` (`vitest run`) | **PASS** — 5 files, **75/75 tests passed**, **0 `act(...)` warnings** (Node v26 emits `ExperimentalWarning: localStorage is not available` in jsdom workers) |
| **5. Production Build** | `npm run build` (`tsc --noEmit && vite build`) | **PASS** — `dist/` built cleanly (`4.92s`): HTML `1.45 kB` (gzip `0.75 kB`), CSS `24.63 kB` (gzip `5.80 kB`), JS `480.17 kB` (gzip `137.84 kB`) |

## 2. Live Runtime Checks

### Optional AI Proxy (`server/index.mjs`)
- Started locally on `http://localhost:8787`:
  - `GET /api/health` → `200 OK`: `{"status":"ok","aiConfigured":false,"model":null,"persistence":"none"}`
  - `POST /api/ai/assist` (without `AI_API_KEY`) → `503 Service Unavailable` cleanly (frontend falls back to Local Smart Engine with visible notice).

### Real Headless Chrome (CDP) Visual & Responsive Audit (Post-Fix Pass)
Served production `dist/` via `vite preview --host 127.0.0.1 --port 4174 --strictPort` and verified via real Chrome DevTools Protocol (no `--virtual-time-budget` shortcut) across 11 view/theme/viewport states:
- **IndexedDB hydration**: `hydrated: true`, `sampleLoaded: true`, `softCapNoteVisible: true` (added a 4th Today-light task to show `Right now (4/3)` + gentle soft-cap note).
- **Theme & token checks**:
  - Light `--warm` token verified live as `#8c4f17`.
  - Dark theme checkbox `accent-color` verified live as `rgb(116, 176, 155)` (`--accent: #74b09b`) after replacing hardcoded `accent-[#356756]`.
- **Cross-tab running Focus timer indicators**:
  - Desktop sidebar (`1280×800`): `"Focus timer running, 9:59 remaining — return to Focus"` (`9:59` / `9:58` badge).
  - Mobile header (`375×812`): `"Focus timer running, 9:57 remaining — return to Focus"` (`9:57` pill) + dot on bottom Focus nav icon.
- **Horizontal overflow check**: `false` across all prior 11 checks — desktop `1280×800` (light/dark Today, Focus, Routines editor, Settings) and mobile `375×812` — plus follow-up post-fix CDP pass verifying:
  - `TasksView` inline step editor at `375×812` fixed from `143px` squeezed single-row input → `259px` stacked full-width row (`btnsOverflow: false`, `overflow: false`, `liHeight: 69px`).
  - Narrow `320×568` mobile header with wider `"Paused"` timer pill stays single-row with clean gaps (`brandRight: 95px`, `pillLeft: 111px`, `pillRight: 178px`, `capLeft: 184px`, `setRight: 308px`, `headerHeight: 59px`, `headerOverflow: false`).
  - Dark-mode `checkbox` `accent-color` = `rgb(116, 176, 155)`, `overflow320: false`, `healthReqs: []` (zero `/api/health` requests in `local` mode), `errors: []`.
- **Console / log error check**: Final pass reported `"errors": []` (0 exceptions, 0 console errors, 0 HTTP errors).
- **Bugs caught & fixed during visual checks (v1.0 pass)**:
  1. Initial dark-mode paint briefly transitioned from light `:root` to dark → fixed via synchronous inline `prefers-color-scheme: dark` bootstrap script in `index.html`.
  2. Mobile bottom nav `9+` badge overlapped the top-right corner of the `Capture` icon → fixed by anchoring the badge to the icon wrapper (later removed entirely in the `docs/08` friction-reduction redesign).
  3. Mobile (`375×812`) `RoutinesView` and `TasksView` inline step editors truncated step text (in `TasksView`, down to `143px`!) → initially stacked full-width rows (`flex-col sm:flex-row`), and upgraded in the final polish round to wrapping `AutoResizeTextarea` (`<textarea rows={1}>`).
  4. Initial CDP pass caught `404` on `/favicon.ico` and `500` on `/api/health` when opening Settings in `local` mode without the proxy running → fixed via inline SVG favicon in `index.html` and gating auto `checkProxyHealth()` in `SettingsView.tsx` to `settings.aiMode === 'proxy'`.

### Final Polish Headless Chrome CDP Check (Dark Mode `1440×900` & `390×844` + Review Pass)
Served fresh production `dist/` via `vite preview` with real headless Chrome CDP and visually inspected screenshots across desktop and mobile dark mode (temp profile/script/screenshots removed after inspection):
- **Console / runtime / HTTP / ResizeObserver errors**: `errors: []`.
- **Theme tokens verified live**: dark (`--bg: #151817`, `--text: #eceeeb`, `--text-muted: #a6b2ab`, `--accent: #74b09b`, `--accent-soft: #21322c`, `--border-strong: #45514b`) and light (`--bg: #f6f4ef`, `--text: #1f2421`, `--warm: #8c4f17`, `--accent: #356756`).
- **Desktop `1440×900` & Mobile `390×844` dark mode overflow**: `false` on Today, Tasks, Focus, Routines, and Settings (desktop `scrollWidth: 1425–1440`; mobile `scrollWidth: 390`).
- **Wrapping `AutoResizeTextarea` (`TasksView` & `RoutinesView`)**:
  - Live `data-reading-font="true"` + `data-density="compact"` + `data-high-contrast="true"` toggle on `390×844` caught and fixed clipping (`clientH: 58 → 77`, `scrollH: 77`) for both a 118-char step and a 98-char unbroken URL.
  - `RoutinesView` Edit mode on `390×844`: 111-char step (`clientW: 300`, `clientH: 58`, `scrollH: 58`) and 91-char unbroken URL (`clientW: 300`, `clientH: 58`, `scrollH: 58`) wrapped with zero clipping.
  - Mid-string multi-line paste (`AAA\n\nBBB`) preserved caret position (`selectionStart === selectionEnd === 13`, `hasNewline: false`).
  - Keyboard `Tab` focus on `AutoResizeTextarea` matched `:focus-visible` with `outline: 2px solid rgb(138, 194, 174)`.
- **Scrolled Settings BYO AI dark mode (`1440×900` & `390×844`)**: Visually inspected Base URL (with live `Must use HTTPS` validation warning), Model name, and API key inputs — crisp dark contrast, zero overflow. (Earlier light-mode CDP check also verified `spaciousGap: 24px`, `compactGap: 16px`, mid-run timer switch `24:59 → 01:59`, `mobileFocusSvgPathCount: 0` at `02:00`, and mobile Undo toast restore.)

## 3. Automated Test Coverage Breakdown (`75/75`)

1. **`src/test/db.test.ts` (4 tests)**:
   - Real IndexedDB (`fake-indexeddb`) task persistence and reload.
   - JSON export strips `aiApiKey` for safe sharing; import restores full validated state.
   - Importing a sanitized backup with blank `aiApiKey` preserves an existing local API key.
   - Malformed backup JSON rejected cleanly by Zod schema validation.
2. **`src/test/coreEngines.test.ts` (26 tests)**:
   - `splitBrainDump` / `splitBrainDumpDetailed` (15 chaotic lines, chained checkboxes `- [ ]`, empty input, semicolons, truncation reporting above 60 lines).
   - `organizeThoughtsLocal` (quick wins, actions, ideas, waiting, medical-query diversion).
   - `breakDownTaskLocal` (granularity 1 < 2 < 3, domain recipes, non-collision regression tests for `"Buy bread"`, `"Fix dinner"`, `"Fix the leaky kitchen faucet"`, `"Write email to landlord"`, `"Update latest resume"`, `"Buy a barcode scanner"`, medical deferral across breakdown/simplify/routine drafting).
   - `simplifyInstructionsLocal` (strips filler, outputs concise steps, medical deferral).
   - `computeCalibration` (uncalibrated `n<2`, ignores unconfirmed sessions, median ratio by category, overall fallback, outlier clamping `0.6–3.0×`, explicit 1-minute confirmed sessions calibrate cleanly without `NaN`).
   - `safety.ts` (blocks diagnosis, possessive/dosage/determiner/decimal-mg medication claims, dose-adjustment verbs `skip`/`double`/`lower`/`raise`/`halve`/`pause`/`quit`/`taper`/`change`/`switch to`, plus `atomoxetine`, `guanfacine`, `wellbutrin`, `bupropion`, `clonidine`, `melatonin`, `ssris?`, and targeted supplement modifiers/phrasings while avoiding false positives on everyday tasks like `"Skip the meeting"`, `"Switch to the draft tab"`, `"Lower the volume"`, `"Change your password"`, `"Take daily notes"`, `"Read the course supplement"`, `"Submit tax supplement"`, `"Use supplemental notes"`, `"Order dog supplements"`; softens shame words).
   - `dates.ts`, `suggestDailyPlanLocal`, `draftRoutineLocal`, `inferCategory` (boundary-safe, zero substring collisions), `estimateTaskMinutesLocal`.
   - `isAllowedAIBaseUrl` strict `URL` hostname validation (`https:`, `http://localhost`, `127.0.0.1`, `[::1]`, rejecting deceptive lookalikes).
   - `aiClient.ts` (offline zero-fetch default, 503 graceful fallback, mocked BYO safety sanitization, empty batch, medical-thought isolation & partial remote response backfill, single HTTP 400 retry without `response_format` + non-retry on unrelated 400, prose-wrapped JSON extraction + non-JSON fallback).
3. **`src/test/proxy.test.mjs` (9 tests)**:
   - Spawns `server/index.mjs` on loopback against a mocked upstream HTTP server.
   - Verifies `GET /api/health`, `400` on invalid/empty JSON & unsupported action, `413` on >64 KB payload (clean JSON response, no socket drop), `422` blocking medical queries (including `atomoxetine`, `guanfacine`, `Wellbutrin`, `melatonin`, `SSRI`, `supplements for focus`, `daily supplements`) pre-upstream and filtering medical upstream outputs (including `"Skip your meds and double your Adderall"`), `502` on upstream 429/HTML/non-JSON content and unreachable upstream port, single retry without `response_format` on HTTP 400 rejecting it (with fenced and prose-wrapped JSON parsing) + no retry on unrelated HTTP 400 + stops after 2 calls when retry also returns 400, strict `URL`-based `AI_BASE_URL` validation, and `200` on valid response.
4. **`src/test/focusTimer.test.tsx` (11 tests)**:
   - Fake-timer verification that a **2-minute starter** block finishing on a 30-minute task skips calibration homework (no calibration poisoning).
   - Fake-timer verification that a **10-minute focus** block triggers the quiet pacing check-in at 5m, completes at 10m, logs a confirmed session (`10m vs 10m`), and updates calibration counts.
   - 1-tap wrap-up calibration (`Took longer`) and collapsed-by-default history panel.
   - `Escape` close + trigger focus restoration on `QuickCaptureModal`.
   - Cross-tab active Focus timer persistence via `FocusTimerContext` (`Focus` → `Today`, live indicator updates `8:00` → `5:00` → finished state linking straight back to Focus).
   - Custom 1-minute timer finish card accepts `min={1}` cleanly.
   - Active timer resets cleanly on `deleteAllUserData()` and `loadSampleScenarios()`.
   - Deleting the currently bound task mid-session releases dangling `selectedTaskId` / `activeCrumbId` without crashing; restarting directly after completion clears `parkedInSession` and `sessionStartedAt`.
   - Mid-run task switch resets tick anchor/epoch cleanly, manual switch clears crumb, freeform session skips calibration, and `Keep going (5m)` starts cleanly.
   - Opening `SettingsView` in default `local` mode makes zero `/api/health` requests.
5. **`src/test/scenarios.test.tsx` (25 tests)**:
   - Scenarios A–E sample data, zero shame copy, Scenario C Resume Card, `Fresh slate today`, `I’m stuck — pick 1` empty starter, Scenario A Tiny breakdown + 1-tap `Start 2 min`, Quick Capture 1-tap `Start 2m now`, Scenario B 15-thought dump + preview-only organizer, Scenario C distraction parking + 1-tap pause/post-hoc note, Scenario D current-anchor expansion + `Low-energy day` toggle + collapsed progress history, Settings theme/disclaimer/wipe, Today soft-cap overflow visibility (zero silent hiding), Routines inline step editing (add/toggle Core/Optional/delete + routine title/anchor cue inline editing + unmount metadata flush + delete/Undo edit cleanup), **Routines & Tasks auto-sizing wrapping `<textarea rows={1}>` step editors** (newline sanitization, mid-string paste caret preservation, Enter-to-commit without inserting `\n`, zero per-keystroke IndexedDB writes, async commit snap-back protection, flush on Enter/blur/checkbox/unmount, empty-commit revert, delete/Undo edit cleanup), >5 MB oversized backup import rejection, Capture stale-thought archiving + `Start 2m` linking + empty preview auto-close, Undo toasts (task delete/done, thought delete, routine delete) with wipe clearing, duplicate-anchor prevention, and `stepsCompleted` decrement, Tasks search reset on add & isolated `Simplify text` & collapse edit cleanup, Today `Switch anchor` + >2 saved spots reveal, compact spacing density + `pebble-theme-hint` cleanup on wipe, Routines Collapse-while-editing/auto-expand drafted/empty toggle hide, and **Settings debounced BYO AI writes** (`aiBaseUrl`, `aiModel`, `aiApiKey` — live validation warning, batched flush on blur/debounce/unmount, discard pending draft on wipe, preserve unsaved draft on failed JSON import).

See [`docs/09-improvements-changelog.md`](09-improvements-changelog.md) for the full changelog of the review and final polish rounds.

## 4. Bugs Caught & Fixed (Initial Build + Independent Review + Follow-up Pass)

1. **React 19 batching persistence hazard (`PebbleContext.tsx`)**: Refactored mutations to compute next state from synced refs before calling `putRecord`, plus atomic `applyDailyPlanSelection` & `applyThoughtCategories`.
2. **TypeScript strict errors (`db.ts`, `TasksView.tsx`, `vite-env.d.ts`)**: Narrowed `EntityStore` type via `idb` `StoreNames`, fixed `updateStepText`, and added Vite client CSS types.
3. **Safety regex & proxy parity gaps (`safety.ts`, `server/index.mjs`, `localAssistant.ts`, `aiClient.ts`)**:
   - Expanded `MEDICAL_CLAIM_PATTERNS` & `isMedicalQuery` to block possessive/determiner/dosage phrasings plus `atomoxetine`, `guanfacine`, `wellbutrin`, `bupropion`, `clonidine`, `melatonin`, `ssris?`, and targeted supplement phrasing without flagging everyday `"course supplement"` / `"tax supplement"` errands; kept `safety.ts` and `server/index.mjs` in sync.
   - Added `isMedicalQuery` checks to `simplifyInstructionsLocal`, `draftRoutineLocal`, `assistOrganizeThoughts` (keeping medical thoughts strictly local), and `server/index.mjs` (blocking before upstream).
   - Backfilled omitted thoughts in partial remote `assistOrganizeThoughts` responses so items never vanish from preview.
4. **Proxy hardening & `response_format` compatibility (`server/index.mjs`, `src/lib/aiClient.ts`)**: Bound to `HOST || '127.0.0.1'` by default, validated `AI_BASE_URL` scheme, returned `400` on invalid/empty JSON, `413` cleanly on >64 KB payloads, `502` on malformed upstream HTML/non-JSON, and added a single retry without `response_format` when an OpenAI-compatible upstream returns HTTP `400` rejecting `response_format` / `json_object`.
5. **Local breakdown/category substring collisions & chained checkboxes (`localAssistant.ts`)**: Added word boundaries and ordered intent recipes; stripped chained Markdown checkbox prefixes (`- [ ]`, `1. [x]`); exposed `splitBrainDumpDetailed` truncation warning over 60 items.
6. **Focus timer persistence across tab switches, calibration & 1-min timers (`FocusTimerContext.tsx`, `App.tsx`, `AppShell.tsx`, `FocusView.tsx`, `calibration.ts`)**: Lifted timer state into dedicated `FocusTimerProvider` above route switching so running/paused/completed sessions survive tab navigation without re-rendering unrelated views; added unobtrusive desktop sidebar & mobile header indicators linking back to Focus; defaulted `confirmCal = false` for `starter` blocks; fixed finish-card `estMinInput` `min={1}` (matching custom 1-minute timers) and `calibration.ts` `estimatedMinutes >= 1`.
7. **Today soft-cap silent hiding & stale suggestion IDs (`TodayView.tsx`)**: Stopped slicing `todaySlot === 'light'` tasks silently; added a calm soft-cap note when exceeding `maxTodayPicks` and filtered `suggestedPlanIds` against live active tasks.
8. **WCAG AA contrast & dark-theme input accent (`src/index.css`, `FocusView.tsx`, `RoutinesView.tsx`, `SettingsView.tsx`, `TasksView.tsx`)**: Darkened light-mode `--warm` to `#8c4f17` (5.56:1 / 5.89:1 / 6.47:1 pass) and replaced all 7 hardcoded `accent-[#356756]` classes with `accent-[var(--accent)]`.
9. **Debounced routine step editing, mobile layout, modal focus & backup edge cases (`RoutinesView.tsx`, `TasksView.tsx`, `SettingsView.tsx`, `useDialogFocus.ts`)**: Added `useDialogFocus` (`Escape` close, Tab trap, focus restore); debounced both `TasksView` and `RoutinesView` inline step-text edits (flush on blur/Enter/structural edit/Done/unmount); fixed `375px` mobile Routines inline step row stacking; preserved existing `aiApiKey` on blank-key backup re-import; recomputed `daysSinceLastActive` after import; added 5 MB import file limit.
10. **First-paint flash, favicon, offline `/api/health` privacy & stale docs (`index.html`, `SettingsView.tsx`, `docs/01`, `docs/04`, `.planning/*`)**: Added synchronous dark-mode bootstrap script + inline SVG favicon; gated `checkProxyHealth()` on mount to `aiMode === 'proxy'`; fixed wrong `PMID: 11761285` → `PMID: 11761287` for Barkley et al. (2001) and verified remaining peer-reviewed DOIs/PMIDs via NCBI E-utilities & Crossref API; updated stale "Express proxy" / `/api/ai/*` docs references.

## 5. Scenario-by-Scenario Real-World Evaluation (A–E)

| Scenario | Does Pebble Actually Help? | Evidence / Observation |
|----------|----------------------------|------------------------|
| **A: Assignment due in 3 days, can't start** | **Yes** | Breakdown (Tiny) turns the vague essay into a 1-min concrete opener (`"Open the document app..."`), Getting Started Mode lowers commitment to 2 minutes, and starter completion does not skew full-task calibration. |
| **B: 15 racing thoughts, overwhelmed** | **Yes** | Multi-line paste auto-splits (including chained `- [ ]` checkboxes) into 15 separate thoughts; preview organizer groups calmly and preserves any items omitted by remote AI. |
| **C: Interrupted mid-work, wants to resume** | **Yes** | Focus distraction scratchpad catches stray ideas; *Pause & save spot* captures stopped context, exact next micro-step, and open tab/file note, surfacing a 1-tap Resume Card on Today. |
| **D: Missed routine 4 days, wants to restart** | **Yes** | Zero red overdue badges, zero streak resets; warm *"Welcome back. Nothing is lost or overdue."* banner + Essentials toggle + inline routine step editing + *Restart gently from step 1* button. |
| **E: Consistently underestimates durations** | **Yes** | Visual disappearing-arc timer + fake-timer verified check-in/completion logging + confirmed `estimated vs. actual` calibration (sample data shows `~1h 40m realistic (guess 1h)`). |

## 6. Unverified Aspects
- Live remote AI call against a real external OpenAI/Anthropic/Ollama endpoint (tested against a real local mocked HTTP upstream server in `proxy.test.mjs`, not a paid third-party key).
- Real screen-reader walkthrough (NVDA, VoiceOver, TalkBack).
- Safari iOS / Firefox Android physical device touch ergonomics and Web Speech API behavior.
- Real wall-clock background-tab throttling over 45+ minutes (tested deterministically with Vitest fake timers).
