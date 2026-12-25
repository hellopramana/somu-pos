import { useCallback, useEffect, useMemo, useState } from 'react';
import * as Label from '@radix-ui/react-label';
import type { BrandSettings } from '../lib/domain/brand';
import {
  MAX_CUSTOMER_ADDRESS_LENGTH,
  matchCustomers,
  validateCustomer,
  type Customer,
  type CustomerField,
} from '../lib/domain/customer';
import {
  buildNewOrderPayload,
  defaultAddressForCustomer,
  defaultPickupDate,
  defaultPickupDraft,
  fillPickupAddressWithDefault,
  normalizeNewCustomer,
  normalizeOrderIntakeDraft,
  validateNewOrder,
  type NewOrderCustomerSelection,
} from '../lib/domain/new-order';
import {
  formatOrderDate,
  localDateInTimeZone,
  type GroupBilling,
  type Order,
  type OrderField,
  type OrderIntakeDraft,
} from '../lib/domain/order';
import {
  availablePromosForOrder,
  buildOrderPriceSnapshot,
  formatOrderPromoSnapshot,
} from '../lib/domain/order-pricing';
import type { Promo } from '../lib/domain/promo';
import {
  summarizePayments,
  type Payment,
  type PaymentDraft,
} from '../lib/domain/payment';
import {
  ANTAR_JEMPUT_MODE,
  MAX_OVERRIDE_NOTE_LENGTH,
  MAX_PICKUP_ADDRESS_LENGTH,
  TANPA_ANTAR_JEMPUT_MODE,
  calculateOngkir,
  formatPickupSchedule,
  isAntarJemputMode,
  isValidCoordinate,
  validatePickupGroup,
  type GeoPoint,
  type PickupGroup,
  type PickupGroupDraft,
  type PickupGroupField,
  type PickupMode,
} from '../lib/domain/pickup';
import { formatRupiah, serviceKindLabel, type Service } from '../lib/domain/service';
import {
  describeLoadError,
  isConfigError,
  isNetworkError,
} from '../lib/domain/sync';
import { createCustomer, fetchCustomers } from '../lib/customer-data';
import { createOrder, recalculatePickupGroupOngkir } from '../lib/order-data';
import { createPayment } from '../lib/payment-data';
import { createPickupGroup } from '../lib/pickup-data';
import { fetchPromos } from '../lib/promo-data';
import { fetchServices } from '../lib/service-data';
import { getSupabaseClient } from '../lib/supabase';
import { OrderForm } from './OrderForm';
import { OrderIntakeFields } from './OrderIntakeFields';
import { OrderPromoFields } from './OrderPromoFields';
import { OriginPicker, type OriginValue } from './OriginPicker';
import { PaymentSection } from './PaymentSection';

interface NewOrderManagerProps {
  settings: BrandSettings;
  onClose?: () => void;
  onOpenOrder?: (orderId: string) => void;
}

type WizardStep = 1 | 2 | 3;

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
    riskApproved: false,
    notes: '',
    estimatedCompletionDate: '',
  };
}

function emptyCustomerSelection(): NewOrderCustomerSelection {
  return {
    mode: 'existing',
    customerId: '',
    newCustomer: { name: '', waNumber: '', defaultAddress: '' },
  };
}

