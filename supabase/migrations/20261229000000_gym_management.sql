create table public.gym_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create sequence public.members_roll_number_seq;

create table public.members (
  id uuid primary key default gen_random_uuid(),
  roll_number text not null unique default
    ('GYM-' || lpad(nextval('public.members_roll_number_seq')::text, 5, '0')),
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  phone_number text not null check (length(trim(phone_number)) between 7 and 30),
  email text,
  join_date date not null,
  membership_plan text not null,
  membership_start_date date not null,
  membership_end_date date not null,
  membership_fees numeric(12, 2) not null default 0 check (membership_fees >= 0),
  payment_status text not null default 'pending'
    check (payment_status in ('paid', 'pending')),
  photo_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (membership_end_date >= membership_start_date)
);

create index members_created_at_idx on public.members (created_at desc);
create index members_membership_end_date_idx on public.members (membership_end_date);

alter table public.gym_admins enable row level security;
alter table public.members enable row level security;

create policy "Admins can read their own admin record"
  on public.gym_admins for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.is_gym_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.gym_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_gym_admin() from public;
grant execute on function public.is_gym_admin() to authenticated;

create policy "Gym admins can read members"
  on public.members for select to authenticated
  using ((select public.is_gym_admin()));

create policy "Gym admins can add members"
  on public.members for insert to authenticated
  with check ((select public.is_gym_admin()));

create policy "Gym admins can update members"
  on public.members for update to authenticated
  using ((select public.is_gym_admin()))
  with check ((select public.is_gym_admin()));

create policy "Gym admins can delete members"
  on public.members for delete to authenticated
  using ((select public.is_gym_admin()));

grant select on public.gym_admins to authenticated;
grant select, insert, update, delete on public.members to authenticated;
grant usage, select on sequence public.members_roll_number_seq to authenticated;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger members_set_updated_at
  before update on public.members
  for each row execute function public.set_updated_at();

revoke all on function public.set_updated_at() from public;

create or replace function public.search_members(
  p_search text default '',
  p_limit integer default 50,
  p_offset integer default 0
)
returns setof public.members
language sql
stable
security invoker
set search_path = public
as $$
  select member.*
  from public.members as member
  where coalesce(trim(p_search), '') = ''
    or strpos(lower(member.full_name), lower(trim(p_search))) > 0
    or strpos(lower(member.roll_number), lower(trim(p_search))) > 0
    or strpos(lower(member.phone_number), lower(trim(p_search))) > 0
    or strpos(lower(coalesce(member.email, '')), lower(trim(p_search))) > 0
  order by member.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.search_members(text, integer, integer) from public;
grant execute on function public.search_members(text, integer, integer) to authenticated;

create or replace function public.get_member_metrics(p_today date default current_date)
returns table (
  total_members bigint,
  active_members bigint,
  expiring_soon bigint,
  expired_members bigint,
  upcoming_members bigint,
  pending_fees numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    count(*)::bigint,
    count(*) filter (
      where membership_start_date <= p_today
        and membership_end_date > p_today + 7
    )::bigint,
    count(*) filter (
      where membership_start_date <= p_today
        and membership_end_date >= p_today
        and membership_end_date <= p_today + 7
    )::bigint,
    count(*) filter (where membership_end_date < p_today)::bigint,
    count(*) filter (where membership_start_date > p_today)::bigint,
    coalesce(sum(membership_fees) filter (where payment_status = 'pending'), 0)::numeric
  from public.members;
$$;

revoke all on function public.get_member_metrics(date) from public;
grant execute on function public.get_member_metrics(date) to authenticated;
