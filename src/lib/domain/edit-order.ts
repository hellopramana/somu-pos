import { DEFAULT_TIMEZONE } from './brand';
import {
  calculateGroupBilling,
  isBillableOrder,
  validateOrderIntake,
  type GroupBilling,
  type Order,
  type OrderField,
  type OrderIntakeDraft,
  type OrderIntakeRules,
} from './order';
import {
  availablePromosForOrder,
  buildOrderPriceSnapshot,
  buildOrderPriceSnapshotFromPromoSnapshot,
  isValidPromoDiscount,
  validateOrderPromoSnapshot,
  type OrderPriceSnapshot,
  type OrderPromoSnapshotInfo,
} from './order-pricing';
import {
  discountTypeLabel,
  formatPromoDiscount,
  isDiscountType,
  type DiscountType,
  type Promo,
} from './promo';
import {
  normalizeServiceKind,
  type Service,
  type ServiceKind,
} from './service';
import {
  calculateOngkir,
  haversineDistanceKm,
  isAntarJemputMode,
  isValidCoordinate,
  roundUpKm,
  validatePickupGroup,
  type DeliveryRules,
  type GeoPoint,
  type PickupGroup,
  type PickupGroupDraft,
  type PickupGroupField,
  type PickupMode,
} from './pickup';
import type { OrderPriceSnapshotResult } from './order-pricing';
import { normalizeOrderIntakeDraft } from './new-order';

export const SNAPSHOT_SERVICE_ID = '__snapshot__';
export const SNAPSHOT_PROMO_ID = '__snapshot__';

export type EditOrderSourceOrder = Pick<
  Order,
  | 'serviceName'
  | 'servicePrice'
  | 'serviceKind'
  | 'promoName'
  | 'discountType'
  | 'discountValue'
>;

export interface EditOrderServiceSelection {
  source: 'snapshot' | 'service';
  name: string;
  price: number;
  kind: ServiceKind;
}

export type EditOrderPromoSelection =
  | { source: 'none' }
  | { source: 'active'; promo: Promo }
  | { source: 'snapshot'; snapshot: OrderPromoSnapshotInfo };

export interface EditOrderPromoOption {
  id: string;
  label: string;
  source: 'none' | 'active' | 'snapshot';
}

export interface EditPickupPricingInput {
  pickup: PickupGroupDraft;
  origin: GeoPoint | null;
  rules: DeliveryRules;
  totalServicePrice?: number;
}

export interface EditPickupPricing {
  status:
    | 'tanpa_antar_jemput'
    | 'missing_origin'
    | 'missing_location'
    | 'out_of_radius'
    | 'ok';
  distanceKm: number;
  rawDistanceKm: number;
  ongkir: number;
  normalOngkir: number;
  freeShipping: boolean;
  outOfRadius: boolean;
  useOverride: boolean;
  overrideNote: string;
}

export interface EditedOrderGroupBillingInput {
  orders: Array<Pick<Order, 'id' | 'status' | 'finalPrice'>>;
  editedOrderId: string;
  editedFinalPrice: number;
  pickupMode: PickupMode;
  normalOngkir: number;
  freeShippingMin: number;
}

export interface EditOrderValidationInput {
  order: EditOrderSourceOrder;
  customerId: string;
  pickup: PickupGroupDraft;
  serviceId: string;
  promoId: string;
  intake: OrderIntakeDraft;
  services: Service[];
  promos: Promo[];
  orderRules: OrderIntakeRules;
  now: Date;
  timezone?: string;
}

export interface EditOrderValidation {
  valid: boolean;
  customerErrors: Partial<Record<'customerId', string>>;
  pickupErrors: Partial<Record<PickupGroupField, string>>;
  orderErrors: Partial<Record<OrderField, string>>;
  promoError?: string;
}

export interface EditOrderOrderPayload {
  serviceName: string;
  servicePrice: number;
  serviceKind: ServiceKind;
  promoName: string | null;
  discountType: DiscountType | null;
  discountValue: number | null;
  discountAmount: number;
  finalPrice: number;
  material: string;
  brandModel: string;
  looseSole: boolean;
  initialCondition: string;
  riskApproved: boolean;
  notes: string;
  estimatedCompletionDate: string;
}

