create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (name in ('Monthly', '3 Months', '6 Months', '1 Year')),
  duration_months integer not null check (duration_months between 1 and 120),
  price numeric(12, 2) not null default 0 check (price >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.membership_plans enable row level security;

create policy "Gym admins can read membership plans"
  on public.membership_plans for select to authenticated
  using ((select public.is_gym_admin()));

create policy "Gym admins can update membership plans"
  on public.membership_plans for update to authenticated
  using ((select public.is_gym_admin()))
  with check ((select public.is_gym_admin()));

grant select, update on public.membership_plans to authenticated;

create trigger membership_plans_set_updated_at
  before update on public.membership_plans
  for each row execute function public.set_updated_at();

insert into public.membership_plans (name, duration_months, price)
values
  ('Monthly', 1, 0),
  ('3 Months', 3, 0),
  ('6 Months', 6, 0),
  ('1 Year', 12, 0)
on conflict (name) do nothing;

create sequence public.payment_receipt_seq;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique default
    ('GYM-R-' || lpad(nextval('public.payment_receipt_seq')::text, 8, '0')),
  member_id uuid references public.members (id) on delete set null,
  member_name text not null check (length(trim(member_name)) between 1 and 120),
  roll_number text not null,
  membership_plan text not null,
  membership_start_date date not null,
  membership_end_date date not null,
  amount numeric(12, 2) not null check (amount > 0),
  payment_date date not null default current_date,
  method text not null check (method in ('cash', 'upi', 'card', 'bank_transfer', 'other')),
  notes text check (notes is null or length(notes) <= 280),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  check (membership_end_date >= membership_start_date)
);

create index payments_date_idx
  on public.payments (payment_date desc);
create index payments_member_period_idx
  on public.payments (member_id, membership_start_date, membership_end_date, payment_date desc);

create or replace function public.sync_member_payment_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  recorded_total numeric;
begin
  if new.membership_plan is distinct from old.membership_plan
    or new.membership_start_date is distinct from old.membership_start_date
    or new.membership_end_date is distinct from old.membership_end_date
    or new.membership_fees is distinct from old.membership_fees then
    select coalesce(sum(payment.amount), 0)
    into recorded_total
    from public.payments as payment
    where payment.member_id = new.id
      and payment.membership_plan = new.membership_plan
      and payment.membership_start_date = new.membership_start_date
      and payment.membership_end_date = new.membership_end_date;

    new.payment_status := case
      when recorded_total >= new.membership_fees then 'paid'
      else 'pending'
    end;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_member_payment_status() from public;

create trigger members_reconcile_payment_status
  before update of membership_plan, membership_start_date, membership_end_date, membership_fees
  on public.members
  for each row execute function public.sync_member_payment_status();

alter table public.payments enable row level security;

create policy "Gym admins can read payments"
  on public.payments for select to authenticated
  using ((select public.is_gym_admin()));

grant select on public.payments to authenticated;

