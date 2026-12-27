# 03 — Competitor Analysis & Ranked Product Opportunities

> Pricing and review observations reflect verified 2025–2026 public web sources; regional pricing and plan tiers can change.

## 1. Existing Applications Evaluated (9 Apps)

| App | Core Focus | Approx. Pricing (2025–2026) | Strengths (What It Solves Well) | Limitations & Recurring User Complaints |
|-----|-----------|----------------------------|----------------------------------|-----------------------------------------|
| **Tiimo** | Visual daily planner & routine timeline for neurodivergent users | Heavily limited Free tier; Pro ~$7–14/mo or ~$36–54/yr | Strong visual timeline combats time blindness; icon-driven tasks; built-in timers/ambient audio; Co-planner AI brain-dump scheduling; Apple Watch sync. | Subscription fatigue & pricing changes; limited free tier; calendar sync friction; rigid recurrence rules; no native Mac desktop app (web/iPad only). |
| **Goblin Tools** | Suite of single-purpose AI executive-function micro-tools | Web: 100% free (no account/ads); Mobile: ~$0.99 one-time (+ optional AI add-ons) | Magic ToDo breaks overwhelming chores into steps; Estimator guesses duration; Formalizer/Judge aid tone; ultra-low friction, loved by r/ADHD. | **Not** a daily workflow, timer, routine tool, or resumption system; AI outputs occasionally too granular or quirky; requires remote AI; no personal calibration loop. |
| **Structured** | Clean 24-hour vertical visual day timeline | Generous Free core; Pro ~$2.99–8.99/mo or ~$39.99/yr (lifetime historically offered) | Minimalist, aesthetically calm 24h timeline; imports Apple/Google calendars; lowers visual clutter vs. standard calendars. | Missing an early block causes cascading vertical-timeline anxiety ("wall of awful"); light on ADHD scaffolding/initiation/recovery; relies on user already knowing how to decompose work. |
| **TickTick** | All-in-one tasks, calendar, Pomodoro timer, habits | Generous Free tier (up to 5 habits); Premium ~$49.99/yr | Eliminates switching between task, timer, and habit apps; built-in Pomodoro + calendar time-blocking; solid sweet spot on value. | Visually busy / noisy UI triggers overload; classic overdue red-list dynamics; shallow individual modules; no breadcrumb recovery or soft-restart routine design. |
| **Todoist** | Fast minimalist task capture & natural-language lists | Limited Free tier (core reminders paywalled); Pro ~$7/mo or ~$60/yr | Best-in-class <2s capture speed via natural language; minimal, fast, reliable cross-platform. | Lacks ADHD scaffolding (no native do-date vs due-date separation, no step breaker, no visual timer); minimal inbox becomes a graveyard; price hike frustrated budget users; overdue guilt. |
| **Amazing Marvin** | Deeply modular anti-procrastination desktop planner | No free tier (14d trial); $12/mo or $96/yr (student 50% off & "pay what you can") | Built explicitly for procrastination ("Do dates", Task Jar, Super Focus Mode, Procrastination Counts, 100+ toggleable strategies). | **"Tinkering trap"** — setup becomes productive procrastination; clunky mobile apps; steep price with no permanent free tier; high cognitive overhead. |
| **Finch** | Self-care virtual pet ("birb") & micro-habits | Strong Free tier; optional Plus ~$5.99/mo up to ~$69.99/yr/tier (regional) | Supportive tone; pet **never dies** if you miss days; gentle self-care focus (water, brushing teeth); accessible low-demand onboarding. | Strictly basic self-care, not task breakdown/focus/time estimation/work projects; **streak counters & streak-repair currency** can still trigger RSD/guilt; micro-interaction & notification overload for some. |
| **Focusmate** | Live video body doubling co-working sessions | Free: 3 sessions/week; Plus: ~$8–12/mo (~$8/mo annual) | Real human presence reliably lowers task initiation barrier; affordable vs. Flow Club/Flown. | Social cancellation/no-show anxiety & penalties; partner etiquette complaints (late, cameras off, multitasking); technical glitches derail fragile prep momentum; doesn't solve planning/capture/recovery. |
| **Sunsama** | Mindful executive daily planner & calendar aggregator | No free tier (trial only); ~$16–25/mo (~$192–240/yr) | Realistically flags overbooked days ("12h packed into 8h"); calm morning/evening shutdown rituals; cross-tool aggregation. | High price creates **monthly slump guilt** (cancel/resubscribe loop); mobile experience weaker than desktop; overkill for everyday life maintenance; built around corporate workdays. |

---

## 2. Synthesis: What Existing Apps Do Well, Partially, and Poorly

### Solved Effectively
- Fast text capture (Todoist).
- One-off AI task decomposition (Goblin Tools).
- Visual day-block rendering (Tiimo, Structured).
- Live human co-working presence (Focusmate).
- Workload-cap warnings on desktop workdays (Sunsama).