export interface EditOrderPayloadInput {
  order: EditOrderSourceOrder;
  customerId: string;
  pickup: PickupGroupDraft;
  serviceId: string;
  promoId: string;
  intake: OrderIntakeDraft;
  services: Service[];
  promos: Promo[];
  origin: GeoPoint | null;
  rules: DeliveryRules;
  groupOrders: Array<Pick<Order, 'id' | 'status' | 'finalPrice'>>;
  editedOrderId: string;
  freeShippingMin: number;
  pickupUnchanged?: boolean;
  existingGroup?: PickupGroup;
  now?: Date;
  timezone?: string;
}

export interface EditOrderPayloads {
  group: PickupGroup;
  order: EditOrderOrderPayload;
  pricing: OrderPriceSnapshot;
  pickupPricing: EditPickupPricing;
  billing: GroupBilling;
}

export function orderServiceSnapshot(
  order: EditOrderSourceOrder,
): EditOrderServiceSelection {
  return {
    source: 'snapshot',
    name: order.serviceName.trim(),
    price: order.servicePrice,
    kind: normalizeServiceKind(order.serviceKind),
  };
}

export function resolveEditOrderService(input: {
  order: EditOrderSourceOrder;
  serviceId: string;
  services: Service[];
}): {
  valid: boolean;
  error?: string;
  service: EditOrderServiceSelection | null;
} {
  const serviceId = input.serviceId.trim();

  if (!serviceId) {
    return {
      valid: false,
      error: 'Layanan wajib dipilih.',
      service: null,
    };
  }

  if (serviceId === SNAPSHOT_SERVICE_ID) {
    return {
      valid: true,
      service: orderServiceSnapshot(input.order),
    };
  }

  const service = input.services.find((item) => item.id === serviceId);

  if (!service) {
    return {
      valid: false,
      error: 'Layanan yang dipilih tidak ditemukan.',
      service: null,
    };
  }

  return {
    valid: true,
    service: {
      source: 'service',
      name: service.name.trim(),
      price: service.price,
      kind: normalizeServiceKind(service.kind),
    },
  };
}

export function orderPromoSnapshotFromOrder(
  order: Pick<Order, 'promoName' | 'discountType' | 'discountValue'>,
): OrderPromoSnapshotInfo | null {
  if (
    typeof order.promoName !== 'string' ||
    !order.promoName.trim() ||
    !isDiscountType(order.discountType) ||
    order.discountValue === null ||
    !isValidPromoDiscount(order.discountType, order.discountValue)
  ) {
    return null;
  }

  return {
    promoName: order.promoName.trim(),
    discountType: order.discountType,
    discountValue: order.discountValue,
  };
}

export function editPromoOptionId(
  promo: Pick<Promo, 'id' | 'name'>,
): string {
  return promo.id?.trim() ? promo.id.trim() : `promo:${promo.name.trim()}`;
}

export function formatEditOrderPromoLabel(input: {
  promoName: string;
  discountType: DiscountType;
  discountValue: number;
}): string {
  return `${input.promoName.trim()} — ${discountTypeLabel(input.discountType)} ${formatPromoDiscount({
    discountType: input.discountType,
    discountValue: input.discountValue,
  })}`;
}

export function editPromoOptions(input: {
  order: EditOrderSourceOrder;
  promos: Promo[];
  serviceKind?: ServiceKind;
  now: Date;
  timezone?: string;
}): EditOrderPromoOption[] {
  if (normalizeServiceKind(input.serviceKind) === 'package') {
    return [
      {
        id: '',
        label: 'Tanpa promo (tidak berlaku untuk Paket)',
        source: 'none',
      },
    ];
  }

  const options: EditOrderPromoOption[] = [
    { id: '', label: 'Tanpa promo', source: 'none' },
  ];
  const snapshot = orderPromoSnapshotFromOrder(input.order);

  if (
    snapshot &&
    validateOrderPromoSnapshot({
      snapshot,
      serviceKind: input.serviceKind,
    }).valid
  ) {
    options.push({
      id: SNAPSHOT_PROMO_ID,
      label: `Pertahankan snapshot: ${formatEditOrderPromoLabel(snapshot)}`,
      source: 'snapshot',
    });
  }

  for (const promo of availablePromosForOrder({
    promos: input.promos,
    serviceKind: input.serviceKind,
    now: input.now,
    timezone: input.timezone,
  })) {
    options.push({
      id: editPromoOptionId(promo),
      label: formatEditOrderPromoLabel({
        promoName: promo.name,
        discountType: promo.discountType,
        discountValue: promo.discountValue,
      }),
      source: 'active',
    });
  }

  return options;
}

