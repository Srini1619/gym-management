alter table public.members
  add column if not exists expiry_override_allowed boolean not null default false;

create or replace function public.set_member_expiry_override(
  p_member_id uuid,
  p_allowed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_member public.members%rowtype;
begin
  if not public.is_gym_admin() then
    raise exception 'Only gym administrators can change expired access override.'
      using errcode = '42501';
  end if;

  update public.members
  set expiry_override_allowed = coalesce(p_allowed, false),
      updated_at = now()
  where id = p_member_id
  returning * into v_member;

  if not found then
    raise exception 'Member record not found.'
      using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id', v_member.id,
    'expiry_override_allowed', v_member.expiry_override_allowed
  );
end;
$function$;

revoke all on function public.set_member_expiry_override(uuid, boolean)
  from public, anon;
grant execute on function public.set_member_expiry_override(uuid, boolean)
  to authenticated;

create or replace function public.public_attendance_check_in(p_identifier text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_identifier text := btrim(coalesce(p_identifier, ''));
  v_identifier_kind text;
  v_normalized text;
  v_phone_digits text;
  v_identifier_key bigint;
  v_attempt_count integer;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_now timestamptz := now();
  v_member_id uuid;
  v_attendance_id uuid;
  v_full_name text;
  v_membership_start date;
  v_membership_end date;
  v_expiry_override boolean := false;
  v_match_count bigint;
  v_numeric_roll_exists boolean;
  v_existing_status text;
  v_check_in_at timestamptz;
  v_check_out_at timestamptz;
  v_duration_minutes integer;
begin
  if length(v_identifier) < 3 or length(v_identifier) > 80 then
    return jsonb_build_object('status', 'invalid_identifier', 'action', 'invalid_identifier');
  end if;

  if upper(v_identifier) ~ '^GYM-[0-9]{5,}$' then
    v_identifier_kind := 'roll';
    v_normalized := upper(v_identifier);
    v_phone_digits := null;
  elsif v_identifier ~ '^[1-9][0-9]{2,8}$' then
    select exists (
      select 1
      from public.members as member
      where member.roll_number = v_identifier
    )
    into v_numeric_roll_exists;

    if v_numeric_roll_exists then
      v_identifier_kind := 'roll';
      v_normalized := v_identifier;
      v_phone_digits := null;
    elsif length(v_identifier) >= 8 then
      v_identifier_kind := 'phone';
      v_phone_digits := v_identifier;
      v_normalized := v_phone_digits;
    else
      return jsonb_build_object('status', 'invalid_identifier', 'action', 'invalid_identifier');
    end if;
  elsif v_identifier ~ '^[+0-9(). -]{8,30}$' then
    v_identifier_kind := 'phone';
    v_phone_digits := regexp_replace(v_identifier, '[^0-9]', '', 'g');
    if length(v_phone_digits) < 8 or length(v_phone_digits) > 15 then
      return jsonb_build_object('status', 'invalid_identifier', 'action', 'invalid_identifier');
    end if;
    v_normalized := case
      when length(v_phone_digits) = 10 then '91' || v_phone_digits
      else v_phone_digits
    end;
  else
    return jsonb_build_object('status', 'invalid_identifier', 'action', 'invalid_identifier');
  end if;

  v_identifier_key := hashtextextended(v_identifier_kind || ':' || v_normalized, 719417);

  delete from public.public_attendance_checkin_rate_limits
  where window_started_at <= now() - interval '24 hours'
    and identifier_key <> v_identifier_key;

  insert into public.public_attendance_checkin_rate_limits (
    identifier_key,
    window_started_at,
    attempt_count
  )
  values (v_identifier_key, now(), 1)
  on conflict (identifier_key) do update
    set window_started_at = case
          when public.public_attendance_checkin_rate_limits.window_started_at
            <= now() - interval '15 minutes'
          then now()
          else public.public_attendance_checkin_rate_limits.window_started_at
        end,
        attempt_count = case
          when public.public_attendance_checkin_rate_limits.window_started_at
            <= now() - interval '15 minutes'
          then 1
          else public.public_attendance_checkin_rate_limits.attempt_count + 1
        end
  returning attempt_count into v_attempt_count;

  if v_attempt_count > 5 then
    return jsonb_build_object('status', 'rate_limited', 'action', 'rate_limited');
  end if;

  if v_identifier_kind = 'roll' then
    select count(*)
    into v_match_count
    from public.members as member
    where upper(member.roll_number) = v_normalized;
  else
    select count(*)
    into v_match_count
    from public.members as member
    where (
      regexp_replace(member.phone_number, '[^0-9]', '', 'g') = v_phone_digits
      or (
        length(v_phone_digits) = 10
        and regexp_replace(member.phone_number, '[^0-9]', '', 'g') = '91' || v_phone_digits
      )
      or (
        length(regexp_replace(member.phone_number, '[^0-9]', '', 'g')) = 10
        and v_phone_digits = '91' || regexp_replace(member.phone_number, '[^0-9]', '', 'g')
      )
    );
  end if;

  if v_match_count <> 1 then
    return jsonb_build_object('status', 'invalid_identifier', 'action', 'invalid_identifier');
  end if;

  if v_identifier_kind = 'roll' then
    select
      member.id,
      member.full_name,
      member.membership_start_date,
      member.membership_end_date,
      coalesce(member.expiry_override_allowed, false)
    into
      v_member_id,
      v_full_name,
      v_membership_start,
      v_membership_end,
      v_expiry_override
    from public.members as member
    where upper(member.roll_number) = v_normalized;
  else
    select
      member.id,
      member.full_name,
      member.membership_start_date,
      member.membership_end_date,
      coalesce(member.expiry_override_allowed, false)
    into
      v_member_id,
      v_full_name,
      v_membership_start,
      v_membership_end,
      v_expiry_override
    from public.members as member
    where (
      regexp_replace(member.phone_number, '[^0-9]', '', 'g') = v_phone_digits
      or (
        length(v_phone_digits) = 10
        and regexp_replace(member.phone_number, '[^0-9]', '', 'g') = '91' || v_phone_digits
      )
      or (
        length(regexp_replace(member.phone_number, '[^0-9]', '', 'g')) = 10
        and v_phone_digits = '91' || regexp_replace(member.phone_number, '[^0-9]', '', 'g')
      )
    )
    limit 1;
  end if;

  if v_membership_end < v_today and not v_expiry_override then
    return jsonb_build_object('status', 'membership_expired', 'action', 'membership_expired');
  end if;
  if v_membership_start > v_today and not v_expiry_override then
    return jsonb_build_object('status', 'membership_not_started', 'action', 'membership_not_started');
  end if;

  insert into public.attendance_records (
    member_id,
    attendance_date,
    status,
    override_authorized,
    check_in_at
  )
  values (
    v_member_id,
    v_today,
    'present',
    (v_membership_end < v_today and v_expiry_override),
    v_now
  )
  on conflict (member_id, attendance_date) do nothing
  returning id into v_attendance_id;

  if found then
    return jsonb_build_object(
      'status', 'marked',
      'action', 'punched_in',
      'member_name', v_full_name,
      'check_in_at', v_now,
      'override_authorized', (v_membership_end < v_today and v_expiry_override)
    );
  end if;

  select record.id, record.status, record.check_in_at, record.check_out_at
  into v_attendance_id, v_existing_status, v_check_in_at, v_check_out_at
  from public.attendance_records as record
  where record.member_id = v_member_id
    and record.attendance_date = v_today
  for update;

  if not found then
    return jsonb_build_object('status', 'check_in_unavailable', 'action', 'check_in_unavailable');
  end if;

  if v_existing_status <> 'present' then
    return jsonb_build_object('status', 'already_marked', 'action', 'already_marked');
  end if;

  if v_check_in_at is null then
    update public.attendance_records
    set check_in_at = v_now
    where id = v_attendance_id
    returning check_in_at into v_check_in_at;

    return jsonb_build_object(
      'status', 'marked',
      'action', 'punched_in',
      'member_name', v_full_name,
      'check_in_at', v_check_in_at
    );
  end if;

  if v_check_out_at is null then
    update public.attendance_records
    set check_out_at = v_now
    where id = v_attendance_id
    returning check_out_at into v_check_out_at;

    v_duration_minutes := greatest(
      0,
      floor(extract(epoch from (v_check_out_at - v_check_in_at)) / 60)
    )::integer;

    return jsonb_build_object(
      'status', 'checked_out',
      'action', 'punched_out',
      'member_name', v_full_name,
      'check_in_at', v_check_in_at,
      'check_out_at', v_check_out_at,
      'duration_minutes', v_duration_minutes
    );
  end if;

  v_duration_minutes := greatest(
    0,
    floor(extract(epoch from (v_check_out_at - v_check_in_at)) / 60)
  )::integer;

  return jsonb_build_object(
    'status', 'already_checked_out',
    'action', 'already_punched_out',
    'member_name', v_full_name,
    'check_in_at', v_check_in_at,
    'check_out_at', v_check_out_at,
    'duration_minutes', v_duration_minutes
  );
end;
$$;

revoke all on function public.public_attendance_check_in(text)
  from public, anon, authenticated;
grant execute on function public.public_attendance_check_in(text)
  to anon, authenticated;
