create table if not exists public.public_attendance_checkin_rate_limits (
  identifier_key bigint primary key,
  window_started_at timestamptz not null,
  attempt_count integer not null check (attempt_count > 0)
);

alter table public.public_attendance_checkin_rate_limits
  enable row level security;
revoke all on public.public_attendance_checkin_rate_limits
  from public, anon, authenticated;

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
  v_member_id uuid;
  v_full_name text;
  v_first_name text;
  v_membership_start date;
  v_membership_end date;
  v_match_count bigint;
  v_existing_status text;
  v_inserted integer;
begin
  if length(v_identifier) < 5 or length(v_identifier) > 80 then
    return jsonb_build_object('status', 'invalid_identifier');
  end if;

  if upper(v_identifier) ~ '^GYM-[0-9]{5,}$' then
    v_identifier_kind := 'roll';
    v_normalized := upper(v_identifier);
    v_phone_digits := null;
  elsif v_identifier ~ '^[+0-9(). -]{8,30}$' then
    v_identifier_kind := 'phone';
    v_phone_digits := regexp_replace(v_identifier, '[^0-9]', '', 'g');
    if length(v_phone_digits) < 8 or length(v_phone_digits) > 15 then
      return jsonb_build_object('status', 'invalid_identifier');
    end if;
    v_normalized := case
      when length(v_phone_digits) = 10 then '91' || v_phone_digits
      else v_phone_digits
    end;
  else
    return jsonb_build_object('status', 'invalid_identifier');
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
          when public_attendance_checkin_rate_limits.window_started_at
            <= now() - interval '15 minutes'
          then now()
          else public_attendance_checkin_rate_limits.window_started_at
        end,
        attempt_count = case
          when public_attendance_checkin_rate_limits.window_started_at
            <= now() - interval '15 minutes'
          then 1
          else public_attendance_checkin_rate_limits.attempt_count + 1
        end
  returning attempt_count into v_attempt_count;

  if v_attempt_count > 5 then
    return jsonb_build_object('status', 'rate_limited');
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
    return jsonb_build_object('status', 'invalid_identifier');
  end if;

  if v_identifier_kind = 'roll' then
    select member.id, member.full_name, member.membership_start_date, member.membership_end_date
    into v_member_id, v_full_name, v_membership_start, v_membership_end
    from public.members as member
    where upper(member.roll_number) = v_normalized;
  else
    select member.id, member.full_name, member.membership_start_date, member.membership_end_date
    into v_member_id, v_full_name, v_membership_start, v_membership_end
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

  if v_membership_end < v_today then
    return jsonb_build_object('status', 'membership_expired');
  end if;
  if v_membership_start > v_today then
    return jsonb_build_object('status', 'membership_not_started');
  end if;

  select record.status
  into v_existing_status
  from public.attendance_records as record
  where record.member_id = v_member_id
    and record.attendance_date = v_today;

  if found then
    return jsonb_build_object(
      'status',
      case when v_existing_status = 'present' then 'already_checked_in' else 'already_marked' end
    );
  end if;

  insert into public.attendance_records (
    member_id,
    attendance_date,
    status,
    override_authorized
  )
  values (v_member_id, v_today, 'present', false)
  on conflict (member_id, attendance_date) do nothing;

  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return jsonb_build_object('status', 'already_checked_in');
  end if;

  v_first_name := split_part(btrim(v_full_name), ' ', 1);
  return jsonb_build_object(
    'status', 'marked',
    'display_name', v_first_name
  );
end;
$$;

revoke all on function public.public_attendance_check_in(text)
  from public, anon, authenticated;
grant execute on function public.public_attendance_check_in(text)
  to anon, authenticated;
