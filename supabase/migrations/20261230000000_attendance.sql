create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members (id) on delete cascade,
  attendance_date date not null,
  status text not null check (status in ('present', 'absent')),
  override_authorized boolean not null default false,
  override_authorized_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (member_id, attendance_date),
  check (
    (override_authorized and override_authorized_by is not null)
    or (not override_authorized and override_authorized_by is null)
  )
);

create index attendance_records_date_idx
  on public.attendance_records (attendance_date desc);
create index attendance_records_member_date_idx
  on public.attendance_records (member_id, attendance_date desc);

alter table public.attendance_records enable row level security;

create policy "Gym admins can read attendance"
  on public.attendance_records for select to authenticated
  using ((select public.is_gym_admin()));

create policy "Gym admins can add attendance"
  on public.attendance_records for insert to authenticated
  with check ((select public.is_gym_admin()));

create policy "Gym admins can update attendance"
  on public.attendance_records for update to authenticated
  using ((select public.is_gym_admin()))
  with check ((select public.is_gym_admin()));

create policy "Gym admins can delete attendance"
  on public.attendance_records for delete to authenticated
  using ((select public.is_gym_admin()));

grant select, insert, update, delete on public.attendance_records to authenticated;

create or replace function public.validate_attendance_membership()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.override_authorized then
    if auth.uid() is null then
      raise exception 'An authenticated gym administrator must authorize this attendance override.'
        using errcode = '42501';
    end if;
    new.override_authorized_by := auth.uid();
  else
    if not exists (
      select 1
      from public.members as member
      where member.id = new.member_id
        and member.membership_start_date <= new.attendance_date
        and member.membership_end_date >= new.attendance_date
    ) then
      raise exception 'Attendance is outside the membership dates. An administrator override is required.'
        using errcode = '23514';
    end if;
    new.override_authorized_by := null;
  end if;

  return new;
end;
$$;

revoke all on function public.validate_attendance_membership() from public;

create trigger attendance_records_validate_membership
  before insert or update on public.attendance_records
  for each row execute function public.validate_attendance_membership();

create trigger attendance_records_set_updated_at
  before update on public.attendance_records
  for each row execute function public.set_updated_at();

create or replace function public.get_daily_attendance_summary(
  p_attendance_date date default current_date
)
returns table (
  total_members bigint,
  present_members bigint,
  absent_members bigint,
  unmarked_members bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    count(member.id)::bigint,
    count(record.id) filter (where record.status = 'present')::bigint,
    count(record.id) filter (where record.status = 'absent')::bigint,
    (count(member.id) - count(record.id))::bigint
  from public.members as member
  left join public.attendance_records as record
    on record.member_id = member.id
    and record.attendance_date = p_attendance_date;
$$;

revoke all on function public.get_daily_attendance_summary(date) from public;
grant execute on function public.get_daily_attendance_summary(date) to authenticated;

create or replace function public.get_monthly_attendance(p_month date)
returns table (
  attendance_date date,
  present_count bigint,
  absent_count bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    record.attendance_date,
    count(*) filter (where record.status = 'present')::bigint,
    count(*) filter (where record.status = 'absent')::bigint
  from public.attendance_records as record
  where record.attendance_date >= date_trunc('month', p_month)::date
    and record.attendance_date < (date_trunc('month', p_month) + interval '1 month')::date
  group by record.attendance_date
  order by record.attendance_date desc;
$$;

revoke all on function public.get_monthly_attendance(date) from public;
grant execute on function public.get_monthly_attendance(date) to authenticated;
