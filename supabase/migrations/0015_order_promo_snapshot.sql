alter table public.orders
  add column promo_name text,
  add column promo_discount_type text,
  add column promo_discount_value integer,
  add column discount_amount integer not null default 0;

alter table public.orders
  add column final_price integer not null
    generated always as (service_price - discount_amount) stored;

alter table public.orders
  add constraint orders_discount_amount_nonnegative
    check (discount_amount >= 0),
  add constraint orders_discount_amount_within_price
    check (discount_amount <= service_price),
  add constraint orders_final_price_nonnegative
    check (final_price >= 0),
  add constraint orders_promo_snapshot_complete
    check (
      (
        promo_name is null
        and promo_discount_type is null
        and promo_discount_value is null
        and discount_amount = 0
      )
      or (
        promo_name is not null
        and char_length(btrim(promo_name)) > 0
        and promo_discount_type is not null
        and promo_discount_value is not null
      )
    ),
  add constraint orders_promo_discount_type_valid
    check (
      promo_discount_type is null
      or promo_discount_type in ('percent', 'amount')
    ),
  add constraint orders_promo_discount_value_valid
    check (
      promo_discount_value is null
      or (promo_discount_type = 'percent' and promo_discount_value between 1 and 100)
      or (promo_discount_type = 'amount' and promo_discount_value > 0)
    ),
  add constraint orders_package_no_promo
    check (
      service_kind <> 'package'
      or (
        promo_name is null
        and promo_discount_type is null
        and promo_discount_value is null
        and discount_amount = 0
      )
    );

grant update (
  promo_name,
  promo_discount_type,
  promo_discount_value,
  discount_amount,
  service_kind
) on public.orders to authenticated;
