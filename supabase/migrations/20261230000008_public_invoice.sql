create or replace function public.get_public_invoice(p_member_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, public
as $function$
  select jsonb_build_object(
    'member', jsonb_build_object(
      'id', member.id,
      'full_name', member.full_name,
      'roll_number', member.roll_number,
      'join_date', member.join_date,
      'membership_plan', member.membership_plan,
      'membership_start_date', member.membership_start_date,
      'membership_end_date', member.membership_end_date
    ),
    'plan', jsonb_build_object(
      'name', coalesce(plan.name, member.membership_plan),
      'duration_months', plan.duration_months
    ),
    'plan_amount', member.membership_fees,
    'amount_paid',
      case
        when member.payment_status = 'paid' and totals.amount_paid = 0
          then member.membership_fees
        else totals.amount_paid
      end,
    'pending_due',
      case
        when member.payment_status = 'paid' and totals.amount_paid = 0 then 0
        else greatest(member.membership_fees - totals.amount_paid, 0)
      end,
    'current_period_type',
      case
        when member.membership_start_date = coalesce(periods.first_start_date, member.membership_start_date)
          then 'ADMISSION'
        else 'RENEWAL'
      end,
    'payments', recent.payments
  )
  from public.members as member
  left join public.membership_plans as plan
    on plan.name = member.membership_plan
  cross join lateral (
    select coalesce(sum(payment.amount), 0)::numeric as amount_paid
    from public.payments as payment
    where payment.member_id = member.id
      and payment.membership_plan = member.membership_plan
      and payment.membership_start_date = member.membership_start_date
      and payment.membership_end_date = member.membership_end_date
  ) as totals
  cross join lateral (
    select min(payment.membership_start_date) as first_start_date
    from public.payments as payment
    where payment.member_id = member.id
  ) as periods
  cross join lateral (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'receipt_number', payment.receipt_number,
          'payment_date', payment.payment_date,
          'membership_plan', payment.membership_plan,
          'membership_start_date', payment.membership_start_date,
          'membership_end_date', payment.membership_end_date,
          'amount', payment.amount,
          'method', payment.method,
          'type',
            case
              when payment.membership_start_date = coalesce(periods.first_start_date, member.membership_start_date)
                then 'ADMISSION'
              else 'RENEWAL'
            end,
          'status', 'paid'
        )
        order by payment.payment_date desc, payment.created_at desc
      ),
      '[]'::jsonb
    ) as payments
    from (
      select payment.*
      from public.payments as payment
      where payment.member_id = member.id
      order by payment.payment_date desc, payment.created_at desc
      limit 10
    ) as payment
  ) as recent
  where member.id = p_member_id;
$function$;

revoke all on function public.get_public_invoice(uuid)
  from public, anon, authenticated;
grant execute on function public.get_public_invoice(uuid)
  to anon, authenticated;
