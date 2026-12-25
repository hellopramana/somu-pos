import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Label from '@radix-ui/react-label';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  Cross1Icon,
  Pencil1Icon,
  TrashIcon,
} from '@radix-ui/react-icons';
import type { BrandSettings } from '../lib/domain/brand';
import type { Customer } from '../lib/domain/customer';
import type { Promo } from '../lib/domain/promo';
import {
  ORDER_STATUSES,
  formatOrderDate,
  formatOrderHistoryTime,
  formatRewashWarrantyDeadline,
  isBillableOrder,
  lastCompletedAt,
  localDateInTimeZone,
  sortOrderHistoryNewestFirst,
  validateOrderStatusChange,
  type GroupBilling,
  type Order,
  type OrderHistoryEntry,
  type OrderStatus,
} from '../lib/domain/order';
import type { EditOrderPayloads } from '../lib/domain/edit-order';
import {
  DEFAULT_ORDER_TABLE_PAGE_SIZE,
  DEFAULT_ORDER_TABLE_SORT,
  ORDER_TABLE_COLUMN_LABELS,
  ORDER_TABLE_PAGE_SIZES,
  ORDER_TABLE_SORT_OPTIONS,
  filterOrderTableRows,
  formatOrderPickupCell,
  normalizeOrderTablePageSize,
  orderTableSortValue,
  packageBadgeLabel,
  paginateOrderTableRows,
  parseOrderTableSortValue,
  sortOrderTableRows,
  toggleOrderTableSort,
  type OrderTablePageSize,
  type OrderTableSort,
  type OrderTableSortKey,
} from '../lib/domain/order-table';
import {
  summarizePayments,
  type Payment,
  type PaymentDraft,
} from '../lib/domain/payment';
import { formatOrderPromoSnapshot } from '../lib/domain/order-pricing';
import type { PickupGroup } from '../lib/domain/pickup';
import {
  formatRupiah,
  serviceKindLabel,
  type Service,
} from '../lib/domain/service';
import { buildOrderWaData } from '../lib/domain/wa-message';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import {
  changeOrderStatus,
  deleteOrder,
  fetchOrderHistory,
  fetchOrders,
  recalculatePickupGroupOngkir,
  setOrderRewash,
  updateOrderWithPickupGroup,
} from '../lib/order-data';
import { createPayment, fetchPayments } from '../lib/payment-data';
import { fetchCustomers } from '../lib/customer-data';
import { fetchPickupGroups } from '../lib/pickup-data';
import { fetchPromos } from '../lib/promo-data';
import { fetchServices } from '../lib/service-data';
import { getSupabaseClient } from '../lib/supabase';
import { OrderEditForm } from './OrderEditForm';
import { OrderPhotoManager } from './OrderPhotoManager';
import { PaymentSection } from './PaymentSection';
import { WaMessagePanel } from './WaMessagePanel';

interface OrderManagerProps {
  settings: BrandSettings;
  focusOrderId?: string | null;
  onFocusHandled?: () => void;
  onNewOrder?: () => void;
}

const ORDER_DETAIL_TABS = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'status', label: 'Status & Riwayat' },
  { id: 'foto', label: 'Foto' },
  { id: 'pembayaran', label: 'Pembayaran' },
  { id: 'wa', label: 'Pesan WA' },
] as const;

type OrderDetailTab = (typeof ORDER_DETAIL_TABS)[number]['id'];

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

function sortHeaderAriaSort(
  sort: OrderTableSort,
  key: OrderTableSortKey,
): 'ascending' | 'descending' | 'none' {
  if (sort.key !== key) {
    return 'none';
  }

  return sort.direction === 'asc' ? 'ascending' : 'descending';
}

function OrderSortHeader({
  label,
  sortKey,
  sort,
  onSort,
}: {
  label: string;
  sortKey: OrderTableSortKey;
  sort: OrderTableSort;
  onSort: (key: OrderTableSortKey) => void;
}) {
  const active = sort.key === sortKey;

  return (
    <button
      type="button"
      className="order-table__sort"
      onClick={() => onSort(sortKey)}
      aria-label={`Urutkan berdasarkan ${label}`}
    >
      {label}
      {active ? (
        sort.direction === 'asc' ? (
          <ArrowUpIcon className="order-table__sort-icon" aria-hidden="true" />
        ) : (
          <ArrowDownIcon className="order-table__sort-icon" aria-hidden="true" />
        )
      ) : null}
    </button>
  );
}

