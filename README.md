# Pebble — ADHD-Friendly Everyday Life Assistant

> **Reduce friction, not increase responsibility.**

Pebble is a calm, local-first, **non-medical** everyday life assistant designed from peer-reviewed ADHD research, community feedback, and competitor analysis to lower the friction of starting tasks, parking racing thoughts, seeing time clearly, resuming interrupted work, and restarting routines without guilt.

> **Non-Medical Notice:** Pebble is an everyday organizational tool. It does not diagnose, treat, cure, or manage ADHD, does not recommend medication, and does not replace professional healthcare. Productivity is never a measure of personal worth.

## Features

1. **Today (Low-Decision Now View)** — Shows at most 1 Anchor + 2 Light items (configurable 1–5), **1-tap `Start 2 min`**, **`I’m stuck — pick 1`** zero-motivation starter, energy check-in, zero-guilt multi-day welcome back banner with **1-tap `Fresh slate today`**, and **1-tap Resume Cards** with optional post-hoc notes. No red "OVERDUE" badges or guilt counts anywhere.
2. **Quick Capture & Preview-First Thought Organizer** — Always-accessible capture modal (`Q` shortcut or `+` button). Paste 15 chaotic lines and they split automatically; preview calm category suggestions (*Quick win*, *Action*, *Idea*, *Waiting*, *Maybe*) before anything changes. Optional Web Speech API voice input where supported.
3. **Tasks & Adjustable Step Breakdown** — Convert vague assignments/tasks into concrete physical micro-steps with a 1–3 granularity dial (*Gentle / Smaller / Tiny*, defaulting to *Tiny*). Edit inline with auto-sizing wrapping step text on mobile & desktop, reorder (accessible arrow buttons), add, delete, check off, edit task details, or simplify pasted walls of text.
4. **Getting Started Mode** — Launch any task by committing to *just Step #1* or *just 2 minutes* instead of demanding the entire task.
5. **Visual Time Assistant & Personal Calibration** — Disappearing-arc SVG timer (toggleable digits for spatial-only view), inline **Distraction Scratchpad**, optional quiet check-in pacing, optional gentle Web Audio chime (off by default), and a **Guess vs. Actual calibration engine** that quietly learns your personal pace per category.
6. **Task Recovery (Breadcrumbs)** — 1-tap *Pause & save spot* records where you stopped, exact next micro-step, and optional context note (open tabs/file/line) and promotes it straight to Today.
7. **Flexible Anchor Routines & Progress Without Pressure** — Morning / Midday / Wind-Down routines anchored to moments (not rigid clock alarms), **Essentials (Minimum Viable Day)** toggle, soft restart after missed days, and rolling 14/30-day presence dots celebrating *starting* and *resuming* — zero streaks, zero XP, zero guilt.
8. **Local-First Privacy & Optional AI** — Runs 100% offline by default via a deterministic **Local Smart Engine** (`$0`, zero network calls). Optionally connect an OpenAI-compatible AI endpoint either via the included zero-dependency proxy (`server/index.mjs`) or a client-side BYO key. Medical/diagnostic outputs are filtered, and all AI actions display their source and require preview approval.
9. **Customization & Data Ownership** — Light/Dark/System themes, Reduced Motion toggle, Comfortable Reading Font, High-Contrast boost, Compact spacing density toggle, debounced BYO AI credential fields, JSON backup Export/Import (Zod-validated, API keys stripped), Undo toasts on destructive/done actions, optional Sample Scenarios (A–E), and one-click Delete All Data.

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Pebble works immediately offline with zero API keys or signup required.

### Optional: AI Proxy Server (keeps API key out of the browser)

```bash
cp .env.example .env
# Edit .env with AI_BASE_URL, AI_API_KEY, AI_MODEL
npm run dev:server   # runs on http://localhost:8787
npm run dev          # Vite proxies /api/* to localhost:8787
```

Then switch **Settings & Privacy → AI assistant** to **Local Server Proxy**. The proxy stores zero user data and enforces non-medical system prompts and output filtering.

## Scripts

- `npm run dev` — Start Vite dev server (`localhost:5173`)
- `npm run dev:server` — Start optional zero-dependency AI proxy (`localhost:8787`)
- `npm run typecheck` — TypeScript strict check (`tsc --noEmit`)
- `npm run lint` — ESLint check across `src/` and `server/`
- `npm test` — Vitest + React Testing Library + `fake-indexeddb` suite
- `npm run build` — Typecheck + production Vite bundle (`dist/`)
- `npm run preview` — Preview production build locally

## Research & Architecture Documentation

- [`docs/01-research-report.md`](docs/01-research-report.md) — Peer-reviewed literature, clinical/OT resources, community insights, and verified DOIs/PMIDs
- [`docs/02-problem-discovery-matrix.md`](docs/02-problem-discovery-matrix.md) — All 14 everyday ADHD challenges analyzed across 7 dimensions
- [`docs/03-competitor-analysis.md`](docs/03-competitor-analysis.md) — Evaluation of 9 existing apps + 10 ranked product opportunities matrix
- [`docs/04-product-strategy.md`](docs/04-product-strategy.md) — Interventions, personas, journeys, MVP prioritization, AI & ethics strategy
- [`docs/05-architecture-and-design.md`](docs/05-architecture-and-design.md) — System architecture, live IndexedDB schema + SQL reference, UI/UX design system
- [`docs/06-testing-report.md`](docs/06-testing-report.md) — Verification results & Scenario A–E evaluation
- [`docs/07-limitations-and-roadmap.md`](docs/07-limitations-and-roadmap.md) — Known limitations & future roadmap
- [`docs/08-adhd-ux-audit-and-redesign.md`](docs/08-adhd-ux-audit-and-redesign.md) — Skeptical ADHD user UX audit (12 failures identified & redesigned)
- [`docs/09-improvements-changelog.md`](docs/09-improvements-changelog.md) — Improvements, adversarial review bug fixes, final polish round, and remaining unverified items

## Privacy

All user tasks, thoughts, breadcrumbs, focus logs, routines, and preferences live solely inside your browser's local IndexedDB (`pebble-db`). There are no accounts, no analytics cookies, and no tracking scripts.
