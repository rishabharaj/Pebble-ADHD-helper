# 08 — Skeptical ADHD User UX Audit & Friction-Reduction Redesign

> **Perspective:** Reviewing Pebble v1.0 directly from the real source code as a skeptical ADHD user who struggles with task initiation, forgetfulness, distraction, and routine consistency.

---

## 1. Honest Answers to the 7 Skeptical Questions

1. **Does Pebble itself require too much organization?**
   Previously, yes in spots: users faced an assembly line (`Capture` → `Tasks` → `Focus`), 9 buttons on every collapsed task card, 3 pre-expanded routines simultaneously, and a mandatory step-size dial before clicking *Break down*.
2. **Does it create additional responsibilities?**
   Yes: the navigation flashed an inbox counter (`15`, `9+`), pausing mid-interruption triggered a 3-field form, and finishing a focus block popped up a 2-input calibration timesheet.
3. **Would someone who struggles with consistency realistically keep using it?**
   Only if returning after missed weeks feels effortless. Previously, stale `Today` picks and stale `Saved spots` stayed pinned right beneath the "Welcome back" banner.
4. **Are there too many steps between opening the app and receiving help?**
   Yes: *"Just start (2 min)"* opened a confirmation modal (2 clicks + reading), and going from a single overwhelming thought in Quick Capture to starting a 2-min timer took **8+ steps across 4 screens**.
5. **What happens when the user ignores the app for two weeks?**
   Warm copy alone doesn't clear old clutter. Users need a **1-tap Fresh Slate** (non-destructive!) and **1-tap Tuck older away** for stale thoughts (>14 days) and stale saved spots (>3 days).
6. **Does it help when the user has literally zero motivation to start?**
   Previously, users still had to choose among 3 cards, an energy toggle, or a tour/demo button. Now a single **"I'm stuck — pick 1"** (and first-open **"Start 2 calm minutes"**) picks the lightest available step and starts immediately.
7. **Are we solving genuine problems or adding productivity features?**
   Genuine core value: zero-tax brain dump, micro-step breakdown, disappearing visual arc, non-punitive routines, local-first privacy. Productivity creep that snuck in (and is now removed or tucked behind disclosure): inbox counters, 9-button task rows, calibration bar charts inside Focus Mode, lifetime stat boxes on top of daily routines, and mandatory wrap-up/pause forms.

---

## 2. 12 Concrete Usability Failures Identified & Redesigned