export function resolveEditOrderPromoChoice(input: {
  order: EditOrderSourceOrder;
  promoId: string;
  promos: Promo[];
  serviceKind?: ServiceKind;
  now: Date;
  timezone?: string;
}): {
  valid: boolean;
  error?: string;
  selection: EditOrderPromoSelection;
} {
  const promoId = input.promoId.trim();
  const serviceKind = normalizeServiceKind(input.serviceKind);

  if (!promoId) {
    return { valid: true, selection: { source: 'none' } };
  }

  if (serviceKind === 'package') {
    return {
      valid: false,
      error: 'Promo tidak dapat dipakai untuk Layanan Paket.',
      selection: { source: 'none' },
    };
  }

  if (promoId === SNAPSHOT_PROMO_ID) {
    const snapshot = orderPromoSnapshotFromOrder(input.order);

    if (!snapshot) {
      return {
        valid: false,
        error: 'Order tidak memiliki snapshot Promo untuk dipertahankan.',
        selection: { source: 'none' },
      };
    }

    const validation = validateOrderPromoSnapshot({
      snapshot,
      serviceKind,
    });

    if (!validation.valid) {
      return {
        valid: false,
        error: validation.error ?? 'Snapshot Promo tidak valid.',
        selection: { source: 'none' },
      };
    }

    return {
      valid: true,
      selection: { source: 'snapshot', snapshot },
    };
  }

  const promo =
    availablePromosForOrder({
      promos: input.promos,
      serviceKind,
      now: input.now,
      timezone: input.timezone,
    }).find((item) => editPromoOptionId(item) === promoId) ?? null;

  if (!promo) {
    return {
      valid: false,
      error: 'Promo yang dipilih tidak aktif atau tidak berlaku hari ini.',
      selection: { source: 'none' },
    };
  }

  return {
    valid: true,
    selection: { source: 'active', promo },
  };
}

export function buildEditOrderPriceSnapshot(input: {
  service: EditOrderServiceSelection;
  promo: EditOrderPromoSelection;
  now: Date;
  timezone?: string;
}): OrderPriceSnapshotResult {
  if (input.promo.source === 'none') {
    return buildOrderPriceSnapshot({
      servicePrice: input.service.price,
      serviceKind: input.service.kind,
      promo: null,
      now: input.now,
      timezone: input.timezone,
    });
  }

  if (input.promo.source === 'snapshot') {
    return buildOrderPriceSnapshotFromPromoSnapshot({
      servicePrice: input.service.price,
      serviceKind: input.service.kind,
      snapshot: input.promo.snapshot,
    });
  }

  return buildOrderPriceSnapshot({
    servicePrice: input.service.price,
    serviceKind: input.service.kind,
    promo: input.promo.promo,
    now: input.now,
    timezone: input.timezone,
  });
}

export function normalizeEditPickupDraft(
  pickup: PickupGroupDraft,
): PickupGroupDraft {
  const customerId = pickup.customerId.trim();

  if (!isAntarJemputMode(pickup.pickupMode)) {
    return {
      customerId,
      pickupMode: pickup.pickupMode,
      address: '',
      latitude: null,
      longitude: null,
      pickupDate: '',
      pickupTime: null,
      radiusOverride: false,
      overrideNote: '',
    };
  }

  const pickupTime = pickup.pickupTime?.trim();

  return {
    customerId,
    pickupMode: pickup.pickupMode,
    address: pickup.address.trim(),
    latitude: pickup.latitude,
    longitude: pickup.longitude,
    pickupDate: pickup.pickupDate,
    pickupTime: pickupTime ? pickupTime : null,
    radiusOverride: pickup.radiusOverride,
    overrideNote: pickup.radiusOverride ? pickup.overrideNote.trim() : '',
  };
}

