-- =============================================================================
-- Storage: logótipos e imagens de produto. Bucket público (URLs servidos por CDN);
-- cada loja só escreve na sua pasta: store-assets/<store_id>/...
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('store-assets', 'store-assets', true, 5242880,
        array['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/svg+xml'])
on conflict (id) do nothing;

create policy "equipa carrega ficheiros da própria loja" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'store-assets'
    and private.can_manage_catalog(private.try_uuid((storage.foldername(name))[1])));

create policy "equipa substitui ficheiros da própria loja" on storage.objects
  for update to authenticated
  using (bucket_id = 'store-assets'
         and private.can_manage_catalog(private.try_uuid((storage.foldername(name))[1])))
  with check (bucket_id = 'store-assets'
         and private.can_manage_catalog(private.try_uuid((storage.foldername(name))[1])));
