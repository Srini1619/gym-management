-- Ensure member-photos storage bucket exists (2 MB max, images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'member-photos',
  'member-photos',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = true,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Public can view member photos" on storage.objects;
create policy "Public can view member photos"
  on storage.objects for select
  using (bucket_id = 'member-photos');

drop policy if exists "Members can upload own photo" on storage.objects;
create policy "Members can upload own photo"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'member-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Members can update own photo" on storage.objects;
create policy "Members can update own photo"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'member-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'member-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Members can delete own photo" on storage.objects;
create policy "Members can delete own photo"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'member-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Safe RPC allowing a signed-in member to update ONLY their own photo_path
create or replace function public.update_my_member_photo(p_photo_path text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text := nullif(trim(coalesce(p_photo_path, '')), '');
begin
  if v_uid is null then
    raise exception 'Sign in to update your profile photo.'
      using errcode = '42501';
  end if;

  if v_clean is not null and (
    v_clean like '%..%'
    or length(v_clean) > 300
    or split_part(v_clean, '/', 1) <> v_uid::text
  ) then
    raise exception 'Invalid photo path.'
      using errcode = '22023';
  end if;

  update public.members
  set photo_path = v_clean,
      updated_at = now()
  where auth_user_id = v_uid;

  if not found then
    raise exception 'No linked member record found for this account.'
      using errcode = 'P0002';
  end if;

  return v_clean;
end;
$$;

revoke all on function public.update_my_member_photo(text) from public;
grant execute on function public.update_my_member_photo(text) to authenticated;
