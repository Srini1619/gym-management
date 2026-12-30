-- 1. Gym capacity setting for Live Floor Crowd Meter
alter table public.gym_public_settings
  add column if not exists gym_capacity integer not null default 40;

alter table public.gym_public_settings
  drop constraint if exists gym_public_settings_capacity_check,
  add constraint gym_public_settings_capacity_check
    check (gym_capacity between 1 and 2000);

revoke all on public.gym_public_settings from anon;
grant select (id, upi_id, upi_payee_name, razorpay_enabled, razorpay_key_id, gym_capacity)
  on public.gym_public_settings to anon;
grant select, insert, update on public.gym_public_settings to authenticated;

-- 2. Public Live Gym Floor Crowd Meter RPC (counts only, zero member PII)
create or replace function public.get_live_crowd_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_capacity integer := 40;
  v_inside integer := 0;
  v_today_total integer := 0;
  v_hourly jsonb := '[]'::jsonb;
begin
  select coalesce(s.gym_capacity, 40)
  into v_capacity
  from public.gym_public_settings as s
  where s.id is true;

  select
    count(*) filter (
      where ar.attendance_date = v_today
        and ar.status = 'present'
        and ar.check_in_at is not null
        and ar.check_out_at is null
    )::integer,
    count(*) filter (
      where ar.attendance_date = v_today
        and ar.status = 'present'
    )::integer
  into v_inside, v_today_total
  from public.attendance_records as ar
  where ar.attendance_date = v_today;

  with hours as (
    select generate_series(5, 22) as hr
  ),
  counts as (
    select
      extract(hour from (ar.check_in_at at time zone 'Asia/Kolkata'))::integer as hr,
      count(*)::integer as visits
    from public.attendance_records as ar
    where ar.check_in_at is not null
      and ar.attendance_date >= v_today - 30
    group by 1
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'hour', h.hr,
      'visits', coalesce(c.visits, 0)
    ) order by h.hr
  ), '[]'::jsonb)
  into v_hourly
  from hours as h
  left join counts as c on c.hr = h.hr;

  return jsonb_build_object(
    'capacity', greatest(coalesce(v_capacity, 40), 1),
    'currently_inside', coalesce(v_inside, 0),
    'today_total', coalesce(v_today_total, 0),
    'hourly_traffic', v_hourly,
    'as_of', now()
  );
end;
$$;

revoke all on function public.get_live_crowd_status() from public;
grant execute on function public.get_live_crowd_status() to anon, authenticated;

-- 3. Consistency Streak Leaderboard (authenticated only, zero phone/email)
create or replace function public.get_streak_leaderboard(p_limit integer default 10)
returns table (
  member_id uuid,
  display_name text,
  roll_number text,
  visits_30d integer,
  current_streak integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with today_ist as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  ),
  recent_days as (
    select
      ar.member_id,
      ar.attendance_date,
      count(*) over (partition by ar.member_id) as visits_30d
    from public.attendance_records as ar
    cross join today_ist
    where ar.status = 'present'
      and ar.attendance_date >= today_ist.d - 29
      and ar.attendance_date <= today_ist.d
    group by ar.member_id, ar.attendance_date
  ),
  streaks as (
    select
      rd.member_id,
      rd.attendance_date,
      rd.visits_30d,
      rd.attendance_date - (row_number() over (partition by rd.member_id order by rd.attendance_date))::integer as grp
    from recent_days as rd
  ),
  current_streaks as (
    select
      s.member_id,
      max(s.visits_30d)::integer as visits_30d,
      coalesce(max(grp_len) filter (where max_d >= today_ist.d - 1), 0)::integer as current_streak
    from (
      select
        member_id,
        grp,
        visits_30d,
        count(*)::integer as grp_len,
        max(attendance_date) as max_d
      from streaks
      group by member_id, grp, visits_30d
    ) as s
    cross join today_ist
    group by s.member_id
  )
  select
    m.id as member_id,
    split_part(trim(m.full_name), ' ', 1) as display_name,
    m.roll_number,
    cs.visits_30d,
    cs.current_streak
  from current_streaks as cs
  join public.members as m on m.id = cs.member_id
  order by cs.current_streak desc, cs.visits_30d desc, m.full_name asc
  limit least(greatest(coalesce(p_limit, 10), 1), 25);
$$;

