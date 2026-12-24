create table public.payments (
  id uuid primary key default gen_random_uuid(),
  pickup_group_id uuid not null references public.pickup_groups (id),
  amount integer not null check (amount <> 0),
  payment_date date not null,
  method text not null check (method in ('Tunai', 'Transfer', 'QRIS')),
  note text not null default '' check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);

create index payments_pickup_group_id_idx on public.payments (pickup_group_id);

alter table public.payments enable row level security;

create policy "Staf aktif boleh membaca Pembayaran"
  on public.payments
  for select
  to authenticated
  using (public.is_active_staff());

create policy "Staf aktif boleh menambah Pembayaran"
  on public.payments
  for insert
  to authenticated
  with check (public.is_active_staff());

revoke all on public.payments from anon;
grant select, insert on public.payments to authenticated;