| # | Failure Found in v1.0 Code | Root Cause | Redesign Implemented |
|---|----------------------------|------------|----------------------|
| **1** | **Double-click initiation tax** (`TodayView`, `TasksView`, `GettingStartedModal`) | Button labeled *"Just start (2 min)"* opened a modal requiring a second click & paragraph reading. | Removed `GettingStartedModal.tsx`. **`Start 2 min`** now launches the 2-minute Focus timer in **1 tap**. |
| **2** | **Focus Mode wasn't actually quiet** (`FocusView`) | Task selector, 6 presets, custom input, calibration charts, and recent sessions remained visible while running. | Auto-enables **Quiet running mode** (`isQuiet`) when running — leaving only current step + arc + Pause / Save spot / scratchpad (optional *Adjust* toggle). |
| **3** | **3-field exit interview on interruption** (`FocusView`) | Clicking *"Pause & save spot"* blocked exit behind a 3-field form (`Where I paused`, `Next micro-step`, `Context note`). | **1-tap instant Pause & Save** creates the breadcrumb immediately with an auto-suggested next step and navigates to Today. Optional **Add note** lives post-hoc on the Resume Card. |
| **4** | **Calibration homework on session wrap-up** (`FocusView`) | Finishing a session showed two numeric inputs + checkbox + Save/Discard; starter blocks still displayed the form. | Replaced with **3 one-tap feelings** (`Finished sooner` / `About right` / `Took longer`) + *Skip* (exact inputs tucked under *Adjust minutes*). 2-min starter blocks show zero calibration homework. |
| **5** | **8-click Capture → Focus assembly line** (`QuickCaptureModal`, `CaptureView`) | Single thoughts saved to an inbox graveyard requiring 3 tab hops to start. | Added **1-tap `Start 2m now`** inside `QuickCaptureModal` (when 1 thought entered) and **`Start 2m`** on every inbox thought in `CaptureView` (auto-breaks into tiny steps & launches Focus). |
| **6** | **Inbox-guilt counter badge** (`AppShell`) | Desktop sidebar & mobile bottom nav rendered numeric counts (`15`, `9+`) on `Capture`. | Removed numeric badge entirely from nav; `TodayView` shows a calm count-free pointer (*"A few thoughts are parked safely"*). |
| **7** | **2-week return rot** (`TodayView`, `PebbleContext`, `CaptureView`) | Returning after 14 days kept stale `Today` picks, stale saved spots, and old inbox items staring at the user; `daysSinceLastActive` cleared on first background capture. | Added **1-tap `Fresh slate today`** inside the welcome-back banner (tucks old picks & spots aside without deleting), **`Tuck old spots away`** for breadcrumbs ≥3 days old, **`Tuck older away`** for inbox thoughts ≥14 days old, and explicit `dismissWelcomeBack`. |
| **8** | **Zero-motivation paralysis** (`TodayView`) | Still forced picking between 3 cards or demo tour buttons on empty state. | Added **`I'm stuck — pick 1`** (auto-picks lightest task for Low energy, or starts a 2-min calm reset if empty) and changed first-open primary CTA to **`Start 2 calm minutes`**. |
| **9** | **Button soup on collapsed task cards** (`TasksView`) | Collapsed active tasks rendered 9 competing actions (plus a global Step-size dial defaulting to `2`). | Defaulted granularity to **`3` (Tiny steps)** and trimmed collapsed cards to **3 calm actions max**: `Start 2 min`, `Break down` (only if 0 steps), and `Done` (+ expand chevron). Moved organizer/step-size/simplify/delete inside expanded view. |
| **10** | **Routine wall & scorecard creep** (`RoutinesView`) | All 3 anchor routines rendered expanded above a 14d/30d dot grid and 4 lifetime stat cards. | Only the **current time-of-day anchor** expands by default (others fold into 1-line cards). Added top-level **1-tap `Low-energy day`** toggle (all routines → Essentials). Collapsed **`Quiet progress history`** by default. |
| **11** | **Calibration charts competing with active timer** (`FocusView`) | Always-expanded bar charts and recent-session list sat directly beneath the focus canvas. | Tucked **`Time reality history`** behind a closed-by-default expandable panel. |
| **12** | **Duplicate cognitive tax on welcome state** (`TodayView`) | Brand-new users hit a 3-button onboarding decision (*Capture / Sample scenarios / Start blank*). | Prioritized immediate help (*`Start 2 calm minutes`* + *`Unload a thought`*), demoting sample scenarios to a quiet text link. |

---

## 3. Core Tradeoffs & Principles Preserved

- **Nothing is deleted automatically:** `Fresh slate today`, `Tuck old spots away`, and `Tuck older away` are strictly reversible park/archive operations.
- **Zero features lost for power users:** Exact calibration minutes, granularity tuning (`Gentle / Smaller / Tiny`), instruction simplification, inline routine step CRUD, and rolling presence dots remain one click away behind progressive disclosure.
- **Smaller codebase & lower click depth:** Removed `GettingStartedModal.tsx` and dropped critical path clicks:
  - *Existing task → 2-min timer:* **2 clicks + modal read → 1 click**
  - *Overwhelming thought → 2-min broken-down timer:* **8+ clicks across 4 views → 1 click from Quick Capture**
  - *Interruption → saved breadcrumb:* **4 actions + 3 form fields → 1 click**
  - *2-week return → clean slate:* **manual card-by-card cleanup → 1 click**
  - *Low-energy routines:* **3 separate toggles → 1 click**

---

## 4. Verification Status

All updated user flows, 1-tap shortcuts, quiet running mode, instant pause/post-hoc note editing, `Fresh slate today`, `Tuck older away`, `Low-energy day`, collapsed history disclosures, and removal of nav guilt badges are covered in `src/test/focusTimer.test.tsx` and `src/test/scenarios.test.tsx`.