export function calculateEditPickupPricing(
  input: EditPickupPricingInput,
): EditPickupPricing {
  const pickup = normalizeEditPickupDraft(input.pickup);

  if (!isAntarJemputMode(pickup.pickupMode)) {
    return {
      status: 'tanpa_antar_jemput',
      distanceKm: 0,
      rawDistanceKm: 0,
      ongkir: 0,
      normalOngkir: 0,
      freeShipping: false,
      outOfRadius: false,
      useOverride: false,
      overrideNote: '',
    };
  }

  if (!input.origin) {
    return {
      status: 'missing_origin',
      distanceKm: 0,
      rawDistanceKm: 0,
      ongkir: 0,
      normalOngkir: 0,
      freeShipping: false,
      outOfRadius: false,
      useOverride: false,
      overrideNote: '',
    };
  }

  if (!isValidCoordinate(pickup.latitude, pickup.longitude)) {
    return {
      status: 'missing_location',
      distanceKm: 0,
      rawDistanceKm: 0,
      ongkir: 0,
      normalOngkir: 0,
      freeShipping: false,
      outOfRadius: false,
      useOverride: false,
      overrideNote: '',
    };
  }

  const destination: GeoPoint = {
    latitude: pickup.latitude as number,
    longitude: pickup.longitude as number,
  };
  const rawDistanceKm = haversineDistanceKm(input.origin, destination);
  const roundedKm = roundUpKm(rawDistanceKm);
  const outOfRadius = roundedKm > input.rules.courierRadiusKm;
  const useOverride = pickup.radiusOverride && outOfRadius;

  if (outOfRadius && !useOverride) {
    return {
      status: 'out_of_radius',
      distanceKm: roundedKm,
      rawDistanceKm,
      ongkir: 0,
      normalOngkir: 0,
      freeShipping: false,
      outOfRadius: true,
      useOverride: false,
      overrideNote: '',
    };
  }

  const normal = calculateOngkir({
    origin: input.origin,
    destination,
    rules: input.rules,
    totalServicePrice: 0,
    override: useOverride,
  });
  const actual = calculateOngkir({
    origin: input.origin,
    destination,
    rules: input.rules,
    totalServicePrice: Math.max(0, Number(input.totalServicePrice ?? 0)),
    override: useOverride,
  });

  return {
    status: 'ok',
    distanceKm: roundedKm,
    rawDistanceKm,
    ongkir: actual.status === 'ok' ? actual.ongkir : 0,
    normalOngkir: normal.status === 'ok' ? normal.ongkir : 0,
    freeShipping: actual.status === 'ok' ? actual.freeShipping : false,
    outOfRadius,
    useOverride,
    overrideNote: useOverride ? pickup.overrideNote : '',
  };
}

export function recalculateEditedOrderGroupBilling(
  input: EditedOrderGroupBillingInput,
): GroupBilling {
  const finalPrices = input.orders
    .filter(isBillableOrder)
    .map((order) =>
      order.id === input.editedOrderId
        ? input.editedFinalPrice
        : order.finalPrice,
    );
  const normalOngkir = isAntarJemputMode(input.pickupMode)
    ? input.normalOngkir
    : 0;

  return calculateGroupBilling({
    finalPrices,
    normalOngkir,
    freeShippingMin: input.freeShippingMin,
  });
}

export function pickupGroupSharedFieldsChanged(
  previous: PickupGroupDraft,
  next: PickupGroupDraft,
): boolean {
  if (previous.customerId.trim() !== next.customerId.trim()) {
    return true;
  }

  const before = normalizeEditPickupDraft(previous);
  const after = normalizeEditPickupDraft(next);

  return (
    before.pickupMode !== after.pickupMode ||
    before.address !== after.address ||
    before.latitude !== after.latitude ||
    before.longitude !== after.longitude ||
    before.pickupDate !== after.pickupDate ||
    before.pickupTime !== after.pickupTime
  );
}

export function shouldWarnMultiOrderGroupEdit(input: {
  orderCount: number;
  previous: PickupGroupDraft;
  next: PickupGroupDraft;
}): boolean {
  return (
    input.orderCount > 1 &&
    pickupGroupSharedFieldsChanged(input.previous, input.next)
  );
}

