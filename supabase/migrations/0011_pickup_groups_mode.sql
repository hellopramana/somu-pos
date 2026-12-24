alter table public.pickup_groups
  add column pickup_mode text not null default 'antar_jemput'
  check (pickup_mode in ('antar_jemput', 'tanpa_antar_jemput'));

alter table public.pickup_groups
  alter column address drop not null,
  alter column latitude drop not null,
  alter column longitude drop not null,
  alter column pickup_date drop not null;

alter table public.pickup_groups
  drop constraint pickup_groups_address_check,
  drop constraint pickup_groups_latitude_check,
  drop constraint pickup_groups_longitude_check,
  drop constraint pickup_groups_distance_km_check,
  drop constraint pickup_groups_ongkir_check,
  drop constraint pickup_groups_override_note_check,
  drop constraint pickup_groups_check,
  drop constraint pickup_groups_normal_ongkir_check;

alter table public.pickup_groups
  add constraint pickup_groups_address_check check (
    pickup_mode = 'tanpa_antar_jemput'
    or (
      address is not null
      and char_length(btrim(address)) > 0
      and char_length(address) <= 500
    )
  ),
  add constraint pickup_groups_latitude_check check (
    pickup_mode = 'tanpa_antar_jemput'
    or (latitude is not null and latitude between -90 and 90)
  ),
  add constraint pickup_groups_longitude_check check (
    pickup_mode = 'tanpa_antar_jemput'
    or (longitude is not null and longitude between -180 and 180)
  ),
  add constraint pickup_groups_distance_km_check check (
    pickup_mode = 'tanpa_antar_jemput' or distance_km >= 0
  ),
  add constraint pickup_groups_ongkir_check check (
    pickup_mode = 'tanpa_antar_jemput' or ongkir >= 0
  ),
  add constraint pickup_groups_override_note_check check (
    char_length(override_note) <= 500
  ),
  add constraint pickup_groups_normal_ongkir_check check (
    normal_ongkir is null or normal_ongkir >= 0
  ),
  add constraint pickup_groups_antar_jemput_check check (
    pickup_mode <> 'antar_jemput'
    or (
      address is not null
      and char_length(btrim(address)) > 0
      and char_length(address) <= 500
      and latitude is not null
      and latitude between -90 and 90
      and longitude is not null
      and longitude between -180 and 180
      and pickup_date is not null
      and distance_km >= 0
      and ongkir >= 0
      and (not radius_override or char_length(btrim(override_note)) > 0)
    )
  ),
  add constraint pickup_groups_tanpa_antar_jemput_check check (
    pickup_mode <> 'tanpa_antar_jemput'
    or (
      address is null
      and latitude is null
      and longitude is null
      and pickup_date is null
      and pickup_time is null
      and distance_km = 0
      and ongkir = 0
      and coalesce(normal_ongkir, 0) = 0
      and radius_override = false
      and btrim(override_note) = ''
    )
  );
