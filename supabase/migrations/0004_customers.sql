create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) > 0),
  wa_number text not null check (wa_number ~ '^08[1-9][0-9]{7,10}$'),
  default_address text not null default '' check (char_length(default_address) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.customers enable row level security;

create policy "Staf aktif boleh membaca Pelanggan"
  on public.customers
  for select
  to authenticated
  using (public.is_active_staff());

create policy "Staf aktif boleh menambah Pelanggan"
  on public.customers
  for insert
  to authenticated
  with check (public.is_active_staff());

create policy "Staf aktif boleh mengubah Pelanggan"
  on public.customers
  for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

create policy "Staf aktif boleh menghapus Pelanggan"
  on public.customers
  for delete
  to authenticated
  using (public.is_active_staff());

revoke all on public.customers from anon;
grant select, insert, update, delete on public.customers to authenticated;
