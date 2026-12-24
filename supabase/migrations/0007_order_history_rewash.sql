alter table public.orders
  add column rewash boolean not null default false;

revoke update on public.orders from authenticated;

grant update (
  pickup_group_id,
  service_name,
  service_price,
  material,
  brand_model,
  loose_sole,
  initial_condition,
  shoe_value,
  risk_approved,
  notes,
  estimated_completion_date,
  created_at,
  updated_at
) on public.orders to authenticated;

create table public.order_history (
  id bigint generated always as identity primary key,
  order_id text not null references public.orders (id) on delete cascade,
  change_type text not null check (change_type in ('status', 'rewash')),
  from_status text check (
    from_status in (
      'Baru',
      'Diproses',
      'Siap Diambil / Diantar',
      'Selesai',
      'Dibatalkan'
    )
  ),
  to_status text check (
    to_status in (
      'Baru',
      'Diproses',
      'Siap Diambil / Diantar',
      'Selesai',
      'Dibatalkan'
    )
  ),
  from_rewash boolean,
  to_rewash boolean,
  note text not null default '' check (char_length(note) <= 500),
  actor_id uuid not null default auth.uid() references auth.users (id),
  actor_name text not null default '',
  created_at timestamptz not null default now(),
  check (
    change_type <> 'status'
    or (
      from_status is not null
      and to_status is not null
      and from_rewash is null
      and to_rewash is null
    )
  ),
  check (
    change_type <> 'rewash'
    or (
      from_rewash is not null
      and to_rewash is not null
      and from_status is null
      and to_status is null
    )
  )
);

create index order_history_order_id_created_at_idx
  on public.order_history (order_id, created_at desc);

alter table public.order_history enable row level security;

create policy "Staf aktif boleh membaca riwayat Order"
  on public.order_history
  for select
  to authenticated
  using (public.is_active_staff());

create policy "Staf aktif boleh menambah riwayat Order"
  on public.order_history
  for insert
  to authenticated
  with check (public.is_active_staff() and actor_id = auth.uid());

revoke all on public.order_history from anon;
grant select, insert on public.order_history to authenticated;

create or replace function public.guard_order_status_rewash_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (
    new.status is distinct from old.status
    or new.rewash is distinct from old.rewash
  ) then
    if coalesce(current_setting('app.order_change_via_rpc', true), '') <> 'rpc' then
      raise exception 'Perubahan Status order dan penanda Cuci ulang harus melalui fungsi perubahan Order.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger orders_guard_status_rewash_changes
  before update on public.orders
  for each row
  execute function public.guard_order_status_rewash_changes();

create or replace function public.change_order_status(
  p_order_id text,
  p_status text,
  p_note text default ''
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_order public.orders;
  v_status text := btrim(coalesce(p_status, ''));
  v_note text := btrim(coalesce(p_note, ''));
begin
  if v_actor_id is null or not public.is_active_staff() then
    raise exception 'Hanya staf aktif yang boleh mengubah Status order.'
      using errcode = '42501';
  end if;

  if v_status not in (
    'Baru',
    'Diproses',
    'Siap Diambil / Diantar',
    'Selesai',
    'Dibatalkan'
  ) then
    raise exception 'Status order tidak valid.' using errcode = '22023';
  end if;

  if char_length(v_note) > 500 then
    raise exception 'Catatan perubahan status maksimal 500 karakter.'
      using errcode = '22001';
  end if;

  if v_status = 'Dibatalkan' and char_length(v_note) = 0 then
    raise exception 'Status Dibatalkan wajib disertai catatan alasan.'
      using errcode = '23514';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order tidak ditemukan.' using errcode = 'P0002';
  end if;

  select name into v_actor_name
  from public.staff
  where user_id = v_actor_id
    and active = true;

  perform set_config('app.order_change_via_rpc', 'rpc', true);

  update public.orders
  set status = v_status,
      updated_at = now()
  where id = p_order_id;

  insert into public.order_history (
    order_id,
    change_type,
    from_status,
    to_status,
    note,
    actor_id,
    actor_name
  ) values (
    p_order_id,
    'status',
    v_order.status,
    v_status,
    v_note,
    v_actor_id,
    coalesce(v_actor_name, '')
  );

  select * into v_order
  from public.orders
  where id = p_order_id;

  return v_order;
end;
$$;

create or replace function public.set_order_rewash(
  p_order_id text,
  p_rewash boolean,
  p_note text default ''
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_order public.orders;
  v_note text := btrim(coalesce(p_note, ''));
  v_rewash boolean := coalesce(p_rewash, false);
begin
  if v_actor_id is null or not public.is_active_staff() then
    raise exception 'Hanya staf aktif yang boleh mengubah penanda Cuci ulang.'
      using errcode = '42501';
  end if;

  if char_length(v_note) > 500 then
    raise exception 'Catatan Cuci ulang maksimal 500 karakter.'
      using errcode = '22001';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order tidak ditemukan.' using errcode = 'P0002';
  end if;

  select name into v_actor_name
  from public.staff
  where user_id = v_actor_id
    and active = true;

  perform set_config('app.order_change_via_rpc', 'rpc', true);

  update public.orders
  set rewash = v_rewash,
      updated_at = now()
  where id = p_order_id;

  insert into public.order_history (
    order_id,
    change_type,
    from_rewash,
    to_rewash,
    note,
    actor_id,
    actor_name
  ) values (
    p_order_id,
    'rewash',
    v_order.rewash,
    v_rewash,
    v_note,
    v_actor_id,
    coalesce(v_actor_name, '')
  );

  select * into v_order
  from public.orders
  where id = p_order_id;

  return v_order;
end;
$$;

revoke all on function public.change_order_status(text, text, text) from public;
revoke all on function public.change_order_status(text, text, text) from anon;
grant execute on function public.change_order_status(text, text, text) to authenticated;

revoke all on function public.set_order_rewash(text, boolean, text) from public;
revoke all on function public.set_order_rewash(text, boolean, text) from anon;
grant execute on function public.set_order_rewash(text, boolean, text) to authenticated;
