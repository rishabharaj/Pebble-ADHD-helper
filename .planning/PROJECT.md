# PROJECT: Pebble — ADHD-Friendly Everyday Life Assistant

## Vision
Build a calm, accessible, non-medical everyday life assistant designed around one core principle:

> **Reduce friction, not increase responsibility.**

Pebble adapts to fluctuating attention, energy, and executive function instead of demanding discipline, rigid streaks, or complex system maintenance.

## Scope (MVP)
- Local-first web application (mobile-first responsive, light/dark themes, reduced motion & accessibility controls).
- Six cohesive modules across 5 primary views + Settings:
  1. **Today (Low-Decision Now View)**: Active resume breadcrumb card, max 3 curated picks (1 Anchor + 2 Light), optional energy check-in, Getting Started Mode (2-min / first-step launch), zero-guilt defer.
  2. **Capture & Thought Organizer**: Frictionless brain dump (single line or multi-line paste), optional Web Speech dictation, transparent preview-first sorting into actionable categories (local engine + optional BYO/proxy AI).
  3. **Tasks & Breakdown**: Active / Parked / Done (zero red "OVERDUE" badges), Goblin-Tools-inspired granularity breakdown dial into concrete micro-steps, personal time calibration insights, neutral do-when vs deadline framing.
  4. **Focus & Time Assistant**: Disappearing-arc visual timer (spatial-only option), single-step focus view, in-session distraction scratchpad, optional quiet check-in pacing, **Pause & Leave a Breadcrumb** task recovery, and post-session guess-vs-actual time calibration logging.
  5. **Routines & Progress Without Pressure**: Circadian-friendly anchor routines (Morning / Midday / Wind-Down), Minimum Viable Day low-energy toggle, zero-guilt restart after missed days, rolling 14/30-day presence dots & cumulative milestones celebrating starting and resuming (no streaks, no XP).
  6. **Settings, AI Transparency & Data Ownership**: Theme, accessibility controls, local vs optional OpenAI-compatible AI (client BYO key or server proxy), JSON export/import, scenario sample loader, one-click delete all data, non-medical disclaimer.

## Non-Goals (Explicitly Excluded)
- No ADHD diagnosis, symptom screening, clinical scores, medication reminders/advice, or medical claims.
- No mandatory cloud account, telemetry, tracking pixels, or external database storing sensitive data.
- No streak counters, streak-repair currency, leaderboards, push notification spam, or guilt copy.
- No bloated project-management hierarchy (Kanban boards, Gantt charts, custom formula fields).

## Technical Stack
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS + Lucide icons + Zod
- **Local Persistence**: IndexedDB (`idb`) with structured relational-style object stores + transparent JSON export/import and full deletion
- **Optional AI Proxy**: Lightweight zero-dependency Node HTTP server (`server/index.mjs`) exposing `/api/health` and `/api/ai/assist` backed by `.env` (`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`), plus safe deterministic offline local engine as the default
- **Testing**: Vitest + React Testing Library + jsdom + Playwright/headless browser verification where available + TypeScript `tsc --noEmit` + ESLint + production build
