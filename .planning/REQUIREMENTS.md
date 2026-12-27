# REQUIREMENTS

## Functional Requirements
- **FR-01 Quick Capture**: Single-field instant capture accessible globally (`+` button / `Q` shortcut) and on `/capture`. Multi-line paste splits into individual captured thoughts automatically. Zero mandatory metadata.
- **FR-02 Thought Organizer**: Preview-first categorization into Actionable Task, Quick Win (≤5m), Idea/Note, Waiting/Reference, or Maybe Later. Never auto-modifies without user approval. Indicates processing source (Local Engine vs Configured AI).
- **FR-03 Task Breakdown Assistant**: Convert any task into concrete physical micro-steps with adjustable granularity (`1 = Gentle`, `2 = Smaller`, `3 = Tiny`). Full step editing: add, edit, reorder (accessible buttons), delete, check off, mark as starting step.
- **FR-04 Getting Started Mode**: Launch any task by committing only to Step #1 or a 2-minute micro-session without requiring finishing the whole task.
- **FR-05 Visual Time Assistant & Calibration**: Spatial disappearing-arc SVG timer with optional numeric toggle. Supports 2/5/10/15/25/45 min and custom duration. Logs user-confirmed `estimatedMinutes` vs `actualMinutes` to compute a transparent median calibration multiplier by category.
- **FR-06 Focus Mode & Distraction Scratchpad**: Distraction-reduced view showing only current task + current micro-step. Includes inline "Park a thought" input saving straight to Capture without leaving focus. Optional quiet check-in prompt and optional soft Web Audio chime (off by default).
- **FR-07 Task Recovery (Breadcrumbs)**: One-tap "Pause & save spot" saves step index, where stopped, exact next micro-step, and optional context note. Surfaces as a top Resume Card on Today with zero guilt and 1-tap resume.
- **FR-08 Smart Daily Planning (Low-Decision Today)**: Soft cap (default 3: 1 Anchor + 2 Light, configurable 1–5). Shows total calibrated minutes vs optional day budget. Energy check-in (Low / Steady / High) calmly filters suggestions without clinical framing. Zero-guilt "Move to Later".
- **FR-09 Flexible Anchor Routines**: Morning, Midday, and Wind-Down anchor routines (customizable CRUD). Minimum Viable Day toggle filters to essential steps only. Missed-day soft restart with zero streak penalty.
- **FR-10 Progress Without Pressure**: Rolling 14-day/30-day gentle presence dots, cumulative milestones (started, resumed, micro-steps, thoughts parked), time calibration visual comparison. Zero streaks, zero punishment, zero worth-tying copy.
- **FR-11 AI Integration & Transparency**: Local deterministic engine (default, offline, $0) plus optional OpenAI-compatible AI endpoint (either via local zero-dependency Node HTTP proxy `.env` or user-supplied client config). Clear disclosure of what leaves the device, explicit user action required, JSON schema validation, graceful fallback on errors/timeout, safety filter preventing clinical/diagnostic/medical advice.
- **FR-12 Data Ownership & Customization**: Light/dark/system theme, reduced motion override, comfortable reading font/spacing, high-contrast option, timer number visibility, audio chime toggle, export/import JSON (with Zod validation), load demo scenarios (A–E), and one-click Delete All Data.

## Safety, Privacy & Ethical Requirements
- **SE-01** Never diagnose ADHD, assess severity, or suggest medical conditions.
- **SE-02** Never recommend medications, supplements, dosages, or clinical treatments.
- **SE-03** Never claim to treat, cure, or medically manage ADHD.
- **SE-04** Clear non-medical notice in Settings/About and subtle footer note.
- **SE-05** Zero unnecessary PII collection; zero analytics/tracking scripts; all user records stored locally in IndexedDB by default.
- **SE-06** No red "OVERDUE" guilt labels, no crying mascots, no streak resets, no manipulative notifications (zero push notifications by default).
- **SE-07** Never equate task counts or productivity with personal worth.

## Non-Functional Requirements
- **NFR-01** Mobile-first responsive (tested at 375×812 and 1280×800+).
- **NFR-02** WCAG-friendly contrast, keyboard navigation, ARIA labels/live regions, skip link, focus-visible rings.
- **NFR-03** Full `prefers-reduced-motion` support and zero gratuitous animations.
- **NFR-04** Clean empty states, loading states, and error boundaries with honest user messages.
- **NFR-05** Passes 5-tier verification: syntax, TypeScript typecheck, ESLint, Vitest unit/integration suite, production Vite build.
