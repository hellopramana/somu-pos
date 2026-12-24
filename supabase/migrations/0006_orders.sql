alter table public.pickup_groups
  add column normal_ongkir integer check (normal_ongkir >= 0);

update public.pickup_groups
set normal_ongkir = ongkir;

create table public.orders (
  id text primary key check (char_length(btrim(id)) > 0),
  pickup_group_id uuid not null references public.pickup_groups (id),
  service_name text not null check (char_length(btrim(service_name)) > 0),
  service_price integer not null check (service_price >= 0),
  material text not null check (
    char_length(btrim(material)) > 0
    and char_length(material) <= 200
  ),
  brand_model text not null default '' check (char_length(brand_model) <= 200),
  loose_sole boolean not null default false,
  initial_condition text not null check (
    char_length(btrim(initial_condition)) > 0
    and char_length(initial_condition) <= 500
  ),
  shoe_value integer not null check (shoe_value >= 0),
  risk_approved boolean not null default false check (risk_approved = true),
  notes text not null default '' check (char_length(notes) <= 500),
  estimated_completion_date date not null,
  status text not null default 'Baru' check (
    status in (
      'Baru',
      'Diproses',
      'Siap Diambil / Diantar',
      'Selesai',
      'Dibatalkan'
    )
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index orders_pickup_group_id_idx on public.orders (pickup_group_id);

alter table public.orders enable row level security;

create policy "Staf aktif boleh membaca Order"
  on public.orders
  for select
  to authenticated
  using (public.is_active_staff());

create policy "Staf aktif boleh menambah Order"
  on public.orders
  for insert
  to authenticated
  with check (public.is_active_staff());

create policy "Staf aktif boleh mengubah Order"
  on public.orders
  for update
  to authenticated
  using (public.is_active_staff())
  with check (public.is_active_staff());

revoke all on public.orders from anon;
grant select, insert, update on public.orders to authenticated;

create table public.order_id_counters (
  prefix text not null check (prefix ~ '^[A-Za-z0-9]+$'),
  order_date date not null,
  last_number integer not null default 0 check (last_number >= 0),
  primary key (prefix, order_date)
);

alter table public.order_id_counters enable row level security;
revoke all on public.order_id_counters from anon, authenticated;

create or replace function public.next_order_id(p_at timestamptz default now())
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings record;
  v_local_date date;
  v_number integer;
begin
  if not public.is_active_staff() then
    raise exception 'Hanya staf aktif yang boleh membuat ID Order.'
      using errcode = '42501';
  end if;

  select order_prefix, timezone
    into v_settings
  from public.brand_settings
  where id = 1;

  if not found then
    raise exception 'Pengaturan Brand belum diatur.' using errcode = 'P0001';
  end if;

  v_local_date := (p_at at time zone v_settings.timezone)::date;

  insert into public.order_id_counters (prefix, order_date, last_number)
  values (v_settings.order_prefix, v_local_date, 1)
  on conflict (prefix, order_date)
  do update set last_number = public.order_id_counters.last_number + 1
  returning last_number into v_number;

  return v_settings.order_prefix
    || '-' || to_char(v_local_date, 'YYMMDD')
    || '-' || lpad(v_number::text, 3, '0');
end;
$$;

revoke all on function public.next_order_id(timestamptz) from public;
revoke all on function public.next_order_id(timestamptz) from anon;
grant execute on function public.next_order_id(timestamptz) to authenticated;
