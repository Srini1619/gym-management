alter table public.gym_public_settings
  add column if not exists upi_id text,
  add column if not exists upi_payee_name text;

alter table public.gym_public_settings
  drop constraint if exists gym_public_settings_upi_id_check,
  drop constraint if exists gym_public_settings_upi_payee_name_check,
  drop constraint if exists gym_public_settings_upi_pair_check,
  add constraint gym_public_settings_upi_id_check
    check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,256}@[A-Za-z0-9.-]{2,64}$'),
  add constraint gym_public_settings_upi_payee_name_check
    check (upi_payee_name is null or length(trim(upi_payee_name)) between 2 and 100),
  add constraint gym_public_settings_upi_pair_check
    check ((upi_id is null) = (upi_payee_name is null));

drop policy if exists "Public can read UPI settings" on public.gym_public_settings;
create policy "Public can read UPI settings"
  on public.gym_public_settings for select to anon, authenticated
  using (id is true);

revoke all on public.gym_public_settings from anon;
grant select (upi_id, upi_payee_name) on public.gym_public_settings to anon;
grant select, insert, update on public.gym_public_settings to authenticated;

alter table public.member_inquiries
  add column if not exists payment_method text not null default 'cash';

alter table public.member_inquiries
  drop constraint if exists member_inquiries_payment_method_check,
  add constraint member_inquiries_payment_method_check
    check (payment_method = 'cash');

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
  emergency_contact,
  payment_method
) on public.member_inquiries to anon, authenticated;
grant select, update on public.member_inquiries to authenticated;

alter table public.payments
  add column if not exists transaction_id text;

create unique index if not exists payments_transaction_id_unique_idx
  on public.payments (transaction_id)
  where transaction_id is not null;

create table if not exists public.upi_join_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null
    check (length(trim(full_name)) between 2 and 120),
  phone_number text not null
    check (phone_number ~ '^\+[1-9][0-9]{7,14}$'),
  email text
    check (
      email is null
      or (
        length(trim(email)) between 3 and 254
        and email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      )
    ),
  emergency_contact text
    check (
      emergency_contact is null
      or emergency_contact ~ '^\+[1-9][0-9]{7,14}$'
    ),
  preferred_plan text not null
    references public.membership_plans (name) on delete restrict,
  duration_months integer not null check (duration_months between 1 and 120),
  preferred_start_date date not null,
  amount numeric(12, 2) not null check (amount > 0),
  transaction_id text not null unique
    check (transaction_id ~ '^[0-9]{12}$'),
  message text check (message is null or length(trim(message)) <= 2000),
  whatsapp_consent boolean not null check (whatsapp_consent),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined')),
  linked_member_id uuid references public.members (id) on delete set null,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists upi_join_requests_pending_created_at_idx
  on public.upi_join_requests (created_at)
  where status = 'pending';

alter table public.upi_join_requests enable row level security;

drop policy if exists "Gym admins can read UPI join requests"
  on public.upi_join_requests;
create policy "Gym admins can read UPI join requests"
  on public.upi_join_requests for select to authenticated
  using ((select public.is_gym_admin()));

revoke all on public.upi_join_requests from public, anon, authenticated;
grant select on public.upi_join_requests to authenticated;

