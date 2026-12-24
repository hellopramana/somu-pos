import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { BrandSettings } from '../lib/domain/brand';
import {
  EMPTY_CUSTOMER,
  MAX_CUSTOMER_ADDRESS_LENGTH,
  searchCustomers,
  type Customer,
  type CustomerField,
} from '../lib/domain/customer';
import {
  buildNewOrderPayload,
  defaultAddressForCustomer,
  defaultPickupDate,
  fillPickupAddressWithDefault,
  normalizeNewCustomer,
  normalizeOrderIntakeDraft,
  validateNewOrder,
  type CustomerMode,
} from '../lib/domain/new-order';
import {
  formatOrderDate,
  type GroupBilling,
  type Order,
  type OrderField,
  type OrderIntakeDraft,
} from '../lib/domain/order';
import {
  MAX_OVERRIDE_NOTE_LENGTH,
  MAX_PICKUP_ADDRESS_LENGTH,
  calculateOngkir,
  formatPickupSchedule,
  isValidCoordinate,
  type GeoPoint,
  type PickupGroup,
  type PickupGroupDraft,
  type PickupGroupField,
} from '../lib/domain/pickup';
import { formatRupiah, type Service } from '../lib/domain/service';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import { createCustomer, fetchCustomers } from '../lib/customer-data';
import { createOrder, recalculatePickupGroupOngkir } from '../lib/order-data';
import { createPickupGroup } from '../lib/pickup-data';
import { fetchServices } from '../lib/service-data';
import { getSupabaseClient } from '../lib/supabase';
import { OrderForm } from './OrderForm';
import { OrderIntakeFields } from './OrderIntakeFields';
import { OriginPicker, type OriginValue } from './OriginPicker';

interface NewOrderManagerProps {
  settings: BrandSettings;
  onClose?: () => void;
  onOpenOrder?: (orderId: string) => void;
}

function errorMessage(error: unknown, fallback: string): string {
  if (isNetworkError(error) || isConfigError(error)) {
    return describeLoadError(error);
  }

  return error instanceof Error && error.message ? error.message : fallback;
}

function emptyIntake(): OrderIntakeDraft {
  return {
    serviceId: '',
    material: '',
    brandModel: '',
    looseSole: false,
    initialCondition: '',
    shoeValue: Number.NaN,
    riskApproved: false,
    notes: '',
    estimatedCompletionDate: '',
  };
}

function createPickupDraft(timezone: string): PickupGroupDraft {
  return {
    customerId: '',
    address: '',
    latitude: null,
    longitude: null,
    pickupDate: defaultPickupDate(new Date(), timezone),
    pickupTime: null,
    radiusOverride: false,
    overrideNote: '',
  };
}

