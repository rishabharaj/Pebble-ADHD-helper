-- Pebble Cloud Sync Schema for Supabase (PostgreSQL 17 + Row Level Security)
-- Keeps Pebble's offline IndexedDB mirror cleanly synced per authenticated user,
-- and stores Google Calendar event IDs so task edits update existing events instead of duplicating.

create extension if not exists "pgcrypto";

-- 1. User settings (1 row per user; BYO AI keys remain local-only and are NEVER stored here)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  reduced_motion boolean not null default false,
  reading_font boolean not null default false,
  high_contrast boolean not null default false,
  density text not null default 'spacious' check (density in ('spacious', 'compact')),
  show_timer_numbers boolean not null default true,
  sound_enabled boolean not null default false,
  check_in_minutes integer not null default 10 check (check_in_minutes between 0 and 60),
  max_today_picks integer not null default 3 check (max_today_picks between 1 and 5),
  energy_level text not null default 'steady' check (energy_level in ('low', 'steady', 'high')),
  calendar_sync_enabled boolean not null default false,
  pebble_calendar_id text,
  last_active_date date,
  updated_at timestamptz not null default now()
);

-- 2. Tasks (includes google_calendar_id + google_event_id for exact PATCH/DELETE task sync)
create table if not exists public.tasks (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  notes text,
  category text not null default 'other',
  status text not null default 'active' check (status in ('active', 'parked', 'done')),
  effort text not null default 'medium' check (effort in ('light', 'medium', 'heavy')),
  today_slot text not null default 'none' check (today_slot in ('none', 'anchor', 'light')),
  estimated_minutes integer not null default 20 check (estimated_minutes between 1 and 480),
  do_when text,
  due_date date,
  steps jsonb not null default '[]'::jsonb,
  google_calendar_id text,
  google_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  deleted_at timestamptz,
  primary key (user_id, id)
);

create index if not exists idx_tasks_user_due
  on public.tasks (user_id, due_date)
  where deleted_at is null;

-- 3. Monthly consistency daily rollups (powers Option C Month Grid in <= 31 rows per query)
create table if not exists public.activity_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  tasks_started integer not null default 0 check (tasks_started >= 0),
  steps_completed integer not null default 0 check (steps_completed >= 0),
  sessions_resumed integer not null default 0 check (sessions_resumed >= 0),
  thoughts_captured integer not null default 0 check (thoughts_captured >= 0),
  routines_touched integer not null default 0 check (routines_touched >= 0),
  focus_minutes integer not null default 0 check (focus_minutes >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

-- 4. Routines & per-day routine logs
create table if not exists public.routines (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  anchor text not null check (anchor in ('morning', 'midday', 'evening', 'custom')),
  anchor_label text not null,
  steps jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table if not exists public.routine_logs (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  routine_id text not null,
  date date not null,
  mode text not null default 'full' check (mode in ('full', 'essential')),
  completed_step_ids jsonb not null default '[]'::jsonb,
  skipped boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_routine_logs_user_date
  on public.routine_logs (user_id, date);

-- 5. Focus sessions, Brain-dump thoughts, and Resume breadcrumbs
create table if not exists public.focus_sessions (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id text,
  task_title text not null,
  category text not null default 'other',
  mode text not null check (mode in ('starter', 'focus', 'custom')),
  planned_minutes integer not null,
  estimated_minutes integer,
  actual_minutes numeric(6,1) not null,
  confirmed_for_calibration boolean not null default false,
  outcome text not null check (outcome in ('completed', 'paused', 'switched')),
  thoughts_parked integer not null default 0,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  primary key (user_id, id)
);

create index if not exists idx_focus_sessions_user_started
  on public.focus_sessions (user_id, started_at desc);

create table if not exists public.thoughts (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  text text not null,
  category text not null default 'unsorted',
  status text not null default 'inbox' check (status in ('inbox', 'promoted', 'archived')),
  linked_task_id text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table if not exists public.breadcrumbs (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id text not null,
  task_title text not null,
  step_index integer not null default 0,
  where_stopped text not null,
  next_micro_step text not null,
  context_note text,
  paused_at timestamptz not null default now(),
  active boolean not null default true,
  primary key (user_id, id)
);

-- 6. Server-only Google Calendar connection metadata (NEVER readable from browser client)
-- Written & read only by Supabase Edge Functions using service_role.
create table if not exists public.google_calendar_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pebble_calendar_id text,
  refresh_token text,
  scopes text not null default '',
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security across every exposed table
alter table public.user_settings enable row level security;
alter table public.tasks enable row level security;
alter table public.activity_days enable row level security;
alter table public.routines enable row level security;
alter table public.routine_logs enable row level security;
alter table public.focus_sessions enable row level security;
alter table public.thoughts enable row level security;
alter table public.breadcrumbs enable row level security;
alter table public.google_calendar_connections enable row level security;

-- Revoke all direct client access to server-only OAuth token table (defense-in-depth)
revoke all on table public.google_calendar_connections from anon, authenticated;

-- Owner-only policies using TO authenticated + (select auth.uid()) initPlan caching
drop policy if exists "owner_all_user_settings" on public.user_settings;
create policy "owner_all_user_settings" on public.user_settings
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "owner_all_tasks" on public.tasks;
create policy "owner_all_tasks" on public.tasks
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "owner_all_activity_days" on public.activity_days;
create policy "owner_all_activity_days" on public.activity_days
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "owner_all_routines" on public.routines;
create policy "owner_all_routines" on public.routines
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "owner_all_routine_logs" on public.routine_logs;
create policy "owner_all_routine_logs" on public.routine_logs
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "owner_all_focus_sessions" on public.focus_sessions;
create policy "owner_all_focus_sessions" on public.focus_sessions
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "owner_all_thoughts" on public.thoughts;
create policy "owner_all_thoughts" on public.thoughts
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "owner_all_breadcrumbs" on public.breadcrumbs;
create policy "owner_all_breadcrumbs" on public.breadcrumbs
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
