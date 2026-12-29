drop policy if exists "Anyone can view membership plans" on public.membership_plans;
create policy "Anyone can view membership plans"
  on public.membership_plans for select to anon, authenticated
  using (true);

grant select on public.membership_plans to anon, authenticated;

create table if not exists public.member_inquiries (
  id uuid primary key default gen_random_uuid(),
  lead_type text not null check (lead_type in ('registration', 'contact')),
  full_name text not null
    check (length(trim(full_name)) between 1 and 120),
  phone_number text not null
    check (phone_number ~ '^[+0-9(). -]{7,30}$'),
  email text not null
    check (
      length(trim(email)) between 3 and 254
      and email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    ),
  preferred_plan text references public.membership_plans (name) on delete set null,
  message text check (message is null or length(trim(message)) <= 2000),
  status text not null default 'new'
    check (status in ('new', 'contacted', 'approved', 'declined', 'completed')),
  linked_member_id uuid references public.members (id) on delete set null,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (lead_type <> 'registration' or preferred_plan is not null),
  check (
    lead_type <> 'contact'
    or length(trim(coalesce(message, ''))) between 1 and 2000
  )
);

create index if not exists member_inquiries_created_at_idx
  on public.member_inquiries (created_at desc);
create index if not exists member_inquiries_status_created_at_idx
  on public.member_inquiries (status, created_at desc);

alter table public.member_inquiries enable row level security;

drop policy if exists "Public can submit member inquiries" on public.member_inquiries;
create policy "Public can submit member inquiries"
  on public.member_inquiries for insert to anon, authenticated
  with check (
    status = 'new'
    and linked_member_id is null
    and reviewed_by is null
    and reviewed_at is null
  );

drop policy if exists "Gym admins can read member inquiries" on public.member_inquiries;
create policy "Gym admins can read member inquiries"
  on public.member_inquiries for select to authenticated
  using ((select public.is_gym_admin()));

drop policy if exists "Gym admins can update member inquiries" on public.member_inquiries;
create policy "Gym admins can update member inquiries"
  on public.member_inquiries for update to authenticated
  using ((select public.is_gym_admin()))
  with check ((select public.is_gym_admin()));

revoke all on public.member_inquiries from public, anon, authenticated;
grant insert (
  lead_type,
  full_name,
  phone_number,
  email,
  preferred_plan,
  message
) on public.member_inquiries to anon, authenticated;
grant select, update on public.member_inquiries to authenticated;

drop trigger if exists member_inquiries_set_updated_at on public.member_inquiries;
create trigger member_inquiries_set_updated_at
  before update on public.member_inquiries
  for each row execute function public.set_updated_at();
