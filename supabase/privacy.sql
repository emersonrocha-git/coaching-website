-- Client-controlled deletion: members can delete their own form videos and the stored files.
-- Run after schema.sql. Safe to run more than once.
drop policy if exists form_videos_client_delete on public.form_videos;
create policy form_videos_client_delete on public.form_videos for delete to authenticated
  using (client_id = public.my_client_id());
drop policy if exists form_videos_obj_client_delete on storage.objects;
create policy form_videos_obj_client_delete on storage.objects for delete to authenticated
  using (bucket_id = 'form-videos' and (storage.foldername(name))[1] = public.my_client_id()::text);
grant delete on public.form_videos to authenticated;
notify pgrst, 'reload schema';