export function NewOrderManager({
  settings,
  onClose,
  onOpenOrder,
}: NewOrderManagerProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<'form' | 'add-order' | 'created'>('form');
  const [customerMode, setCustomerMode] = useState<CustomerMode>('existing');
  const [customerQuery, setCustomerQuery] = useState('');
  const [newCustomer, setNewCustomer] = useState<Customer>(EMPTY_CUSTOMER);
  const [pickup, setPickup] = useState<PickupGroupDraft>(() =>
    createPickupDraft(settings.timezone),
  );
  const [pickupAddressTouched, setPickupAddressTouched] = useState(false);
  const [intake, setIntake] = useState<OrderIntakeDraft>(emptyIntake);
  const [customerErrors, setCustomerErrors] = useState<
    Partial<Record<CustomerField | 'customerId', string>>
  >({});
  const [pickupErrors, setPickupErrors] = useState<
    Partial<Record<PickupGroupField, string>>
  >({});
  const [intakeErrors, setIntakeErrors] = useState<
    Partial<Record<OrderField, string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerResetKey, setPickerResetKey] = useState(0);
  const [intakeKey, setIntakeKey] = useState(0);
  const [addOrderKey, setAddOrderKey] = useState(0);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [createdGroup, setCreatedGroup] = useState<PickupGroup | null>(null);
  const [createdBilling, setCreatedBilling] = useState<GroupBilling | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const client = getSupabaseClient();
      const [customerList, serviceList] = await Promise.all([
        fetchCustomers(client),
        fetchServices(client),
      ]);
      setCustomers(customerList);
      setServices(serviceList);
    } catch (error) {
      setLoadError(
        errorMessage(error, 'Data Order Baru gagal dimuat. Coba lagi.'),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredCustomers = useMemo(
    () => searchCustomers(customers, customerQuery),
    [customers, customerQuery],
  );

  const selectedCustomer =
    customers.find((customer) => customer.id === pickup.customerId) ?? null;

  const selectedService = useMemo(
    () => services.find((service) => service.id === intake.serviceId) ?? null,
    [services, intake.serviceId],
  );
  const servicePrice = selectedService?.price ?? 0;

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
    if (!isValidCoordinate(pickup.latitude, pickup.longitude)) {
      return null;
    }

    return {
      latitude: pickup.latitude as number,
      longitude: pickup.longitude as number,
    };
  }, [pickup.latitude, pickup.longitude]);

  const calculation = useMemo(() => {
    if (!origin || !destination) {
      return null;
    }

    return calculateOngkir({
      origin,
      destination,
      rules: settings,
      totalServicePrice: servicePrice,
      override: pickup.radiusOverride,
    });
  }, [origin, destination, settings, servicePrice, pickup.radiusOverride]);

  const normalCalculation = useMemo(() => {
    if (!origin || !destination) {
      return null;
    }

    return calculateOngkir({
      origin,
      destination,
      rules: settings,
      totalServicePrice: 0,
      override: pickup.radiusOverride,
    });
  }, [origin, destination, settings, pickup.radiusOverride]);

  const isOutOfRadius =
    calculation?.status === 'out_of_radius' ||
    (calculation?.status === 'ok' && calculation.outOfRadius);

  function clearCustomerError(field: CustomerField | 'customerId') {
    setCustomerErrors((current) => {
      if (!current[field]) {
        return current;
      }

      const next = { ...current };
      delete next[field];
      return next;
    });
  }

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
    setSubmitError(null);
  }

  function changeCustomerMode(mode: CustomerMode) {
    setCustomerMode(mode);
    setCustomerErrors({});
    setSubmitError(null);

    setPickup((current) => ({
      ...current,
      customerId:
        mode === 'existing' ? (selectedCustomer?.id ?? '') : '',
    }));

    if (pickupAddressTouched) {
      return;
    }

    const defaultAddress =
      mode === 'new'
        ? newCustomer.defaultAddress
        : selectedCustomer
          ? defaultAddressForCustomer(selectedCustomer)
          : '';

    setPickup((current) => {
      const filled = fillPickupAddressWithDefault(current, defaultAddress, {
        overwrite: true,
      });

      if (filled === current) {
        return {
          ...current,
          address: '',
          latitude: null,
          longitude: null,
        };
      }

      return { ...current, ...filled };
    });
    clearPickupErrors(['address', 'latitude', 'longitude']);
  }

  function selectCustomer(customer: Customer) {
    if (!customer.id) {
      return;
    }

    setCustomerMode('existing');
    setPickup((current) => {
      const filled = fillPickupAddressWithDefault(
        current,
        defaultAddressForCustomer(customer),
        { overwrite: true },
      );

      return { ...current, ...filled, customerId: customer.id ?? '' };
    });
    setPickupAddressTouched(false);
    clearCustomerError('customerId');
    clearPickupErrors(['address', 'latitude', 'longitude']);
    setPickerResetKey((current) => current + 1);
    setSubmitError(null);
  }

  function updateNewCustomerField<K extends CustomerField>(
    field: K,
    value: Customer[K],
  ) {
    setNewCustomer((current) => ({ ...current, [field]: value }));
    clearCustomerError(field);
    setSubmitError(null);

    if (field === 'defaultAddress' && !pickupAddressTouched) {
      setPickup((current) => {
        const filled = fillPickupAddressWithDefault(current, value, {
          overwrite: true,
        });
        return { ...current, ...filled };
      });
      clearPickupErrors(['address', 'latitude', 'longitude']);
    }
  }

  function handleAddressChange(value: string) {
    setPickupAddressTouched(true);
    updatePickupField('address', value);
  }

  function handleLocationChange(next: OriginValue) {
    setPickupAddressTouched(true);
    setPickup((current) => ({
      ...current,
      address: next.address,
      latitude: next.latitude,
      longitude: next.longitude,
    }));
    clearPickupErrors(['address', 'latitude', 'longitude']);
    setSubmitError(null);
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

    setSubmitError(null);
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
    setSubmitError(null);
  }

  function resetNewOrderForm() {
    setPickup(createPickupDraft(settings.timezone));
    setCustomerMode('existing');
    setCustomerQuery('');
    setNewCustomer(EMPTY_CUSTOMER);
    setIntake(emptyIntake());
    setPickupAddressTouched(false);
    setCustomerErrors({});
    setPickupErrors({});
    setIntakeErrors({});
    setSubmitError(null);
    setCreatedOrder(null);
    setCreatedGroup(null);
    setCreatedBilling(null);
    setSuccessNotice(null);
    setPickerResetKey((current) => current + 1);
    setIntakeKey((current) => current + 1);
    setView('form');
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    const normalizedNewCustomer = normalizeNewCustomer(newCustomer);
    const normalizedIntake = normalizeOrderIntakeDraft(intake);
    const useOverride = pickup.radiusOverride && isOutOfRadius;
    const pickupForValidation: PickupGroupDraft = {
      ...pickup,
      pickupTime: pickup.pickupTime?.trim() ? pickup.pickupTime.trim() : null,
      radiusOverride: useOverride,
      overrideNote: isOutOfRadius ? pickup.overrideNote : '',
    };

    const validation = validateNewOrder({
      customer: {
        mode: customerMode,
        customerId: pickup.customerId,
        newCustomer: normalizedNewCustomer,
      },
      pickup: pickupForValidation,
      intake: normalizedIntake,
      orderRules: {
        rejectedMaterials: settings.rejectedMaterials,
        noLooseSole: settings.noLooseSole,
        maxShoeValue: settings.maxShoeValue,
      },
    });
    setCustomerErrors(validation.customerErrors);
    setPickupErrors(validation.pickupErrors);
    setIntakeErrors(validation.orderErrors);

    if (!validation.valid) {
      setSubmitError('Periksa kembali isian yang ditandai.');
      return;
    }

    if (!origin) {
      setSubmitError(
        'Titik asal Brand belum diatur. Lengkapi di halaman Pengaturan.',
      );
      return;
    }

    if (!calculation || !normalCalculation) {
      setSubmitError(
        'Pilih alamat di peta untuk menghitung jarak dan Ongkir.',
      );
      return;
    }

    if (calculation.status === 'out_of_radius') {
      setSubmitError(
        'Alamat berada di luar radius Brand. Centang override manual dan isi catatan untuk melanjutkan.',
      );
      return;
    }

    if (
      calculation.status === 'ok' &&
      normalCalculation.status === 'ok' &&
      calculation.outOfRadius &&
      pickup.radiusOverride
    ) {
      const confirmed = window.confirm(
        `Alamat berada di luar radius ${settings.courierRadiusKm} km. Tetap lanjutkan dengan override manual?`,
      );

      if (!confirmed) {
        return;
      }
    }

    if (
      calculation.status !== 'ok' ||
      normalCalculation.status !== 'ok'
    ) {
      setSubmitError(
        'Pilih alamat di peta untuk menghitung jarak dan Ongkir.',
      );
      return;
    }

    const service = services.find(
      (item) => item.id === normalizedIntake.serviceId,
    );

    if (!service) {
      setIntakeErrors((current) => ({
        ...current,
        serviceId: 'Layanan yang dipilih tidak ditemukan.',
      }));
      setSubmitError('Layanan yang dipilih tidak ditemukan.');
      return;
    }

    setSaving(true);
    setSubmitError(null);

    try {
      const client = getSupabaseClient();
      let customerId: string;
      let customerName: string;
      let customerWaNumber: string;

      if (customerMode === 'existing') {
        customerId = pickup.customerId.trim();
        customerName =
          selectedCustomer?.name ?? normalizedNewCustomer.name;
        customerWaNumber =
          selectedCustomer?.waNumber ?? normalizedNewCustomer.waNumber;
      } else {
        const savedCustomer = await createCustomer(
          client,
          normalizedNewCustomer,
        );

        if (!savedCustomer.id) {
          throw new Error('Pelanggan baru gagal dibuat.');
        }

        customerId = savedCustomer.id;
        customerName = savedCustomer.name;
        customerWaNumber = savedCustomer.waNumber;
        setCustomers((current) =>
          [...current, savedCustomer].sort((a, b) =>
            a.name.localeCompare(b.name),
          ),
        );
        setPickup((current) => ({
          ...current,
          customerId: savedCustomer.id ?? '',
        }));
        setCustomerMode('existing');
        setNewCustomer(EMPTY_CUSTOMER);
      }

      const payloads = buildNewOrderPayload({
        customerId,
        pickup: {
          address: pickup.address,
          latitude: pickup.latitude as number,
          longitude: pickup.longitude as number,
          distanceKm: calculation.roundedKm,
          ongkir: calculation.ongkir,
          normalOngkir: normalCalculation.ongkir,
          pickupDate: pickup.pickupDate,
          pickupTime: pickupForValidation.pickupTime,
          radiusOverride: useOverride,
          overrideNote: useOverride ? pickup.overrideNote : '',
        },
        service: { name: service.name, price: service.price },
        intake: normalizedIntake,
      });

      const savedGroup = await createPickupGroup(client, payloads.group);

      if (!savedGroup.id) {
        throw new Error('Grup pickup gagal dibuat.');
      }

      const created = await createOrder(client, {
        pickupGroupId: savedGroup.id,
        serviceName: payloads.order.serviceName,
        servicePrice: payloads.order.servicePrice,
        material: payloads.order.material,
        brandModel: payloads.order.brandModel,
        looseSole: payloads.order.looseSole,
        initialCondition: payloads.order.initialCondition,
        shoeValue: payloads.order.shoeValue,
        riskApproved: payloads.order.riskApproved,
        notes: payloads.order.notes,
        estimatedCompletionDate: payloads.order.estimatedCompletionDate,
      });

      const billing = await recalculatePickupGroupOngkir(
        client,
        savedGroup.id,
        settings.freeShippingMin,
      );

      setCreatedGroup({ ...savedGroup, ongkir: billing.ongkir });
      setCreatedBilling(billing);
      setCreatedOrder({
        ...created,
        customerName: created.customerName ?? customerName,
        customerWaNumber: created.customerWaNumber ?? customerWaNumber,
      });
      setSuccessNotice('Order baru berhasil disimpan.');
      setView('created');
    } catch (error) {
      setSubmitError(
        errorMessage(error, 'Gagal menyimpan Order baru. Coba lagi.'),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleAddOrderToGroup(values: OrderIntakeDraft) {
    if (!createdGroup?.id) {
      throw new Error('Grup pickup tidak ditemukan.');
    }

    const service = services.find(
      (item) => item.id === values.serviceId,
    );

    if (!service) {
      throw new Error('Layanan yang dipilih tidak ditemukan.');
    }

    const client = getSupabaseClient();
    const created = await createOrder(client, {
      pickupGroupId: createdGroup.id,
      serviceName: service.name,
      servicePrice: service.price,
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
      createdGroup.id,
      settings.freeShippingMin,
    );

    setCreatedGroup((current) =>
      current ? { ...current, ongkir: billing.ongkir } : current,
    );
    setCreatedBilling(billing);
    setCreatedOrder(created);
    setSuccessNotice(
      `Order ${created.id ?? ''} ditambahkan ke Grup pickup ini.`,
    );
    setView('created');
  }

  if (view === 'created' && createdOrder && createdGroup) {
    return (
      <div className="new-order-layout">
        <section className="settings-card">
          <div className="settings-card__header">
            <h2>Detail Order</h2>
            <p>Order baru sudah tersimpan pada Grup pickup ini.</p>
          </div>

          {successNotice ? (
            <p className="form-notice" role="status">
              {successNotice}
            </p>
          ) : null}

          <div className="order-detail__title">
            <div className="item-row__title">
              {createdOrder.id}
              <span
                className="item-row__badge order-status"
                data-status={createdOrder.status}
              >
                {createdOrder.status}
              </span>
            </div>
          </div>

          <dl className="detail-list">
            <div>
              <dt>Pelanggan</dt>
              <dd>{createdOrder.customerName || 'Pelanggan tidak diketahui'}</dd>
            </div>
            <div>
              <dt>Alamat & jadwal jemput</dt>
              <dd>
                {formatPickupSchedule(
                  createdGroup.pickupDate,
                  createdGroup.pickupTime,
                )}{' '}
                · {createdGroup.address}
              </dd>
            </div>
            <div>
              <dt>Layanan (snapshot)</dt>
              <dd>
                {createdOrder.serviceName} ·{' '}
                {formatRupiah(createdOrder.servicePrice)}
              </dd>
            </div>
            <div>
              <dt>Estimasi selesai</dt>
              <dd>{formatOrderDate(createdOrder.estimatedCompletionDate)}</dd>
            </div>
            <div>
              <dt>Status order</dt>
              <dd>{createdOrder.status}</dd>
            </div>
            <div>
              <dt>Bahan</dt>
              <dd>{createdOrder.material}</dd>
            </div>
            <div>
              <dt>Merek/model</dt>
              <dd>{createdOrder.brandModel || 'Belum diisi'}</dd>
            </div>
            <div>
              <dt>Sol lepas</dt>
              <dd>{createdOrder.looseSole ? 'Ya' : 'Tidak'}</dd>
            </div>
            <div>
              <dt>Kondisi/kerusakan awal</dt>
              <dd>{createdOrder.initialCondition}</dd>
            </div>
            <div>
              <dt>Nilai sepatu</dt>
              <dd>{formatRupiah(createdOrder.shoeValue)}</dd>
            </div>
            <div>
              <dt>Persetujuan risiko</dt>
              <dd>
                {createdOrder.riskApproved ? 'Sudah disetujui' : 'Belum'}
              </dd>
            </div>
            <div>
              <dt>Catatan</dt>
              <dd>{createdOrder.notes || 'Belum ada catatan'}</dd>
            </div>
            <div>
              <dt>Jarak</dt>
              <dd>{createdGroup.distanceKm} km</dd>
            </div>
            <div>
              <dt>Ongkir</dt>
              <dd>
                {createdGroup.ongkir === 0 && createdGroup.normalOngkir > 0
                  ? 'Gratis ongkir'
                  : formatRupiah(createdGroup.ongkir)}
              </dd>
            </div>
            <div>
              <dt>Total tagihan Grup pickup</dt>
              <dd>
                {createdBilling
                  ? formatRupiah(createdBilling.totalTagihan)
                  : formatRupiah(
                      createdOrder.servicePrice + createdGroup.ongkir,
                    )}
                {createdBilling ? (
                  <span className="order-billing-detail">
                    Total Layanan{' '}
                    {formatRupiah(createdBilling.totalServicePrice)}
                    {' + '}
                    Ongkir{' '}
                    {createdBilling.freeShipping
                      ? 'gratis ongkir'
                      : formatRupiah(createdBilling.ongkir)}
                  </span>
                ) : null}
              </dd>
            </div>
          </dl>

          <div className="new-order-success-actions">
            <button
              type="button"
              className="button button--primary button--small"
              onClick={() => {
                setSuccessNotice(null);
                setAddOrderKey((current) => current + 1);
                setView('add-order');
              }}
            >
              Tambah Order lain ke Grup pickup ini
            </button>
            {onOpenOrder && createdOrder.id ? (
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={() => onOpenOrder(createdOrder.id!)}
              >
                Buka detail lengkap Order
              </button>
            ) : null}
            <button
              type="button"
              className="button button--ghost button--small"
              onClick={resetNewOrderForm}
            >
              Buat Order baru lagi
            </button>
          </div>
        </section>
      </div>
    );
  }

  if (view === 'add-order' && createdGroup) {
    const addOrderCustomerName =
      createdOrder?.customerName ?? selectedCustomer?.name ?? '';

    return (
      <div className="new-order-layout">
        <section className="settings-card">
          <div className="settings-card__header">
            <h2>Tambah Order lain ke Grup pickup</h2>
            <p>
              {addOrderCustomerName || 'Pelanggan'} ·{' '}
              {formatPickupSchedule(
                createdGroup.pickupDate,
                createdGroup.pickupTime,
              )}
            </p>
            <p>{createdGroup.address}</p>
            <p>
              Pilih Layanan dan isi intake. Order baru berstatus Baru dan harga
              Layanan disimpan sebagai snapshot. Ongkir dan gratis ongkir
              dihitung ulang untuk total Layanan grup.
            </p>
          </div>

          {successNotice ? (
            <p className="form-notice" role="status">
              {successNotice}
            </p>
          ) : null}

          <OrderForm
            key={addOrderKey}
            settings={settings}
            services={services}
            submitLabel="Tambah Order"
            onSubmit={handleAddOrderToGroup}
            onCancel={() => setView('created')}
          />
        </section>
      </div>
    );
  }

  return (
    <div className="new-order-layout">
      <section className="settings-card">
        <div className="settings-card__header">
          <h2>Order Baru</h2>
          <p>
            Isi Pelanggan, Alamat & jadwal jemput, lalu Detail Order dalam satu
            halaman. Alamat, jadwal jemput, dan Order disimpan bersamaan.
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
        ) : loading ? (
          <p className="form-hint" role="status">
            Memuat data Order Baru...
          </p>
        ) : (
          <form
            className="settings-form new-order-form"
            onSubmit={handleSubmit}
            noValidate
          >
            {submitError ? (
              <p className="form-error" role="alert">
                {submitError}
              </p>
            ) : null}

            <section className="form-section">
              <h2>1. Pelanggan</h2>
              <p className="form-section__note">
                Cari Pelanggan yang sudah ada, atau tambah Pelanggan baru
                langsung di form ini tanpa pindah halaman.
              </p>

              <div
                className="period-tabs"
                role="group"
                aria-label="Pilih cara mengisi Pelanggan"
              >
                <button
                  type="button"
                  className={`button button--small${
                    customerMode === 'existing'
                      ? ' button--primary'
                      : ' button--ghost'
                  }`}
                  aria-pressed={customerMode === 'existing'}
                  onClick={() => changeCustomerMode('existing')}
                  disabled={saving}
                >
                  Pelanggan yang ada
                </button>
                <button
                  type="button"
                  className={`button button--small${
                    customerMode === 'new'
                      ? ' button--primary'
                      : ' button--ghost'
                  }`}
                  aria-pressed={customerMode === 'new'}
                  onClick={() => changeCustomerMode('new')}
                  disabled={saving}
                >
                  Pelanggan baru
                </button>
              </div>

              {customerMode === 'existing' ? (
                <>
                  <div className="field">
                    <Label.Root
                      className="field__label"
                      htmlFor="new-order-customer-search"
                    >
                      Cari Pelanggan
                    </Label.Root>
                    <input
                      id="new-order-customer-search"
                      className="field__input"
                      type="search"
                      value={customerQuery}
                      placeholder="Cari nama atau nomor WA"
                      onChange={(event) => setCustomerQuery(event.target.value)}
                      disabled={saving}
                    />
                  </div>

                  {customerErrors.customerId ? (
                    <p className="field__error" role="alert">
                      {customerErrors.customerId}
                    </p>
                  ) : null}

                  {customers.length === 0 ? (
                    <p className="manager-empty">
                      Belum ada Pelanggan. Pilih &quot;Pelanggan baru&quot;
                      untuk menambahkan langsung di sini.
                    </p>
                  ) : filteredCustomers.length === 0 ? (
                    <p className="manager-empty">
                      Tidak ada Pelanggan yang cocok dengan pencarian.
                    </p>
                  ) : (
                    <ul
                      className="item-list new-order-customer-list"
                      aria-label="Daftar Pelanggan"
                    >
                      {filteredCustomers.map((customer) => {
                        const isSelected =
                          pickup.customerId === customer.id;

                        return (
                          <li
                            key={customer.id ?? customer.waNumber}
                            className={`item-row customer-row${
                              isSelected ? ' customer-row--selected' : ''
                            }`}
                          >
                            <div className="item-row__main">
                              <div className="item-row__title">
                                {customer.name}
                              </div>
                              <p className="item-row__meta">
                                WA {customer.waNumber}
                              </p>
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
                                onClick={() => selectCustomer(customer)}
                                disabled={saving || !customer.id}
                              >
                                {isSelected ? 'Terpilih' : 'Pilih'}
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {selectedCustomer ? (
                    <p className="form-hint">
                      Pelanggan terpilih: {selectedCustomer.name} · WA{' '}
                      {selectedCustomer.waNumber}
                    </p>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="form-grid">
                    <div className="field">
                      <Label.Root
                        className="field__label"
                        htmlFor="new-order-customer-name"
                      >
                        Nama Pelanggan
                      </Label.Root>
                      <input
                        id="new-order-customer-name"
                        className="field__input"
                        type="text"
                        value={newCustomer.name}
                        placeholder="Misalnya Budi Santoso"
                        onChange={(event) =>
                          updateNewCustomerField('name', event.target.value)
                        }
                        disabled={saving}
                      />
                      {customerErrors.name ? (
                        <p className="field__error" role="alert">
                          {customerErrors.name}
                        </p>
                      ) : null}
                    </div>

                    <div className="field">
                      <Label.Root
                        className="field__label"
                        htmlFor="new-order-customer-wa"
                      >
                        Nomor WA
                      </Label.Root>
                      <input
                        id="new-order-customer-wa"
                        className="field__input"
                        type="tel"
                        value={newCustomer.waNumber}
                        placeholder="Misalnya 081234567890"
                        onChange={(event) =>
                          updateNewCustomerField('waNumber', event.target.value)
                        }
                        disabled={saving}
                      />
                      {customerErrors.waNumber ? (
                        <p className="field__error" role="alert">
                          {customerErrors.waNumber}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="field">
                    <Label.Root
                      className="field__label"
                      htmlFor="new-order-customer-address"
                    >
                      Alamat default (opsional)
                    </Label.Root>
                    <textarea
                      id="new-order-customer-address"
                      className="field__textarea"
                      rows={2}
                      maxLength={MAX_CUSTOMER_ADDRESS_LENGTH}
                      value={newCustomer.defaultAddress}
                      placeholder="Alamat yang biasa dipakai Pelanggan untuk antar-jemput."
                      onChange={(event) =>
                        updateNewCustomerField(
                          'defaultAddress',
                          event.target.value,
                        )
                      }
                      disabled={saving}
                    />
                    {customerErrors.defaultAddress ? (
                      <p className="field__error" role="alert">
                        {customerErrors.defaultAddress}
                      </p>
                    ) : null}
                    <p className="form-hint">
                      Alamat default ini otomatis terisi di bagian Alamat &
                      jadwal jemput di bawah.
                    </p>
                  </div>
                </>
              )}
            </section>

            <section className="form-section">
              <h2>2. Alamat & jadwal jemput</h2>
              <p className="form-section__note">
                Alamat default Pelanggan terisi otomatis dan tetap bisa diubah.
                Cari alamat lewat Photon atau taruh pin di peta untuk menghitung
                jarak dan Ongkir.
              </p>

              <div className="field">
                <Label.Root
                  className="field__label"
                  htmlFor="new-order-address"
                >
                  Alamat jemput
                </Label.Root>
                <input
                  id="new-order-address"
                  className="field__input"
                  type="text"
                  maxLength={MAX_PICKUP_ADDRESS_LENGTH}
                  value={pickup.address}
                  placeholder="Hasil pencarian atau ketik alamat manual"
                  onChange={(event) => handleAddressChange(event.target.value)}
                  disabled={saving}
                />
                {pickupErrors.address ? (
                  <p className="field__error" role="alert">
                    {pickupErrors.address}
                  </p>
                ) : null}
                <p className="form-hint">
                  Alamat snapshot yang disimpan untuk jadwal jemput ini.
                </p>
              </div>

              <OriginPicker
                key={pickerResetKey}
                address={pickup.address}
                latitude={pickup.latitude}
                longitude={pickup.longitude}
                onChange={handleLocationChange}
                idPrefix="new-order"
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
                    htmlFor="new-order-pickup-date"
                  >
                    Tanggal jemput
                  </Label.Root>
                  <input
                    id="new-order-pickup-date"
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
                    htmlFor="new-order-pickup-time"
                  >
                    Jam jemput (opsional)
                  </Label.Root>
                  <input
                    id="new-order-pickup-time"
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
                    Titik asal Brand belum diatur. Lengkapi di halaman
                    Pengaturan.
                  </p>
                ) : !calculation ? (
                  <p className="form-hint">
                    Cari alamat atau taruh pin di peta untuk menghitung jarak
                    dan Ongkir.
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
                      {calculation.freeShipping && servicePrice > 0
                        ? ` Gratis ongkir karena total Layanan ${formatRupiah(servicePrice)} mencapai batas.`
                        : ''}
                    </p>
                  </>
                )}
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
                    htmlFor="new-order-override"
                  >
                    <input
                      id="new-order-override"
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
                        Izinkan alamat di luar radius{' '}
                        {settings.courierRadiusKm} km dengan catatan.
                      </span>
                    </span>
                  </label>

                  {pickup.radiusOverride ? (
                    <div className="field">
                      <Label.Root
                        className="field__label"
                        htmlFor="new-order-override-note"
                      >
                        Catatan override
                      </Label.Root>
                      <textarea
                        id="new-order-override-note"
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
            </section>

            <section className="form-section">
              <h2>3. Detail Order</h2>
              <p className="form-section__note">
                Pilih Layanan dan lengkapi intake. Nama dan harga Layanan
                disimpan sebagai snapshot; Estimasi selesai terisi otomatis
                dan bisa diedit.
              </p>

              <OrderIntakeFields
                key={intakeKey}
                idPrefix="new-order"
                settings={settings}
                services={services}
                values={intake}
                errors={intakeErrors}
                onChange={handleIntakeChange}
                disabled={saving}
              />
            </section>

            <div className="settings-form__actions">
              {onClose ? (
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={onClose}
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
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
