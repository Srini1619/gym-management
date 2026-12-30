alter table public.gym_public_settings
  add column if not exists razorpay_enabled boolean not null default false,
  add column if not exists razorpay_key_id text;

alter table public.gym_public_settings
  drop constraint if exists gym_public_settings_razorpay_key_id_check,
  drop constraint if exists gym_public_settings_razorpay_pair_check,
  add constraint gym_public_settings_razorpay_key_id_check
    check (razorpay_key_id is null or razorpay_key_id ~ '^rzp_(test|live)_[A-Za-z0-9]+$'),
  add constraint gym_public_settings_razorpay_pair_check
    check (not razorpay_enabled or razorpay_key_id is not null);

revoke all on public.gym_public_settings from anon;
grant select (upi_id, upi_payee_name, razorpay_enabled, razorpay_key_id)
  on public.gym_public_settings to anon;
grant select, insert, update on public.gym_public_settings to authenticated;

alter table public.payments
  alter column created_by drop not null;

create table if not exists public.razorpay_payment_orders (
  id uuid primary key default gen_random_uuid(),
  order_type text not null check (order_type in ('join', 'member_dues')),
  razorpay_order_id text not null unique,
  razorpay_payment_id text unique,
  member_id uuid references public.members (id) on delete set null,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  phone_number text not null check (phone_number ~ '^[+0-9(). -]{7,30}$'),
  email text,
  emergency_contact text,
  preferred_plan text references public.membership_plans (name) on delete restrict,
  duration_months integer check (duration_months is null or duration_months between 1 and 120),
  preferred_start_date date,
  amount numeric(12, 2) not null check (amount > 0),
  message text check (message is null or length(trim(message)) <= 2000),
  status text not null default 'created' check (status in ('created', 'paid', 'failed')),
  linked_payment_id uuid references public.payments (id) on delete set null,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists razorpay_payment_orders_status_created_idx
  on public.razorpay_payment_orders (status, created_at desc);
create index if not exists razorpay_payment_orders_member_idx
  on public.razorpay_payment_orders (member_id, created_at desc);

alter table public.razorpay_payment_orders enable row level security;

drop policy if exists "Gym admins can read Razorpay orders"
  on public.razorpay_payment_orders;
create policy "Gym admins can read Razorpay orders"
  on public.razorpay_payment_orders for select to authenticated
  using ((select public.is_gym_admin()));

drop policy if exists "Members can read their own Razorpay orders"
  on public.razorpay_payment_orders;
create policy "Members can read their own Razorpay orders"
  on public.razorpay_payment_orders for select to authenticated
  using (
    exists (
      select 1
      from public.members as member
      where member.id = razorpay_payment_orders.member_id
        and member.auth_user_id = (select auth.uid())
    )
  );

revoke all on public.razorpay_payment_orders from public, anon, authenticated;
grant select on public.razorpay_payment_orders to authenticated;

create or replace function public.complete_razorpay_payment(
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_amount_paise bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.razorpay_payment_orders%rowtype;
  v_member public.members%rowtype;
  v_payment public.payments%rowtype;
  v_paid_before numeric(12, 2);
  v_expected_paise bigint;
  v_end_date date;
begin
  if coalesce(trim(p_razorpay_order_id), '') = ''
    or coalesce(trim(p_razorpay_payment_id), '') = '' then
    raise exception 'Missing Razorpay order or payment ID.'
      using errcode = '22023';
  end if;

  select *
  into v_order
  from public.razorpay_payment_orders
  where razorpay_order_id = trim(p_razorpay_order_id)
  for update;

  if not found then
    return jsonb_build_object('status', 'order_not_found');
  end if;

  if v_order.status = 'paid' then
    return jsonb_build_object(
      'status', 'already_paid',
      'order_type', v_order.order_type,
      'member_id', v_order.member_id,
      'payment_id', v_order.linked_payment_id
    );
  end if;

  v_expected_paise := round(v_order.amount * 100)::bigint;
  if p_amount_paise is null or p_amount_paise < v_expected_paise then
    raise exception 'Paid amount does not match expected order amount.'
      using errcode = '22023';
  end if;

  if v_order.order_type = 'join' then
    v_end_date := (
      coalesce(v_order.preferred_start_date, current_date)
      + make_interval(months => coalesce(v_order.duration_months, 1))
    )::date;

    insert into public.members (
      full_name,
      phone_number,
      email,
      join_date,
      membership_plan,
      membership_start_date,
      membership_end_date,
      membership_fees,
      payment_status
    )
    values (
      v_order.full_name,
      v_order.phone_number,
      v_order.email,
      current_date,
      v_order.preferred_plan,
      coalesce(v_order.preferred_start_date, current_date),
      v_end_date,
      v_order.amount,
      'paid'
    )
    returning * into v_member;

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
      transaction_id,
      notes,
      created_by
    )
    values (
      v_member.id,
      v_member.full_name,
      v_member.roll_number,
      v_member.membership_plan,
      v_member.membership_start_date,
      v_member.membership_end_date,
      v_order.amount,
      current_date,
      'upi',
      trim(p_razorpay_payment_id),
      'Auto-verified via Razorpay: ' || trim(p_razorpay_payment_id),
      null
    )
    returning * into v_payment;
  else
    select *
    into v_member
    from public.members
    where id = v_order.member_id
    for update;

    if not found then
      raise exception 'Member for Razorpay order was not found.'
        using errcode = 'P0002';
    end if;

    select coalesce(sum(payment.amount), 0)::numeric(12, 2)
    into v_paid_before
    from public.payments as payment
    where payment.member_id = v_member.id
      and payment.membership_plan = v_member.membership_plan
      and payment.membership_start_date = v_member.membership_start_date
      and payment.membership_end_date = v_member.membership_end_date;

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
      transaction_id,
      notes,
      created_by
    )
    values (
      v_member.id,
      v_member.full_name,
      v_member.roll_number,
      v_member.membership_plan,
      v_member.membership_start_date,
      v_member.membership_end_date,
      v_order.amount,
      current_date,
      'upi',
      trim(p_razorpay_payment_id),
      'Auto-verified via Razorpay: ' || trim(p_razorpay_payment_id),
      null
    )
    returning * into v_payment;

    update public.members
    set payment_status = case
      when v_paid_before + v_order.amount >= v_member.membership_fees then 'paid'
      else 'pending'
    end
    where id = v_member.id;
  end if;

  update public.razorpay_payment_orders
  set status = 'paid',
      razorpay_payment_id = trim(p_razorpay_payment_id),
      member_id = v_member.id,
      linked_payment_id = v_payment.id,
      paid_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'status', 'paid',
    'order_type', v_order.order_type,
    'member_id', v_member.id,
    'roll_number', v_member.roll_number,
    'payment_id', v_payment.id,
    'receipt_number', v_payment.receipt_number
  );
