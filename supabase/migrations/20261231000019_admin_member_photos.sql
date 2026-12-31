-- Allow gym administrators to upload, update, and delete member profile photos
-- (including for members who have not yet activated a Member Portal login)
drop policy if exists "Admins can upload member photos" on storage.objects;
create policy "Admins can upload member photos"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'member-photos'
    and (select public.is_gym_admin())
  );

drop policy if exists "Admins can update member photos" on storage.objects;
create policy "Admins can update member photos"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'member-photos'
    and (select public.is_gym_admin())
  )
  with check (
    bucket_id = 'member-photos'
    and (select public.is_gym_admin())
  );

drop policy if exists "Admins can delete member photos" on storage.objects;
create policy "Admins can delete member photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'member-photos'
    and (select public.is_gym_admin())
  );
