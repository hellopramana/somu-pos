create policy "Staf aktif boleh menghapus Order"
  on public.orders
  for delete
  to authenticated
  using (public.is_active_staff());

revoke delete on public.orders from anon;
grant delete on public.orders to authenticated;

create policy "Staf aktif boleh menghapus Grup pickup kosong tanpa Pembayaran"
  on public.pickup_groups
  for delete
  to authenticated
  using (
    public.is_active_staff()
    and not exists (
      select 1
      from public.orders o
      where o.pickup_group_id = public.pickup_groups.id
    )
    and not exists (
      select 1
      from public.payments p
      where p.pickup_group_id = public.pickup_groups.id
    )
  );

revoke delete on public.pickup_groups from anon;
grant delete on public.pickup_groups to authenticated;
