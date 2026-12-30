create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create schema if not exists vault;
create extension if not exists supabase_vault with schema vault;

alter table public.whatsapp_notification_logs
  add column if not exists notice_date date;

alter table public.whatsapp_notification_logs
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
      'registration_confirmation',
      'gym_expiry'
    )
  );

create unique index if not exists whatsapp_notification_logs_gym_expiry_daily_idx
  on public.whatsapp_notification_logs (member_id, notice_date)
  where template_key = 'gym_expiry' and notice_date is not null;

grant select, insert, update on public.whatsapp_notification_logs to service_role;

create or replace function public.get_expiry_reminder_candidates(p_today date)
returns table (
  member_id uuid,
  member_name text,
  roll_number text,
  phone_number text,
  plan_name text,
  membership_end_date date,
  pending_due numeric
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $function$
  select
    member.id,
    member.full_name,
    member.roll_number,
    member.phone_number,
    member.membership_plan,
    member.membership_end_date,
    case
      when member.payment_status = 'paid' and totals.amount_paid = 0 then 0::numeric
      else greatest(member.membership_fees - totals.amount_paid, 0)::numeric
    end
  from public.members as member
  cross join lateral (
    select coalesce(sum(payment.amount), 0)::numeric as amount_paid
    from public.payments as payment
    where payment.member_id = member.id
      and payment.membership_plan = member.membership_plan
      and payment.membership_start_date = member.membership_start_date
      and payment.membership_end_date = member.membership_end_date
  ) as totals
  where p_today is not null
    and member.membership_end_date <= p_today
    and not exists (
      select 1
      from public.whatsapp_notification_logs as notification
      where notification.member_id = member.id
        and notification.template_key = 'gym_expiry'
        and notification.notice_date = p_today
    )
  order by member.membership_end_date, member.id;
$function$;

revoke all on function public.get_expiry_reminder_candidates(date)
  from public, anon, authenticated;
grant execute on function public.get_expiry_reminder_candidates(date)
  to service_role;

do $schedule$
begin
  if not exists (
    select 1
    from vault.decrypted_secrets
    where name = 'project_url'
  ) or not exists (
    select 1
    from vault.decrypted_secrets
    where name = 'expiry_reminder_cron_secret'
  ) then
    raise exception
      'Create Vault secrets named project_url and expiry_reminder_cron_secret before scheduling expiry reminders.';
  end if;
end;
$schedule$;

select cron.unschedule(jobid)
from cron.job
where jobname = 'gym-send-expiry-reminders';

select cron.schedule(
  'gym-send-expiry-reminders',
  '30 3 * * *',
  $cron$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'project_url'
      ) || '/functions/v1/send-expiry-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'expiry_reminder_cron_secret'
        )
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $cron$
);
