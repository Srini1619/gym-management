alter table public.gym_public_settings
  add column if not exists gym_name text not null default 'GYM Management',
  add column if not exists gym_tagline text not null default 'Train with intent',
  add column if not exists gym_phone text,
  add column if not exists gym_email text,
  add column if not exists gym_address text,
  add column if not exists gym_hours text,
  add column if not exists gym_logo_path text;

revoke all on public.gym_public_settings from anon;
grant select (
  id,
  upi_id,
  upi_payee_name,
  razorpay_enabled,
  razorpay_key_id,
  gym_capacity,
  gym_name,
  gym_tagline,
  gym_phone,
  gym_email,
  gym_address,
  gym_hours,
  gym_logo_path
) on public.gym_public_settings to anon;
grant select, insert, update on public.gym_public_settings to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'gym-branding',
  'gym-branding',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']
)
on conflict (id) do update
  set public = true,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];

drop policy if exists "Public can view gym branding logos" on storage.objects;
create policy "Public can view gym branding logos"
  on storage.objects for select
  using (bucket_id = 'gym-branding');

drop policy if exists "Admins can upload gym branding logos" on storage.objects;
create policy "Admins can upload gym branding logos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'gym-branding' and (select public.is_gym_admin()));

drop policy if exists "Admins can update gym branding logos" on storage.objects;
create policy "Admins can update gym branding logos"
  on storage.objects for update to authenticated
  using (bucket_id = 'gym-branding' and (select public.is_gym_admin()));

drop policy if exists "Admins can delete gym branding logos" on storage.objects;
create policy "Admins can delete gym branding logos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'gym-branding' and (select public.is_gym_admin()));

create or replace function public.clear_demo_gym_data()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_members_deleted integer := 0;
  v_expenses_deleted integer := 0;
begin
  if not public.is_gym_admin() then
    raise exception 'Only gym administrators can clear demo data.'
      using errcode = '42501';
  end if;

  delete from public.members
  where lower(coalesce(email, '')) like '%@gymdemo.local';
  get diagnostics v_members_deleted = row_count;

  if to_regclass('public.gym_expenses') is not null then
    delete from public.gym_expenses
    where lower(coalesce(notes, '')) like '%[demo]%'
       or lower(coalesce(notes, '')) like '%demo seed%';
    get diagnostics v_expenses_deleted = row_count;
  end if;

  return jsonb_build_object(
    'members_deleted', v_members_deleted,
    'expenses_deleted', v_expenses_deleted
  );
end;
$function$;

revoke all on function public.clear_demo_gym_data() from public, anon;
grant execute on function public.clear_demo_gym_data() to authenticated;
