alter table public.services
  add column kind text not null default 'service'
  constraint services_kind_valid check (kind in ('service', 'package'));

update public.services
set kind = 'service'
where kind is null;

alter table public.orders
  add column service_kind text not null default 'service'
  constraint orders_service_kind_valid check (
    service_kind in ('service', 'package')
  );

update public.orders
set service_kind = 'service'
where service_kind is null;
