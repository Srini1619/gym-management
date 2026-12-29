alter table public.members
  add column if not exists auth_user_id uuid unique
  references auth.users (id) on delete set null;

create index if not exists members_auth_user_id_idx
  on public.members (auth_user_id)
  where auth_user_id is not null;

drop policy if exists "Members can read their linked member record" on public.members;
create policy "Members can read their linked member record"
  on public.members for select to authenticated
  using (auth_user_id = (select auth.uid()));

drop policy if exists "Members can read their own attendance" on public.attendance_records;
create policy "Members can read their own attendance"
  on public.attendance_records for select to authenticated
  using (
    exists (
      select 1
      from public.members as member
      where member.id = attendance_records.member_id
        and member.auth_user_id = (select auth.uid())
    )
  );

drop policy if exists "Members can read their own payments" on public.payments;
create policy "Members can read their own payments"
  on public.payments for select to authenticated
  using (
    exists (
      select 1
      from public.members as member
      where member.id = payments.member_id
        and member.auth_user_id = (select auth.uid())
    )
  );

drop policy if exists "Members can read their own membership plan" on public.membership_plans;
create policy "Members can read their own membership plan"
  on public.membership_plans for select to authenticated
  using (
    exists (
      select 1
      from public.members as member
      where member.auth_user_id = (select auth.uid())
        and member.membership_plan = membership_plans.name
    )
  );

create table if not exists public.whatsapp_templates (
  template_key text primary key
    check (template_key in ('welcome', 'expiry_7_day', 'expiry_1_day', 'expired', 'payment_confirmation')),
  body text not null check (length(trim(body)) between 1 and 4096),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_templates enable row level security;

drop policy if exists "Gym admins can read WhatsApp templates" on public.whatsapp_templates;
create policy "Gym admins can read WhatsApp templates"
  on public.whatsapp_templates for select to authenticated
  using ((select public.is_gym_admin()));

drop policy if exists "Gym admins can add WhatsApp templates" on public.whatsapp_templates;
create policy "Gym admins can add WhatsApp templates"
  on public.whatsapp_templates for insert to authenticated
  with check ((select public.is_gym_admin()));

drop policy if exists "Gym admins can update WhatsApp templates" on public.whatsapp_templates;
create policy "Gym admins can update WhatsApp templates"
  on public.whatsapp_templates for update to authenticated
  using ((select public.is_gym_admin()))
  with check ((select public.is_gym_admin()));

grant select, insert, update on public.whatsapp_templates to authenticated;

drop trigger if exists whatsapp_templates_set_updated_at on public.whatsapp_templates;
create trigger whatsapp_templates_set_updated_at
  before update on public.whatsapp_templates
  for each row execute function public.set_updated_at();

insert into public.whatsapp_templates (template_key, body)
values
  (
    'welcome',
    'Welcome to GYM Management, {{member_name}}! Your {{membership_plan}} membership runs from {{membership_start_date}} to {{membership_end_date}}. Your roll number is {{roll_number}}.'
  ),
  (
    'expiry_7_day',
    'Hi {{member_name}}, your {{membership_plan}} membership ends on {{membership_end_date}}. Please contact the gym to renew.'
  ),
  (
    'expiry_1_day',
    'Hi {{member_name}}, your membership ends tomorrow ({{membership_end_date}}). Please contact the gym to renew.'
  ),
  (
    'expired',
    'Hi {{member_name}}, your membership expired on {{membership_end_date}}. Contact the gym to renew your plan.'
  ),
  (
    'payment_confirmation',
    'Hi {{member_name}}, we received {{amount}} for your membership. Receipt {{receipt_number}} was recorded on {{payment_date}}.'
  )
on conflict (template_key) do nothing;

create table if not exists public.whatsapp_notification_logs (
  id uuid primary key default gen_random_uuid(),
  member_id uuid references public.members (id) on delete set null,
  member_name text not null,
  roll_number text not null,
  phone_number text not null,
  template_key text not null
    check (template_key in ('welcome', 'expiry_7_day', 'expiry_1_day', 'expired', 'payment_confirmation')),
  message_body text not null,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed')),
  provider_message_id text,
  error_message text,
  requested_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists whatsapp_notification_logs_created_at_idx
  on public.whatsapp_notification_logs (created_at desc);
create index if not exists whatsapp_notification_logs_member_created_at_idx
  on public.whatsapp_notification_logs (member_id, created_at desc);

alter table public.whatsapp_notification_logs enable row level security;

drop policy if exists "Gym admins can read WhatsApp notification history"
  on public.whatsapp_notification_logs;
create policy "Gym admins can read WhatsApp notification history"
  on public.whatsapp_notification_logs for select to authenticated
  using ((select public.is_gym_admin()));

grant select on public.whatsapp_notification_logs to authenticated;
