import { useMemo, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { BrandSettings } from '../lib/domain/brand';
import {
  matchCustomers,
  type Customer,
} from '../lib/domain/customer';
import {
  SNAPSHOT_PROMO_ID,
  SNAPSHOT_SERVICE_ID,
  buildEditOrderPayload,
  buildEditOrderPriceSnapshot,
  calculateEditPickupPricing,
  editPromoOptions,
  formatEditOrderPromoLabel,
  multiOrderGroupWarningMessage,
  normalizeEditPickupDraft,
  orderPromoSnapshotFromOrder,
  recalculateEditedOrderGroupBilling,
  resolveEditOrderPromoChoice,
  resolveEditOrderService,
  shouldWarnMultiOrderGroupEdit,
  validateEditOrder,
  type EditOrderPayloads,
} from '../lib/domain/edit-order';
import {
  defaultPickupDate,
  fillPickupAddressWithDefault,
  normalizeOrderIntakeDraft,
} from '../lib/domain/new-order';
import {
  type Order,
  type OrderField,
  type OrderIntakeDraft,
} from '../lib/domain/order';
import type { Promo } from '../lib/domain/promo';
import {
  ANTAR_JEMPUT_MODE,
  MAX_OVERRIDE_NOTE_LENGTH,
  MAX_PICKUP_ADDRESS_LENGTH,
  TANPA_ANTAR_JEMPUT_MODE,
  isAntarJemputMode,
  isValidCoordinate,
  type GeoPoint,
  type PickupGroup,
  type PickupGroupDraft,
  type PickupGroupField,
  type PickupMode,
} from '../lib/domain/pickup';
import {
  formatRupiah,
  type Service,
} from '../lib/domain/service';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import { OrderIntakeFields } from './OrderIntakeFields';
import { OriginPicker, type OriginValue } from './OriginPicker';

interface OrderEditFormProps {
  settings: BrandSettings;
  order: Order;
  group: PickupGroup;
  groupOrders: Order[];
  customers: Customer[];
  services: Service[];
  promos: Promo[];
  onSubmit: (payload: EditOrderPayloads) => Promise<void> | void;
  onCancel: () => void;
}

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

function pickupDraftsEqual(
  a: PickupGroupDraft,
  b: PickupGroupDraft,
): boolean {
  return (
    a.customerId === b.customerId &&
    a.pickupMode === b.pickupMode &&
    a.address === b.address &&
    a.latitude === b.latitude &&
    a.longitude === b.longitude &&
    a.pickupDate === b.pickupDate &&
    a.pickupTime === b.pickupTime &&
    a.radiusOverride === b.radiusOverride &&
    a.overrideNote === b.overrideNote
  );
}

function pickupDraftFromGroup(group: PickupGroup): PickupGroupDraft {
  return {
    customerId: group.customerId,
    pickupMode: group.pickupMode,
    address: group.address,
    latitude: group.latitude,
    longitude: group.longitude,
    pickupDate: group.pickupDate,
    pickupTime: group.pickupTime,
    radiusOverride: group.radiusOverride,
    overrideNote: group.overrideNote,
  };
}

export function OrderEditForm({
  settings,
  order,
  group,
  groupOrders,
  customers,
  services,
  promos,
  onSubmit,
  onCancel,
}: OrderEditFormProps) {
  const initialCustomer =
    customers.find((customer) => customer.id === group.customerId) ??
    customers.find(
      (customer) =>
        customer.waNumber === (group.customerWaNumber ?? order.customerWaNumber),
    ) ??
    null;

  const [customerName, setCustomerName] = useState(
    initialCustomer?.name ?? group.customerName ?? order.customerName ?? '',
  );
  const [customerWaNumber, setCustomerWaNumber] = useState(
    initialCustomer?.waNumber ??
      group.customerWaNumber ??
      order.customerWaNumber ??
      '',
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState(
    group.customerId,
  );
  const [pickup, setPickup] = useState<PickupGroupDraft>(() =>
    pickupDraftFromGroup(group),
  );
  const [intake, setIntake] = useState<OrderIntakeDraft>(() => ({
    serviceId: SNAPSHOT_SERVICE_ID,
    material: order.material,
    brandModel: order.brandModel,
    looseSole: order.looseSole,
    initialCondition: order.initialCondition,
    riskApproved: order.riskApproved,
    notes: order.notes,
    estimatedCompletionDate: order.estimatedCompletionDate,
  }));
  const [promoId, setPromoId] = useState(() =>
    orderPromoSnapshotFromOrder(order) ? SNAPSHOT_PROMO_ID : '',
  );
  const [customerErrors, setCustomerErrors] = useState<
    Partial<Record<'customerId', string>>
  >({});
  const [pickupErrors, setPickupErrors] = useState<
    Partial<Record<PickupGroupField, string>>
  >({});
  const [intakeErrors, setIntakeErrors] = useState<
    Partial<Record<OrderField, string>>
  >({});
  const [promoError, setPromoError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const initialPickupDraft = pickupDraftFromGroup(group);
  const now = new Date();
  const customerMatch = useMemo(
    () =>
      matchCustomers(customers, {
        name: customerName,
        waNumber: customerWaNumber,
      }),
    [customers, customerName, customerWaNumber],
  );
  const suggestions = customerMatch.suggestions;
  const exactMatch = customerMatch.exactMatch;
  const selectedCustomer = selectedCustomerId
    ? (customers.find((customer) => customer.id === selectedCustomerId) ??
      (exactMatch?.id === selectedCustomerId ? exactMatch : null))
    : exactMatch;
  const selectedCustomerLabel = selectedCustomer
    ? `${selectedCustomer.name} (WA ${selectedCustomer.waNumber})`
    : selectedCustomerId === group.customerId && group.customerName
      ? `${group.customerName}${group.customerWaNumber ? ` (WA ${group.customerWaNumber})` : ''}`
      : null;

  const serviceResolution = resolveEditOrderService({
    order,
    serviceId: intake.serviceId,
    services,
  });
  const serviceSelection = serviceResolution.service;
  const promoOptions = editPromoOptions({
    order,
    promos,
    serviceKind: serviceSelection?.kind,
    now,
    timezone: settings.timezone,
  });
  const promoResolution = resolveEditOrderPromoChoice({
    order,
    promoId,
    promos,
    serviceKind: serviceSelection?.kind,
    now,
    timezone: settings.timezone,
  });
  const priceResult = serviceSelection
    ? buildEditOrderPriceSnapshot({
        service: serviceSelection,
        promo: promoResolution.selection,
        now,
        timezone: settings.timezone,
      })
    : null;
  const priceSnapshot = priceResult?.snapshot ?? null;
  const promoIsPackage = serviceSelection?.kind === 'package';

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

  const pickupDraftWithCustomer: PickupGroupDraft = {
    ...pickup,
    customerId: selectedCustomerId,
  };
  const normalizedPickup = normalizeEditPickupDraft(pickupDraftWithCustomer);
  const pickupPricing = calculateEditPickupPricing({
    pickup: normalizedPickup,
    origin,
    rules: settings,
    totalServicePrice: 0,
  });
  const isOutOfRadius =
    pickupPricing.status === 'out_of_radius' || pickupPricing.outOfRadius;
  const editedFinalPrice = priceSnapshot?.finalPrice ?? 0;
  const billing = priceSnapshot
    ? recalculateEditedOrderGroupBilling({
        orders: groupOrders,
        editedOrderId: order.id ?? '',
        editedFinalPrice,
        pickupMode: normalizedPickup.pickupMode,
        normalOngkir: pickupPricing.normalOngkir,
        freeShippingMin: settings.freeShippingMin,
      })
    : null;
  const multiOrderWarning = shouldWarnMultiOrderGroupEdit({
    orderCount: groupOrders.length,
    previous: initialPickupDraft,
    next: pickupDraftWithCustomer,
  });
  const antarJemput = isAntarJemputMode(pickup.pickupMode);

  function clearPickupErrors(fields: PickupGroupField[]) {
    setPickupErrors((current) => {
      if (fields.every((field) => !current[field])) {
        return current;
      }

      const next = { ...current };

      for (const field of fields) {
        delete next[field];
      }

      return next;
    });
  }

  function updatePickupField<K extends PickupGroupField>(
    field: K,
    value: PickupGroupDraft[K],
  ) {
    setPickup((current) => ({ ...current, [field]: value }));
    clearPickupErrors([field]);
    setFormError(null);
  }

  function handleCustomerNameChange(value: string) {
    const match = matchCustomers(customers, {
      name: value,
      waNumber: customerWaNumber,
    });

    setCustomerName(value);
    setSelectedCustomerId(match.exactMatch?.id ?? '');
    setCustomerErrors({});
    setFormError(null);
  }

  function handleCustomerWaNumberChange(value: string) {
    const match = matchCustomers(customers, {
      name: customerName,
      waNumber: value,
    });

    setCustomerWaNumber(value);
    setSelectedCustomerId(match.exactMatch?.id ?? '');
    setCustomerErrors({});
    setFormError(null);
  }

  function chooseCustomer(customer: Customer) {
    if (!customer.id) {
      return;
    }

    setSelectedCustomerId(customer.id);
    setCustomerName(customer.name);
    setCustomerWaNumber(customer.waNumber);
    setCustomerErrors({});
    setFormError(null);
  }

  function handlePickupModeChange(mode: PickupMode) {
    setPickup((current) => {
      let next: PickupGroupDraft = { ...current, pickupMode: mode };

      if (isAntarJemputMode(mode)) {
        if (!next.pickupDate) {
          next = {
            ...next,
            pickupDate: defaultPickupDate(new Date(), settings.timezone),
          };
        }

        if (!next.address.trim()) {
          const customer =
            customers.find((item) => item.id === selectedCustomerId) ??
            (exactMatch?.id === selectedCustomerId ? exactMatch : null);
          const defaultAddress = (customer?.defaultAddress ?? '').trim();

          if (defaultAddress) {
            next = {
              ...next,
              ...fillPickupAddressWithDefault(next, defaultAddress, {
                overwrite: true,
              }),
            };
          }
        }
      }

      return next;
    });
    clearPickupErrors([
      'pickupMode',
      'address',
      'latitude',
      'longitude',
      'pickupDate',
      'pickupTime',
      'radiusOverride',
      'overrideNote',
    ]);
    setFormError(null);
  }

  function handleLocationChange(next: OriginValue) {
    setPickup((current) => ({
      ...current,
      address: next.address,
      latitude: next.latitude,
      longitude: next.longitude,
    }));
    clearPickupErrors(['address', 'latitude', 'longitude']);
    setFormError(null);
  }

  function handleOverrideChange(checked: boolean) {
    setPickup((current) => ({
      ...current,
      radiusOverride: checked,
      overrideNote: checked ? current.overrideNote : '',
    }));

    if (!checked) {
      clearPickupErrors(['overrideNote']);
    }

    setFormError(null);
  }

  function handleIntakeChange(
    next: OrderIntakeDraft,
    changedFields: OrderField[],
  ) {
    setIntake(next);
    setIntakeErrors((current) => {
      if (changedFields.every((field) => !current[field])) {
        return current;
      }

      const updated = { ...current };

      for (const field of changedFields) {
        delete updated[field];
      }

      return updated;
    });

    if (changedFields.includes('serviceId')) {
      const nextService =
        next.serviceId === SNAPSHOT_SERVICE_ID
          ? { kind: order.serviceKind }
          : services.find((item) => item.id === next.serviceId);

      if (nextService?.kind === 'package') {
        setPromoId('');
      }
    }

    setPromoError(null);
    setFormError(null);
  }

  function handlePromoChange(nextPromoId: string) {
    setPromoId(nextPromoId);
    setPromoError(null);
    setFormError(null);
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    if (saving) {
      return;
    }

    const submitNow = new Date();
    const pickupForSubmitBase: PickupGroupDraft = {
      ...pickup,
      customerId: selectedCustomerId,
    };
    const normalizedForPricing = normalizeEditPickupDraft(pickupForSubmitBase);
    const pickupChanged = !pickupDraftsEqual(
      normalizedForPricing,
      normalizeEditPickupDraft(pickupDraftFromGroup(group)),
    );
    const previewPricing = calculateEditPickupPricing({
      pickup: normalizedForPricing,
      origin,
      rules: settings,
      totalServicePrice: 0,
    });
    const outOfRadiusNow =
      previewPricing.status === 'out_of_radius' || previewPricing.outOfRadius;
    const pickupForSubmit: PickupGroupDraft =
      pickupChanged && isAntarJemputMode(normalizedForPricing.pickupMode)
        ? {
            ...pickupForSubmitBase,
            radiusOverride: pickupForSubmitBase.radiusOverride && outOfRadiusNow,
            overrideNote: outOfRadiusNow ? pickupForSubmitBase.overrideNote : '',
          }
        : pickupForSubmitBase;
    const normalizedIntake = normalizeOrderIntakeDraft(intake);
    const validation = validateEditOrder({
      order,
      customerId: selectedCustomerId,
      pickup: pickupForSubmit,
      serviceId: intake.serviceId,
      promoId,
      intake: normalizedIntake,
      services,
      promos,
      orderRules: {
        rejectedMaterials: settings.rejectedMaterials,
        noLooseSole: settings.noLooseSole,
      },
      now: submitNow,
      timezone: settings.timezone,
    });

    setCustomerErrors(validation.customerErrors);
    setPickupErrors(validation.pickupErrors);
    setIntakeErrors(validation.orderErrors);
    setPromoError(validation.promoError ?? null);

    if (!validation.valid) {
      setFormError('Periksa kembali isian yang ditandai.');
      return;
    }

    if (
      pickupChanged &&
      isAntarJemputMode(normalizedForPricing.pickupMode)
    ) {
      if (!origin) {
        setFormError(
          'Titik asal Brand belum diatur. Lengkapi di halaman Pengaturan.',
        );
        return;
      }

      if (previewPricing.status === 'missing_location') {
        setPickupErrors((current) => ({
          ...current,
          latitude: 'Pilih lokasi alamat di peta terlebih dahulu.',
        }));
        setFormError(
          'Pilih alamat di peta untuk menghitung jarak dan Ongkir.',
        );
        return;
      }

      if (previewPricing.status === 'out_of_radius') {
        setFormError(
          'Alamat berada di luar radius Brand. Centang override manual dan isi catatan untuk melanjutkan.',
        );
        return;
      }

      if (previewPricing.status !== 'ok') {
        setFormError('Jarak dan Ongkir gagal dihitung. Coba lagi.');
        return;
      }

      if (previewPricing.outOfRadius && previewPricing.useOverride) {
        const confirmed = window.confirm(
          `Alamat berada di luar radius ${settings.courierRadiusKm} km. Tetap lanjutkan dengan override manual?`,
        );

        if (!confirmed) {
          return;
        }
      }
    }

    if (multiOrderWarning) {
      const confirmed = window.confirm(
        `${multiOrderGroupWarningMessage(groupOrders.length)} Tetap simpan perubahan?`,
      );

      if (!confirmed) {
        return;
      }
    }

    let payload: EditOrderPayloads;

    try {
      payload = buildEditOrderPayload({
        order,
        customerId: selectedCustomerId,
        pickup: pickupForSubmit,
        serviceId: intake.serviceId,
        promoId,
        intake: normalizedIntake,
        services,
        promos,
        origin,
        rules: settings,
        groupOrders,
        editedOrderId: order.id ?? '',
        freeShippingMin: settings.freeShippingMin,
        pickupUnchanged: !pickupChanged,
        existingGroup: group,
        now: submitNow,
        timezone: settings.timezone,
      });
    } catch (error) {
      setFormError(
        errorMessage(error, 'Gagal menghitung perubahan Order. Coba lagi.'),
      );
      return;
    }

    setSaving(true);
    setFormError(null);

    try {
      await onSubmit(payload);
    } catch (error) {
      setFormError(
        errorMessage(error, 'Gagal menyimpan perubahan Order. Coba lagi.'),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="settings-form order-form order-edit-form"
      onSubmit={handleSubmit}
      noValidate
    >
      {formError ? (
        <p className="form-error" role="alert">
          {formError}
        </p>
      ) : null}

      {multiOrderWarning ? (
        <p className="form-notice" role="status">
          {multiOrderGroupWarningMessage(groupOrders.length)} Perubahan baru
          disimpan setelah Anda mengonfirmasi.
        </p>
      ) : null}

      <section className="form-section">
        <h2>Pelanggan</h2>
        <p className="form-section__note">
          Cari berdasarkan nama atau nomor WA lalu pilih Pelanggan yang sudah
          ada. Mengganti Pelanggan memperbarui Grup pickup yang sama untuk
          seluruh Order di dalamnya. Pelanggan baru ditambahkan di halaman
          Pelanggan.
        </p>

        <div className="form-grid">
          <div className="field">
            <Label.Root
              className="field__label"
              htmlFor="order-edit-customer-name"
            >
              Nama Pelanggan
            </Label.Root>
            <input
              id="order-edit-customer-name"
              className="field__input"
              type="text"
              value={customerName}
              placeholder="Misalnya Budi Santoso"
              onChange={(event) =>
                handleCustomerNameChange(event.target.value)
              }
              disabled={saving}
            />
          </div>

          <div className="field">
            <Label.Root
              className="field__label"
              htmlFor="order-edit-customer-wa"
            >
              No HP
            </Label.Root>
            <input
              id="order-edit-customer-wa"
              className="field__input"
              type="tel"
              value={customerWaNumber}
              placeholder="Misalnya 081234567890"
              onChange={(event) =>
                handleCustomerWaNumberChange(event.target.value)
              }
              disabled={saving}
            />
          </div>
        </div>

        {selectedCustomerLabel ? (
          <p className="form-notice" role="status">
            Pelanggan dipilih: <strong>{selectedCustomerLabel}</strong>.
          </p>
        ) : null}

        {customerErrors.customerId ? (
          <p className="field__error" role="alert">
            {customerErrors.customerId}
          </p>
        ) : null}

        {suggestions.length > 0 ? (
          <ul
            className="item-list new-order-customer-list"
            aria-label="Saran Pelanggan"
          >
            {suggestions.map((customer) => {
              const isSelected = selectedCustomerId === customer.id;

              return (
                <li
                  key={customer.id ?? customer.waNumber}
                  className={`item-row customer-row${
                    isSelected ? ' customer-row--selected' : ''
                  }`}
                >
                  <div className="item-row__main">
                    <div className="item-row__title">{customer.name}</div>
                    <p className="item-row__meta">WA {customer.waNumber}</p>
                    {customer.defaultAddress ? (
                      <p className="item-row__description">
                        Alamat default: {customer.defaultAddress}
                      </p>
                    ) : null}
                  </div>
                  <div className="item-row__actions">
                    <button
                      type="button"
                      className="button button--ghost button--small"
                      onClick={() => chooseCustomer(customer)}
                      disabled={saving || !customer.id}
                    >
                      {isSelected ? 'Terpilih' : 'Pilih'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : customers.length === 0 ? (
          <p className="manager-empty">
            Belum ada Pelanggan. Tambahkan Pelanggan di halaman Pelanggan
            terlebih dahulu.
          </p>
        ) : (customerName.trim() || customerWaNumber.trim()) &&
          !selectedCustomer ? (
          <p className="manager-empty">
            Tidak ada Pelanggan yang cocok. Ubah pencarian atau pilih dari saran.
          </p>
        ) : null}
      </section>

      <section className="form-section">
        <h2>Antar jemput?</h2>
        <p className="form-section__note">
          Pilih Ya untuk alamat, jadwal jemput, jarak, dan Ongkir; pilih Tidak
          untuk tanpa antar jemput (alamat, koordinat, dan jadwal kosong, jarak
          dan Ongkir Rp0).
        </p>

        <div className="period-tabs" role="group" aria-label="Antar jemput?">
          <button
            type="button"
            className={`button button--small${
              !antarJemput ? ' button--primary' : ' button--ghost'
            }`}
            aria-pressed={!antarJemput}
            onClick={() => handlePickupModeChange(TANPA_ANTAR_JEMPUT_MODE)}
            disabled={saving}
          >
            Tidak
          </button>
          <button
            type="button"
            className={`button button--small${
              antarJemput ? ' button--primary' : ' button--ghost'
            }`}
            aria-pressed={antarJemput}
            onClick={() => handlePickupModeChange(ANTAR_JEMPUT_MODE)}
            disabled={saving}
          >
            Ya
          </button>
        </div>

        {!antarJemput ? (
          <p className="form-notice">
            Tanpa antar jemput: alamat, koordinat, dan jadwal jemput
            dikosongkan; jarak, Ongkir, dan Ongkir normal menjadi Rp0. Grup
            pickup internal tetap dipakai untuk transaksi ini.
          </p>
        ) : (
          <>
            <div className="field">
              <Label.Root
                className="field__label"
                htmlFor="order-edit-address"
              >
                Alamat jemput
              </Label.Root>
              <input
                id="order-edit-address"
                className="field__input"
                type="text"
                maxLength={MAX_PICKUP_ADDRESS_LENGTH}
                value={pickup.address}
                placeholder="Hasil pencarian atau ketik alamat manual"
                onChange={(event) =>
                  updatePickupField('address', event.target.value)
                }
                disabled={saving}
              />
              {pickupErrors.address ? (
                <p className="field__error" role="alert">
                  {pickupErrors.address}
                </p>
              ) : null}
              <p className="form-hint">
                Alamat snapshot disimpan untuk jadwal jemput.
              </p>
            </div>

            <OriginPicker
              address={pickup.address}
              latitude={pickup.latitude}
              longitude={pickup.longitude}
              onChange={handleLocationChange}
              idPrefix="order-edit"
              searchLabel="Cari alamat jemput"
              searchPlaceholder="Contoh: Jalan Contoh No. 1, Kuta"
              mapLabel="Peta alamat jemput"
              emptyHint="Cari alamat, klik peta, atau pakai lokasi saat ini untuk menaruh pin alamat jemput."
              coordinatesLabel="Koordinat alamat"
            />

            {pickupErrors.latitude ? (
              <p className="field__error" role="alert">
                {pickupErrors.latitude}
              </p>
            ) : null}

            <div className="form-grid">
              <div className="field">
                <Label.Root
                  className="field__label"
                  htmlFor="order-edit-pickup-date"
                >
                  Tanggal jemput
                </Label.Root>
                <input
                  id="order-edit-pickup-date"
                  className="field__input"
                  type="date"
                  value={pickup.pickupDate}
                  onChange={(event) =>
                    updatePickupField('pickupDate', event.target.value)
                  }
                  disabled={saving}
                />
                {pickupErrors.pickupDate ? (
                  <p className="field__error" role="alert">
                    {pickupErrors.pickupDate}
                  </p>
                ) : null}
              </div>

              <div className="field">
                <Label.Root
                  className="field__label"
                  htmlFor="order-edit-pickup-time"
                >
                  Jam jemput (opsional)
                </Label.Root>
                <input
                  id="order-edit-pickup-time"
                  className="field__input"
                  type="time"
                  value={pickup.pickupTime ?? ''}
                  onChange={(event) =>
                    updatePickupField(
                      'pickupTime',
                      event.target.value || null,
                    )
                  }
                  disabled={saving}
                />
                {pickupErrors.pickupTime ? (
                  <p className="field__error" role="alert">
                    {pickupErrors.pickupTime}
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
              ) : pickupPricing.status === 'missing_location' ? (
                <p className="form-hint">
                  Cari alamat atau taruh pin di peta untuk menghitung jarak dan
                  Ongkir.
                </p>
              ) : pickupPricing.status === 'out_of_radius' ? (
                <p className="form-error" role="alert">
                  Alamat di luar radius {settings.courierRadiusKm} km (jarak{' '}
                  {pickupPricing.distanceKm} km). Centang override manual dan
                  isi catatan untuk melanjutkan.
                </p>
              ) : pickupPricing.status === 'ok' ? (
                <>
                  <dl className="pickup-summary__grid">
                    <div>
                      <dt>Jarak</dt>
                      <dd>{pickupPricing.distanceKm} km</dd>
                    </div>
                    <div>
                      <dt>Ongkir</dt>
                      <dd>
                        {billing
                          ? billing.freeShipping
                            ? 'Gratis ongkir'
                            : formatRupiah(billing.ongkir)
                          : '-'}
                      </dd>
                    </div>
                  </dl>
                  {pickupPricing.outOfRadius ? (
                    <p className="form-notice">
                      Alamat di luar radius {settings.courierRadiusKm} km dan
                      diizinkan lewat override manual.
                    </p>
                  ) : null}
                  {billing?.freeShipping && pickupPricing.normalOngkir > 0 ? (
                    <p className="form-hint">
                      Ongkir normal sebelum gratis ongkir:{' '}
                      {formatRupiah(pickupPricing.normalOngkir)}.
                    </p>
                  ) : null}
                  <p className="form-hint">
                    Jarak garis lurus{' '}
                    {pickupPricing.rawDistanceKm.toFixed(2)} km, dibulatkan ke
                    atas menjadi {pickupPricing.distanceKm} km.
                    {billing?.freeShipping && billing.totalFinalPrice > 0
                      ? ` Gratis ongkir karena total harga akhir Grup pickup ${formatRupiah(billing.totalFinalPrice)} mencapai batas.`
                      : ''}{' '}
                    Ongkir dihitung ulang dari total harga akhir semua Order di
                    Grup pickup (Order Dibatalkan dikecualikan).
                  </p>
                </>
              ) : null}
            </div>

            {!isOutOfRadius && pickup.radiusOverride ? (
              <p className="form-hint">
                Alamat berada di dalam radius; override manual tidak dipakai.
              </p>
            ) : null}

            {isOutOfRadius ? (
              <>
                <label
                  className="checkbox-field"
                  htmlFor="order-edit-override"
                >
                  <input
                    id="order-edit-override"
                    type="checkbox"
                    checked={pickup.radiusOverride}
                    onChange={(event) =>
                      handleOverrideChange(event.target.checked)
                    }
                    disabled={saving}
                  />
                  <span>
                    <span className="checkbox-field__title">
                      Override manual radius
                    </span>
                    <span className="checkbox-field__hint">
                      Izinkan alamat di luar radius {settings.courierRadiusKm}{' '}
                      km dengan catatan.
                    </span>
                  </span>
                </label>

                {pickup.radiusOverride ? (
                  <div className="field">
                    <Label.Root
                      className="field__label"
                      htmlFor="order-edit-override-note"
                    >
                      Catatan override
                    </Label.Root>
                    <textarea
                      id="order-edit-override-note"
                      className="field__textarea"
                      rows={2}
                      maxLength={MAX_OVERRIDE_NOTE_LENGTH}
                      value={pickup.overrideNote}
                      placeholder="Alasan mengizinkan alamat di luar radius."
                      onChange={(event) =>
                        updatePickupField('overrideNote', event.target.value)
                      }
                      disabled={saving}
                    />
                    {pickupErrors.overrideNote ? (
                      <p className="field__error" role="alert">
                        {pickupErrors.overrideNote}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : null}
          </>
        )}
      </section>

      <section className="form-section">
        <h2>Layanan, intake, dan Promo</h2>
        <p className="form-section__note">
          Pilih Layanan/Paket, lengkapi intake, lalu pilih satu Promo aktif yang
          berlaku hari ini, pertahankan snapshot Promo Order lama, atau Tanpa
          promo. Nama dan harga Layanan/Paket, snapshot Promo, Diskon, dan
          harga akhir dihitung ulang saat disimpan.
        </p>

        <OrderIntakeFields
          settings={settings}
          services={services}
          values={intake}
          errors={intakeErrors}
          snapshotOption={{
            name: order.serviceName,
            price: order.servicePrice,
            kind: order.serviceKind,
          }}
          allowSnapshotSelection
          idPrefix="order-edit"
          disabled={saving}
          onChange={handleIntakeChange}
        />

        <div className="field">
          <Label.Root className="field__label" htmlFor="order-edit-promo">
            Promo
          </Label.Root>
          {promoIsPackage ? (
            <select
              id="order-edit-promo"
              className="field__input"
              value=""
              disabled
            >
              <option value="">
                Tanpa promo (tidak berlaku untuk Paket)
              </option>
            </select>
          ) : (
            <select
              id="order-edit-promo"
              className="field__input"
              value={promoId}
              onChange={(event) => handlePromoChange(event.target.value)}
              disabled={saving || !serviceSelection}
            >
              {promoOptions.map((option) => (
                <option
                  key={option.id || 'none'}
                  value={option.id}
                >
                  {option.label}
                </option>
              ))}
            </select>
          )}
          {promoError ? (
            <p className="field__error" role="alert">
              {promoError}
            </p>
          ) : null}
          <p className="form-hint">
            {promoIsPackage
              ? 'Layanan Paket tidak dapat memakai Promo.'
              : serviceSelection
                ? 'Satu Promo per Order. Pilih Promo aktif yang berlaku hari ini, pertahankan snapshot Promo lama, atau Tanpa promo.'
                : 'Pilih Layanan terlebih dahulu untuk memilih Promo.'}
          </p>
        </div>

        <div className="pickup-summary" aria-live="polite">
          <p className="pickup-summary__title">Ringkasan harga Order</p>
          {serviceSelection && priceSnapshot ? (
            <>
              <dl className="pickup-summary__grid">
                <div>
                  <dt>Harga Layanan</dt>
                  <dd>{formatRupiah(serviceSelection.price)}</dd>
                </div>
                <div>
                  <dt>Diskon</dt>
                  <dd>{formatRupiah(priceSnapshot.discountAmount)}</dd>
                </div>
                <div>
                  <dt>Harga akhir</dt>
                  <dd>{formatRupiah(priceSnapshot.finalPrice)}</dd>
                </div>
              </dl>
              <p className="form-hint">
                {formatRupiah(serviceSelection.price)} −{' '}
                {formatRupiah(priceSnapshot.discountAmount)} ={' '}
                {formatRupiah(priceSnapshot.finalPrice)}
              </p>
              {promoResolution.selection.source === 'snapshot' ? (
                <p className="form-hint">
                  Mempertahankan snapshot Promo:{' '}
                  {formatEditOrderPromoLabel(
                    promoResolution.selection.snapshot,
                  )}
                  .
                </p>
              ) : promoResolution.selection.source === 'active' ? (
                <p className="form-hint">
                  Promo dipilih:{' '}
                  {formatEditOrderPromoLabel({
                    promoName: promoResolution.selection.promo.name,
                    discountType:
                      promoResolution.selection.promo.discountType,
                    discountValue:
                      promoResolution.selection.promo.discountValue,
                  })}
                  .
                </p>
              ) : (
                <p className="form-hint">
                  Tanpa promo: harga akhir sama dengan harga Layanan.
                </p>
              )}
            </>
          ) : (
            <p className="form-hint">
              Pilih Layanan untuk melihat harga Layanan, Diskon, dan harga akhir.
            </p>
          )}
        </div>
      </section>

      <div className="manager-form__actions">
        <button
          type="button"
          className="button button--ghost button--small"
          onClick={onCancel}
          disabled={saving}
        >
          Batal
        </button>
        <button
          type="submit"
          className="button button--primary button--small"
          disabled={saving}
        >
          {saving ? 'Menyimpan...' : 'Simpan perubahan'}
        </button>
      </div>
    </form>
  );
}
