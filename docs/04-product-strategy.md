# 04 — Interventions, Product Strategy & Ethics

## Part A — Phase 3: Designing Practical Interventions (Multiple Ideas Evaluated)

For each high-priority challenge cluster, we explored multiple interventions—avoiding the default trap of adding more alarms, push alerts, or spreadsheets:

| Problem Cluster | Interventions Considered | Selected Design & Why | Evidence Basis | Potential Disadvantages | Success Metric (Local/User-Observable) |
|-----------------|-------------------------|----------------------|----------------|------------------------|---------------------------------------|
| **Initiation & Procrastination** | (a) Escalating reminders, (b) Virtual cash penalties, (c) **Getting Started Mode (2-min / step #1)**, (d) **Adjustable micro-step breakdown**. | **(c) + (d)** — Reminders & penalties amplify guilt/avoidance. Shrinking the commitment lowers emotional resistance immediately. | Volkow et al. (2009); Sirois & Pychyl (2013); Gollwitzer & Sheeran (2006) implementation intentions. | Overly granular AI steps can feel patronizing → solved via 1–3 granularity dial + full editing. | % of opened "Start Here" sessions where user completes ≥1 micro-step or 2 min. |
| **Time Blindness & Underestimation** | (a) Loud recurring clock alarms, (b) Rigid 15-min calendar blocks, (c) **Disappearing-arc SVG visual timer**, (d) **Personal Guess-vs-Actual Calibration**. | **(c) + (d)** — Makes remaining time spatial without demanding clock math, and replaces optimism bias with real personal history. | Barkley et al. (2001); Buehler et al. (1994); TAD research (`[PR]`/`[OT]`). | Early calibration has small sample size (`n<2`) → clearly label "rough estimate until ≥2 timed sessions." | Estimation error ratio converging closer to `1.0×` over 10+ logged sessions. |
| **Working Memory & Overload** | (a) Voice-only journal, (b) Mandatory-tag Kanban inbox, (c) **Single-field multi-line brain dump + inline Focus scratchpad**, (d) **Preview-first Thought Organizer**. | **(c) + (d)** — Zero metadata tax protects fragile impulses; parking thoughts mid-focus prevents tab/app switching. | Martinussen et al. (2005); Masicampo & Baumeister (2011). | Unsorted inbox can still grow → mitigated by 1-click preview sorting + gentle "Archive / Maybe Later" option. | Median capture time <5s; reduction in unsorted inbox count without forced triage. |
| **Task Switching & Interruptions** | (a) Browser tab blocker, (b) Automatic screen recording (privacy risk!), (c) **1-tap "Pause & Leave a Breadcrumb" card**. | **(c)** — Respects privacy completely while capturing exact resumption cues right when interruption happens. | Altmann & Trafton (2002) Memory for Goals; r/ADHD_Programmers practice. | Users may forget to click Pause in sudden interruptions → offer quick one-tap chips & auto-prompt when switching tasks mid-timer. | % of paused focus sessions successfully resumed via Today Resume Card. |
| **Routines, Consistency & Shame** | (a) Daily streak counter + freezes, (b) Virtual pet needing care, (c) **Anchor-based routines + Minimum Viable Day**, (d) **Rolling presence dots & cumulative milestones**. | **(c) + (d)** — Eliminates streak collapse and "what-the-hell effect"; adapts to circadian delays and low-energy days. | Lally et al. (2010); Bijlenga et al. (2019); HCI dark-pattern literature. | Users accustomed to gamification may initially miss points/XP → mitigate with warm milestone reflections celebrating *starting & returning*. | Return-after-gap completion rate (no abandonment cliff after ≥3 missed days). |
| **Decision Paralysis** | (a) Weighted Eisenhower scoring form, (b) Random spin wheel only, (c) **Low-Decision Today (1 Anchor + 2 Light) + Energy filter + "Pick one tiny win"**. | **(c)** — Scoring 20 tasks creates *more* executive fatigue. Hard visual breathing room keeps the active slate tiny. | Barkley (2010) executive load; r/ADHD preference for single sticky note clarity. | Power users might want >3 tasks → configurable soft cap slider (1–5) in Settings while keeping default calm at 3. | Users complete more Anchor picks when active slate ≤3 vs. uncapped lists. |
| **Focus Scaffolding** | (a) Live video stranger matching, (b) Simulated fake-human chatbot, (c) **Quiet Solo Focus Mode + optional check-in interval + optional soft chime**. | **(c)** — Live video adds anxiety/cost/moderation risk; fake humans feel deceptive. Transparent solo pacing stays honest & calm. | CHADD/OT environmental scaffolding; honest limits of body doubling evidence. | Less social accountability than a live peer → documented clearly as future opt-in v2 exploration. | Focus session completion rate without mid-session app-switching. |

---

## Part B — Phase 4: Product Definition

### 1. Product Vision
**Pebble** — *One small step at a time.*

A calm, local-first, non-medical everyday life assistant that helps adults and students navigate executive friction—starting, focusing, resuming, estimating time, and restarting routines—without demanding discipline, streaks, or complex maintenance.

> **Guiding Principle:** *Reduce friction, not increase responsibility.*

### 2. Target Audience
- Adults and university/college students who experience everyday executive friction: task freeze, time underestimation, racing thoughts, frequent interruptions, or abandoned productivity apps.
- Software developers, creatives, students, and knowledge workers juggling multi-day tasks alongside everyday life maintenance (dishes, emails, wind-down).
- Neurodivergent and neurotypical users alike who are fatigued by corporate KPI dashboards, guilt-based streaks, and expensive subscriptions. *(Does **not** require or verify a clinical diagnosis.)*

### 3. Core User Personas (Synthesized from Research Themes)
1. **Maya (21, University Student)** — Assignment due in 3 days; stares at the prompt feeling paralyzed, alternates between panic and scrolling. Needs: Breakdown into tiny physical actions + 2-minute Getting Started launch + realistic calibrated time check.
2. **Devon (29, Software Developer)** — Frequently pulled into Slack pings and meetings mid-debug; loses working memory instantly and abandons heavy Notion/Jira boards after 3 days. Needs: Keyboard-fast Quick Capture, Focus scratchpad, and 1-tap Breadcrumb Resumption Card.
3. **Sam (34, Freelancer / Caregiver)** — Evening chronotype ("night owl"); misses routines for 4 days when life gets hectic, then abandons apps out of shame over red overdue lists. Needs: Flexible anchor routines, Minimum Viable Day toggle, and zero-guilt restart.
4. **Priya (26, Graduate Researcher)** — Chronically guesses tasks take "20 minutes" when they take 45–60 minutes, overbooks days, and feels frustrated. Needs: Visual disappearing-arc timer + personal guess-vs-actual calibration insight.

### 4. Main User Journeys
- **Journey A (Overwhelming Assignment → First Action)**: Open Tasks (or Capture) → type `"Write history essay (due in 3 days)"` → press *Break Down (Tiny)* → edit/accept steps → click *"Start with just step #1 (2 min)"* → Focus launches disappearing arc timer showing only Step #1.
- **Journey B (15 Racing Thoughts → Calm Clarity)**: Hit `+` / `Q` or open Capture → paste 15 chaotic lines → auto-splits into 15 thoughts → click *Help sort these* → preview grouped buckets (Action / Quick Win / Idea / Waiting / Maybe) → accept/adjust → promote just 1–3 to Today; remainder safely parked.
- **Journey C (Interrupted Flow → Painless Resume)**: Inside Focus Mode, tap *"Pause & save spot"* → chip `"Interrupted"` + auto-filled next micro-step + short context note → return hours later → Today displays Resume Card at top → 1 tap re-opens exact task, step, and context.
- **Journey D (Missed 4 Days → Soft Restart)**: Return to app after 4-day gap → zero red overdue badges, zero reset streaks → warm welcome banner + Routines offer *"Just the essentials"* toggle and *"Restart from step 1"* button.
- **Journey E (Chronic Underestimation → Calibrated Reality)**: Guess `20 min` on 2–3 similar tasks → run Focus timer & confirm actual duration (`35 min`, `40 min`) → future tasks in same category quietly suggest `~35 min (based on your recent 1.8× ratio)`.

### 5. Feature Prioritization Matrix (MVP vs. Future)
- **Must-Have (MVP — Phase 5–6)**: Quick Capture (multi-line + optional voice), Preview-first Thought Organizer, Task Breakdown (1–3 dial + editable steps), Getting Started Mode (2 min / Step #1), Disappearing-Arc Visual Timer, Distraction Scratchpad, Breadcrumb Task Recovery, Low-Decision Today (1 Anchor + 2 Light + Energy filter), Personal Time Calibration Loop, Flexible Anchor Routines + Minimum Viable Day, Progress Without Pressure (presence dots + cumulative milestones), Local-First IndexedDB + Export/Import/Delete, Offline Smart Engine + Optional Transparent AI (BYO key or zero-dependency Node HTTP proxy), Light/Dark/Accessibility settings, Non-Medical disclaimers.
- **Should-Have / Fast Follow (v1.1)**: Keyboard command palette (`Ctrl+K`) expanded actions, custom routine templates library, printable daily single-card focus sheet.
- **Could-Have / Deferred (v2+)**: Optional PWA push-free home screen widget, encrypted opt-in cloud sync (zero-knowledge), opt-in calendar read-only busy-block import (never rigid auto-booking), optional low-pressure peer co-working room exploration, mobile native wrappers.
- **Won't-Have (Anti-Features)**: Diagnostic quizzes, medication trackers/dosing advice, streak-break penalties, red overdue counters, social leaderboards, fake AI therapists, ad trackers.

### 6. AI Integration Strategy (Phase 6)
Where AI genuinely helps — **and where deterministic local logic works immediately**:
1. Converting vague captured thoughts into clearer action verbs.
2. Splitting large tasks into smaller concrete steps (granularity 1–3).
3. Simplifying overwhelming multi-sentence instructions into a short plain checklist.
4. Suggesting 1 Anchor + 2 Light candidates based on energy/time budget.
5. Suggesting realistic baseline time ranges (blended transparently with personal calibration when available!).
6. Drafting a concise 1-line "next micro-step" resumption prompt when pausing.
7. Summarizing a messy batch of captured thoughts into calm categories.
8. Drafting a gentle flexible anchor routine template (e.g., "Low-energy Sunday reset").

**Transparency & Guardrails:**
- **Default = 100% Local Smart Engine** (`$0`, offline, zero bytes leave the device).
- **Optional OpenAI-compatible AI** via **two transparent paths**:
  1. Self-hosted zero-dependency Node HTTP proxy (`/api/ai/assist`) configured with `.env` (`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `HOST=127.0.0.1`) — keys never enter client bundle.
  2. Client-side BYO endpoint in Settings (opt-in, key stored only in browser IndexedDB `pebble-db` and stripped from JSON exports; user explicitly informed).
- **Safety Filter (Input + Output Guardrails)**: Rejects/sanitizes clinical/diagnostic/medical output terms (never diagnoses, never suggests medications/treatments/therapies, never claims to know the user's mental state). Always displays **Source Badge** (`Local Engine` vs. `AI Provider`) + **Preview-Before-Apply**.
- **Strict Fallback**: Any network/API/schema failure falls back cleanly to the Local Smart Engine with an honest notice.

### 7. Safety, Privacy & Ethics Checklist (Phase 7)
- Zero diagnosis, medication advice, treatment/cure claims, or healthcare substitution.
- Zero unnecessary PII, no mandatory email/signup, no analytics/cookies/trackers.
- Full user control: Inspect transparency notice, Export JSON, Import JSON (validated), Delete All Data instantly.
- Supportive language audit: banned words in UI alerts (`OVERDUE`, `FAILED`, `STREAK LOST`, `LAZY`, `FALLING BEHIND`, `MUST`, `BROKEN`).
- Productivity is never framed as personal worth.
