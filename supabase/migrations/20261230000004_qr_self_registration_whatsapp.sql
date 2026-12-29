alter table public.member_inquiries
  alter column email drop not null,
  add column if not exists preferred_start_date date,
  add column if not exists whatsapp_consent boolean not null default false,
  add column if not exists emergency_contact text
    check (
      emergency_contact is null
      or emergency_contact ~ '^[+0-9(). -]{7,30}$'
    );

revoke all on public.member_inquiries from public, anon, authenticated;
grant insert (
  id,
  lead_type,
  full_name,
  phone_number,
  email,
  preferred_plan,
  message,
  preferred_start_date,
  whatsapp_consent,
  emergency_contact
) on public.member_inquiries to anon, authenticated;
grant select, update on public.member_inquiries to authenticated;

alter table public.whatsapp_templates
  drop constraint if exists whatsapp_templates_template_key_check;
alter table public.whatsapp_templates
  add constraint whatsapp_templates_template_key_check
  check (
    template_key in (
      'welcome',
      'expiry_7_day',
      'expiry_1_day',
      'expired',
      'payment_confirmation',
      'registration_confirmation'
    )
  );

alter table public.whatsapp_notification_logs
  alter column roll_number drop not null,
  drop constraint if exists whatsapp_notification_logs_template_key_check;
alter table public.whatsapp_notification_logs
  add constraint whatsapp_notification_logs_template_key_check
  check (
    template_key in (
      'welcome',
      'expiry_7_day',
      'expiry_1_day',
      'expired',
      'payment_confirmation',
      'registration_confirmation'
    )
  ),
  add column if not exists inquiry_id uuid
    references public.member_inquiries (id) on delete set null;

drop index if exists public.whatsapp_notification_logs_inquiry_id_idx;
create unique index whatsapp_notification_logs_inquiry_id_idx
  on public.whatsapp_notification_logs (inquiry_id, template_key)
  where inquiry_id is not null;

insert into public.whatsapp_templates (template_key, body)
values (
  'registration_confirmation',
  'Hi {{member_name}}, we received your request to join GYM Management for the {{membership_plan}} plan, starting {{preferred_start_date}}. Your reference is {{reference_id}}. Our team will review it and contact you.'
)
on conflict (template_key) do nothing;

create table if not exists public.gym_public_settings (
  id boolean primary key default true check (id is true),
  public_base_url text,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.gym_public_settings enable row level security;

drop policy if exists "Gym admins can read public settings"
  on public.gym_public_settings;
create policy "Gym admins can read public settings"
  on public.gym_public_settings for select to authenticated
  using ((select public.is_gym_admin()));

drop policy if exists "Gym admins can insert public settings"
  on public.gym_public_settings;
create policy "Gym admins can insert public settings"
  on public.gym_public_settings for insert to authenticated
  with check ((select public.is_gym_admin()));

drop policy if exists "Gym admins can update public settings"
  on public.gym_public_settings;
create policy "Gym admins can update public settings"
  on public.gym_public_settings for update to authenticated
  using ((select public.is_gym_admin()))
  with check ((select public.is_gym_admin()));

grant select, insert, update on public.gym_public_settings to authenticated;

drop trigger if exists gym_public_settings_set_updated_at
  on public.gym_public_settings;
create trigger gym_public_settings_set_updated_at
  before update on public.gym_public_settings
  for each row execute function public.set_updated_at();

insert into public.gym_public_settings (id, public_base_url)
values (true, null)
on conflict (id) do nothing;

create table if not exists public.whatsapp_registration_rate_limits (
  phone_hash text primary key
    check (phone_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  attempt_count integer not null check (attempt_count > 0)
);

revoke all on public.whatsapp_registration_rate_limits
  from public, anon, authenticated;

create or replace function public.claim_whatsapp_registration_attempt(
  p_phone_hash text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_attempt_count integer;
begin
  if p_phone_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid phone hash';
  end if;

  delete from public.whatsapp_registration_rate_limits
  where window_started_at <= now() - interval '24 hours'
    and phone_hash <> p_phone_hash;

  insert into public.whatsapp_registration_rate_limits (
    phone_hash,
    window_started_at,
    attempt_count
  )
  values (p_phone_hash, now(), 1)
  on conflict (phone_hash) do update
    set window_started_at = case
          when whatsapp_registration_rate_limits.window_started_at
            <= now() - interval '1 hour'
          then now()
          else whatsapp_registration_rate_limits.window_started_at
        end,
        attempt_count = case
          when whatsapp_registration_rate_limits.window_started_at
            <= now() - interval '1 hour'
          then 1
          else whatsapp_registration_rate_limits.attempt_count + 1
        end
  returning attempt_count into v_attempt_count;

  return v_attempt_count <= 3;
end;
$$;

revoke all on function public.claim_whatsapp_registration_attempt(text)
  from public, anon, authenticated;
grant execute on function public.claim_whatsapp_registration_attempt(text)
  to service_role;