export function multiOrderGroupWarningMessage(orderCount: number): string {
  return `Grup pickup ini berisi ${orderCount} Order. Perubahan Pelanggan, mode antar jemput, alamat, atau jadwal jemput berlaku untuk seluruh Order di grup.`;
}

export function validateEditOrder(
  input: EditOrderValidationInput,
): EditOrderValidation {
  const customerId = input.customerId.trim();
  const customerErrors: EditOrderValidation['customerErrors'] = customerId
    ? {}
    : { customerId: 'Pelanggan wajib dipilih.' };

  const pickupValidation = validatePickupGroup(
    normalizeEditPickupDraft({
      ...input.pickup,
      customerId: customerId || 'pending-customer',
    }),
  );
  const intake = normalizeOrderIntakeDraft({
    ...input.intake,
    serviceId: input.serviceId.trim(),
  });
  const orderValidation = validateOrderIntake(intake, input.orderRules);
  const orderErrors: EditOrderValidation['orderErrors'] = {
    ...orderValidation.errors,
  };
  const serviceResolution = resolveEditOrderService({
    order: input.order,
    serviceId: input.serviceId,
    services: input.services,
  });

  if (!serviceResolution.valid && serviceResolution.error) {
    orderErrors.serviceId = serviceResolution.error;
  }

  const serviceKind =
    serviceResolution.service?.kind ?? normalizeServiceKind(input.order.serviceKind);
  const promoResolution = resolveEditOrderPromoChoice({
    order: input.order,
    promoId: input.promoId,
    promos: input.promos,
    serviceKind,
    now: input.now,
    timezone: input.timezone,
  });

  const result: EditOrderValidation = {
    valid:
      Object.keys(customerErrors).length === 0 &&
      pickupValidation.valid &&
      Object.keys(orderErrors).length === 0 &&
      promoResolution.valid,
    customerErrors,
    pickupErrors: pickupValidation.errors,
    orderErrors,
  };

  if (!promoResolution.valid && promoResolution.error) {
    result.promoError = promoResolution.error;
  }

  return result;
}

