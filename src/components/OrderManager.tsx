import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { BrandSettings } from '../lib/domain/brand';
import {
  ORDER_STATUSES,
  calculateGroupBilling,
  filterOrders,
  formatOrderDate,
  type GroupBilling,
  type Order,
  type OrderIntakeDraft,
  type OrderStatus,
} from '../lib/domain/order';
import {
  formatPickupSchedule,
  type PickupGroup,
} from '../lib/domain/pickup';
import { formatRupiah, type Service } from '../lib/domain/service';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import {
  fetchOrders,
  recalculatePickupGroupOngkir,
  updateOrder,
} from '../lib/order-data';
import { fetchPickupGroups } from '../lib/pickup-data';
import { fetchServices } from '../lib/service-data';
import { getSupabaseClient } from '../lib/supabase';
import { OrderForm } from './OrderForm';

interface OrderManagerProps {
  settings: BrandSettings;
}

const SNAPSHOT_SERVICE_ID = '__snapshot__';

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

function toEditInitial(
  order: Order,
  services: Service[],
): {
  values: OrderIntakeDraft;
  snapshotOption: { name: string; price: number } | null;
} {
  const matching = services.find(
    (service) =>
      service.name === order.serviceName &&
      service.price === order.servicePrice,
  );

  return {
    values: {
      serviceId: matching?.id ?? SNAPSHOT_SERVICE_ID,
      material: order.material,
      brandModel: order.brandModel,
      looseSole: order.looseSole,
      initialCondition: order.initialCondition,
      shoeValue: order.shoeValue,
      riskApproved: order.riskApproved,
      notes: order.notes,
      estimatedCompletionDate: order.estimatedCompletionDate,
    },
    snapshotOption: matching
      ? null
      : { name: order.serviceName, price: order.servicePrice },
  };
}

