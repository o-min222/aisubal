-- A151 fix: hosted Storage runs an object download as `object.get_authenticated_info` (seen on prod), so 0162's
-- download-only policy (`object.get_authenticated`) never matched and the agent image route got "Object not found".
-- Allow exactly the two download operations (the pair Supabase's own "readable but not listable" example uses);
-- listing (object.list / list_v2), signing and every other operation still never match the anon key.
drop policy if exists post_images_read_agent_grant on storage.objects;
create policy post_images_read_agent_grant on storage.objects for select to anon
  using (
    bucket_id = 'post-images'
    and storage.allow_any_operation(array['object.get_authenticated', 'object.get_authenticated_info'])
    and (select public.agent__image_object_granted(name))
  );