export function buildEditOrderPayload(
  input: EditOrderPayloadInput,
): EditOrderPayloads {
  const now = input.now ?? new Date();
  const timezone = input.timezone?.trim() || DEFAULT_TIMEZONE;
  const serviceResolution = resolveEditOrderService({
    order: input.order,
    serviceId: input.serviceId,
    services: input.services,
  });

  if (!serviceResolution.valid || !serviceResolution.service) {
    throw new Error(serviceResolution.error ?? 'Layanan yang dipilih tidak ditemukan.');
  }

  const service = serviceResolution.service;
  const promoResolution = resolveEditOrderPromoChoice({
    order: input.order,
    promoId: input.promoId,
    promos: input.promos,
    serviceKind: service.kind,
    now,
    timezone,
  });

  if (!promoResolution.valid) {
    throw new Error(promoResolution.error ?? 'Promo tidak valid.');
  }

  const pricing = buildEditOrderPriceSnapshot({
    service,
    promo: promoResolution.selection,
    now,
    timezone,
  });

  if (!pricing.valid) {
    throw new Error(pricing.error ?? 'Promo tidak valid.');
  }

  const intake = normalizeOrderIntakeDraft({
    ...input.intake,
    serviceId: input.serviceId.trim(),
  });
  const pickup = normalizeEditPickupDraft({
    ...input.pickup,
    customerId: input.customerId,
  });
  const antarJemput = isAntarJemputMode(pickup.pickupMode);
  const preservedGroup =
    input.pickupUnchanged === true && input.existingGroup
      ? input.existingGroup
      : null;
  let pickupPricingBase: EditPickupPricing;

  if (preservedGroup) {
    pickupPricingBase = {
      status: antarJemput ? 'ok' : 'tanpa_antar_jemput',
      distanceKm: preservedGroup.distanceKm,
      rawDistanceKm: preservedGroup.distanceKm,
      ongkir: 0,
      normalOngkir: preservedGroup.normalOngkir,
      freeShipping: false,
      outOfRadius: preservedGroup.radiusOverride,
      useOverride: preservedGroup.radiusOverride,
      overrideNote: preservedGroup.radiusOverride
        ? preservedGroup.overrideNote
        : '',
    };
  } else {
    pickupPricingBase = calculateEditPickupPricing({
      pickup,
      origin: input.origin,
      rules: input.rules,
      totalServicePrice: 0,
    });

    if (antarJemput) {
      if (pickupPricingBase.status === 'missing_origin') {
        throw new Error(
          'Titik asal Brand belum diatur. Lengkapi di halaman Pengaturan.',
        );
      }

      if (pickupPricingBase.status === 'missing_location') {
        throw new Error(
          'Pilih alamat di peta untuk menghitung jarak dan Ongkir.',
        );
      }

      if (pickupPricingBase.status === 'out_of_radius') {
        throw new Error(
          'Alamat berada di luar radius Brand. Centang override manual dan isi catatan untuk melanjutkan.',
        );
      }

      if (pickupPricingBase.status !== 'ok') {
        throw new Error('Jarak dan Ongkir gagal dihitung. Coba lagi.');
      }
    }
  }

  const normalOngkir = preservedGroup
    ? preservedGroup.normalOngkir
    : antarJemput
      ? pickupPricingBase.normalOngkir
      : 0;
  const billing = recalculateEditedOrderGroupBilling({
    orders: input.groupOrders,
    editedOrderId: input.editedOrderId,
    editedFinalPrice: pricing.snapshot.finalPrice,
    pickupMode: preservedGroup
      ? preservedGroup.pickupMode
      : pickup.pickupMode,
    normalOngkir,
    freeShippingMin: input.freeShippingMin,
  });
  const useOverride = preservedGroup
    ? preservedGroup.radiusOverride
    : antarJemput
      ? pickupPricingBase.useOverride
      : false;
  const group: PickupGroup = preservedGroup
    ? {
        customerId: pickup.customerId,
        pickupMode: preservedGroup.pickupMode,
        address: preservedGroup.address,
        latitude: preservedGroup.latitude,
        longitude: preservedGroup.longitude,
        distanceKm: preservedGroup.distanceKm,
        ongkir: antarJemput ? billing.ongkir : 0,
        normalOngkir: preservedGroup.normalOngkir,
        pickupDate: preservedGroup.pickupDate,
        pickupTime: preservedGroup.pickupTime,
        radiusOverride: preservedGroup.radiusOverride,
        overrideNote: preservedGroup.overrideNote,
      }
    : {
        customerId: pickup.customerId,
        pickupMode: pickup.pickupMode,
        address: antarJemput ? pickup.address : '',
        latitude: antarJemput ? pickup.latitude : null,
        longitude: antarJemput ? pickup.longitude : null,
        distanceKm: antarJemput ? pickupPricingBase.distanceKm : 0,
        ongkir: antarJemput ? billing.ongkir : 0,
        normalOngkir: antarJemput ? normalOngkir : 0,
        pickupDate: antarJemput ? pickup.pickupDate : '',
        pickupTime: antarJemput ? pickup.pickupTime : null,
        radiusOverride: useOverride,
        overrideNote: useOverride ? pickup.overrideNote : '',
      };
  const order: EditOrderOrderPayload = {
    serviceName: service.name.trim(),
    servicePrice: service.price,
    serviceKind: service.kind,
    promoName: pricing.snapshot.promoName,
    discountType: pricing.snapshot.discountType,
    discountValue: pricing.snapshot.discountValue,
    discountAmount: pricing.snapshot.discountAmount,
    finalPrice: pricing.snapshot.finalPrice,
    material: intake.material,
    brandModel: intake.brandModel,
    looseSole: intake.looseSole,
    initialCondition: intake.initialCondition,
    riskApproved: intake.riskApproved,
    notes: intake.notes,
    estimatedCompletionDate: intake.estimatedCompletionDate,
  };

  return {
    group,
    order,
    pricing: pricing.snapshot,
    pickupPricing: {
      ...pickupPricingBase,
      ongkir: antarJemput ? billing.ongkir : 0,
      freeShipping: antarJemput ? billing.freeShipping : false,
    },
    billing,
  };
}
