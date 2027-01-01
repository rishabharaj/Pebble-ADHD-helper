# Connecting Pebble to Supabase + Google Sign-In + Google Calendar Sync

This guide walks through **everything you need** to connect Pebble’s local-first app to **Supabase (PostgreSQL)**, **Google Sign-In (ID only)**, and **opt-in Google Calendar 2-way task syncing**.

---

## 1. What You Need (All Free Tier to Start)

1. **Google Cloud Console account** (`https://console.cloud.google.com`) — free, no credit card needed.
2. **Supabase project** (`https://supabase.com`) — free tier includes Postgres, Google Auth, and Edge Functions.
3. **One npm package** (only when you enable cloud sync): `@supabase/supabase-js`.
4. **Environment variables** in `.env`:
   ```env
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>
   ```
   *(Never put `SUPABASE_SERVICE_ROLE_KEY` or `GOOGLE_CLIENT_SECRET` in `VITE_*` variables — those stay strictly on the server / Supabase Edge Functions.)*

---

## 2. Step-by-Step: Google Cloud Console Setup

1. Create a new project (e.g., `Pebble Assistant`).
2. Go to **APIs & Services → Library** → search **Google Calendar API** → click **Enable**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External**.
   - App name: `Pebble`, support email: your Gmail.
   - Add scopes:
     - `openid`, `email`, `profile` (for Google ID sign-in only)
     - `https://www.googleapis.com/auth/calendar.events` (for creating/updating/deleting Pebble task events)
     - `https://www.googleapis.com/auth/calendar.readonly` (optional: reading upcoming appointments into Waiting Mode & Option C Day Timeline)
   - Add your Gmail address(es) under **Test users** (in Testing mode, up to 100 test users work immediately without waiting for Google review).
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized JavaScript origins:
     - `http://localhost:5173`
     - `https://your-production-domain.com` (when deployed)
   - Authorized redirect URIs:
     - `https://<your-project-ref>.supabase.co/auth/v1/callback`
5. Copy your **Client ID** and **Client Secret**.

---

## 3. Step-by-Step: Supabase Setup

1. In Supabase Dashboard → **Authentication → Providers → Google**:
   - Toggle **Enable Sign in with Google**.
   - Paste your Google **Client ID** and **Client Secret**.
   - Click **Save**.
2. In Supabase Dashboard → **Authentication → URL Configuration**:
   - Set **Site URL** to `http://localhost:5173` (or your deployed URL) and add `http://localhost:5173/**` to **Redirect URLs**.
3. In Supabase Dashboard → **SQL Editor**:
   - Paste and run [`supabase/schema.sql`](../supabase/schema.sql).
   - This creates all Pebble tables, date indexes for the Option C monthly calendar, `tasks.google_event_id` for duplicate-free task updates, and strict Row Level Security (`auth.uid() = user_id`).

---

## 4. Two-Step Google Auth (Sign-In Only vs. Calendar Permission)

To keep onboarding calm and trustworthy, ask for **Google ID sign-in only** first, and only request Calendar access if the user opts in inside **Settings & Privacy**:

```ts
// Step 1: Google ID Sign-In ONLY (no calendar prompt)
await supabase.auth.signInWithOAuth({
  provider: 'google',
  options: {
    redirectTo: window.location.origin,
  },
});

// Step 2: Opt-in Google Calendar Connection (only when user clicks "Connect Google Calendar")
await supabase.auth.signInWithOAuth({
  provider: 'google',
  options: {
    redirectTo: `${window.location.origin}/?calendar_connected=1`,
    scopes:
      'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly',
    queryParams: {
      access_type: 'offline',
      prompt: 'consent',
    },
  },
});
```

When the OAuth callback returns, send `session.provider_refresh_token` ONCE to a Supabase Edge Function so it is stored encrypted in `public.google_calendar_connections` (never stored in browser `localStorage`).

---

## 5. How Pebble Sets Up Their Calendar & Syncs Task Edits

### A. One-Time Dedicated `"Pebble"` Calendar (Never Clutters Primary Calendar)
On first calendar connect, your Edge Function calls:
```http
POST https://www.googleapis.com/calendar/v3/calendars
Authorization: Bearer <google_access_token>
Content-Type: application/json

{
  "summary": "Pebble",
  "description": "Calm focus blocks and gentle task targets synced from Pebble",
  "timeZone": "Asia/Kolkata"
}
```
Save the returned `id` as `google_calendar_connections.pebble_calendar_id`. Users can toggle visibility of the `"Pebble"` calendar in Google Calendar with 1 click!

### B. Syncing Task Create / Edit / Complete / Delete (Zero Duplicates)
- **Create task with `dueDate`** → `POST /calendar/v3/calendars/{pebble_calendar_id}/events` (all-day date `{ start: { date: dueDate }, end: { date: nextDay } }`, or timed block if user schedules a focus time) → save returned `event.id` into `tasks.google_event_id`.
- **Edit task in Pebble** (rename title, change `dueDate`, update `estimatedMinutes` or `notes`):
  - If `task.google_event_id` exists → `PATCH /calendar/v3/calendars/{pebble_calendar_id}/events/{google_event_id}` with updated `summary`, `description`, and `start`/`end`.
  - If `dueDate` was cleared → `DELETE` the event and set `google_event_id = null`.
- **Mark task Done** → `PATCH` the event summary to `✓ <title>` (and `transparency: "transparent"` so it frees up the slot).
- **Delete or Park task** → `DELETE /calendar/v3/calendars/{pebble_calendar_id}/events/{google_event_id}`.

### C. Reading Appointments into Option C Day Timeline & Waiting Mode
To populate the **Google Cal** filter in Option C’s Day Timeline and auto-fill **Waiting Mode** on `Today`:
```http
GET https://www.googleapis.com/calendar/v3/calendars/primary/events
  ?timeMin=2027-01-01T00:00:00Z
  &timeMax=2027-01-01T23:59:59Z
  &singleEvents=true
  &orderBy=startTime
```
Your Edge Function returns only `{ id, summary, start, end }` (read-only) to the client — keeping brain-dump thoughts, micro-steps, routine logs, and monthly consistency scores safely inside **Supabase Postgres + local IndexedDB**.

---

## 6. Before Publishing to Public Users
- In **Testing** mode: up to 100 test Google accounts work immediately for `$0`.
- Before switching OAuth consent screen to **In Production** (for any Google user worldwide): submit Google’s free OAuth App Verification (requires a public Privacy Policy URL and a 1-minute unlisted YouTube demo showing the sign-in + Calendar toggle). Calendar scopes do **not** require a paid CASA security audit.
