create table public.promos (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) > 0),
  discount_type text not null check (discount_type in ('percent', 'amount')),
  discount_value integer not null check (
    (discount_type = 'percent' and discount_value between 1 and 100)
    or (discount_type = 'amount' and discount_value > 0)
  ),
  valid_from date,
  valid_to date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promos_valid_period check (
    valid_from is null or valid_to is null or valid_to >= valid_from
  )
);

alter table public.promos enable row level security;

create policy "Staf aktif boleh membaca Promo"
  on public.promos
  for select
  to authenticated
  using (public.is_active_staff());

create policy "Staf aktif boleh menambah Promo"
  on public.promos
  for insert
  to authenticated
  with check (public.is_active_staff());

create policy "Staf aktif boleh mengubah Promo"
  on public.promos
  for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

create policy "Staf aktif boleh menghapus Promo"
  on public.promos
  for delete
  to authenticated
  using (public.is_active_staff());

revoke all on public.promos from anon;
grant select, insert, update, delete on public.promos to authenticated;
