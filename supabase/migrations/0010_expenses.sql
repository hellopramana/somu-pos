create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null,
  amount integer not null check (amount > 0),
  description text not null check (
    char_length(btrim(description)) > 0
    and char_length(description) <= 500
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index expenses_expense_date_idx on public.expenses (expense_date);

alter table public.expenses enable row level security;

create policy "Staf aktif boleh membaca Pengeluaran"
  on public.expenses
  for select
  to authenticated
  using (public.is_active_staff());

create policy "Staf aktif boleh menambah Pengeluaran"
  on public.expenses
  for insert
  to authenticated
  with check (public.is_active_staff());

create policy "Staf aktif boleh mengubah Pengeluaran"
  on public.expenses
  for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

create policy "Staf aktif boleh menghapus Pengeluaran"
  on public.expenses
  for delete
  to authenticated
  using (public.is_active_staff());

revoke all on public.expenses from anon;
grant select, insert, update, delete on public.expenses to authenticated;