exception
  when unique_violation then
    return jsonb_build_object('status', 'already_paid');
end;
$$;

revoke all on function public.complete_razorpay_payment(text, text, bigint)
  from public, anon, authenticated;
grant execute on function public.complete_razorpay_payment(text, text, bigint)
  to service_role;

create or replace function public.get_payment_method_totals(p_as_of date default current_date)
returns table (
  cash_today numeric,
  cash_month numeric,
  cash_count bigint,
  upi_today numeric,
  upi_month numeric,
  upi_count bigint,
  other_month numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with report_date as (
    select coalesce(p_as_of, current_date) as value
  )
  select
    coalesce(sum(payment.amount) filter (
      where payment.method = 'cash' and payment.payment_date = report_date.value
    ), 0)::numeric,
    coalesce(sum(payment.amount) filter (
      where payment.method = 'cash'
        and payment.payment_date >= date_trunc('month', report_date.value)::date
        and payment.payment_date < (date_trunc('month', report_date.value) + interval '1 month')::date
    ), 0)::numeric,
    count(*) filter (
      where payment.method = 'cash'
        and payment.payment_date >= date_trunc('month', report_date.value)::date
        and payment.payment_date < (date_trunc('month', report_date.value) + interval '1 month')::date
    )::bigint,
    coalesce(sum(payment.amount) filter (
      where payment.method = 'upi' and payment.payment_date = report_date.value
    ), 0)::numeric,
    coalesce(sum(payment.amount) filter (
      where payment.method = 'upi'
        and payment.payment_date >= date_trunc('month', report_date.value)::date
        and payment.payment_date < (date_trunc('month', report_date.value) + interval '1 month')::date
    ), 0)::numeric,
    count(*) filter (
      where payment.method = 'upi'
        and payment.payment_date >= date_trunc('month', report_date.value)::date
        and payment.payment_date < (date_trunc('month', report_date.value) + interval '1 month')::date
    )::bigint,
    coalesce(sum(payment.amount) filter (
      where payment.method not in ('cash', 'upi')
        and payment.payment_date >= date_trunc('month', report_date.value)::date
        and payment.payment_date < (date_trunc('month', report_date.value) + interval '1 month')::date
    ), 0)::numeric
  from report_date
  left join public.payments as payment on true
  group by report_date.value;
$$;

revoke all on function public.get_payment_method_totals(date) from public;
grant execute on function public.get_payment_method_totals(date) to authenticated;