export function NewOrderManager({
  settings,
  onClose,
  onOpenOrder,
}: NewOrderManagerProps) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<'form' | 'add-order' | 'created'>('form');
  const [step, setStep] = useState<WizardStep>(1);
  const [customerName, setCustomerName] = useState('');
  const [customerWaNumber, setCustomerWaNumber] = useState('');
  const [creatingNewCustomer, setCreatingNewCustomer] = useState(false);
  const [newCustomerAddress, setNewCustomerAddress] = useState('');
  const [pickup, setPickup] = useState<PickupGroupDraft>(() =>
    defaultPickupDraft(settings.timezone),
  );
  const [pickupAddressTouched, setPickupAddressTouched] = useState(false);
  const [intake, setIntake] = useState<OrderIntakeDraft>(emptyIntake);
  const [selectedPromoId, setSelectedPromoId] = useState('');
  const [promoError, setPromoError] = useState<string | null>(null);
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
  const [createdPayments, setCreatedPayments] = useState<Payment[]>([]);
  const [createdPaymentNotice, setCreatedPaymentNotice] = useState<string | null>(
    null,
  );
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);

    try {
      const client = getSupabaseClient();
      const [customerList, serviceList, promoList] = await Promise.all([
        fetchCustomers(client),
        fetchServices(client),
        fetchPromos(client),
      ]);
      setCustomers(customerList);
      setServices(serviceList);
      setPromos(promoList);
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

  const customerMatch = useMemo(
    () =>
      matchCustomers(customers, {
        name: customerName,
        waNumber: customerWaNumber,
      }),
    [customers, customerName, customerWaNumber],
  );
  const exactMatch = customerMatch.exactMatch;
  const suggestions = customerMatch.suggestions;

  useEffect(() => {
    if (creatingNewCustomer && exactMatch) {
      setCreatingNewCustomer(false);
    }
  }, [creatingNewCustomer, exactMatch]);

  useEffect(() => {
    if (creatingNewCustomer || pickupAddressTouched) {
      return;
    }

    const nextAddress = exactMatch
      ? defaultAddressForCustomer(exactMatch)
      : '';

    setPickup((current) => {
      if (current.address.trim() === nextAddress.trim()) {
        return current;
      }

      if (!nextAddress.trim()) {
        return { ...current, address: '', latitude: null, longitude: null };
      }

      const filled = fillPickupAddressWithDefault(current, nextAddress, {
        overwrite: true,
      });
      return { ...current, ...filled };
    });
    clearPickupErrors(['address', 'latitude', 'longitude']);
  }, [exactMatch?.id, exactMatch?.defaultAddress, creatingNewCustomer, pickupAddressTouched]);

  const selectedService = useMemo(
    () => services.find((service) => service.id === intake.serviceId) ?? null,
    [services, intake.serviceId],
  );
  const servicePrice = selectedService?.price ?? 0;
  const promoNow = new Date();
  const availablePromos = availablePromosForOrder({
    promos,
    serviceKind: selectedService?.kind,
    now: promoNow,
    timezone: settings.timezone,
  });
  const selectedPromo =
    availablePromos.find((promo) => promo.id === selectedPromoId) ?? null;
  const orderPriceSnapshot = buildOrderPriceSnapshot({
    servicePrice,
    serviceKind: selectedService?.kind,
    promo: selectedPromo,
    now: promoNow,
    timezone: settings.timezone,
  }).snapshot;
  const orderFinalPrice = orderPriceSnapshot.finalPrice;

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
    if (!isAntarJemputMode(pickup.pickupMode)) {
      return null;
    }

    if (!isValidCoordinate(pickup.latitude, pickup.longitude)) {
      return null;
    }

    return {
      latitude: pickup.latitude as number,
      longitude: pickup.longitude as number,
    };
  }, [pickup.pickupMode, pickup.latitude, pickup.longitude]);

  const calculation = useMemo(() => {
    if (!origin || !destination) {
      return null;
    }

    return calculateOngkir({
      origin,
      destination,
      rules: settings,
      totalServicePrice: orderFinalPrice,
      override: pickup.radiusOverride,
    });
  }, [origin, destination, settings, orderFinalPrice, pickup.radiusOverride]);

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

  const createdPaymentSummary = useMemo(() => {
    if (!createdGroup || !createdBilling) {
      return null;
    }

    return summarizePayments({
      totalTagihan: createdBilling.totalTagihan,
      payments: createdPayments,
    });
  }, [createdGroup, createdBilling, createdPayments]);

  const createdPaymentDefaultDate = useMemo(
    () => localDateInTimeZone(new Date(), settings.timezone),
    [settings.timezone],
  );

  function clearCustomerErrors(fields: (CustomerField | 'customerId')[]) {
    setCustomerErrors((current) => {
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

  function buildNewCustomer(): Customer {
    return normalizeNewCustomer({
      name: customerName,
      waNumber: customerWaNumber,
      defaultAddress: newCustomerAddress,
    });
  }

  function currentCustomerSelection(): NewOrderCustomerSelection {
    if (exactMatch) {
      return {
        mode: 'existing',
        customerId: exactMatch.id ?? '',
        newCustomer: { name: '', waNumber: '', defaultAddress: '' },
      };
    }

    if (creatingNewCustomer) {
      return {
        mode: 'new',
        customerId: '',
        newCustomer: buildNewCustomer(),
      };
    }

    return emptyCustomerSelection();
  }

  function pickupForValidation(): PickupGroupDraft {
    const antarJemput = isAntarJemputMode(pickup.pickupMode);
    const useOverride = antarJemput && pickup.radiusOverride && isOutOfRadius;

    return {
      ...pickup,
      customerId: exactMatch?.id ?? 'new-customer',
      pickupTime: pickup.pickupTime?.trim() ? pickup.pickupTime.trim() : null,
      radiusOverride: useOverride,
      overrideNote: useOverride ? pickup.overrideNote : '',
    };
  }

  function handleCustomerNameChange(value: string) {
    setCustomerName(value);
    clearCustomerErrors(['name', 'customerId']);
    setSubmitError(null);
  }

  function handleCustomerWaNumberChange(value: string) {
    setCustomerWaNumber(value);
    clearCustomerErrors(['waNumber', 'customerId']);
    setSubmitError(null);
  }

  function handleNewCustomerAddressChange(value: string) {
    setNewCustomerAddress(value);
    clearCustomerErrors(['defaultAddress']);
    setSubmitError(null);

    if (pickupAddressTouched) {
      return;
    }

    setPickup((current) => {
      if (!value.trim()) {
        return { ...current, address: '', latitude: null, longitude: null };
      }

      const filled = fillPickupAddressWithDefault(current, value, {
        overwrite: true,
      });
      return { ...current, ...filled };
    });
    clearPickupErrors(['address', 'latitude', 'longitude']);
  }

  function selectSuggestion(customer: Customer) {
    if (!customer.id) {
      return;
    }

    const nextAddress = defaultAddressForCustomer(customer);

    setCustomerName(customer.name);
    setCustomerWaNumber(customer.waNumber);
    setCreatingNewCustomer(false);
    setCustomerErrors({});
    setPickupAddressTouched(false);
    setPickerResetKey((current) => current + 1);
    setPickup((current) => {
      const next = nextAddress
        ? {
            ...current,
            ...fillPickupAddressWithDefault(current, nextAddress, {
              overwrite: true,
            }),
          }
        : { ...current, address: '', latitude: null, longitude: null };

      return { ...next, customerId: customer.id ?? '' };
    });
    clearPickupErrors(['address', 'latitude', 'longitude']);
    setSubmitError(null);
  }

  function startNewCustomer() {
    setCreatingNewCustomer(true);
    setCustomerErrors({});
    setSubmitError(null);

    if (!pickupAddressTouched) {
      setPickup((current) => ({
        ...current,
        address: '',
        latitude: null,
        longitude: null,
      }));
      clearPickupErrors(['address', 'latitude', 'longitude']);
    }
  }

  function cancelNewCustomer() {
    setCreatingNewCustomer(false);
    setCustomerErrors({});
    setSubmitError(null);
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

        if (!pickupAddressTouched) {
          const defaultAddress = creatingNewCustomer
            ? newCustomerAddress
            : exactMatch
              ? defaultAddressForCustomer(exactMatch)
              : '';

          if (defaultAddress.trim()) {
            next = {
              ...next,
              ...fillPickupAddressWithDefault(next, defaultAddress, {
                overwrite: true,
              }),
            };
          } else {
            next = { ...next, address: '', latitude: null, longitude: null };
          }
        }
      }

      return next;
    });
    clearPickupErrors([
      'address',
      'latitude',
      'longitude',
      'pickupDate',
      'pickupTime',
      'radiusOverride',
      'overrideNote',
    ]);
    setSubmitError(null);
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

    if (changedFields.includes('serviceId')) {
      const nextService = services.find((item) => item.id === next.serviceId);
      if (nextService?.kind === 'package') {
        setSelectedPromoId('');
      }
    }

    setPromoError(null);
    setSubmitError(null);
  }

  function handlePromoChange(nextPromoId: string) {
    setSelectedPromoId(nextPromoId);
    setPromoError(null);
    setSubmitError(null);
  }

  function validateCustomerStep(): boolean {
    let errors: Partial<Record<CustomerField | 'customerId', string>> = {};

    if (exactMatch) {
      errors = {};
    } else if (creatingNewCustomer) {
      errors = validateCustomer(buildNewCustomer()).errors;
    } else {
      errors = {
        customerId:
          'Pilih Pelanggan dari saran atau buat Pelanggan baru terlebih dahulu.',
      };
    }

    setCustomerErrors(errors);

    if (Object.keys(errors).length > 0) {
      setSubmitError('Periksa kembali data Pelanggan.');
      return false;
    }

    setSubmitError(null);
    return true;
  }

  function validatePickupStep(): boolean {
    if (!isAntarJemputMode(pickup.pickupMode)) {
      setPickupErrors({});
      setSubmitError(null);
      return true;
    }

    const draft = pickupForValidation();
    const validation = validatePickupGroup(draft);
    setPickupErrors(validation.errors);

    if (!validation.valid) {
      setSubmitError('Periksa kembali isian antar jemput.');
      return false;
    }

    if (!origin) {
      setSubmitError(
        'Titik asal Brand belum diatur. Lengkapi di halaman Pengaturan.',
      );
      return false;
    }

    if (!calculation || !normalCalculation) {
      setSubmitError(
        'Pilih alamat di peta untuk menghitung jarak dan Ongkir.',
      );
      return false;
    }

    if (
      calculation.status === 'out_of_radius' ||
      normalCalculation.status === 'out_of_radius'
    ) {
      setSubmitError(
        'Alamat berada di luar radius Brand. Centang override manual dan isi catatan untuk melanjutkan.',
      );
      return false;
    }

    if (
      calculation.status !== 'ok' ||
      normalCalculation.status !== 'ok'
    ) {
      setSubmitError(
        'Pilih alamat di peta untuk menghitung jarak dan Ongkir.',
      );
      return false;
    }

    setSubmitError(null);
    return true;
  }

  function handleNextFromCustomer() {
    if (!validateCustomerStep()) {
      return;
    }

    setStep(2);
  }

  function handleNextFromPickup() {
    if (!validatePickupStep()) {
      return;
    }

    setStep(3);
  }

  function handleBack() {
    setSubmitError(null);

    if (step > 1) {
      setStep((step - 1) as WizardStep);
    }
  }

  function resetNewOrderForm() {
    setStep(1);
    setCustomerName('');
    setCustomerWaNumber('');
    setCreatingNewCustomer(false);
    setNewCustomerAddress('');
    setPickup(defaultPickupDraft(settings.timezone));
    setPickupAddressTouched(false);
    setIntake(emptyIntake());
    setSelectedPromoId('');
    setPromoError(null);
    setCustomerErrors({});
    setPickupErrors({});
    setIntakeErrors({});
    setSubmitError(null);
    setCreatedOrder(null);
    setCreatedGroup(null);
    setCreatedBilling(null);
    setCreatedPayments([]);
    setCreatedPaymentNotice(null);
    setSuccessNotice(null);
    setPickerResetKey((current) => current + 1);
    setIntakeKey((current) => current + 1);
    setView('form');
  }

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();

    if (saving) {
      return;
    }

    if (step === 1) {
      handleNextFromCustomer();
      return;
    }

    if (step === 2) {
      handleNextFromPickup();
      return;
    }

    const normalizedNewCustomer = buildNewCustomer();
    const normalizedIntake = normalizeOrderIntakeDraft(intake);
    const pickupDraft = pickupForValidation();
    const selection = currentCustomerSelection();

    const validation = validateNewOrder({
      customer: selection,
      pickup: pickupDraft,
      intake: normalizedIntake,
      orderRules: {
        rejectedMaterials: settings.rejectedMaterials,
        noLooseSole: settings.noLooseSole,
      },
    });
    setCustomerErrors(validation.customerErrors);
    setPickupErrors(validation.pickupErrors);
    setIntakeErrors(validation.orderErrors);

    if (!validation.valid) {
      setSubmitError('Periksa kembali isian yang ditandai.');

      if (Object.keys(validation.customerErrors).length > 0) {
        setStep(1);
      } else if (Object.keys(validation.pickupErrors).length > 0) {
        setStep(2);
      }

      return;
    }

    const antarJemput = isAntarJemputMode(pickup.pickupMode);
    const useOverride = antarJemput && pickup.radiusOverride && isOutOfRadius;
    let distanceKm = 0;
    let ongkir = 0;
    let normalOngkir = 0;

    if (antarJemput) {
      if (!origin) {
        setSubmitError(
          'Titik asal Brand belum diatur. Lengkapi di halaman Pengaturan.',
        );
        setStep(2);
        return;
      }

      if (
        !calculation ||
        !normalCalculation ||
        calculation.status !== 'ok' ||
        normalCalculation.status !== 'ok'
      ) {
        if (
          calculation?.status === 'out_of_radius' ||
          normalCalculation?.status === 'out_of_radius'
        ) {
          setSubmitError(
            'Alamat berada di luar radius Brand. Centang override manual dan isi catatan untuk melanjutkan.',
          );
        } else {
          setSubmitError(
            'Pilih alamat di peta untuk menghitung jarak dan Ongkir.',
          );
        }

        setStep(2);
        return;
      }

      if (isOutOfRadius && pickup.radiusOverride) {
        const confirmed = window.confirm(
          `Alamat berada di luar radius ${settings.courierRadiusKm} km. Tetap lanjutkan dengan override manual?`,
        );

        if (!confirmed) {
          return;
        }
      }

      distanceKm = calculation.roundedKm;
      ongkir = calculation.ongkir;
      normalOngkir = normalCalculation.ongkir;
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
      setStep(3);
      return;
    }

    const promoNowSubmit = new Date();
    const selectedPromoForSubmit =
      availablePromosForOrder({
        promos,
        serviceKind: service.kind,
        now: promoNowSubmit,
        timezone: settings.timezone,
      }).find((promo) => promo.id === selectedPromoId) ?? null;

    if (selectedPromoId && !selectedPromoForSubmit) {
      const message =
        service.kind === 'package'
          ? 'Promo tidak dapat dipakai untuk Layanan Paket.'
          : 'Promo yang dipilih tidak lagi berlaku hari ini.';
      setPromoError(message);
      setSubmitError(message);
      setStep(3);
      return;
    }

    const pricing = buildOrderPriceSnapshot({
      servicePrice: service.price,
      serviceKind: service.kind,
      promo: selectedPromoForSubmit,
      now: promoNowSubmit,
      timezone: settings.timezone,
    });

    if (!pricing.valid) {
      const message = pricing.error ?? 'Promo tidak valid.';
      setPromoError(message);
      setSubmitError(message);
      setStep(3);
      return;
    }

    setPromoError(null);
    setSaving(true);
    setSubmitError(null);

    try {
      const client = getSupabaseClient();
      let customerId: string;
      let customerNameValue: string;
      let customerWaValue: string;

      if (exactMatch) {
        if (!exactMatch.id) {
          throw new Error('Pelanggan yang dipilih tidak ditemukan.');
        }

        customerId = exactMatch.id;
        customerNameValue = exactMatch.name;
        customerWaValue = exactMatch.waNumber;
      } else {
        const savedCustomer = await createCustomer(client, normalizedNewCustomer);

        if (!savedCustomer.id) {
          throw new Error('Pelanggan baru gagal dibuat.');
        }

        customerId = savedCustomer.id;
        customerNameValue = savedCustomer.name;
        customerWaValue = savedCustomer.waNumber;
        setCustomers((current) =>
          [...current, savedCustomer].sort((a, b) =>
            a.name.localeCompare(b.name),
          ),
        );
      }

      const payloads = buildNewOrderPayload({
        customerId,
        pickup: {
          pickupMode: pickup.pickupMode,
          address: pickup.address,
          latitude: pickup.latitude,
          longitude: pickup.longitude,
          distanceKm,
          ongkir,
          normalOngkir,
          pickupDate: pickup.pickupDate,
          pickupTime: pickupDraft.pickupTime,
          radiusOverride: useOverride,
          overrideNote: useOverride ? pickup.overrideNote : '',
        },
        service: { name: service.name, price: service.price, kind: service.kind },
        intake: normalizedIntake,
        promo: selectedPromoForSubmit,
        now: promoNowSubmit,
        timezone: settings.timezone,
      });

      const savedGroup = await createPickupGroup(client, payloads.group);

      if (!savedGroup.id) {
        throw new Error('Grup pickup gagal dibuat.');
      }

      const created = await createOrder(client, {
        pickupGroupId: savedGroup.id,
        serviceName: payloads.order.serviceName,
        servicePrice: payloads.order.servicePrice,
        serviceKind: payloads.order.serviceKind,
        promoName: payloads.order.promoName,
        discountType: payloads.order.discountType,
        discountValue: payloads.order.discountValue,
        discountAmount: payloads.order.discountAmount,
        finalPrice: payloads.order.finalPrice,
        material: payloads.order.material,
        brandModel: payloads.order.brandModel,
        looseSole: payloads.order.looseSole,
        initialCondition: payloads.order.initialCondition,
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
        customerName: created.customerName ?? customerNameValue,
        customerWaNumber: created.customerWaNumber ?? customerWaValue,
      });
      setCreatedPayments([]);
      setCreatedPaymentNotice(null);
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

  async function handleAddOrderToGroup(
    values: OrderIntakeDraft,
    promo: Promo | null,
  ) {
    if (!createdGroup?.id) {
      throw new Error('Grup pickup tidak ditemukan.');
    }

    const service = services.find((item) => item.id === values.serviceId);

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
      pickupGroupId: createdGroup.id,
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
      createdGroup.id,
      settings.freeShippingMin,
    );

    setCreatedGroup((current) =>
      current ? { ...current, ongkir: billing.ongkir } : current,
    );
    setCreatedBilling(billing);
    setCreatedOrder(created);
    setSuccessNotice(
      `Order ${created.id ?? ''} ditambahkan ke transaksi ini.`,
    );
    setView('created');
  }

  async function handleCreatedPayment(draft: PaymentDraft) {
    if (!createdGroup?.id) {
      throw new Error('Grup pickup tidak ditemukan.');
    }

    setCreatedPaymentNotice(null);
    const client = getSupabaseClient();
    const created = await createPayment(client, {
      ...draft,
      pickupGroupId: createdGroup.id,
    });

    setCreatedPayments((current) => [...current, created]);
    setCreatedPaymentNotice(
      created.amount < 0
        ? 'Refund tercatat di Riwayat Pembayaran.'
        : 'Pembayaran tercatat di Riwayat Pembayaran.',
    );
  }

  if (view === 'created' && createdOrder && createdGroup) {
    const createdAntarJemput = isAntarJemputMode(createdGroup.pickupMode);

    return (
      <div className="new-order-layout">
        <section className="settings-card">
          <div className="settings-card__header">
            <h2>Detail Order</h2>
            <p>Order baru sudah tersimpan pada transaksi ini.</p>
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
                {createdAntarJemput
                  ? `${formatPickupSchedule(
                      createdGroup.pickupDate,
                      createdGroup.pickupTime,
                    )} · ${createdGroup.address}`
                  : 'Tanpa antar jemput'}
              </dd>
            </div>
            <div>
              <dt>Layanan (snapshot)</dt>
              <dd>
                {createdOrder.serviceName}
                {createdOrder.serviceKind === 'package' ? (
                  <span className="item-row__badge item-row__badge--warning">
                    {serviceKindLabel(createdOrder.serviceKind)}
                  </span>
                ) : null}
              </dd>
            </div>
            <div>
              <dt>Harga Layanan</dt>
              <dd>{formatRupiah(createdOrder.servicePrice)}</dd>
            </div>
            <div>
              <dt>Promo (snapshot)</dt>
              <dd>
                {formatOrderPromoSnapshot({
                  promoName: createdOrder.promoName,
                  discountType: createdOrder.discountType,
                  discountValue: createdOrder.discountValue,
                }) ?? 'Tanpa promo'}
              </dd>
            </div>
            <div>
              <dt>Diskon</dt>
              <dd>{formatRupiah(createdOrder.discountAmount)}</dd>
            </div>
            <div>
              <dt>Harga akhir</dt>
              <dd>{formatRupiah(createdOrder.finalPrice)}</dd>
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
              <dd>{createdAntarJemput ? `${createdGroup.distanceKm} km` : 'Tanpa antar jemput'}</dd>
            </div>
            <div>
              <dt>Ongkir</dt>
              <dd>
                {createdAntarJemput &&
                createdGroup.ongkir === 0 &&
                createdGroup.normalOngkir > 0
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
                      createdOrder.finalPrice + createdGroup.ongkir,
                    )}
                {createdBilling ? (
                  <span className="order-billing-detail">
                    Total harga akhir{' '}
                    {formatRupiah(createdBilling.totalFinalPrice)}
                    {' + '}
                    Ongkir{' '}
                    {!createdAntarJemput
                      ? formatRupiah(0)
                      : createdBilling.freeShipping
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
              Tambah Order lain ke transaksi ini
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

          <PaymentSection
            pickupGroupId={createdGroup.id ?? ''}
            summary={createdPaymentSummary}
            payments={createdPayments}
            defaultDate={createdPaymentDefaultDate}
            notice={createdPaymentNotice}
            onSubmit={handleCreatedPayment}
          />
        </section>
      </div>
    );
  }

  if (view === 'add-order' && createdGroup) {
    const addOrderCustomerName =
      createdOrder?.customerName ?? exactMatch?.name ?? '';
    const addOrderAntarJemput = isAntarJemputMode(createdGroup.pickupMode);

    return (
      <div className="new-order-layout">
        <section className="settings-card">
          <div className="settings-card__header">
            <h2>Tambah Order lain ke transaksi ini</h2>
            {addOrderAntarJemput ? (
              <>
                <p>
                  {addOrderCustomerName || 'Pelanggan'} ·{' '}
                  {formatPickupSchedule(
                    createdGroup.pickupDate,
                    createdGroup.pickupTime,
                  )}
                </p>
                <p>{createdGroup.address}</p>
              </>
            ) : (
              <p>
                {addOrderCustomerName || 'Pelanggan'} · Tanpa antar jemput
              </p>
            )}
            <p>
              Pilih Layanan, isi intake, dan bila perlu pilih Promo. Order baru
              berstatus Baru dan harga Layanan, Promo, Diskon, serta harga akhir
              disimpan sebagai snapshot. Ongkir dan gratis ongkir dihitung ulang
              untuk total harga akhir grup.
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
            promos={promos}
            submitLabel="Tambah Order"
            onSubmit={handleAddOrderToGroup}
            onCancel={() => setView('created')}
          />
        </section>
      </div>
    );
  }

  const antarJemput = isAntarJemputMode(pickup.pickupMode);

  return (
    <div className="new-order-layout">
      <section className="settings-card">
        <div className="settings-card__header">
          <h2>Order Baru</h2>
          <p>
            Lengkapi data dalam 3 langkah: Pelanggan, Antar jemput?, lalu
            Detail Order.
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
          <>
            <ol className="wizard-steps" aria-label="Langkah Order Baru">
              <li
                className={`wizard-step${step === 1 ? ' wizard-step--active' : ''}`}
                aria-current={step === 1 ? 'step' : undefined}
              >
                1. Pelanggan
              </li>
              <li
                className={`wizard-step${step === 2 ? ' wizard-step--active' : ''}`}
                aria-current={step === 2 ? 'step' : undefined}
              >
                2. Antar jemput?
              </li>
              <li
                className={`wizard-step${step === 3 ? ' wizard-step--active' : ''}`}
                aria-current={step === 3 ? 'step' : undefined}
              >
                3. Detail Order
              </li>
            </ol>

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

              {step === 1 ? (
                <section className="form-section">
                  <h2>1. Pelanggan</h2>
                  <p className="form-section__note">
                    Isi Nama dan No HP. Saran Pelanggan yang cocok tampil saat
                    mengetik; No HP yang sama persis otomatis memakai data
                    Pelanggan yang ada.
                  </p>

                  {creatingNewCustomer ? (
                    <>
                      <p className="form-notice">
                        Pelanggan baru: Nama dan No HP di bawah akan disimpan
                        sebagai Pelanggan baru.
                      </p>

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
                            value={customerName}
                            placeholder="Misalnya Budi Santoso"
                            onChange={(event) =>
                              handleCustomerNameChange(event.target.value)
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
                            No HP
                          </Label.Root>
                          <input
                            id="new-order-customer-wa"
                            className="field__input"
                            type="tel"
                            value={customerWaNumber}
                            placeholder="Misalnya 081234567890"
                            onChange={(event) =>
                              handleCustomerWaNumberChange(event.target.value)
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
                          value={newCustomerAddress}
                          placeholder="Alamat yang biasa dipakai Pelanggan untuk antar-jemput."
                          onChange={(event) =>
                            handleNewCustomerAddressChange(event.target.value)
                          }
                          disabled={saving}
                        />
                        {customerErrors.defaultAddress ? (
                          <p className="field__error" role="alert">
                            {customerErrors.defaultAddress}
                          </p>
                        ) : null}
                        <p className="form-hint">
                          Alamat default ini otomatis dipakai untuk mengisi
                          alamat jemput bila memilih Antar jemput.
                        </p>
                      </div>

                      <div className="new-order-inline-actions">
                        <button
                          type="button"
                          className="button button--ghost button--small"
                          onClick={cancelNewCustomer}
                          disabled={saving}
                        >
                          Cari Pelanggan yang ada
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="form-grid">
                        <div className="field">
                          <Label.Root
                            className="field__label"
                            htmlFor="new-order-customer-name-search"
                          >
                            Nama Pelanggan
                          </Label.Root>
                          <input
                            id="new-order-customer-name-search"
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
                            htmlFor="new-order-customer-wa-search"
                          >
                            No HP
                          </Label.Root>
                          <input
                            id="new-order-customer-wa-search"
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

                      {exactMatch ? (
                        <p className="form-notice" role="status">
                          No HP cocok dengan Pelanggan{' '}
                          <strong>{exactMatch.name}</strong> (WA{' '}
                          {exactMatch.waNumber}). Data Pelanggan ini otomatis
                          dipakai.
                          {exactMatch.defaultAddress
                            ? ` Alamat default: ${exactMatch.defaultAddress}.`
                            : ''}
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
                            const isSelected = exactMatch?.id === customer.id;

                            return (
                              <li
                                key={customer.id ?? customer.waNumber}
                                className={`item-row customer-row${
                                  isSelected
                                    ? ' customer-row--selected'
                                    : ''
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
                                    onClick={() => selectSuggestion(customer)}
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
                          Belum ada Pelanggan. Klik &quot;Buat Pelanggan
                          baru&quot; untuk menambahkan sekaligus di sini.
                        </p>
                      ) : (customerName.trim() || customerWaNumber.trim()) ? (
                        <p className="manager-empty">
                          Tidak ada Pelanggan yang cocok. Klik &quot;Buat
                          Pelanggan baru&quot; untuk menambahkan.
                        </p>
                      ) : null}

                      {!exactMatch ? (
                        <div className="new-order-inline-actions">
                          <button
                            type="button"
                            className="button button--primary button--small"
                            onClick={startNewCustomer}
                            disabled={saving}
                          >
                            Buat Pelanggan baru
                          </button>
                        </div>
                      ) : null}
                    </>
                  )}
                </section>
              ) : null}

              {step === 2 ? (
                <section className="form-section">
                  <h2>2. Antar jemput?</h2>
                  <p className="form-section__note">
                    Pilih Ya untuk menjadwalkan antar-jemput beserta alamat dan
                    Ongkir, atau Tidak bila Pelanggan menyerahkan dan mengambil
                    sendiri di lokasi Brand.
                  </p>

                  <div
                    className="period-tabs"
                    role="group"
                    aria-label="Antar jemput?"
                  >
                    <button
                      type="button"
                      className={`button button--small${
                        !antarJemput
                          ? ' button--primary'
                          : ' button--ghost'
                      }`}
                      aria-pressed={!antarJemput}
                      onClick={() =>
                        handlePickupModeChange(TANPA_ANTAR_JEMPUT_MODE)
                      }
                      disabled={saving}
                    >
                      Tidak
                    </button>
                    <button
                      type="button"
                      className={`button button--small${
                        antarJemput
                          ? ' button--primary'
                          : ' button--ghost'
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
                      Tanpa antar jemput: tidak ada alamat, koordinat, jadwal
                      jemput, radius, maupun Ongkir (Ongkir Rp0). Grup pickup
                      internal tetap dibuat untuk transaksi ini.
                    </p>
                  ) : (
                    <>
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
                          onChange={(event) =>
                            handleAddressChange(event.target.value)
                          }
                          disabled={saving}
                        />
                        {pickupErrors.address ? (
                          <p className="field__error" role="alert">
                            {pickupErrors.address}
                          </p>
                        ) : null}
                        <p className="form-hint">
                          Alamat default Pelanggan terisi otomatis dan tetap
                          bisa diubah. Alamat snapshot ini disimpan untuk
                          jadwal jemput.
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
                              updatePickupField(
                                'pickupDate',
                                event.target.value,
                              )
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
                        <p className="pickup-summary__title">
                          Perhitungan Ongkir
                        </p>
                        {!origin ? (
                          <p className="form-hint">
                            Titik asal Brand belum diatur. Lengkapi di halaman
                            Pengaturan.
                          </p>
                        ) : !calculation ? (
                          <p className="form-hint">
                            Cari alamat atau taruh pin di peta untuk menghitung
                            jarak dan Ongkir.
                          </p>
                        ) : calculation.status === 'out_of_radius' ? (
                          <p className="form-error" role="alert">
                            Alamat di luar radius {settings.courierRadiusKm} km
                            (jarak {calculation.roundedKm} km). Centang override
                            manual dan isi catatan untuk melanjutkan.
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
                                Alamat di luar radius {settings.courierRadiusKm}{' '}
                                km dan diizinkan lewat override manual.
                              </p>
                            ) : null}
                            <p className="form-hint">
                              Jarak garis lurus{' '}
                              {calculation.distanceKm.toFixed(2)} km,
                              dibulatkan ke atas menjadi {calculation.roundedKm}{' '}
                              km.
                              {calculation.freeShipping && orderFinalPrice > 0
                                ? ` Gratis ongkir karena total harga akhir ${formatRupiah(orderFinalPrice)} mencapai batas.`
                                : ''}
                              {orderFinalPrice === 0
                                ? ' Ongkir final dihitung ulang setelah Layanan dan Promo dipilih di langkah Detail Order.'
                                : ''}
                            </p>
                          </>
                        )}
                      </div>

                      {!isOutOfRadius && pickup.radiusOverride ? (
                        <p className="form-hint">
                          Alamat berada di dalam radius; override manual tidak
                          dipakai.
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
                                  updatePickupField(
                                    'overrideNote',
                                    event.target.value,
                                  )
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
              ) : null}

              {step === 3 ? (
                <section className="form-section">
                  <h2>3. Detail Order</h2>
                  <p className="form-section__note">
                    Pilih Layanan, lengkapi intake, dan pilih Promo bila
                    berlaku. Nama dan harga Layanan, snapshot Promo, Diskon,
                    serta harga akhir disimpan saat Order dibuat; Estimasi
                    selesai terisi otomatis dan bisa diedit.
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

                  <OrderPromoFields
                    idPrefix="new-order"
                    settings={settings}
                    services={services}
                    serviceId={intake.serviceId}
                    promos={promos}
                    selectedPromoId={selectedPromoId}
                    onPromoChange={handlePromoChange}
                    error={promoError}
                    disabled={saving}
                  />
                </section>
              ) : null}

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
                {step > 1 ? (
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={handleBack}
                    disabled={saving}
                  >
                    Kembali
                  </button>
                ) : null}
                {step < 3 ? (
                  <button
                    type="button"
                    className="button button--primary button--small"
                    onClick={
                      step === 1 ? handleNextFromCustomer : handleNextFromPickup
                    }
                    disabled={saving}
                  >
                    Lanjut
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="button button--primary button--small"
                    disabled={saving}
                  >
                    {saving ? 'Menyimpan...' : 'Simpan'}
                  </button>
                )}
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