### Only Partially Solved
- **Time estimation**: Goblin Tools gives one-off generic AI guesses; Sunsama sums manual guesses — *none* quietly calibrate against your own actual elapsed times.
- **Anti-guilt gamification**: Finch keeps your pet alive, yet streak counters/repairs still trigger shame for RSD-sensitive users.
- **Combined workflow**: TickTick bundles tools together, yet carries visual clutter and overdue guilt; Goblin Tools stays disconnected from focus timers & Today planning.
- **Low-energy routines**: Tiimo structures routines visually, yet rigid clock blocks and recurrence rules break when circadian rhythms shift or days are missed.

### Consistently Failed / Unaddressed
1. **First-class Task Recovery / Resumption Breadcrumbs** (capturing exact context & next tiny step when interrupted, resurfacing calmly).
2. **Shame-free re-entry after multi-day absence** (zero red overdue walls, zero reset-to-zero streaks, instant restart).
3. **Zero-setup integrated loop**: Dump -> Organize (preview-first) -> Micro-step breakdown -> 2-min visual start -> Distraction parking -> Breadcrumb recovery -> Time calibration.
4. **Offline-first privacy + transparent zero-cost AI fallback** (full core value without $50–240/yr subscriptions or opaque cloud processing).
5. **Solo low-anxiety pacing companion** for people who want focus scaffolding without video-partner scheduling stress.

### Features Users Repeatedly Request Across Communities
- "Capture now, sort later (or never)" with zero mandatory fields.
- "Separate *when I want to do it* from *when it's actually due*."
- "Stop turning missed days into a wall of red shame."
- "Help me remember *where I was* when I get interrupted."
- "Show me a tiny *first step*, not a 20-item checklist."
- "Make time physically visible, and stop letting me under-plan every task by half."
- "No steep subscription I'll feel guilty paying for during an off month."

---

## 3. Ranked Product Opportunities Matrix (10 Distinct Opportunities)

Scoring scale: **1 (Low) to 5 (High)**.
*Composite Priority Score* = `Severity + Frequency + Population + (6 − ExistingQuality) + Feasibility + Impact` (max **30** — higher `6 − ExistingQuality` means bigger unmet gap!).

| Rank | Opportunity | Severity | Freq. | Pop. Affected | Existing Sol. Quality (1=poor, 5=great) | Tech Feasibility | Potential Impact | **Score (/30)** | MVP? |
|------|-------------|----------|-------|---------------|------------------------------------------|------------------|------------------|-----------------|------|
| **1** | **Shame-Free Zero-Overdue UX & Multi-Day Soft Restart** (no red overdue walls, no binary streak resets) | 5 | 5 | 5 | 2 (`4`) | 5 | 5 | **29** | **YES** |
| **2** | **End-to-End Micro-Loop**: Capture -> Breakdown -> 2-Min Start -> Visual Timer (eliminating app-hopping) | 5 | 5 | 5 | 2 (`4`) | 5 | 5 | **29** | **YES** |
| **3** | **First-Class Task Recovery ("Breadcrumb" Resumption Card)** | 5 | 5 | 4 | 1 (`5`) | 5 | 5 | **29** | **YES** |
| **4** | **Zero-Tax Multi-Line Brain Dump + Preview-First Organizer** | 4 | 5 | 5 | 2 (`4`) | 5 | 5 | **28** | **YES** |
| **5** | **Personal Time-Calibration Loop** (Guess vs. Actual multiplier + disappearing-arc visual timer) | 4 | 5 | 5 | 1 (`5`) | 4 | 5 | **28** | **YES** |
| **6** | **Low-Decision Today Cap (1 Anchor + 2 Light + Energy Filter)** | 5 | 5 | 5 | 3 (`3`) | 5 | 5 | **28** | **YES** |
| **7** | **Flexible Circadian-Anchor Routines + Minimum Viable Day Toggle** | 4 | 4 | 5 | 2 (`4`) | 5 | 4 | **26** | **YES** |
| **8** | **Local-First Privacy + Offline Smart Engine + Optional Transparent BYO/Proxy AI** | 4 | 4 | 5 | 2 (`4`) | 5 | 4 | **26** | **YES** |
| **9** | **In-Session Distraction Scratchpad + Gentle Solo Pacing Check-Ins** | 4 | 5 | 4 | 2 (`4`) | 4 | 4 | **25** | **YES** |
| **10** | **Asynchronous/Zero-Pressure Opt-In Co-Working Rooms** (virtual peer presence without penalty) | 3 | 3 | 4 | 3 (`3`) | 2 | 4 | **19** | *Roadmap (v2)* |

> **Why Opportunity #10 is deferred to Roadmap:** Live multiplayer co-working introduces moderation, privacy, hosting cost, safety risks, and social-cancellation guilt. Starting with a quiet, non-social solo focus companion satisfies immediate initiation/pacing needs at zero risk and $0 infrastructure cost.
