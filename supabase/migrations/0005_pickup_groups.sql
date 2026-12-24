create table public.pickup_groups (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  address text not null check (
    char_length(btrim(address)) > 0
    and char_length(address) <= 500
  ),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  distance_km integer not null check (distance_km >= 0),
  ongkir integer not null check (ongkir >= 0),
  pickup_date date not null,
  pickup_time time,
  radius_override boolean not null default false,
  override_note text not null default '' check (char_length(override_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    not radius_override
    or char_length(btrim(override_note)) > 0
  )
);

alter table public.pickup_groups enable row level security;

create policy "Staf aktif boleh membaca Grup pickup"
  on public.pickup_groups
  for select
  to authenticated
  using (public.is_active_staff());

create policy "Staf aktif boleh menambah Grup pickup"
  on public.pickup_groups
  for insert
  to authenticated
  with check (public.is_active_staff());

create policy "Staf aktif boleh mengubah Grup pickup"
  on public.pickup_groups
  for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

revoke all on public.pickup_groups from anon;
grant select, insert, update on public.pickup_groups to authenticated;