create or replace function public.get_payment_balances(
  p_search text default '',
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  member_id uuid,
  roll_number text,
  full_name text,
  phone_number text,
  membership_plan text,
  membership_start_date date,
  membership_end_date date,
  membership_fees numeric,
  payment_status text,
  total_paid numeric,
  balance_due numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    member.id,
    member.roll_number,
    member.full_name,
    member.phone_number,
    member.membership_plan,
    member.membership_start_date,
    member.membership_end_date,
    member.membership_fees::numeric,
    member.payment_status,
    coalesce(sum(payment.amount), 0)::numeric,
    case
      when member.payment_status = 'paid' and coalesce(sum(payment.amount), 0) = 0 then 0::numeric
      else greatest(member.membership_fees - coalesce(sum(payment.amount), 0), 0)::numeric
    end
  from public.members as member
  left join public.payments as payment
    on payment.member_id = member.id
    and payment.membership_start_date = member.membership_start_date
    and payment.membership_end_date = member.membership_end_date
    and payment.membership_plan = member.membership_plan
  where coalesce(trim(p_search), '') = ''
    or strpos(lower(member.full_name), lower(trim(p_search))) > 0
    or strpos(lower(member.roll_number), lower(trim(p_search))) > 0
    or strpos(lower(member.phone_number), lower(trim(p_search))) > 0
    or strpos(lower(coalesce(member.email, '')), lower(trim(p_search))) > 0
  group by member.id
  order by member.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.get_payment_balances(text, integer, integer) from public;
grant execute on function public.get_payment_balances(text, integer, integer) to authenticated;

create or replace function public.get_payment_summary(p_as_of date default current_date)
returns table (
  pending_fees numeric,
  collected_today numeric,
  monthly_revenue numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with member_balances as (
    select
      case
        when member.payment_status = 'paid' and coalesce(sum(payment.amount), 0) = 0 then 0::numeric
        else greatest(member.membership_fees - coalesce(sum(payment.amount), 0), 0)::numeric
      end as balance_due
    from public.members as member
    left join public.payments as payment
      on payment.member_id = member.id
      and payment.membership_start_date = member.membership_start_date
      and payment.membership_end_date = member.membership_end_date
      and payment.membership_plan = member.membership_plan
    group by member.id
  ),
  report_date as (
    select coalesce(p_as_of, current_date) as value
  )
  select
    coalesce((select sum(balance_due) from member_balances), 0)::numeric,
    coalesce((
      select sum(payment.amount)
      from public.payments as payment
      cross join report_date
      where payment.payment_date = report_date.value
    ), 0)::numeric,
    coalesce((
      select sum(payment.amount)
      from public.payments as payment
      cross join report_date
      where payment.payment_date >= date_trunc('month', report_date.value)::date
        and payment.payment_date < (date_trunc('month', report_date.value) + interval '1 month')::date
    ), 0)::numeric;
$$;

revoke all on function public.get_payment_summary(date) from public;
grant execute on function public.get_payment_summary(date) to authenticated;

create or replace function public.get_daily_payment_collections(p_month date)
returns table (
  payment_date date,
  total_amount numeric,
  payment_count bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    payment.payment_date,
    sum(payment.amount)::numeric,
    count(*)::bigint
  from public.payments as payment
  where payment.payment_date >= date_trunc('month', coalesce(p_month, current_date))::date
    and payment.payment_date < (date_trunc('month', coalesce(p_month, current_date)) + interval '1 month')::date
  group by payment.payment_date
  order by payment.payment_date desc;
$$;

revoke all on function public.get_daily_payment_collections(date) from public;
grant execute on function public.get_daily_payment_collections(date) to authenticated;

create or replace function public.get_monthly_payment_revenue(p_month_count integer default 6)
returns table (
  month_start date,
  total_amount numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with month_range as (
    select generate_series(
      date_trunc('month', current_date)
        - ((greatest(least(coalesce(p_month_count, 6), 12), 1) - 1) * interval '1 month'),
      date_trunc('month', current_date),
      interval '1 month'
    )::date as start_date
  )
  select
    month_range.start_date,
    coalesce(sum(payment.amount), 0)::numeric
  from month_range
  left join public.payments as payment
    on payment.payment_date >= month_range.start_date
    and payment.payment_date < (month_range.start_date + interval '1 month')::date
  group by month_range.start_date
  order by month_range.start_date;
$$;

revoke all on function public.get_monthly_payment_revenue(integer) from public;
grant execute on function public.get_monthly_payment_revenue(integer) to authenticated;

create or replace function public.record_member_payment(
  p_member_id uuid,
  p_amount numeric(12, 2),
  p_payment_date date default current_date,
  p_method text default 'cash',
  p_notes text default null
)
returns table (
  payment_id uuid,
  receipt_number text,
  member_id uuid,
  member_name text,
  roll_number text,
  membership_plan text,
  membership_start_date date,
  membership_end_date date,
  amount numeric,
  payment_date date,
  method text,
  notes text,
  balance_due numeric
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  target_member public.members%rowtype;
  paid_amount numeric(12, 2);
  outstanding numeric(12, 2);
  saved_payment public.payments%rowtype;
begin
  if auth.uid() is null or not coalesce(public.is_gym_admin(), false) then
    raise exception 'Only a gym administrator can record a payment.'
      using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero.'
      using errcode = '22023';
  end if;

  if p_payment_date is null then
    raise exception 'Payment date is required.'
      using errcode = '22023';
  end if;

  if p_method is null or p_method not in ('cash', 'upi', 'card', 'bank_transfer', 'other') then
    raise exception 'Choose a valid payment method.'
      using errcode = '22023';
  end if;

  if length(trim(coalesce(p_notes, ''))) > 280 then
    raise exception 'Payment notes cannot exceed 280 characters.'
      using errcode = '22023';
  end if;

  select member.*
  into target_member
  from public.members as member
  where member.id = p_member_id
  for update;

  if not found then
    raise exception 'The selected member no longer exists.'
      using errcode = 'P0002';
  end if;

  select coalesce(sum(payment.amount), 0)::numeric(12, 2)
  into paid_amount
  from public.payments as payment
  where payment.member_id = target_member.id
    and payment.membership_start_date = target_member.membership_start_date
    and payment.membership_end_date = target_member.membership_end_date
    and payment.membership_plan = target_member.membership_plan;

  if target_member.payment_status = 'paid' and paid_amount = 0 then
    raise exception 'This member has no outstanding balance.'
      using errcode = '22023';
  end if;

  outstanding := greatest(target_member.membership_fees - paid_amount, 0);
  if outstanding <= 0 then
    raise exception 'This member has no outstanding balance.'
      using errcode = '22023';
  end if;

  if p_amount > outstanding then
    raise exception 'Payment exceeds the outstanding balance of %.', outstanding
      using errcode = '22023';
  end if;

  insert into public.payments (
    member_id,
    member_name,
    roll_number,
    membership_plan,
    membership_start_date,
    membership_end_date,
    amount,
    payment_date,
    method,
    notes,
    created_by
  )
  values (
    target_member.id,
    target_member.full_name,
    target_member.roll_number,
    target_member.membership_plan,
    target_member.membership_start_date,
    target_member.membership_end_date,
    p_amount,
    p_payment_date,
    p_method,
    nullif(trim(p_notes), ''),
    auth.uid()
  )
  returning * into saved_payment;

  update public.members
  set payment_status = case
    when paid_amount + saved_payment.amount >= target_member.membership_fees then 'paid'
    else 'pending'
  end
  where id = target_member.id;

  return query
  select
    saved_payment.id,
    saved_payment.receipt_number,
    saved_payment.member_id,
    saved_payment.member_name,
    saved_payment.roll_number,
    saved_payment.membership_plan,
    saved_payment.membership_start_date,
    saved_payment.membership_end_date,
    saved_payment.amount::numeric,
    saved_payment.payment_date,
    saved_payment.method,
    saved_payment.notes,
    greatest(target_member.membership_fees - paid_amount - saved_payment.amount, 0)::numeric;
end;
$$;

revoke all on function public.record_member_payment(uuid, numeric, date, text, text) from public;
grant execute on function public.record_member_payment(uuid, numeric, date, text, text) to authenticated;
