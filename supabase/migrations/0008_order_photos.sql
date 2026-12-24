create table public.order_photos (
  id uuid primary key default gen_random_uuid(),
  order_id text not null references public.orders (id) on delete cascade,
  stage text not null check (stage in ('before', 'after')),
  label text not null check (
    label in ('depan', 'belakang', 'kiri', 'kanan', 'atas', 'bawah')
  ),
  storage_path text not null check (
    char_length(btrim(storage_path)) > 0
    and char_length(storage_path) <= 500
  ),
  file_name text not null check (
    char_length(btrim(file_name)) > 0
    and char_length(file_name) <= 255
  ),
  mime_type text not null check (
    mime_type in ('image/jpeg', 'image/png', 'image/webp')
  ),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, stage, label)
);

alter table public.order_photos enable row level security;

create policy "Staf aktif boleh membaca foto Order"
  on public.order_photos
  for select
  to authenticated
  using (public.is_active_staff());

create policy "Staf aktif boleh menambah foto Order"
  on public.order_photos
  for insert
  to authenticated
  with check (public.is_active_staff());

create policy "Staf aktif boleh mengubah foto Order"
  on public.order_photos
  for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

create policy "Staf aktif boleh menghapus foto Order"
  on public.order_photos
  for delete
  to authenticated
  using (public.is_active_staff());

revoke all on public.order_photos from anon;
grant select, insert, update, delete on public.order_photos to authenticated;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (
      id,
      name,
      public,
      file_size_limit,
      allowed_mime_types
    )
    values (
      'order-photos',
      'order-photos',
      false,
      10485760,
      array['image/jpeg', 'image/png', 'image/webp']
    )
    on conflict (id) do update set
      public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
  end if;

  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "Staf aktif boleh membaca foto Order" on storage.objects';
    execute 'create policy "Staf aktif boleh membaca foto Order"
      on storage.objects
      for select
      to authenticated
      using (bucket_id = ''order-photos'' and public.is_active_staff())';

    execute 'drop policy if exists "Staf aktif boleh upload foto Order" on storage.objects';
    execute 'create policy "Staf aktif boleh upload foto Order"
      on storage.objects
      for insert
      to authenticated
      with check (bucket_id = ''order-photos'' and public.is_active_staff())';

    execute 'drop policy if exists "Staf aktif boleh ubah foto Order" on storage.objects';
    execute 'create policy "Staf aktif boleh ubah foto Order"
      on storage.objects
      for update
      to authenticated
      using (bucket_id = ''order-photos'' and public.is_active_staff())
      with check (bucket_id = ''order-photos'' and public.is_active_staff())';

    execute 'drop policy if exists "Staf aktif boleh hapus foto Order" on storage.objects';
    execute 'create policy "Staf aktif boleh hapus foto Order"
      on storage.objects
      for delete
      to authenticated
      using (bucket_id = ''order-photos'' and public.is_active_staff())';
  end if;
end
$$;
