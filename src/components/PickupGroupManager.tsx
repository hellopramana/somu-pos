import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { BrandSettings } from '../lib/domain/brand';
import type { Customer } from '../lib/domain/customer';
import {
  isBillableOrder,
  localDateInTimeZone,
  type Order,
  type OrderIntakeDraft,
} from '../lib/domain/order';
import {
  calculateTotalTagihan,
  formatPaymentDate,
  sortPaymentsNewestFirst,
  summarizePayments,
  type Payment,
  type PaymentDraft,
  type PaymentSummary,
} from '../lib/domain/payment';
import { buildOrderPriceSnapshot } from '../lib/domain/order-pricing';
import type { Promo } from '../lib/domain/promo';
import {
  ANTAR_JEMPUT_MODE,
  MAX_OVERRIDE_NOTE_LENGTH,
  MAX_PICKUP_ADDRESS_LENGTH,
  calculateOngkir,
  formatPickupSchedule,
  isAntarJemputMode,
  isValidCoordinate,
  validatePickupGroup,
  type GeoPoint,
  type PickupGroup,
  type PickupGroupDraft,
  type PickupGroupField,
} from '../lib/domain/pickup';
import { formatRupiah, type Service } from '../lib/domain/service';
import { buildPickupGroupWaData } from '../lib/domain/wa-message';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import { fetchCustomers } from '../lib/customer-data';
import {
  createOrder,
  fetchOrders,
  recalculatePickupGroupOngkir,
} from '../lib/order-data';
import {
  createPayment,
  fetchPayments,
} from '../lib/payment-data';
import {
  createPickupGroup,
  fetchPickupGroups,
  updatePickupGroup,
} from '../lib/pickup-data';
import { fetchPromos } from '../lib/promo-data';
import { fetchServices } from '../lib/service-data';
import { getSupabaseClient } from '../lib/supabase';
import { OrderForm } from './OrderForm';
import { OriginPicker, type OriginValue } from './OriginPicker';
import { PaymentForm } from './PaymentForm';
import { WaMessagePanel } from './WaMessagePanel';

interface PickupGroupManagerProps {
  settings: BrandSettings;
}

const EMPTY_DRAFT: PickupGroupDraft = {
  customerId: '',
  pickupMode: ANTAR_JEMPUT_MODE,
  address: '',
  latitude: null,
  longitude: null,
  pickupDate: '',
  pickupTime: null,
  radiusOverride: false,
  overrideNote: '',
};

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

function sortGroups(groups: PickupGroup[]): PickupGroup[] {
  return [...groups].sort((a, b) => {
    const dateCompare = a.pickupDate.localeCompare(b.pickupDate);

    if (dateCompare !== 0) {
      return dateCompare;
    }

    return (a.pickupTime ?? '').localeCompare(b.pickupTime ?? '');
  });
}

