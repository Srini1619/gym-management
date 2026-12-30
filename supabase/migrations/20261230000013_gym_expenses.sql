create table if not exists public.gym_expenses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 2 and 120),
  category text not null
    check (category in ('rent', 'electricity', 'salary', 'equipment', 'maintenance', 'supplements', 'other')),
  amount numeric(12, 2) not null check (amount > 0),
  expense_date date not null default current_date,
  payment_method text not null default 'cash'
    check (payment_method in ('cash', 'upi', 'bank_transfer', 'card')),
  notes text check (notes is null or length(notes) <= 300),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists gym_expenses_date_idx
  on public.gym_expenses (expense_date desc);

alter table public.gym_expenses enable row level security;

drop policy if exists "Gym admins can manage expenses" on public.gym_expenses;
create policy "Gym admins can manage expenses"
  on public.gym_expenses for all to authenticated
  using ((select public.is_gym_admin()))
  with check ((select public.is_gym_admin()));

revoke all on public.gym_expenses from public, anon, authenticated;
grant select, insert, update, delete on public.gym_expenses to authenticated;

create or replace function public.get_profit_summary(p_month date default current_date)
returns table (
  cash_income numeric,
  upi_income numeric,
  other_income numeric,
  total_income numeric,
  total_expenses numeric,
  net_profit numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  with bounds as (
    select
      date_trunc('month', coalesce(p_month, current_date))::date as start_d,
      (date_trunc('month', coalesce(p_month, current_date)) + interval '1 month')::date as end_d
  ),
  income as (
    select
      coalesce(sum(p.amount) filter (where p.method = 'cash'), 0)::numeric as cash_i,
      coalesce(sum(p.amount) filter (where p.method = 'upi'), 0)::numeric as upi_i,
      coalesce(sum(p.amount) filter (where p.method not in ('cash', 'upi')), 0)::numeric as other_i,
      coalesce(sum(p.amount), 0)::numeric as total_i
    from public.payments as p
    cross join bounds as b
    where p.payment_date >= b.start_d
      and p.payment_date < b.end_d
  ),
  costs as (
    select coalesce(sum(e.amount), 0)::numeric as total_e
    from public.gym_expenses as e
    cross join bounds as b
    where e.expense_date >= b.start_d
      and e.expense_date < b.end_d
  )
  select
    income.cash_i,
    income.upi_i,
    income.other_i,
    income.total_i,
    costs.total_e,
    (income.total_i - costs.total_e)::numeric
  from income
  cross join costs;
$$;

revoke all on function public.get_profit_summary(date) from public;
grant execute on function public.get_profit_summary(date) to authenticated;