export function OrderManager({
  settings,
  focusOrderId = null,
  onFocusHandled,
  onNewOrder,
}: OrderManagerProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [groups, setGroups] = useState<PickupGroup[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<OrderTableSort>(DEFAULT_ORDER_TABLE_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<OrderTablePageSize>(
    DEFAULT_ORDER_TABLE_PAGE_SIZE,
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<OrderDetailTab>('ringkasan');
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [history, setHistory] = useState<OrderHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [statusDraft, setStatusDraft] = useState<OrderStatus>('Baru');
  const [statusNote, setStatusNote] = useState('');
  const [statusErrors, setStatusErrors] = useState<
    Partial<Record<'toStatus' | 'note', string>>
  >({});
  const [statusSaving, setStatusSaving] = useState(false);
  const [rewashSaving, setRewashSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const client = getSupabaseClient();
      const [
        orderList,
        groupList,
        serviceList,
        customerList,
        promoList,
        paymentList,
      ] = await Promise.all([
        fetchOrders(client),
        fetchPickupGroups(client),
        fetchServices(client),
        fetchCustomers(client),
        fetchPromos(client),
        fetchPayments(client),
      ]);
      setOrders(orderList);
      setGroups(groupList);
      setServices(serviceList);
      setCustomers(customerList);
      setPromos(promoList);
      setPayments(paymentList);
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

  const loadHistory = useCallback(async (orderId: string) => {
    setHistoryLoading(true);
    setHistoryError(null);

    try {
      const client = getSupabaseClient();
      const entries = await fetchOrderHistory(client, orderId);
      setHistory(sortOrderHistoryNewestFirst(entries));
    } catch (error) {
      setHistory([]);
      setHistoryError(
        errorMessage(error, 'Riwayat Order gagal dimuat. Coba lagi.'),
      );
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setHistory([]);
      setHistoryError(null);
      setHistoryLoading(false);
      return;
    }

    void loadHistory(selectedId);
  }, [selectedId, loadHistory]);

  const groupById = useMemo(
    () => new Map(groups.map((group) => [group.id ?? '', group])),
    [groups],
  );

  const enrichedOrders = useMemo(
    () =>
      orders.map((order) => {
        const group = groupById.get(order.pickupGroupId);

        return {
          ...order,
          customerName: order.customerName ?? group?.customerName,
          customerWaNumber: order.customerWaNumber ?? group?.customerWaNumber,
        };
      }),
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

      const totalFinalPrice = groupOrders
        .filter(isBillableOrder)
        .reduce(
          (sum, order) =>
            Number.isFinite(order.finalPrice) && order.finalPrice > 0
              ? sum + order.finalPrice
              : sum,
          0,
        );

      map.set(groupId, {
        totalFinalPrice,
        freeShipping: group.ongkir === 0 && group.normalOngkir > 0,
        ongkir: group.ongkir,
        totalTagihan: totalFinalPrice + group.ongkir,
      });
    }

    return map;
  }, [ordersByGroup, groupById]);

  const filteredOrders = useMemo(
    () =>
      filterOrderTableRows(enrichedOrders, {
        query,
        status: statusFilter,
        dateFrom,
        dateTo,
        timezone: settings.timezone,
      }),
    [enrichedOrders, query, statusFilter, dateFrom, dateTo, settings.timezone],
  );

  const sortedOrders = useMemo(
    () => sortOrderTableRows(filteredOrders, sort),
    [filteredOrders, sort],
  );

  const pagination = useMemo(
    () => paginateOrderTableRows(sortedOrders, { page, pageSize }),
    [sortedOrders, page, pageSize],
  );

  const visibleOrders = pagination.rows;

  useEffect(() => {
    setPage(1);
  }, [
    query,
    statusFilter,
    dateFrom,
    dateTo,
    sort.key,
    sort.direction,
    pageSize,
  ]);

  useEffect(() => {
    if (pagination.page !== page) {
      setPage(pagination.page);
    }
  }, [pagination.page, page]);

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
    setActiveTab('ringkasan');
    setNotice(null);
    setActionError(null);
    setPaymentNotice(null);
    setStatusDraft(order.status);
    setStatusNote('');
    setStatusErrors({});
  }

  useEffect(() => {
    if (!focusOrderId || loading) {
      return;
    }

    const target = enrichedOrders.find((order) => order.id === focusOrderId);

    if (target) {
      selectOrder(target);
    }

    onFocusHandled?.();
  }, [focusOrderId, loading, enrichedOrders, onFocusHandled]);

  function handleModalOpenChange(open: boolean) {
    if (open) {
      return;
    }

    setSelectedId(null);
    setEditingId(null);
    setActionError(null);
    setNotice(null);
    setPaymentNotice(null);
    setStatusNote('');
    setStatusErrors({});
  }

  function applyUpdatedOrder(updated: Order) {
    setOrders((current) =>
      current.map((item) =>
        item.id === updated.id
          ? {
              ...item,
              status: updated.status,
              rewash: updated.rewash,
              updatedAt: updated.updatedAt,
            }
          : item,
      ),
    );
  }

  function startEdit() {
    if (!selectedOrder?.id) {
      return;
    }

    setEditingId(selectedOrder.id);
    setActiveTab('ringkasan');
    setNotice(null);
    setActionError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setActionError(null);
  }

  async function handleUpdateOrder(payload: EditOrderPayloads) {
    if (!editingOrder?.id) {
      throw new Error('Order tidak ditemukan.');
    }

    const orderId = editingOrder.id;
    const pickupGroupId = editingOrder.pickupGroupId;
    const client = getSupabaseClient();
    const result = await updateOrderWithPickupGroup(client, {
      orderId,
      pickupGroupId,
      order: payload.order,
      group: payload.group,
      freeShippingMin: settings.freeShippingMin,
    });
    const updatedGroup: PickupGroup = {
      ...result.group,
      id: result.group.id ?? pickupGroupId,
      ongkir: result.billing.ongkir,
    };
    const updatedOrder = result.order;

    setOrders((current) =>
      current.map((item) => {
        if (item.id === updatedOrder.id) {
          return updatedOrder;
        }

        if (item.pickupGroupId === pickupGroupId) {
          return {
            ...item,
            customerName:
              updatedOrder.customerName ??
              updatedGroup.customerName ??
              item.customerName,
            customerWaNumber:
              updatedOrder.customerWaNumber ??
              updatedGroup.customerWaNumber ??
              item.customerWaNumber,
          };
        }

        return item;
      }),
    );
    setGroups((current) =>
      current.map((group) =>
        group.id === pickupGroupId ? updatedGroup : group,
      ),
    );
    setEditingId(null);
    setActionError(null);
    setNotice('Order diperbarui.');
  }

  async function handleStatusSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    if (!selectedOrder?.id) {
      return;
    }

    const validation = validateOrderStatusChange({
      toStatus: statusDraft,
      note: statusNote,
    });
    setStatusErrors(validation.errors);

    if (!validation.valid) {
      return;
    }

    setStatusSaving(true);
    setActionError(null);
    setNotice(null);

    try {
      const client = getSupabaseClient();
      const updated = await changeOrderStatus(
        client,
        selectedOrder.id,
        statusDraft,
        validation.note,
      );
      applyUpdatedOrder(updated);
      const billing = await recalculatePickupGroupOngkir(
        client,
        updated.pickupGroupId,
        settings.freeShippingMin,
      );
      setGroups((current) =>
        current.map((group) =>
          group.id === updated.pickupGroupId
            ? { ...group, ongkir: billing.ongkir }
            : group,
        ),
      );
      setStatusNote('');
      setNotice('Status order diperbarui.');
      await loadHistory(selectedOrder.id);
    } catch (error) {
      setActionError(errorMessage(error, 'Status order gagal diubah. Coba lagi.'));
    } finally {
      setStatusSaving(false);
    }
  }

  async function handleRewashToggle(checked: boolean) {
    if (!selectedOrder?.id || rewashSaving) {
      return;
    }

    setRewashSaving(true);
    setActionError(null);
    setNotice(null);

    try {
      const client = getSupabaseClient();
      const updated = await setOrderRewash(client, selectedOrder.id, checked);
      applyUpdatedOrder(updated);
      setNotice(
        checked
          ? 'Order ditandai sebagai Cuci ulang.'
          : 'Penanda Cuci ulang dilepas.',
      );
      await loadHistory(selectedOrder.id);
    } catch (error) {
      setActionError(
        errorMessage(error, 'Penanda Cuci ulang gagal diubah. Coba lagi.'),
      );
    } finally {
      setRewashSaving(false);
    }
  }

  async function handleDeleteOrder(order: Order) {
    if (!order.id || deletingId) {
      return;
    }

    const orderId = order.id;
    const pickupGroupId = order.pickupGroupId;

    const confirmed = window.confirm(
      `Hapus Order ${orderId}? Riwayat Order dan Foto Order ikut dihapus. Tindakan ini tidak bisa dibatalkan.`,
    );

    if (!confirmed) {
      return;
    }

    setDeletingId(orderId);
    setActionError(null);
    setNotice(null);
    setPaymentNotice(null);

    try {
      const client = getSupabaseClient();
      const result = await deleteOrder(
        client,
        orderId,
        pickupGroupId,
        settings.freeShippingMin,
      );

      setOrders((current) =>
        current.filter((item) => item.id !== orderId),
      );

      if (result.groupDeleted) {
        setGroups((current) =>
          current.filter((group) => group.id !== pickupGroupId),
        );
        setPayments((current) =>
          current.filter(
            (payment) => payment.pickupGroupId !== pickupGroupId,
          ),
        );
      } else if (result.billing) {
        setGroups((current) =>
          current.map((group) =>
            group.id === pickupGroupId
              ? { ...group, ongkir: result.billing!.ongkir }
              : group,
          ),
        );
      }

      if (selectedId === orderId) {
        setSelectedId(null);
        setEditingId(null);
        setStatusDraft('Baru');
        setStatusNote('');
        setStatusErrors({});
        setHistory([]);
        setHistoryError(null);
      }
      setNotice('Order berhasil dihapus.');
    } catch (error) {
      setActionError(errorMessage(error, 'Order gagal dihapus. Coba lagi.'));
    } finally {
      setDeletingId(null);
    }
  }

  async function handleCreatePayment(draft: PaymentDraft) {
    if (!selectedOrder?.id) {
      throw new Error('Order tidak ditemukan.');
    }

    setPaymentNotice(null);

    const client = getSupabaseClient();
    const created = await createPayment(client, {
      ...draft,
      pickupGroupId: selectedOrder.pickupGroupId,
    });

    setPayments((current) => [...current, created]);
    setPaymentNotice(
      created.amount < 0
        ? 'Refund tercatat di Riwayat Pembayaran.'
        : 'Pembayaran tercatat di Riwayat Pembayaran.',
    );
  }

  function resetFilters() {
    setQuery('');
    setStatusFilter('');
    setDateFrom('');
    setDateTo('');
  }

  function handleTableSort(key: OrderTableSortKey) {
    setSort((current) => toggleOrderTableSort(current, key));
  }

  function handleSortOptionChange(value: string) {
    setSort(parseOrderTableSortValue(value));
  }

  const editingGroup =
    editingOrder === null
      ? null
      : (groupById.get(editingOrder.pickupGroupId) ?? null);
  const editingGroupOrders =
    editingOrder === null
      ? []
      : (ordersByGroup.get(editingOrder.pickupGroupId) ?? [editingOrder]);
  const selectedBilling = selectedOrder
    ? (billingByGroup.get(selectedOrder.pickupGroupId) ?? null)
    : null;
  const selectedPayments = useMemo(
    () =>
      selectedOrder
        ? payments.filter(
            (payment) =>
              payment.pickupGroupId === selectedOrder.pickupGroupId,
          )
        : [],
    [payments, selectedOrder],
  );
  const selectedPaymentSummary = useMemo(() => {
    if (!selectedOrder || !selectedBilling) {
      return null;
    }

    return summarizePayments({
      totalTagihan: selectedBilling.totalTagihan,
      payments: selectedPayments,
    });
  }, [selectedOrder, selectedBilling, selectedPayments]);
  const paymentDefaultDate = useMemo(
    () => localDateInTimeZone(new Date(), settings.timezone),
    [settings.timezone],
  );
  const lastCompleted = useMemo(() => lastCompletedAt(history), [history]);
  const warrantyDeadlineLabel = lastCompleted
    ? formatRewashWarrantyDeadline(lastCompleted, settings.timezone)
    : null;
  const selectedWaData = useMemo(() => {
    if (!selectedOrder) {
      return null;
    }

    return buildOrderWaData({
      customerName:
        selectedOrder.customerName ??
        groupById.get(selectedOrder.pickupGroupId)?.customerName ??
        null,
      orderId: selectedOrder.id ?? null,
      serviceName: selectedOrder.serviceName,
      totalTagihan: selectedBilling?.totalTagihan ?? null,
      estimatedCompletionDate: selectedOrder.estimatedCompletionDate,
    });
  }, [selectedOrder, selectedBilling, groupById]);

  function historyChangeLabel(entry: OrderHistoryEntry): string {
    if (entry.changeType === 'rewash') {
      return entry.toRewash ? 'Cuci ulang: ditandai' : 'Cuci ulang: dilepas';
    }

    return `Status order: ${entry.fromStatus ?? '-'} → ${entry.toStatus ?? '-'}`;
  }

  const hasActiveFilters = Boolean(
    query.trim() || statusFilter || dateFrom || dateTo,
  );
  const isEditing = Boolean(selectedOrder && editingOrder);
  const showPageMessages = !selectedOrder;

  return (
    <div className="order-page">
      <section className="settings-card">
        <div className="settings-card__header section-header-row">
          <div>
            <h2>Daftar Order</h2>
            <p>
              Cari Order berdasarkan ID Order, nama Pelanggan, nomor WA, atau
              Layanan. Saring Status order dan rentang tanggal Order masuk
              (mengikuti zona waktu Brand), lalu klik baris atau Detail untuk
              membuka detail Order.
            </p>
          </div>
          {onNewOrder ? (
            <button
              type="button"
              className="button button--primary button--small"
              onClick={onNewOrder}
            >
              Order baru
            </button>
          ) : null}
        </div>

        {showPageMessages && actionError ? (
          <p className="form-error order-page__message" role="alert">
            {actionError}
          </p>
        ) : null}

        {showPageMessages && notice ? (
          <p className="form-notice order-page__message" role="status">
            {notice}
          </p>
        ) : null}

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
              placeholder="Cari ID Order, nama Pelanggan, nomor WA, atau Layanan"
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

          <div className="field order-filters__date">
            <Label.Root className="field__label" htmlFor="order-date-from">
              Tanggal masuk dari
            </Label.Root>
            <input
              id="order-date-from"
              className="field__input"
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(event) => setDateFrom(event.target.value)}
              disabled={loading || Boolean(loadError)}
            />
          </div>

          <div className="field order-filters__date">
            <Label.Root className="field__label" htmlFor="order-date-to">
              Sampai tanggal
            </Label.Root>
            <input
              id="order-date-to"
              className="field__input"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => setDateTo(event.target.value)}
              disabled={loading || Boolean(loadError)}
            />
          </div>

          <div className="field order-filters__sort">
            <Label.Root className="field__label" htmlFor="order-sort">
              Urutkan
            </Label.Root>
            <select
              id="order-sort"
              className="field__input"
              value={orderTableSortValue(sort)}
              onChange={(event) => handleSortOptionChange(event.target.value)}
              disabled={loading || Boolean(loadError)}
            >
              {ORDER_TABLE_SORT_OPTIONS.map((option) => (
                <option
                  key={`${option.key}:${option.direction}`}
                  value={`${option.key}:${option.direction}`}
                >
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters ? (
            <button
              type="button"
              className="button button--ghost button--small order-filters__reset"
              onClick={resetFilters}
              disabled={loading || Boolean(loadError)}
            >
              Atur ulang filter
            </button>
          ) : null}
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
            Belum ada Order. Klik Order baru atau tambah Order dari Grup pickup
            di halaman Antar-Jemput.
          </p>
        ) : sortedOrders.length === 0 ? (
          <p className="manager-empty">
            Tidak ada Order yang cocok dengan pencarian, filter Status order,
            atau rentang tanggal. Ubah pencarian atau filter yang dipakai.
          </p>
        ) : (
          <>
            <div className="order-table-wrap">
              <table className="order-table">
                <thead>
                  <tr>
                    <th scope="col">{ORDER_TABLE_COLUMN_LABELS.id}</th>
                    <th
                      scope="col"
                      aria-sort={sortHeaderAriaSort(sort, 'customerName')}
                    >
                      <OrderSortHeader
                        label={ORDER_TABLE_COLUMN_LABELS.customer}
                        sortKey="customerName"
                        sort={sort}
                        onSort={handleTableSort}
                      />
                    </th>
                    <th scope="col">{ORDER_TABLE_COLUMN_LABELS.service}</th>
                    <th scope="col">{ORDER_TABLE_COLUMN_LABELS.pickup}</th>
                    <th
                      scope="col"
                      aria-sort={sortHeaderAriaSort(
                        sort,
                        'estimatedCompletionDate',
                      )}
                    >
                      <OrderSortHeader
                        label={ORDER_TABLE_COLUMN_LABELS.estimatedCompletionDate}
                        sortKey="estimatedCompletionDate"
                        sort={sort}
                        onSort={handleTableSort}
                      />
                    </th>
                    <th
                      scope="col"
                      aria-sort={sortHeaderAriaSort(sort, 'status')}
                    >
                      <OrderSortHeader
                        label={ORDER_TABLE_COLUMN_LABELS.status}
                        sortKey="status"
                        sort={sort}
                        onSort={handleTableSort}
                      />
                    </th>
                    <th scope="col" className="order-table__number">
                      {ORDER_TABLE_COLUMN_LABELS.totalTagihan}
                    </th>
                    <th scope="col">{ORDER_TABLE_COLUMN_LABELS.actions}</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleOrders.map((order) => {
                    const group = groupById.get(order.pickupGroupId);
                    const billing = billingByGroup.get(order.pickupGroupId);
                    const paketBadge = packageBadgeLabel(order.serviceKind);

                    return (
                      <tr
                        key={order.id ?? `${order.pickupGroupId}-${order.createdAt ?? ''}`}
                        className="order-table__row"
                        onClick={() => selectOrder(order)}
                      >
                        <td>
                          <span className="order-table__id">
                            {order.id ?? '-'}
                          </span>
                        </td>
                        <td>
                          <span className="order-table__customer">
                            {order.customerName || 'Pelanggan tidak diketahui'}
                          </span>
                          {order.customerWaNumber ? (
                            <span className="order-table__sub">
                              {order.customerWaNumber}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <div className="order-table__badges">
                            <span>{order.serviceName}</span>
                            {paketBadge ? (
                              <span className="item-row__badge item-row__badge--warning">
                                {paketBadge}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="order-table__pickup">
                          {formatOrderPickupCell(group)}
                        </td>
                        <td className="order-table__date">
                          {formatOrderDate(order.estimatedCompletionDate)}
                        </td>
                        <td>
                          <div className="order-table__badges">
                            <span
                              className="item-row__badge order-status"
                              data-status={order.status}
                            >
                              {order.status}
                            </span>
                            {order.rewash ? (
                              <span className="item-row__badge order-rewash-badge">
                                Cuci ulang
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="order-table__number">
                          {billing ? formatRupiah(billing.totalTagihan) : '-'}
                        </td>
                        <td className="order-table__actions">
                          <div className="order-table__actions-inner">
                            <button
                              type="button"
                              className="button button--ghost button--small"
                              onClick={(event) => {
                                event.stopPropagation();
                                selectOrder(order);
                              }}
                              disabled={!order.id}
                            >
                              Detail
                            </button>
                            <button
                              type="button"
                              className="button button--ghost button--small button--danger"
                              onClick={(event) => {
                                event.stopPropagation();
                                void handleDeleteOrder(order);
                              }}
                              disabled={!order.id || deletingId === order.id}
                            >
                              {deletingId === order.id
                                ? 'Menghapus...'
                                : 'Hapus'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="order-pagination">
              <p className="form-hint">
                Menampilkan {pagination.startRow}–{pagination.endRow} dari{' '}
                {pagination.totalRows} Order
              </p>
              <div className="order-pagination__controls">
                <label className="order-pagination__size" htmlFor="order-page-size">
                  <span>Baris per halaman</span>
                  <select
                    id="order-page-size"
                    className="field__input"
                    value={pageSize}
                    onChange={(event) =>
                      setPageSize(
                        normalizeOrderTablePageSize(event.target.value),
                      )
                    }
                    disabled={loading || Boolean(loadError)}
                  >
                    {ORDER_TABLE_PAGE_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="order-pagination__pages">
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    disabled={pagination.page <= 1}
                  >
                    Sebelumnya
                  </button>
                  <span className="order-pagination__page-label">
                    Halaman {pagination.page} dari {pagination.totalPages}
                  </span>
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() =>
                      setPage((current) =>
                        Math.min(pagination.totalPages, current + 1),
                      )
                    }
                    disabled={pagination.page >= pagination.totalPages}
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </section>

      <Dialog.Root
        open={Boolean(selectedOrder)}
        onOpenChange={handleModalOpenChange}
      >
        {selectedOrder ? (
          <Dialog.Portal>
            <Dialog.Overlay className="order-modal-overlay" />
            <Dialog.Content
              className="order-modal"
              aria-describedby={undefined}
            >
              <div className="order-modal__header">
                <Dialog.Title className="order-modal__title">
                  <span>{selectedOrder.id}</span>
                  <span
                    className="item-row__badge order-status"
                    data-status={selectedOrder.status}
                  >
                    {selectedOrder.status}
                  </span>
                  {selectedOrder.rewash ? (
                    <span className="item-row__badge order-rewash-badge">
                      Cuci ulang
                    </span>
                  ) : null}
                </Dialog.Title>

                <div className="order-modal__actions">
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={startEdit}
                    disabled={
                      isEditing || deletingId === selectedOrder.id
                    }
                  >
                    <Pencil1Icon className="button__icon" aria-hidden="true" />
                    Ubah
                  </button>
                  <button
                    type="button"
                    className="button button--ghost button--small button--danger"
                    onClick={() => void handleDeleteOrder(selectedOrder)}
                    disabled={deletingId === selectedOrder.id}
                  >
                    <TrashIcon className="button__icon" aria-hidden="true" />
                    {deletingId === selectedOrder.id ? 'Menghapus...' : 'Hapus'}
                  </button>
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="button button--ghost button--small order-modal__close"
                      aria-label="Tutup detail Order"
                    >
                      <Cross1Icon className="button__icon" aria-hidden="true" />
                    </button>
                  </Dialog.Close>
                </div>
              </div>

              {actionError || notice ? (
                <div className="order-modal__notices">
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
                </div>
              ) : null}

              {isEditing && editingOrder ? (
                <div className="order-modal__body">
                  <div className="order-modal__edit">
                    <div className="order-modal__edit-header">
                      <h3>Ubah Order</h3>
                      <p className="form-hint">
                        Perbarui Pelanggan, antar jemput, Layanan/Paket, Promo,
                        intake, dan Estimasi selesai. Snapshot harga, Diskon,
                        harga akhir, serta Ongkir dan gratis ongkir dihitung
                        ulang saat disimpan.
                      </p>
                    </div>
                    {editingGroup ? (
                      <OrderEditForm
                        key={editingOrder.id}
                        settings={settings}
                        order={editingOrder}
                        group={editingGroup}
                        groupOrders={editingGroupOrders}
                        customers={customers}
                        services={services}
                        promos={promos}
                        onSubmit={handleUpdateOrder}
                        onCancel={cancelEdit}
                      />
                    ) : (
                      <p className="form-error" role="alert">
                        Grup pickup Order tidak ditemukan. Muat ulang data lalu
                        coba lagi.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div
                    className="order-modal__tabs"
                    role="tablist"
                    aria-label="Detail Order"
                  >
                    {ORDER_DETAIL_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        id={`order-tab-${tab.id}`}
                        aria-selected={activeTab === tab.id}
                        aria-controls={`order-panel-${tab.id}`}
                        className={`order-modal__tab${
                          activeTab === tab.id
                            ? ' order-modal__tab--active'
                            : ''
                        }`}
                        onClick={() => setActiveTab(tab.id)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="order-modal__body">
                    <div
                      className="order-modal__panel"
                      id={`order-panel-${activeTab}`}
                      role="tabpanel"
                      aria-labelledby={`order-tab-${activeTab}`}
                    >
                      {activeTab === 'ringkasan' ? (
                        <dl className="detail-list order-modal__detail-list">
                          <div>
                            <dt>Pelanggan</dt>
                            <dd>
                              {selectedOrder.customerName ||
                                groupById.get(selectedOrder.pickupGroupId)
                                  ?.customerName ||
                                'Pelanggan tidak diketahui'}
                            </dd>
                          </div>
                          <div>
                            <dt>Nomor WA Pelanggan</dt>
                            <dd>
                              {selectedOrder.customerWaNumber || 'Belum diisi'}
                            </dd>
                          </div>
                          <div>
                            <dt>Grup pickup</dt>
                            <dd>
                              {formatOrderPickupCell(
                                groupById.get(selectedOrder.pickupGroupId),
                              )}
                            </dd>
                          </div>
                          <div>
                            <dt>Layanan (snapshot)</dt>
                            <dd>
                              {selectedOrder.serviceName}
                              {selectedOrder.serviceKind === 'package' ? (
                                <span className="item-row__badge item-row__badge--warning">
                                  {serviceKindLabel(selectedOrder.serviceKind)}
                                </span>
                              ) : null}
                            </dd>
                          </div>
                          <div>
                            <dt>Harga Layanan</dt>
                            <dd>{formatRupiah(selectedOrder.servicePrice)}</dd>
                          </div>
                          <div>
                            <dt>Promo (snapshot)</dt>
                            <dd>
                              {formatOrderPromoSnapshot({
                                promoName: selectedOrder.promoName,
                                discountType: selectedOrder.discountType,
                                discountValue: selectedOrder.discountValue,
                              }) ?? 'Tanpa promo'}
                            </dd>
                          </div>
                          <div>
                            <dt>Diskon</dt>
                            <dd>{formatRupiah(selectedOrder.discountAmount)}</dd>
                          </div>
                          <div>
                            <dt>Harga akhir</dt>
                            <dd>{formatRupiah(selectedOrder.finalPrice)}</dd>
                          </div>
                          <div>
                            <dt>Estimasi selesai</dt>
                            <dd>
                              {formatOrderDate(
                                selectedOrder.estimatedCompletionDate,
                              )}
                            </dd>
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
                            <dt>Persetujuan risiko</dt>
                            <dd>
                              {selectedOrder.riskApproved
                                ? 'Sudah disetujui'
                                : 'Belum'}
                            </dd>
                          </div>
                          <div>
                            <dt>Catatan</dt>
                            <dd>{selectedOrder.notes || 'Belum ada catatan'}</dd>
                          </div>
                          <div>
                            <dt>Total tagihan Grup pickup</dt>
                            <dd>
                              {selectedBilling
                                ? formatRupiah(
                                    selectedBilling.totalTagihan,
                                  )
                                : '-'}
                              {selectedBilling ? (
                                <span className="order-billing-detail">
                                  Total harga akhir{' '}
                                  {formatRupiah(
                                    selectedBilling.totalFinalPrice,
                                  )}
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
                      ) : null}

                      {activeTab === 'status' ? (
                        <>
                          <section className="customer-history">
                            <h3>Ubah Status order</h3>
                            <form
                              className="manager-form order-status-form"
                              onSubmit={handleStatusSubmit}
                              noValidate
                            >
                              <div className="form-grid">
                                <div className="field">
                                  <Label.Root
                                    className="field__label"
                                    htmlFor="order-new-status"
                                  >
                                    Status order
                                  </Label.Root>
                                  <select
                                    id="order-new-status"
                                    className="field__input"
                                    value={statusDraft}
                                    onChange={(event) => {
                                      setStatusDraft(
                                        event.target.value as OrderStatus,
                                      );
                                      setStatusErrors((current) => ({
                                        ...current,
                                        toStatus: undefined,
                                      }));
                                    }}
                                    disabled={statusSaving}
                                  >
                                    {ORDER_STATUSES.map((status) => (
                                      <option key={status} value={status}>
                                        {status}
                                      </option>
                                    ))}
                                  </select>
                                  {statusErrors.toStatus ? (
                                    <p className="field__error" role="alert">
                                      {statusErrors.toStatus}
                                    </p>
                                  ) : null}
                                  <p className="form-hint">
                                    Semua Status order bisa dipilih dari status
                                    saat ini.
                                  </p>
                                </div>

                                <div className="field">
                                  <Label.Root
                                    className="field__label"
                                    htmlFor="order-status-note"
                                  >
                                    Catatan
                                  </Label.Root>
                                  <textarea
                                    id="order-status-note"
                                    className="field__textarea"
                                    rows={2}
                                    value={statusNote}
                                    placeholder="Wajib diisi bila memilih Dibatalkan."
                                    onChange={(event) => {
                                      setStatusNote(event.target.value);
                                      setStatusErrors((current) => ({
                                        ...current,
                                        note: undefined,
                                      }));
                                    }}
                                    disabled={statusSaving}
                                  />
                                  {statusErrors.note ? (
                                    <p className="field__error" role="alert">
                                      {statusErrors.note}
                                    </p>
                                  ) : null}
                                </div>
                              </div>

                              <div className="manager-form__actions">
                                <button
                                  type="submit"
                                  className="button button--primary button--small"
                                  disabled={statusSaving}
                                >
                                  {statusSaving
                                    ? 'Menyimpan...'
                                    : 'Simpan Status order'}
                                </button>
                              </div>
                            </form>
                          </section>

                          <section className="customer-history">
                            <h3>Cuci ulang</h3>
                            <label
                              className="checkbox-field"
                              htmlFor="order-rewash"
                            >
                              <input
                                id="order-rewash"
                                type="checkbox"
                                checked={Boolean(selectedOrder.rewash)}
                                onChange={(event) =>
                                  void handleRewashToggle(event.target.checked)
                                }
                                disabled={rewashSaving}
                              />
                              <span>
                                <span className="checkbox-field__title">
                                  Tandai Order sebagai Cuci ulang
                                </span>
                                <span className="checkbox-field__hint">
                                  Centang atau lepas penanda Cuci ulang. Setiap
                                  perubahan tercatat di Riwayat Order.
                                </span>
                              </span>
                            </label>
                            {warrantyDeadlineLabel ? (
                              <p className="order-warranty-info">
                                Garansi cuci ulang sampai{' '}
                                {warrantyDeadlineLabel}
                              </p>
                            ) : null}
                          </section>

                          <section className="customer-history">
                            <h3>Riwayat Order</h3>
                            {historyError ? (
                              <div
                                className="form-error manager-error"
                                role="alert"
                              >
                                <p>{historyError}</p>
                                <button
                                  type="button"
                                  className="button button--ghost button--small"
                                  onClick={() =>
                                    selectedOrder.id
                                      ? void loadHistory(selectedOrder.id)
                                      : undefined
                                  }
                                  disabled={historyLoading}
                                >
                                  Coba lagi
                                </button>
                              </div>
                            ) : historyLoading ? (
                              <p className="form-hint" role="status">
                                Memuat Riwayat Order...
                              </p>
                            ) : history.length === 0 ? (
                              <p className="manager-empty">
                                Belum ada perubahan Status order atau Cuci
                                ulang untuk Order ini.
                              </p>
                            ) : (
                              <ol className="order-history-list">
                                {history.map((entry, index) => (
                                  <li
                                    key={
                                      entry.id ??
                                      `${entry.createdAt}-${index}`
                                    }
                                    className="order-history-item"
                                  >
                                    <div className="order-history-item__header">
                                      <span className="order-history-item__change">
                                        {historyChangeLabel(entry)}
                                      </span>
                                      {index === 0 ? (
                                        <span className="item-row__badge order-history-badge">
                                          Terbaru
                                        </span>
                                      ) : null}
                                    </div>
                                    {entry.note ? (
                                      <p className="order-history-item__note">
                                        Catatan: {entry.note}
                                      </p>
                                    ) : null}
                                    <p className="order-history-item__meta">
                                      Oleh {entry.actorName || 'Staf'} ·{' '}
                                      {formatOrderHistoryTime(
                                        entry.createdAt,
                                        settings.timezone,
                                      )}
                                    </p>
                                  </li>
                                ))}
                              </ol>
                            )}
                          </section>
                        </>
                      ) : null}

                      {activeTab === 'foto' && selectedOrder.id ? (
                        <OrderPhotoManager
                          key={selectedOrder.id}
                          orderId={selectedOrder.id}
                        />
                      ) : null}

                      {activeTab === 'pembayaran' ? (
                        <PaymentSection
                          pickupGroupId={selectedOrder.pickupGroupId}
                          summary={selectedPaymentSummary}
                          payments={selectedPayments}
                          defaultDate={paymentDefaultDate}
                          notice={paymentNotice}
                          onSubmit={handleCreatePayment}
                        />
                      ) : null}

                      {activeTab === 'wa' ? (
                        selectedWaData ? (
                          <WaMessagePanel
                            data={selectedWaData}
                            waNumber={selectedOrder.customerWaNumber ?? null}
                          />
                        ) : (
                          <p className="manager-empty">
                            Data pesan WA belum tersedia untuk Order ini.
                          </p>
                        )
                      ) : null}
                    </div>
                  </div>
                </>
              )}
            </Dialog.Content>
          </Dialog.Portal>
        ) : null}
      </Dialog.Root>
    </div>
  );
}
