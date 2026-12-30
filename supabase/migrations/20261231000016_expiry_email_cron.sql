alter table public.free_notification_logs
  add column if not exists member_id uuid references public.members (id) on delete set null,
  add column if not exists notice_date date;

create unique index if not exists free_notification_logs_expiry_email_daily_idx
  on public.free_notification_logs (member_id, notice_date)
  where channel = 'email'
    and event_type = 'expiry_reminder'
    and notice_date is not null;

grant select, insert, update on public.free_notification_logs to service_role;
grant execute on function public.get_public_invoice(uuid) to service_role;

create or replace function public.get_expiry_email_candidates(p_today date)
returns table (
  member_id uuid,
  member_name text,
  roll_number text,
  email text,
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
    trim(member.email),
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
    and member.email is not null
    and trim(member.email) ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    and member.membership_end_date <= p_today
    and not exists (
      select 1
      from public.free_notification_logs as notification
      where notification.member_id = member.id
        and notification.channel = 'email'
        and notification.event_type = 'expiry_reminder'
        and notification.notice_date = p_today
    )
  order by member.membership_end_date, member.id;
$function$;

revoke all on function public.get_expiry_email_candidates(date)
  from public, anon, authenticated;
grant execute on function public.get_expiry_email_candidates(date)
  to service_role;

select cron.unschedule(jobid)
from cron.job
where jobname = 'gym-send-expiry-emails';

select cron.schedule(
  'gym-send-expiry-emails',
  '30 3 * * *',
  $cron$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'project_url'
      ) || '/functions/v1/send-expiry-emails',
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
