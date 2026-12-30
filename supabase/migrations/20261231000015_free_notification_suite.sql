-- 1. Safely pause Meta WhatsApp daily expiry cron job (keep job row dormant for optional future use)
do $$
begin
  if exists (select 1 from cron.job where jobname = 'gym-send-expiry-reminders') then
    perform cron.alter_job(
      job_id := (select jobid from cron.job where jobname = 'gym-send-expiry-reminders' limit 1),
      active := false
    );
  end if;
exception
  when undefined_table then
    null;
end $$;

-- 2. PWA Web Push subscriptions (member or admin lock-screen notifications)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  member_id uuid references public.members (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_member_idx
  on public.push_subscriptions (member_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions"
  on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()) or (select public.is_gym_admin()))
  with check (user_id = (select auth.uid()) or (select public.is_gym_admin()));

revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- 3. Lightweight notification activity log for ₹0 stack (Telegram / Email / Push)
create table if not exists public.free_notification_logs (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('telegram', 'email', 'push')),
  event_type text not null,
  recipient text,
  status text not null check (status in ('sent', 'skipped', 'failed')),
  detail text check (detail is null or length(detail) <= 500),
  created_at timestamptz not null default now()
);

alter table public.free_notification_logs enable row level security;

drop policy if exists "Admins read free notification logs" on public.free_notification_logs;
create policy "Admins read free notification logs"
  on public.free_notification_logs for select to authenticated
  using ((select public.is_gym_admin()));

revoke all on public.free_notification_logs from public, anon, authenticated;
grant select on public.free_notification_logs to authenticated;

-- 4. Optional notification toggle columns on gym_public_settings
alter table public.gym_public_settings
  add column if not exists telegram_alerts_enabled boolean not null default false,
  add column if not exists email_receipts_enabled boolean not null default false;