export function PickupGroupManager({ settings }: PickupGroupManagerProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [groups, setGroups] = useState<PickupGroup[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<PickupGroupDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<Partial<Record<PickupGroupField, string>>>(
    {},
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pickerResetKey, setPickerResetKey] = useState(0);
  const [orderGroupId, setOrderGroupId] = useState<string | null>(null);
  const [orderFormKey, setOrderFormKey] = useState(0);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const client = getSupabaseClient();
      const [
        customerList,
        groupList,
        serviceList,
        promoList,
        orderList,
        paymentList,
      ] = await Promise.all([
        fetchCustomers(client),
        fetchPickupGroups(client),
        fetchServices(client),
        fetchPromos(client),
        fetchOrders(client),
        fetchPayments(client),
      ]);
      setCustomers(customerList);
      setGroups(
        sortGroups(
          groupList.filter((group) => isAntarJemputMode(group.pickupMode)),
        ),
      );
      setServices(serviceList);
      setPromos(promoList);
      setOrders(orderList);
      setPayments(paymentList);
    } catch (error) {
      setLoadError(
        errorMessage(error, 'Data Antar-Jemput gagal dimuat. Coba lagi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const origin = useMemo<GeoPoint | null>(() => {
    if (
      settings.originLatitude === null ||
      settings.originLongitude === null ||
      !isValidCoordinate(settings.originLatitude, settings.originLongitude)
    ) {
      return null;
    }

    return {
      latitude: settings.originLatitude,
      longitude: settings.originLongitude,
    };
  }, [settings.originLatitude, settings.originLongitude]);

  const destination = useMemo<GeoPoint | null>(() => {
    if (!isValidCoordinate(draft.latitude, draft.longitude)) {
      return null;
    }

    return {
      latitude: draft.latitude as number,
      longitude: draft.longitude as number,
    };
  }, [draft.latitude, draft.longitude]);

  const calculation = useMemo(() => {
    if (!origin || !destination) {
      return null;
    }

    return calculateOngkir({
      origin,
      destination,
      rules: settings,
      totalServicePrice: 0,
      override: draft.radiusOverride,
    });
  }, [origin, destination, settings, draft.radiusOverride]);

  const isOutOfRadius =
    calculation?.status === 'out_of_radius' ||
    (calculation?.status === 'ok' && calculation.outOfRadius);

  const paymentSummaries = useMemo(() => {
    const pricesByGroup = new Map<string, number[]>();

    for (const order of orders) {
      if (!isBillableOrder(order)) {
        continue;
      }

      const list = pricesByGroup.get(order.pickupGroupId) ?? [];
      list.push(order.finalPrice);
      pricesByGroup.set(order.pickupGroupId, list);
    }

    const paymentsByGroup = new Map<string, Payment[]>();

    for (const payment of payments) {
      const list = paymentsByGroup.get(payment.pickupGroupId) ?? [];
      list.push(payment);
      paymentsByGroup.set(payment.pickupGroupId, list);
    }

    const summaries = new Map<string, PaymentSummary>();

    for (const group of groups) {
      if (!group.id) {
        continue;
      }

      const totalTagihan = calculateTotalTagihan(
        pricesByGroup.get(group.id) ?? [],
        group.ongkir,
      );
      summaries.set(
        group.id,
        summarizePayments({
          totalTagihan,
          payments: paymentsByGroup.get(group.id) ?? [],
        }),
      );
    }

    return summaries;
  }, [groups, orders, payments]);

  const selectedGroup =
    selectedGroupId === null
      ? null
      : (groups.find((group) => group.id === selectedGroupId) ?? null);
  const selectedSummary = selectedGroup?.id
    ? (paymentSummaries.get(selectedGroup.id) ?? null)
    : null;
  const selectedPayments = useMemo(
    () =>
      sortPaymentsNewestFirst(
        payments.filter(
          (payment) => payment.pickupGroupId === selectedGroupId,
        ),
      ),
    [payments, selectedGroupId],
  );
  const paymentDefaultDate = useMemo(
    () => localDateInTimeZone(new Date(), settings.timezone),
    [settings.timezone],
  );
  const selectedGroupOrders = useMemo(
    () =>
      selectedGroupId === null
        ? []
        : orders.filter((order) => order.pickupGroupId === selectedGroupId),
    [orders, selectedGroupId],
  );
  const selectedGroupWaData = useMemo(() => {
    if (!selectedGroup) {
      return null;
    }

    const customer =
      selectedGroup.customerName ??
      customers.find((item) => item.id === selectedGroup.customerId)?.name ??
      null;

    return buildPickupGroupWaData({
      customerName: customer,
      orders: selectedGroupOrders.map((order) => ({
        id: order.id,
        serviceName: order.serviceName,
        estimatedCompletionDate: order.estimatedCompletionDate,
      })),
      totalTagihan: selectedSummary?.totalTagihan ?? null,
    });
  }, [selectedGroup, selectedGroupOrders, selectedSummary, customers]);
  const selectedGroupWaNumber = selectedGroup
    ? (selectedGroup.customerWaNumber ??
      customers.find((item) => item.id === selectedGroup.customerId)?.waNumber ??
      null)
    : null;

  const orderGroup =
    orderGroupId === null
      ? null
      : (groups.find((group) => group.id === orderGroupId) ?? null);

  function clearFieldError(field: PickupGroupField) {
    setErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function updateField<K extends PickupGroupField>(
    field: K,
    value: PickupGroupDraft[K],
  ) {
    setDraft((current) => ({ ...current, [field]: value }));
    clearFieldError(field);
    setSubmitError(null);
    setNotice(null);
  }

  function handleLocationChange(next: OriginValue) {
    setDraft((current) => ({
      ...current,
      address: next.address,
      latitude: next.latitude,
      longitude: next.longitude,
    }));
    setErrors((current) => {
      const nextErrors = { ...current };
      delete nextErrors.address;
      delete nextErrors.latitude;
      delete nextErrors.longitude;
      return nextErrors;
    });
    setSubmitError(null);
    setNotice(null);
  }

  function handleOverrideChange(checked: boolean) {
    setDraft((current) => ({
      ...current,
      radiusOverride: checked,
      overrideNote: checked ? current.overrideNote : '',
    }));
    if (!checked) {
      clearFieldError('overrideNote');
    }
    setSubmitError(null);
    setNotice(null);
  }

  function resetForm() {
    setDraft(EMPTY_DRAFT);
    setErrors({});
    setEditingId(null);
    setSelectedGroupId(null);
    setPaymentNotice(null);
    setSubmitError(null);
    setPickerResetKey((current) => current + 1);
  }

  function startEdit(group: PickupGroup) {
    if (!group.id) {
      return;
    }

    setOrderGroupId(null);
    setOrderNotice(null);
    setSelectedGroupId(null);
    setPaymentNotice(null);
    setEditingId(group.id);
    setDraft({
      customerId: group.customerId,
      pickupMode: group.pickupMode,
      address: group.address,
      latitude: group.latitude,
      longitude: group.longitude,
      pickupDate: group.pickupDate,
      pickupTime: group.pickupTime,
      radiusOverride: group.radiusOverride,
      overrideNote: group.overrideNote,
    });
    setErrors({});
    setSubmitError(null);
    setNotice(null);
    setPickerResetKey((current) => current + 1);
  }

  function openDetail(group: PickupGroup) {
    if (!group.id) {
      return;
    }

    setOrderGroupId(null);
    setOrderNotice(null);
    setEditingId(null);
    setSubmitError(null);
    setNotice(null);
    setPaymentNotice(null);
    setSelectedGroupId(group.id);
  }

  function customerLabel(group: PickupGroup): string {
    if (group.customerName) {
      return group.customerName;
    }

    return (
      customers.find((customer) => customer.id === group.customerId)?.name ??
      'Pelanggan tidak diketahui'
    );
  }

  function openOrderForm(group: PickupGroup) {
    if (!group.id) {
      return;
    }

    setOrderGroupId(group.id);
    setOrderFormKey((current) => current + 1);
    setSelectedGroupId(null);
    setEditingId(null);
    setPaymentNotice(null);
    setOrderNotice(null);
    setSubmitError(null);
    setNotice(null);
  }

  function closeOrderForm() {
    setOrderGroupId(null);
    setOrderNotice(null);
  }

  async function handleCreatePayment(draft: PaymentDraft) {
    if (!selectedGroup?.id) {
      throw new Error('Grup pickup tidak ditemukan.');
    }

    setPaymentNotice(null);

    const client = getSupabaseClient();
    const created = await createPayment(client, {
      ...draft,
      pickupGroupId: selectedGroup.id,
    });

    setPayments((current) => [...current, created]);
    setPaymentNotice(
      created.amount < 0
        ? 'Refund tercatat di Riwayat Pembayaran.'
        : 'Pembayaran tercatat di Riwayat Pembayaran.',
    );
  }

  async function handleCreateOrder(
    values: OrderIntakeDraft,
    promo: Promo | null,
  ) {
    if (!orderGroup?.id) {
      throw new Error('Grup pickup tidak ditemukan.');
    }

    const service = services.find(
      (item) => item.id === values.serviceId,
    );

    if (!service) {
      throw new Error('Layanan yang dipilih tidak ditemukan.');
    }

    const pricing = buildOrderPriceSnapshot({
      servicePrice: service.price,
      serviceKind: service.kind,
      promo,
      now: new Date(),
      timezone: settings.timezone,
    });

    if (!pricing.valid) {
      throw new Error(pricing.error ?? 'Promo tidak valid.');
    }

    const client = getSupabaseClient();
    const created = await createOrder(client, {
      pickupGroupId: orderGroup.id,
      serviceName: service.name,
      servicePrice: service.price,
      serviceKind: service.kind,
      promoName: pricing.snapshot.promoName,
      discountType: pricing.snapshot.discountType,
      discountValue: pricing.snapshot.discountValue,
      discountAmount: pricing.snapshot.discountAmount,
      finalPrice: pricing.snapshot.finalPrice,
      material: values.material,
      brandModel: values.brandModel,
      looseSole: values.looseSole,
      initialCondition: values.initialCondition,
      riskApproved: values.riskApproved,
      notes: values.notes,
      estimatedCompletionDate: values.estimatedCompletionDate,
    });

    const billing = await recalculatePickupGroupOngkir(
      client,
      orderGroup.id,
      settings.freeShippingMin,
    );

    setGroups((current) =>
      current.map((item) =>
        item.id === orderGroup.id ? { ...item, ongkir: billing.ongkir } : item,
      ),
    );
    setOrderNotice(
      `Order ${created.id ?? ''} ditambahkan ke Grup pickup.`,
    );
    setOrderFormKey((current) => current + 1);
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    const validation = validatePickupGroup({
      ...draft,
      radiusOverride: draft.radiusOverride && isOutOfRadius,
      overrideNote: isOutOfRadius ? draft.overrideNote : '',
    });
    setErrors(validation.errors);

    if (!validation.valid) {
      setSubmitError('Periksa kembali isian yang ditandai.');
      return;
    }

    const existing = editingId
      ? (groups.find((group) => group.id === editingId) ?? null)
      : null;
    const addressUnchanged =
      existing !== null &&
      existing.address.trim() === draft.address.trim() &&
      existing.latitude === draft.latitude &&
      existing.longitude === draft.longitude;

    if (
      !addressUnchanged &&
      (!calculation || draft.latitude === null || draft.longitude === null)
    ) {
      setSubmitError(
        'Pilih alamat di peta untuk menghitung jarak dan Ongkir.',
      );
      return;
    }

    if (!addressUnchanged && calculation?.status === 'out_of_radius') {
      setSubmitError(
        'Alamat berada di luar radius Brand. Centang override manual dan isi catatan untuk melanjutkan.',
      );
      return;
    }

    if (!addressUnchanged && calculation?.status === 'ok' && calculation.outOfRadius && draft.radiusOverride) {
      const confirmed = window.confirm(
        `Alamat berada di luar radius ${settings.courierRadiusKm} km. Tetap lanjutkan dengan override manual?`,
      );
      if (!confirmed) {
        return;
      }
    }

    let distanceKm: number;
    let ongkir: number;
    let normalOngkir: number;

    if (addressUnchanged && existing) {
      distanceKm = existing.distanceKm;
      ongkir = existing.ongkir;
      normalOngkir = existing.normalOngkir;
    } else if (calculation && calculation.status === 'ok') {
      distanceKm = calculation.roundedKm;
      ongkir = calculation.ongkir;
      normalOngkir = calculation.ongkir;
    } else {
      setSubmitError(
        'Pilih alamat di peta untuk menghitung jarak dan Ongkir.',
      );
      return;
    }

    const useRadiusOverride =
      !addressUnchanged && isOutOfRadius && draft.radiusOverride;
    const trimmedTime = draft.pickupTime?.trim();
    const payload: PickupGroup = {
      id: editingId ?? undefined,
      customerId: draft.customerId.trim(),
      pickupMode: draft.pickupMode,
      address: draft.address.trim(),
      latitude: draft.latitude as number,
      longitude: draft.longitude as number,
      distanceKm,
      ongkir,
      normalOngkir,
      pickupDate: draft.pickupDate,
      pickupTime: trimmedTime ? trimmedTime : null,
      radiusOverride: addressUnchanged && existing ? existing.radiusOverride : useRadiusOverride,
      overrideNote:
        addressUnchanged && existing
          ? existing.overrideNote
          : useRadiusOverride
            ? draft.overrideNote.trim()
            : '',
    };

    setSaving(true);
    setSubmitError(null);
    setNotice(null);

    try {
      const client = getSupabaseClient();
      const saved = editingId
        ? await updatePickupGroup(client, editingId, payload)
        : await createPickupGroup(client, payload);
      let savedGroup = saved;

      if (saved.id) {
        const billing = await recalculatePickupGroupOngkir(
          client,
          saved.id,
          settings.freeShippingMin,
        );
        savedGroup = { ...saved, ongkir: billing.ongkir };
      }

      if (editingId) {
        setGroups((current) =>
          sortGroups(
            current.map((item) =>
              item.id === savedGroup.id ? savedGroup : item,
            ),
          ),
        );
        setNotice('Grup pickup tersimpan.');
      } else {
        setGroups((current) => sortGroups([...current, savedGroup]));
        setNotice('Grup pickup ditambahkan.');
      }

      setDraft(EMPTY_DRAFT);
      setErrors({});
      setEditingId(null);
      setPickerResetKey((current) => current + 1);
    } catch (error) {
      setSubmitError(
        errorMessage(error, 'Gagal menyimpan Grup pickup. Coba lagi.'),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="pickup-layout">
      <section className="settings-card">
        <div className="settings-card__header">
          <h2>Daftar Grup pickup</h2>
          <p>
            Grup pickup menautkan jadwal jemput, alamat, jarak, dan Ongkir untuk
            satu Pelanggan.
          </p>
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
        ) : null}

        {submitError ? (
          <p className="form-error" role="alert">
            {submitError}
          </p>
        ) : null}

        {notice ? (
          <p className="form-notice" role="status">
            {notice}
          </p>
        ) : null}

        {loading ? (
          <p className="form-hint" role="status">
            Memuat Grup pickup...
          </p>
        ) : groups.length === 0 ? (
          <p className="manager-empty">
            Belum ada Grup pickup. Buat Grup pickup melalui formulir di samping.
          </p>
        ) : (
          <ul className="item-list">
            {groups.map((group) => {
              const summary = group.id
                ? (paymentSummaries.get(group.id) ?? null)
                : null;

              return (
                <li
                  key={group.id ?? group.customerId}
                  className={`item-row pickup-row${
                    selectedGroupId === group.id ? ' pickup-row--selected' : ''
                  }`}
                >
                  <div className="item-row__main">
                    <div className="item-row__title">
                      {customerLabel(group)}
                      {summary ? (
                        <span
                          className="item-row__badge payment-status"
                          data-status={summary.status}
                        >
                          {summary.status}
                        </span>
                      ) : null}
                      {group.radiusOverride ? (
                        <span className="item-row__badge item-row__badge--warning">
                          Override radius
                        </span>
                      ) : null}
                    </div>
                    <p className="item-row__meta">
                      Jadwal jemput:{' '}
                      {formatPickupSchedule(group.pickupDate, group.pickupTime)}
                    </p>
                    <p className="item-row__description">{group.address}</p>
                    <p className="item-row__meta">
                      Jarak {group.distanceKm} km · Ongkir{' '}
                      {group.ongkir === 0
                        ? 'Gratis ongkir'
                        : formatRupiah(group.ongkir)}
                    </p>
                    {summary ? (
                      <p className="item-row__meta">
                        Total tagihan {formatRupiah(summary.totalTagihan)} · Sisa
                        tagihan {formatRupiah(summary.sisaTagihan)}
                      </p>
                    ) : null}
                    {group.radiusOverride && group.overrideNote ? (
                      <p className="item-row__description">
                        Catatan override: {group.overrideNote}
                      </p>
                    ) : null}
                  </div>
                  <div className="item-row__actions pickup-row__actions">
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      onClick={() => openDetail(group)}
                      disabled={!group.id}
                    >
                      Detail
                    </button>
                    <button
                      type="button"
                      className="button button--primary button--small"
                      onClick={() => openOrderForm(group)}
                      disabled={saving || !group.id}
                    >
                      Tambah Order
                    </button>
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      onClick={() => startEdit(group)}
                      disabled={saving || !group.id}
                    >
                      Ubah
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {orderGroup ? (
        <section className="settings-card">
          <div className="settings-card__header">
            <h2>Tambah Order di Grup pickup</h2>
            <p>
              {customerLabel(orderGroup)} ·{' '}
              {formatPickupSchedule(
                orderGroup.pickupDate,
                orderGroup.pickupTime,
              )}
            </p>
            <p>
              Pilih Layanan, isi intake, dan bila perlu pilih Promo. Setiap Order
              baru berstatus Baru dan harga Layanan, Promo, Diskon, serta harga
              akhir disimpan sebagai snapshot. Tambahkan satu atau lebih Order ke
              grup ini.
            </p>
          </div>

          {orderNotice ? (
            <p className="form-notice" role="status">
              {orderNotice}
            </p>
          ) : null}

          <OrderForm
            key={orderFormKey}
            settings={settings}
            services={services}
            promos={promos}
            submitLabel="Tambah Order"
            onSubmit={handleCreateOrder}
            onCancel={closeOrderForm}
          />
        </section>
      ) : selectedGroup ? (
        <section className="settings-card pickup-detail">
          <div className="settings-card__header">
            <h2>Detail Grup pickup</h2>
            <p>
              {customerLabel(selectedGroup)} ·{' '}
              {formatPickupSchedule(
                selectedGroup.pickupDate,
                selectedGroup.pickupTime,
              )}
            </p>
            <p>{selectedGroup.address}</p>
          </div>

          {selectedSummary ? (
            <>
              <div className="order-detail__title">
                <div className="item-row__title">
                  Status pembayaran
                  <span
                    className="item-row__badge payment-status"
                    data-status={selectedSummary.status}
                  >
                    {selectedSummary.status}
                  </span>
                </div>
              </div>
              <dl className="detail-list">
                <div>
                  <dt>Total tagihan</dt>
                  <dd>{formatRupiah(selectedSummary.totalTagihan)}</dd>
                </div>
                <div>
                  <dt>Sisa tagihan</dt>
                  <dd>{formatRupiah(selectedSummary.sisaTagihan)}</dd>
                </div>
                <div>
                  <dt>Status pembayaran</dt>
                  <dd>
                    <span
                      className="item-row__badge payment-status"
                      data-status={selectedSummary.status}
                    >
                      {selectedSummary.status}
                    </span>
                  </dd>
                </div>
              </dl>
            </>
          ) : null}

          {selectedGroupWaData ? (
            <WaMessagePanel
              data={selectedGroupWaData}
              waNumber={selectedGroupWaNumber}
            />
          ) : null}

          <section className="customer-history">
            <h3>Riwayat Pembayaran</h3>
            {paymentNotice ? (
              <p className="form-notice" role="status">
                {paymentNotice}
              </p>
            ) : null}
            {selectedPayments.length === 0 ? (
              <p className="manager-empty">
                Belum ada Riwayat Pembayaran untuk Grup pickup ini.
              </p>
            ) : (
              <ol className="payment-history-list">
                {selectedPayments.map((payment, index) => (
                  <li
                    key={payment.id ?? `${payment.paymentDate}-${index}`}
                    className="payment-history-item"
                  >
                    <div className="order-history-item__header">
                      <span
                        className={`payment-history-item__amount${
                          payment.amount < 0
                            ? ' payment-history-item__amount--refund'
                            : ''
                        }`}
                      >
                        {payment.amount < 0 ? 'Refund' : 'Pembayaran'}{' '}
                        {formatRupiah(Math.abs(payment.amount))}
                      </span>
                      {index === 0 ? (
                        <span className="item-row__badge order-history-badge">
                          Terbaru
                        </span>
                      ) : null}
                    </div>
                    <p className="order-history-item__meta">
                      {formatPaymentDate(payment.paymentDate)} · Metode{' '}
                      {payment.method}
                    </p>
                    {payment.note ? (
                      <p className="order-history-item__note">
                        Catatan: {payment.note}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="customer-history">
            <h3>Catat Transaksi</h3>
            <p className="form-hint">
              Catat Pembayaran atau Refund untuk Grup pickup ini. Refund
              disimpan sebagai nominal negatif.
            </p>
            <PaymentForm
              key={selectedGroup.id}
              pickupGroupId={selectedGroup.id ?? ''}
              defaultDate={paymentDefaultDate}
              submitLabel="Simpan transaksi"
              onSubmit={handleCreatePayment}
            />
          </section>
        </section>
      ) : (
      <section className="settings-card">
        <div className="settings-card__header">
          <h2>{editingId ? 'Ubah Grup pickup' : 'Buat Grup pickup'}</h2>
          <p>
            Pilih Pelanggan, cari alamat lewat Photon atau taruh pin di peta,
            lalu atur jadwal jemput.
          </p>
        </div>

        <form className="manager-form pickup-form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <Label.Root className="field__label" htmlFor="pickup-customer">
              Pelanggan
            </Label.Root>
            <select
              id="pickup-customer"
              className="field__input"
              value={draft.customerId}
              onChange={(event) => updateField('customerId', event.target.value)}
              disabled={saving || loading}
            >
              <option value="">Pilih Pelanggan</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name} — {customer.waNumber}
                </option>
              ))}
            </select>
            {errors.customerId ? (
              <p className="field__error" role="alert">
                {errors.customerId}
              </p>
            ) : null}
            {!loading && !loadError && customers.length === 0 ? (
              <p className="form-hint">
                Belum ada Pelanggan. Tambahkan Pelanggan di halaman Pelanggan.
              </p>
            ) : null}
          </div>

          <div className="field">
            <Label.Root className="field__label" htmlFor="pickup-address">
              Alamat jemput
            </Label.Root>
            <input
              id="pickup-address"
              className="field__input"
              type="text"
              maxLength={MAX_PICKUP_ADDRESS_LENGTH}
              value={draft.address}
              placeholder="Hasil pencarian atau ketik alamat manual"
              onChange={(event) => updateField('address', event.target.value)}
              disabled={saving}
            />
            {errors.address ? (
              <p className="field__error" role="alert">
                {errors.address}
              </p>
            ) : null}
            <p className="form-hint">
              Alamat snapshot yang disimpan di Grup pickup.
            </p>
          </div>

          <OriginPicker
            key={pickerResetKey}
            address={draft.address}
            latitude={draft.latitude}
            longitude={draft.longitude}
            onChange={handleLocationChange}
            idPrefix="pickup"
            searchLabel="Cari alamat jemput"
            searchPlaceholder="Contoh: Jalan Contoh No. 1, Kuta"
            mapLabel="Peta alamat jemput"
            emptyHint="Cari alamat, klik peta, atau pakai lokasi saat ini untuk menaruh pin alamat jemput."
            coordinatesLabel="Koordinat alamat"
          />

          {errors.latitude ? (
            <p className="field__error" role="alert">
              {errors.latitude}
            </p>
          ) : null}

          <div className="form-grid">
            <div className="field">
              <Label.Root className="field__label" htmlFor="pickup-date">
                Tanggal jemput
              </Label.Root>
              <input
                id="pickup-date"
                className="field__input"
                type="date"
                value={draft.pickupDate}
                onChange={(event) =>
                  updateField('pickupDate', event.target.value)
                }
                disabled={saving}
              />
              {errors.pickupDate ? (
                <p className="field__error" role="alert">
                  {errors.pickupDate}
                </p>
              ) : null}
            </div>

            <div className="field">
              <Label.Root className="field__label" htmlFor="pickup-time">
                Jam jemput (opsional)
              </Label.Root>
              <input
                id="pickup-time"
                className="field__input"
                type="time"
                value={draft.pickupTime ?? ''}
                onChange={(event) =>
                  updateField('pickupTime', event.target.value || null)
                }
                disabled={saving}
              />
              {errors.pickupTime ? (
                <p className="field__error" role="alert">
                  {errors.pickupTime}
                </p>
              ) : null}
            </div>
          </div>

          <div className="pickup-summary" aria-live="polite">
            <p className="pickup-summary__title">Perhitungan Ongkir</p>
            {!origin ? (
              <p className="form-hint">
                Titik asal Brand belum diatur. Lengkapi di halaman Pengaturan.
              </p>
            ) : !calculation ? (
              <p className="form-hint">
                Cari alamat atau taruh pin di peta untuk menghitung jarak dan
                Ongkir.
              </p>
            ) : calculation.status === 'out_of_radius' ? (
              <p className="form-error" role="alert">
                Alamat di luar radius {settings.courierRadiusKm} km (jarak{' '}
                {calculation.roundedKm} km). Centang override manual dan isi
                catatan untuk melanjutkan.
              </p>
            ) : (
              <>
                <dl className="pickup-summary__grid">
                  <div>
                    <dt>Jarak</dt>
                    <dd>{calculation.roundedKm} km</dd>
                  </div>
                  <div>
                    <dt>Ongkir</dt>
                    <dd>
                      {calculation.freeShipping
                        ? 'Gratis ongkir'
                        : formatRupiah(calculation.ongkir)}
                    </dd>
                  </div>
                </dl>
                {calculation.outOfRadius ? (
                  <p className="form-notice">
                    Alamat di luar radius {settings.courierRadiusKm} km dan
                    diizinkan lewat override manual.
                  </p>
                ) : null}
                <p className="form-hint">
                  Jarak garis lurus {calculation.distanceKm.toFixed(2)} km,
                  dibulatkan ke atas menjadi {calculation.roundedKm} km.
                </p>
              </>
            )}
          </div>

          {isOutOfRadius ? (
            <>
              <label className="checkbox-field" htmlFor="pickup-override">
                <input
                  id="pickup-override"
                  type="checkbox"
                  checked={draft.radiusOverride}
                  onChange={(event) => handleOverrideChange(event.target.checked)}
                  disabled={saving}
                />
                <span>
                  <span className="checkbox-field__title">
                    Override manual radius
                  </span>
                  <span className="checkbox-field__hint">
                    Izinkan alamat di luar radius {settings.courierRadiusKm} km
                    dengan catatan.
                  </span>
                </span>
              </label>

              {draft.radiusOverride ? (
            <div className="field">
              <Label.Root className="field__label" htmlFor="pickup-override-note">
                Catatan override
              </Label.Root>
              <textarea
                id="pickup-override-note"
                className="field__textarea"
                rows={2}
                maxLength={MAX_OVERRIDE_NOTE_LENGTH}
                value={draft.overrideNote}
                placeholder="Alasan mengizinkan alamat di luar radius."
                onChange={(event) =>
                  updateField('overrideNote', event.target.value)
                }
                disabled={saving}
              />
              {errors.overrideNote ? (
                <p className="field__error" role="alert">
                  {errors.overrideNote}
                </p>
              ) : null}
            </div>
              ) : null}
            </>
          ) : null}

          <div className="manager-form__actions">
            {editingId ? (
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={resetForm}
                disabled={saving}
              >
                Batal
              </button>
            ) : null}
            <button
              type="submit"
              className="button button--primary button--small"
              disabled={saving}
            >
              {saving
                ? 'Menyimpan...'
                : editingId
                  ? 'Simpan perubahan'
                  : 'Tambah Grup pickup'}
            </button>
          </div>
        </form>
      </section>
      )}
    </div>
  );
}
