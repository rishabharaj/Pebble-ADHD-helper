# 07 — Known Limitations & Future Development Roadmap

## 1. Honest Known Limitations (v1.0 MVP)

1. **No Live Cloud Sync or Cross-Device Continuity**: All data lives in one browser's local IndexedDB (`pebble-db`). Switching between phone and laptop requires manual JSON Export/Import. This was chosen intentionally for zero-signup privacy and zero hosting cost in v1.
2. **No Native Mobile Widgets or OS Share Sheet**: Because Pebble is a web app, it cannot yet pin a home-screen widget directly to iOS/Android to solve "out-of-sight, out-of-mind" outside the browser tab.
3. **Deterministic Local Engine Has Bounded Nuance**: While offline heuristics handle common domains (writing/essays, coding/debugging, cleaning, email, studying, errands, admin) cleanly, unusual niche tasks receive generic verb-driven templates unless the user connects an optional OpenAI-compatible AI endpoint.
4. **Remote AI Live Calls Not Verified Against a Paid Provider**: `server/index.mjs` and `aiClient.ts` were verified with unconfigured health/503 tests and mocked provider responses (including safety filtering and fallback), *not* against a live paid OpenAI/Anthropic key because no credentials are stored in this environment.
5. **Voice Dictation Depends on Browser Support**: The Web Speech API inside Quick Capture works reliably in Chromium browsers but is unavailable or limited in Firefox / strict privacy browsers (the button hides gracefully when unsupported).
6. **Time Calibration Starts Uncalibrated (`n < 2`)**: Until a user logs and explicitly confirms at least 2 timed sessions, Pebble displays raw estimates with a transparent notice instead of guessing a multiplier.
7. **Single-User Solo Pacing (No Live Video Body Doubling)**: Quiet Focus check-ins are non-social and do not replicate live peer presence for users who rely heavily on real human accountability.
8. **Automated Browser Audit Scope**: Real headless Chrome CDP checked hydration, sample scenario loading, Today soft-cap overflow note, light `--warm` `#8c4f17` token, dark checkbox `accent-color`, cross-tab active Focus timer indicators (including `"Paused"` pill on `320×568`), `RoutinesView` and `TasksView` inline wrapping `<textarea rows={1}>` step editors (including live `1440×900` → `390×844` resize reflow), dark-mode visual contrast across Today / Tasks / Focus / Routines / Settings at `1440×900` and `390×844`, zero `/api/health` calls in `local` mode, console/log/HTTP/ResizeObserver errors (`0`), and horizontal overflow across `320×568`, `375×812`, `390×844`, `1280×800`, and `1440×900`. Manual screen-reader audits (NVDA/VoiceOver) and full multi-browser runs (Safari iOS, Firefox Android) remain unverified.
9. **Peer-Reviewed Sources Note**: Bibliographic metadata, DOIs, and PMIDs were verified directly against NCBI E-utilities (PubMed) and Crossref API (fixing an incorrect PMID for Barkley et al. 2001 from `11761285` to `11761287`); full paywalled PDFs were not manually audited line-by-line.
10. **NPM Transitive Dev-Dependency Audit Warnings**: `npm install` reported 6 audit advisories in the dev/tooling dependency tree (not audited via breaking `--force` upgrades); production bundle ships only `react`, `react-dom`, `idb`, `lucide-react`, and `zod`.

## 2. Future Development Roadmap

### v1.1 — Low-Friction Polish (Fast Follow)
- Expanded keyboard command palette (`Ctrl+K`) for switching views, launching 2-min starters, and jumping straight to Today Anchor.
- Printable single-card "Today Focus Sheet" (`@media print` stylesheet) for users who love analog desk paper alongside digital capture.
- Custom routine templates library (e.g., Sunday Reset, Low-Energy Sick Day, Post-Meeting Transition).

### v1.2 — PWA & Installable Experience
- Service worker offline caching + Web App Manifest (`manifest.webmanifest`) so Pebble installs cleanly as a standalone mobile/desktop app with zero network dependency.
- Optional OS share-target support so users can send links/thoughts directly into Quick Capture.

### v2.0 — Opt-In Sync & Gentle Integrations
- **Optional Zero-Knowledge Encrypted Sync**: Client-side encrypted backup sync across phone & desktop while preserving local-first ownership and one-click wipe.
- **Read-Only Calendar Busy-Block Awareness**: Import *only* free/busy gaps (never turn calendars into rigid cascading vertical blocks) so Today estimates gently flag realistic available hours.
- **Optional Low-Pressure Co-Working Exploration**: Research and prototype *anonymous, non-penalized* quiet room presence (zero cancellation guilt, zero video obligation, strict moderation/safety guardrails).

### Ongoing Ethical Commitments
Across all versions, Pebble will **never** add diagnostic quizzes, medication dosing recommendations, cure claims, ad trackers, streak-loss penalties, or red overdue shaming queues.
