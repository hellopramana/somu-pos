create table public.staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) > 0),
  role text not null default 'operator' check (role in ('owner', 'operator')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.staff enable row level security;

create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.staff
    where user_id = auth.uid()
      and active = true
  );
$$;

create policy "Staf boleh membaca data staf"
  on public.staff
  for select
  to authenticated
  using (public.is_active_staff() or user_id = auth.uid());

create policy "Staf aktif boleh menambah data staf"
  on public.staff
  for insert
  to authenticated
  with check (public.is_active_staff());

create policy "Staf aktif boleh mengubah data staf"
  on public.staff
  for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

create policy "Staf aktif boleh menghapus data staf"
  on public.staff
  for delete
  to authenticated
  using (public.is_active_staff());

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.staff to authenticated;
grant execute on function public.is_active_staff() to authenticated;
