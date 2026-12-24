create table if not exists public.brand_settings (
  id smallint primary key default 1 check (id = 1),
  brand_name text not null check (char_length(btrim(brand_name)) > 0),
  logo_url text,
  accent_color text not null default '#1f4fd8' check (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  order_prefix text not null check (order_prefix ~ '^[A-Za-z0-9]+$'),
  timezone text not null default 'Asia/Makassar' check (char_length(btrim(timezone)) > 0),
  opening_time time,
  closing_time time,
  courier_radius_km numeric not null default 0 check (courier_radius_km >= 0),
  courier_base_km numeric not null default 0 check (courier_base_km >= 0),
  courier_base_fee numeric not null default 0 check (courier_base_fee >= 0),
  courier_per_km_fee numeric not null default 0 check (courier_per_km_fee >= 0),
  free_shipping_min numeric not null default 0 check (free_shipping_min >= 0),
  origin_address text not null check (char_length(btrim(origin_address)) > 0),
  origin_latitude double precision not null check (origin_latitude between -90 and 90),
  origin_longitude double precision not null check (origin_longitude between -180 and 180),
  rain_season_enabled boolean not null default false,
  rejected_materials text[] not null default '{}'::text[],
  no_loose_sole boolean not null default false,
  max_shoe_value numeric not null default 0 check (max_shoe_value >= 0),
  updated_at timestamptz not null default now(),
  check (courier_base_km <= courier_radius_km),
  check (
    (opening_time is null and closing_time is null)
    or (
      opening_time is not null
      and closing_time is not null
      and closing_time > opening_time
    )
  )
);

alter table public.brand_settings enable row level security;

drop policy if exists "Staf aktif boleh membaca pengaturan Brand" on public.brand_settings;
create policy "Staf aktif boleh membaca pengaturan Brand"
  on public.brand_settings
  for select
  to authenticated
  using (public.is_active_staff());

drop policy if exists "Staf aktif boleh menambah pengaturan Brand" on public.brand_settings;
create policy "Staf aktif boleh menambah pengaturan Brand"
  on public.brand_settings
  for insert
  to authenticated
  with check (public.is_active_staff());

drop policy if exists "Staf aktif boleh mengubah pengaturan Brand" on public.brand_settings;
create policy "Staf aktif boleh mengubah pengaturan Brand"
  on public.brand_settings
  for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

revoke all on public.brand_settings from anon;
grant select, insert, update on public.brand_settings to authenticated;

create or replace function public.get_public_brand_identity()
returns table (
  brand_name text,
  logo_url text,
  accent_color text
)
language sql
stable
security definer
set search_path = public
as $$
  select bs.brand_name, bs.logo_url, bs.accent_color
  from public.brand_settings bs
  where bs.id = 1;
$$;

revoke all on function public.get_public_brand_identity() from public;
grant execute on function public.get_public_brand_identity() to anon, authenticated;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public)
    values ('brand-assets', 'brand-assets', true)
    on conflict (id) do update set public = true;
  end if;

  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists "Aset Brand boleh dibaca publik" on storage.objects';
    execute 'create policy "Aset Brand boleh dibaca publik"
      on storage.objects
      for select
      to anon, authenticated
      using (bucket_id = ''brand-assets'')';

    execute 'drop policy if exists "Staf aktif boleh upload aset Brand" on storage.objects';
    execute 'create policy "Staf aktif boleh upload aset Brand"
      on storage.objects
      for insert
      to authenticated
      with check (bucket_id = ''brand-assets'' and public.is_active_staff())';

    execute 'drop policy if exists "Staf aktif boleh ubah aset Brand" on storage.objects';
    execute 'create policy "Staf aktif boleh ubah aset Brand"
      on storage.objects
      for update
      to authenticated
      using (bucket_id = ''brand-assets'' and public.is_active_staff())
      with check (bucket_id = ''brand-assets'' and public.is_active_staff())';

    execute 'drop policy if exists "Staf aktif boleh hapus aset Brand" on storage.objects';
    execute 'create policy "Staf aktif boleh hapus aset Brand"
      on storage.objects
      for delete
      to authenticated
      using (bucket_id = ''brand-assets'' and public.is_active_staff())';
  end if;
end
$$;