create or replace function public.submit_upi_join_request(
  p_full_name text,
  p_phone_number text,
  p_email text,
  p_emergency_contact text,
  p_preferred_plan text,
  p_preferred_start_date date,
  p_transaction_id text,
  p_message text,
  p_whatsapp_consent boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_full_name text := trim(coalesce(p_full_name, ''));
  v_phone_number text := trim(coalesce(p_phone_number, ''));
  v_email text := nullif(trim(coalesce(p_email, '')), '');
  v_emergency_contact text := nullif(trim(coalesce(p_emergency_contact, '')), '');
  v_transaction_id text := trim(coalesce(p_transaction_id, ''));
  v_message text := nullif(trim(coalesce(p_message, '')), '');
  v_price numeric(12, 2);
  v_duration_months integer;
  v_recent_requests integer;
  v_request_id uuid;
begin
  if length(v_full_name) not between 2 and 120 then
    raise exception 'Enter a name between 2 and 120 characters.'
      using errcode = '22023';
  end if;
  if v_phone_number !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Enter a valid WhatsApp phone number with country code.'
      using errcode = '22023';
  end if;
  if v_email is not null and (
    length(v_email) > 254
    or v_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ) then
    raise exception 'Enter a valid email address.'
      using errcode = '22023';
  end if;
  if v_emergency_contact is not null
    and v_emergency_contact !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'Enter a valid emergency contact with country code.'
      using errcode = '22023';
  end if;
  if p_preferred_start_date is null or p_preferred_start_date < current_date then
    raise exception 'Choose today or a future membership start date.'
      using errcode = '22023';
  end if;
  if v_transaction_id !~ '^[0-9]{12}$' then
    raise exception 'Enter the 12-digit UPI transaction ID / UTR.'
      using errcode = '22023';
  end if;
  if length(coalesce(v_message, '')) > 2000 then
    raise exception 'Keep notes to 2,000 characters or fewer.'
      using errcode = '22023';
  end if;
  if p_whatsapp_consent is distinct from true then
    raise exception 'WhatsApp confirmation consent is required.'
      using errcode = '22023';
  end if;

  select plan.price, plan.duration_months
  into v_price, v_duration_months
  from public.membership_plans as plan
  where plan.name = trim(coalesce(p_preferred_plan, ''));

  if not found or v_price is null or v_price <= 0 then
    raise exception 'Choose a membership plan with a configured price.'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_phone_number));
  select count(*)::integer
  into v_recent_requests
  from public.upi_join_requests as request
  where request.phone_number = v_phone_number
    and request.created_at >= now() - interval '24 hours';

  if v_recent_requests >= 5 then
    raise exception 'Too many UPI submissions for this phone. Contact the gym team.'
      using errcode = '22023';
  end if;

  insert into public.upi_join_requests (
    full_name,
    phone_number,
    email,
    emergency_contact,
    preferred_plan,
    duration_months,
    preferred_start_date,
    amount,
    transaction_id,
    message,
    whatsapp_consent
  )
  values (
    v_full_name,
    v_phone_number,
    v_email,
    v_emergency_contact,
    trim(p_preferred_plan),
    v_duration_months,
    p_preferred_start_date,
    v_price,
    v_transaction_id,
    v_message,
    true
  )
  returning id into v_request_id;

  return jsonb_build_object(
    'request_id', v_request_id,
    'amount', v_price
  );
exception
  when unique_violation then
    raise exception 'This UPI transaction ID has already been submitted.'
      using errcode = '23505';
end;
$$;

revoke all on function public.submit_upi_join_request(
  text, text, text, text, text, date, text, text, boolean
) from public;
grant execute on function public.submit_upi_join_request(
  text, text, text, text, text, date, text, text, boolean
) to anon, authenticated;

create or replace function public.review_upi_join_request(
  p_request_id uuid,
  p_approve boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.upi_join_requests%rowtype;
  v_member public.members%rowtype;
  v_payment public.payments%rowtype;
  v_end_date date;
begin
  if auth.uid() is null or not coalesce(public.is_gym_admin(), false) then
    raise exception 'Only a gym administrator can review UPI payments.'
      using errcode = '42501';
  end if;

  if p_request_id is null or p_approve is null then
    raise exception 'Choose a UPI request and review action.'
      using errcode = '22023';
  end if;

  select request.*
  into v_request
  from public.upi_join_requests as request
  where request.id = p_request_id
  for update;

  if not found then
    raise exception 'The UPI request could not be found.'
      using errcode = 'P0002';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'This UPI request has already been reviewed.'
      using errcode = '22023';
  end if;

  if not p_approve then
    update public.upi_join_requests
    set status = 'declined',
        reviewed_by = auth.uid(),
        reviewed_at = now()
    where id = v_request.id;

    return jsonb_build_object('status', 'declined', 'request_id', v_request.id);
  end if;

  v_end_date := (
    v_request.preferred_start_date + make_interval(months => v_request.duration_months)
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
    v_request.full_name,
    v_request.phone_number,
    v_request.email,
    current_date,
    v_request.preferred_plan,
    v_request.preferred_start_date,
    v_end_date,
    v_request.amount,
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
    v_request.amount,
    current_date,
    'upi',
    v_request.transaction_id,
    'Verified UPI UTR: ' || v_request.transaction_id,
    auth.uid()
  )
  returning * into v_payment;

  update public.upi_join_requests
  set status = 'approved',
      linked_member_id = v_member.id,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = v_request.id;

  return jsonb_build_object(
    'status', 'approved',
    'request_id', v_request.id,
    'member', jsonb_build_object(
      'id', v_member.id,
      'roll_number', v_member.roll_number,
      'full_name', v_member.full_name,
      'phone_number', v_member.phone_number,
      'membership_plan', v_member.membership_plan,
      'membership_start_date', v_member.membership_start_date,
      'membership_end_date', v_member.membership_end_date
    ),
    'payment', jsonb_build_object(
      'id', v_payment.id,
      'receipt_number', v_payment.receipt_number,
      'amount', v_payment.amount,
      'transaction_id', v_payment.transaction_id
    )
  );
end;
$$;

revoke all on function public.review_upi_join_request(uuid, boolean) from public;
grant execute on function public.review_upi_join_request(uuid, boolean) to authenticated;