revoke all on function public.get_streak_leaderboard(integer) from public;
grant execute on function public.get_streak_leaderboard(integer) to authenticated;

-- 4. Workout & Diet Plans assigned by Admin -> Member Portal
create table if not exists public.member_fitness_plans (
  member_id uuid primary key references public.members (id) on delete cascade,
  goal text not null default 'General Fitness' check (length(trim(goal)) between 2 and 80),
  split_name text not null default 'Full Body' check (length(trim(split_name)) between 2 and 80),
  workout_days jsonb not null default '[]'::jsonb,
  diet_notes text check (diet_notes is null or length(diet_notes) <= 3000),
  coach_tip text check (coach_tip is null or length(coach_tip) <= 600),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.member_fitness_plans enable row level security;

drop policy if exists "Admins manage fitness plans" on public.member_fitness_plans;
create policy "Admins manage fitness plans"
  on public.member_fitness_plans for all to authenticated
  using ((select public.is_gym_admin()))
  with check ((select public.is_gym_admin()));

drop policy if exists "Members read own fitness plan" on public.member_fitness_plans;
create policy "Members read own fitness plan"
  on public.member_fitness_plans for select to authenticated
  using (
    exists (
      select 1 from public.members as m
      where m.id = member_fitness_plans.member_id
        and m.auth_user_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.member_fitness_plans to authenticated;

-- Daily workout checklist completion logs
create table if not exists public.member_workout_logs (
  member_id uuid not null references public.members (id) on delete cascade,
  log_date date not null default current_date,
  completed_keys text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (member_id, log_date)
);

alter table public.member_workout_logs enable row level security;

drop policy if exists "Admins read workout logs" on public.member_workout_logs;
create policy "Admins read workout logs"
  on public.member_workout_logs for select to authenticated
  using ((select public.is_gym_admin()));

drop policy if exists "Members manage own workout logs" on public.member_workout_logs;
create policy "Members manage own workout logs"
  on public.member_workout_logs for all to authenticated
  using (
    exists (
      select 1 from public.members as m
      where m.id = member_workout_logs.member_id
        and m.auth_user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.members as m
      where m.id = member_workout_logs.member_id
        and m.auth_user_id = (select auth.uid())
    )
  );

grant select, insert, update on public.member_workout_logs to authenticated;

-- 5. Body Progress Tracker (Weight / Waist / PR logs)
create table if not exists public.member_progress_logs (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  log_date date not null default current_date,
  weight_kg numeric(5, 2) check (weight_kg is null or (weight_kg between 20 and 350)),
  waist_cm numeric(5, 2) check (waist_cm is null or (waist_cm between 40 and 250)),
  bench_kg numeric(5, 2) check (bench_kg is null or (bench_kg between 0 and 500)),
  squat_kg numeric(5, 2) check (squat_kg is null or (squat_kg between 0 and 600)),
  deadlift_kg numeric(5, 2) check (deadlift_kg is null or (deadlift_kg between 0 and 700)),
  notes text check (notes is null or length(notes) <= 300),
  created_at timestamptz not null default now()
);

create index if not exists member_progress_logs_member_date_idx
  on public.member_progress_logs (member_id, log_date desc);

alter table public.member_progress_logs enable row level security;

drop policy if exists "Admins read progress logs" on public.member_progress_logs;
create policy "Admins read progress logs"
  on public.member_progress_logs for select to authenticated
  using ((select public.is_gym_admin()));

drop policy if exists "Members manage own progress logs" on public.member_progress_logs;
create policy "Members manage own progress logs"
  on public.member_progress_logs for all to authenticated
  using (
    exists (
      select 1 from public.members as m
      where m.id = member_progress_logs.member_id
        and m.auth_user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.members as m
      where m.id = member_progress_logs.member_id
        and m.auth_user_id = (select auth.uid())
    )
  );

grant select, insert, delete on public.member_progress_logs to authenticated;

-- 6. One-Tap Public Renewal RPC (/renew/:memberId) — zero phone/email leak
create or replace function public.get_public_renewal_info(p_member_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_member public.members%rowtype;
  v_plans jsonb;
begin
  if p_member_id is null then
    return null;
  end if;

  select * into v_member
  from public.members
  where id = p_member_id;

  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'duration_months', p.duration_months,
      'price', p.price
    ) order by p.duration_months asc
  ), '[]'::jsonb)
  into v_plans
  from public.membership_plans as p;

  return jsonb_build_object(
    'member', jsonb_build_object(
      'id', v_member.id,
      'full_name', v_member.full_name,
      'roll_number', v_member.roll_number,
      'membership_plan', v_member.membership_plan,
      'membership_start_date', v_member.membership_start_date,
      'membership_end_date', v_member.membership_end_date
    ),
    'plans', v_plans
  );
end;
$$;

revoke all on function public.get_public_renewal_info(uuid) from public;
grant execute on function public.get_public_renewal_info(uuid) to anon, authenticated;

-- Allow Razorpay orders for one-tap 'renewal' as well as 'join' and 'member_dues'
alter table public.razorpay_payment_orders
  drop constraint if exists razorpay_payment_orders_order_type_check,
  add constraint razorpay_payment_orders_order_type_check
    check (order_type in ('join', 'member_dues', 'renewal'));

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
  v_start_date date;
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
    v_start_date := coalesce(v_order.preferred_start_date, current_date);
    v_end_date := (v_start_date + make_interval(months => coalesce(v_order.duration_months, 1)))::date;

    insert into public.members (
      full_name, phone_number, email, join_date,
      membership_plan, membership_start_date, membership_end_date,
      membership_fees, payment_status
    )
    values (
      v_order.full_name, v_order.phone_number, v_order.email, current_date,
      v_order.preferred_plan, v_start_date, v_end_date,
      v_order.amount, 'paid'
    )
    returning * into v_member;

    insert into public.payments (
      member_id, member_name, roll_number, membership_plan,
      membership_start_date, membership_end_date, amount, payment_date,
      method, transaction_id, notes, created_by
    )
    values (
      v_member.id, v_member.full_name, v_member.roll_number, v_member.membership_plan,
      v_member.membership_start_date, v_member.membership_end_date, v_order.amount, current_date,
      'upi', trim(p_razorpay_payment_id),
      'Auto-verified via Razorpay: ' || trim(p_razorpay_payment_id), null
    )
    returning * into v_payment;

  elsif v_order.order_type = 'renewal' then
    select * into v_member
    from public.members
    where id = v_order.member_id
    for update;

    if not found then
      raise exception 'Member for renewal order was not found.' using errcode = 'P0002';
    end if;

    v_start_date := greatest(v_member.membership_end_date + 1, current_date);
    v_end_date := (v_start_date + make_interval(months => coalesce(v_order.duration_months, 1)))::date;

    update public.members
    set membership_plan = coalesce(v_order.preferred_plan, v_member.membership_plan),
        membership_start_date = v_start_date,
        membership_end_date = v_end_date,
        membership_fees = v_order.amount,
        payment_status = 'paid'
    where id = v_member.id
    returning * into v_member;

    insert into public.payments (
      member_id, member_name, roll_number, membership_plan,
      membership_start_date, membership_end_date, amount, payment_date,
      method, transaction_id, notes, created_by
    )
    values (
      v_member.id, v_member.full_name, v_member.roll_number, v_member.membership_plan,
      v_member.membership_start_date, v_member.membership_end_date, v_order.amount, current_date,
      'upi', trim(p_razorpay_payment_id),
      'Auto-verified renewal via Razorpay: ' || trim(p_razorpay_payment_id), null
    )
    returning * into v_payment;

  else
    select * into v_member
    from public.members
    where id = v_order.member_id
    for update;

    if not found then
      raise exception 'Member for Razorpay order was not found.' using errcode = 'P0002';
    end if;

    select coalesce(sum(payment.amount), 0)::numeric(12, 2)
    into v_paid_before
    from public.payments as payment
    where payment.member_id = v_member.id
      and payment.membership_plan = v_member.membership_plan
      and payment.membership_start_date = v_member.membership_start_date
      and payment.membership_end_date = v_member.membership_end_date;

    insert into public.payments (
      member_id, member_name, roll_number, membership_plan,
      membership_start_date, membership_end_date, amount, payment_date,
      method, transaction_id, notes, created_by
    )
    values (
      v_member.id, v_member.full_name, v_member.roll_number, v_member.membership_plan,
      v_member.membership_start_date, v_member.membership_end_date, v_order.amount, current_date,
      'upi', trim(p_razorpay_payment_id),
      'Auto-verified via Razorpay: ' || trim(p_razorpay_payment_id), null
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
