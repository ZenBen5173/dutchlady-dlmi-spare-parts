-- Private bucket for part photos: only signed-in DLMI users can view, only admins can upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('part-images', 'part-images', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false;

create policy "dlmi users read part images" on storage.objects for select to authenticated
  using (bucket_id = 'part-images' and public.my_role() is not null);
create policy "admins upload part images" on storage.objects for insert to authenticated
  with check (bucket_id = 'part-images' and public.has_role(array['admin']::public.app_role[]));
create policy "admins update part images" on storage.objects for update to authenticated
  using (bucket_id = 'part-images' and public.has_role(array['admin']::public.app_role[]));
create policy "admins delete part images" on storage.objects for delete to authenticated
  using (bucket_id = 'part-images' and public.has_role(array['admin']::public.app_role[]));

-- import carries the image path
create or replace function public.admin_set_images(p_images jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.has_role(array['admin']::public.app_role[]) then raise exception 'Admins only'; end if;
  update public.parts p set image_path = i.value #>> '{}'
  from jsonb_each(p_images) i where p.code = i.key;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.admin_set_images from public, anon;
grant execute on function public.admin_set_images to authenticated;
