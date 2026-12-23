create table public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) > 0),
  price integer not null check (price >= 0),
  min_days integer not null check (min_days >= 1),
  max_days integer not null check (max_days >= min_days),
  description text not null default '' check (char_length(description) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.services enable row level security;

create policy "Staf aktif boleh membaca Layanan"
  on public.services
  for select
  to authenticated
  using (public.is_active_staff());

create policy "Staf aktif boleh menambah Layanan"
  on public.services
  for insert
  to authenticated
  with check (public.is_active_staff());

create policy "Staf aktif boleh mengubah Layanan"
  on public.services
  for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

create policy "Staf aktif boleh menghapus Layanan"
  on public.services
  for delete
  to authenticated
  using (public.is_active_staff());

revoke all on public.services from anon;
grant select, insert, update, delete on public.services to authenticated;

create table public.wa_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) > 0),
  content text not null check (char_length(btrim(content)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.wa_templates enable row level security;

create policy "Staf aktif boleh membaca template pesan WA"
  on public.wa_templates
  for select
  to authenticated
  using (public.is_active_staff());

create policy "Staf aktif boleh menambah template pesan WA"
  on public.wa_templates
  for insert
  to authenticated
  with check (public.is_active_staff());

create policy "Staf aktif boleh mengubah template pesan WA"
  on public.wa_templates
  for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

create policy "Staf aktif boleh menghapus template pesan WA"
  on public.wa_templates
  for delete
  to authenticated
  using (public.is_active_staff());

revoke all on public.wa_templates from anon;
grant select, insert, update, delete on public.wa_templates to authenticated;