export function OrderManager({ settings }: OrderManagerProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [groups, setGroups] = useState<PickupGroup[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const client = getSupabaseClient();
      const [orderList, groupList, serviceList] = await Promise.all([
        fetchOrders(client),
        fetchPickupGroups(client),
        fetchServices(client),
      ]);
      setOrders(orderList);
      setGroups(groupList);
      setServices(serviceList);
    } catch (error) {
      setLoadError(
        errorMessage(error, 'Data Order gagal dimuat. Coba lagi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const groupById = useMemo(
    () => new Map(groups.map((group) => [group.id ?? '', group])),
    [groups],
  );

  const enrichedOrders = useMemo(
    () =>
      orders.map((order) => ({
        ...order,
        customerName:
          order.customerName ??
          groupById.get(order.pickupGroupId)?.customerName,
      })),
    [orders, groupById],
  );

  const ordersByGroup = useMemo(() => {
    const map = new Map<string, Order[]>();

    for (const order of orders) {
      const list = map.get(order.pickupGroupId) ?? [];
      list.push(order);
      map.set(order.pickupGroupId, list);
    }

    return map;
  }, [orders]);

  const billingByGroup = useMemo(() => {
    const map = new Map<string, GroupBilling>();

    for (const [groupId, groupOrders] of ordersByGroup) {
      const group = groupById.get(groupId);

      if (!group) {
        continue;
      }

      map.set(
        groupId,
        calculateGroupBilling({
          servicePrices: groupOrders.map((order) => order.servicePrice),
          normalOngkir: group.normalOngkir,
          freeShippingMin: settings.freeShippingMin,
        }),
      );
    }

    return map;
  }, [ordersByGroup, groupById, settings.freeShippingMin]);

  const filteredOrders = useMemo(
    () =>
      filterOrders(enrichedOrders, {
        query,
        status: statusFilter,
      }),
    [enrichedOrders, query, statusFilter],
  );

  const selectedOrder =
    enrichedOrders.find((order) => order.id === selectedId) ?? null;
  const editingOrder =
    editingId === null
      ? null
      : (enrichedOrders.find((order) => order.id === editingId) ?? null);

  function selectOrder(order: Order) {
    if (!order.id) {
      return;
    }

    setSelectedId(order.id);
    setEditingId(null);
    setNotice(null);
    setActionError(null);
  }

  function startEdit() {
    if (!selectedOrder?.id) {
      return;
    }

    setEditingId(selectedOrder.id);
    setNotice(null);
    setActionError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setActionError(null);
  }

  async function handleUpdateOrder(values: OrderIntakeDraft) {
    if (!editingOrder?.id) {
      throw new Error('Order tidak ditemukan.');
    }

    let serviceName: string;
    let servicePrice: number;

    if (values.serviceId === SNAPSHOT_SERVICE_ID) {
      serviceName = editingOrder.serviceName;
      servicePrice = editingOrder.servicePrice;
    } else {
      const service = services.find(
        (item) => item.id === values.serviceId,
      );

      if (!service) {
        throw new Error('Layanan yang dipilih tidak ditemukan.');
      }

      serviceName = service.name;
      servicePrice = service.price;
    }

    const client = getSupabaseClient();
    const updated = await updateOrder(client, editingOrder.id, {
      serviceName,
      servicePrice,
      material: values.material,
      brandModel: values.brandModel,
      looseSole: values.looseSole,
      initialCondition: values.initialCondition,
      shoeValue: values.shoeValue,
      riskApproved: values.riskApproved,
      notes: values.notes,
      estimatedCompletionDate: values.estimatedCompletionDate,
    });

    const billing = await recalculatePickupGroupOngkir(
      client,
      updated.pickupGroupId,
      settings.freeShippingMin,
    );

    setOrders((current) =>
      current.map((item) => (item.id === updated.id ? updated : item)),
    );
    setGroups((current) =>
      current.map((group) =>
        group.id === updated.pickupGroupId
          ? { ...group, ongkir: billing.ongkir }
          : group,
      ),
    );
    setEditingId(null);
    setActionError(null);
    setNotice('Order diperbarui.');
  }

  function groupLabel(order: Order): string {
    const group = groupById.get(order.pickupGroupId);

    if (!group) {
      return 'Grup pickup tidak ditemukan';
    }

    return `${formatPickupSchedule(group.pickupDate, group.pickupTime)} · ${group.address}`;
  }

  const editInitial =
    editingOrder === null ? null : toEditInitial(editingOrder, services);
  const selectedBilling = selectedOrder
    ? (billingByGroup.get(selectedOrder.pickupGroupId) ?? null)
    : null;

  return (
    <div className="order-layout">
      <section className="settings-card">
        <div className="settings-card__header">
          <h2>Daftar Order</h2>
          <p>
            Cari Order berdasarkan ID Order, nama Pelanggan, atau Layanan, lalu
            saring berdasarkan Status order.
          </p>
        </div>

        <div className="order-filters">
          <div className="field order-filters__search">
            <Label.Root className="field__label" htmlFor="order-search">
              Cari Order
            </Label.Root>
            <input
              id="order-search"
              className="field__input"
              type="search"
              value={query}
              placeholder="Cari ID Order, nama Pelanggan, atau Layanan"
              onChange={(event) => setQuery(event.target.value)}
              disabled={loading || Boolean(loadError)}
            />
          </div>

          <div className="field order-filters__status">
            <Label.Root className="field__label" htmlFor="order-status-filter">
              Filter Status order
            </Label.Root>
            <select
              id="order-status-filter"
              className="field__input"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as OrderStatus | '')
              }
              disabled={loading || Boolean(loadError)}
            >
              <option value="">Semua status</option>
              {ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loadError ? (
          <div className="form-error manager-error" role="alert">
            <p>{loadError}</p>
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={() => void loadData()}
              disabled={loading}
            >
              Coba lagi
            </button>
          </div>
        ) : loading ? (
          <p className="form-hint" role="status">
            Memuat Order...
          </p>
        ) : orders.length === 0 ? (
          <p className="manager-empty">
            Belum ada Order. Tambah Order dari Grup pickup di halaman
            Antar-Jemput.
          </p>
        ) : filteredOrders.length === 0 ? (
          <p className="manager-empty">
            Tidak ada Order yang cocok dengan pencarian atau filter Status
            order.
          </p>
        ) : (
          <ul className="item-list">
            {filteredOrders.map((order) => {
              const billing = billingByGroup.get(order.pickupGroupId);

              return (
                <li
                  key={order.id ?? order.pickupGroupId}
                  className={`item-row order-row${
                    selectedId === order.id ? ' order-row--selected' : ''
                  }`}
                >
                  <div className="item-row__main">
                    <div className="item-row__title">
                      {order.id}
                      <span
                        className="item-row__badge order-status"
                        data-status={order.status}
                      >
                        {order.status}
                      </span>
                    </div>
                    <p className="item-row__meta">
                      Pelanggan: {order.customerName || 'Pelanggan tidak diketahui'}
                    </p>
                    <p className="item-row__meta">
                      Layanan: {order.serviceName} ·{' '}
                      {formatRupiah(order.servicePrice)}
                    </p>
                    <p className="item-row__meta">
                      Estimasi selesai:{' '}
                      {formatOrderDate(order.estimatedCompletionDate)}
                    </p>
                    <p className="item-row__meta">
                      Total tagihan Grup pickup:{' '}
                      {billing ? formatRupiah(billing.totalTagihan) : '-'}
                    </p>
                  </div>
                  <div className="item-row__actions">
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      onClick={() => selectOrder(order)}
                      disabled={!order.id}
                    >
                      Detail
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="settings-card order-detail">
        <div className="settings-card__header">
          <h2>Detail Order</h2>
          <p>
            Lihat snapshot Layanan, intake, Estimasi selesai, Status order,
            Pelanggan, grup pickup, dan total tagihan grup.
          </p>
        </div>

        {actionError ? (
          <p className="form-error" role="alert">
            {actionError}
          </p>
        ) : null}

        {notice ? (
          <p className="form-notice" role="status">
            {notice}
          </p>
        ) : null}

        {selectedOrder && editingOrder && editInitial ? (
          <OrderForm
            key={editingOrder.id}
            settings={settings}
            services={services}
            initialValues={editInitial.values}
            snapshotOption={editInitial.snapshotOption}
            submitLabel="Simpan perubahan"
            onSubmit={handleUpdateOrder}
            onCancel={cancelEdit}
          />
        ) : selectedOrder ? (
          <>
            <div className="order-detail__title">
              <div className="item-row__title">
                {selectedOrder.id}
                <span
                  className="item-row__badge order-status"
                  data-status={selectedOrder.status}
                >
                  {selectedOrder.status}
                </span>
              </div>
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={startEdit}
              >
                Ubah Order
              </button>
            </div>

            <dl className="detail-list">
              <div>
                <dt>Pelanggan</dt>
                <dd>
                  {selectedOrder.customerName ||
                    groupById.get(selectedOrder.pickupGroupId)?.customerName ||
                    'Pelanggan tidak diketahui'}
                </dd>
              </div>
              <div>
                <dt>Grup pickup</dt>
                <dd>{groupLabel(selectedOrder)}</dd>
              </div>
              <div>
                <dt>Layanan (snapshot)</dt>
                <dd>
                  {selectedOrder.serviceName} ·{' '}
                  {formatRupiah(selectedOrder.servicePrice)}
                </dd>
              </div>
              <div>
                <dt>Estimasi selesai</dt>
                <dd>{formatOrderDate(selectedOrder.estimatedCompletionDate)}</dd>
              </div>
              <div>
                <dt>Status order</dt>
                <dd>{selectedOrder.status}</dd>
              </div>
              <div>
                <dt>Bahan</dt>
                <dd>{selectedOrder.material}</dd>
              </div>
              <div>
                <dt>Merek/model</dt>
                <dd>{selectedOrder.brandModel || 'Belum diisi'}</dd>
              </div>
              <div>
                <dt>Sol lepas</dt>
                <dd>{selectedOrder.looseSole ? 'Ya' : 'Tidak'}</dd>
              </div>
              <div>
                <dt>Kondisi/kerusakan awal</dt>
                <dd>{selectedOrder.initialCondition}</dd>
              </div>
              <div>
                <dt>Nilai sepatu</dt>
                <dd>{formatRupiah(selectedOrder.shoeValue)}</dd>
              </div>
              <div>
                <dt>Persetujuan risiko</dt>
                <dd>{selectedOrder.riskApproved ? 'Sudah disetujui' : 'Belum'}</dd>
              </div>
              <div>
                <dt>Catatan</dt>
                <dd>{selectedOrder.notes || 'Belum ada catatan'}</dd>
              </div>
              <div>
                <dt>Total tagihan Grup pickup</dt>
                <dd>
                  {selectedBilling
                    ? formatRupiah(selectedBilling.totalTagihan)
                    : '-'}
                  {selectedBilling ? (
                    <span className="order-billing-detail">
                      Total Layanan {formatRupiah(selectedBilling.totalServicePrice)}
                      {' + '}
                      Ongkir{' '}
                      {selectedBilling.freeShipping
                        ? 'gratis ongkir'
                        : formatRupiah(selectedBilling.ongkir)}
                    </span>
                  ) : null}
                </dd>
              </div>
            </dl>

            <section className="customer-history">
              <h3>Foto Order</h3>
              <p className="manager-empty">
                Area foto before/after masih placeholder dan akan tersedia pada
                tiket berikutnya.
              </p>
            </section>

            <section className="customer-history">
              <h3>Riwayat Order</h3>
              <p className="manager-empty">
                Riwayat perubahan Status order masih placeholder dan akan
                tersedia pada tiket berikutnya.
              </p>
            </section>
          </>
        ) : (
          <p className="manager-empty">
            Pilih Order dari daftar untuk melihat detail Order dan total
            tagihan Grup pickup.
          </p>
        )}
      </section>
    </div>
  );
}
