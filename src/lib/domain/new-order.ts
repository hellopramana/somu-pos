import { validateCustomer, type Customer, type CustomerField } from './customer';
import {
  normalizeServiceKind,
  type ServiceKind,
} from './service';
import {
  buildOrderPriceSnapshot,
  type OrderPromo,
} from './order-pricing';
import type { DiscountType } from './promo';
import {
  localDateInTimeZone,
  validateOrderIntake,
  type OrderField,
  type OrderIntakeDraft,
  type OrderIntakeRules,
} from './order';
import {
  DEFAULT_PICKUP_MODE,
  isAntarJemputMode,
  validatePickupGroup,
  type PickupGroup,
  type PickupGroupDraft,
  type PickupGroupField,
  type PickupMode,
} from './pickup';

export type CustomerMode = 'existing' | 'new';

export interface NewOrderCustomerSelection {
  mode: CustomerMode;
  customerId: string;
  newCustomer: Customer;
}

export interface NewOrderValidationInput {
  customer: NewOrderCustomerSelection;
  pickup: PickupGroupDraft;
  intake: OrderIntakeDraft;
  orderRules: OrderIntakeRules;
}

export interface NewOrderValidation {
  valid: boolean;
  customerErrors: Partial<Record<CustomerField | 'customerId', string>>;
  pickupErrors: Partial<Record<PickupGroupField, string>>;
  orderErrors: Partial<Record<OrderField, string>>;
}

export interface PickupAddressFields {
  address: string;
  latitude: number | null;
  longitude: number | null;
}

export interface NewOrderPickupDetails {
  pickupMode: PickupMode;
  address: string;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number;
  ongkir: number;
  normalOngkir: number;
  pickupDate: string;
  pickupTime: string | null;
  radiusOverride: boolean;
  overrideNote: string;
}

export interface NewOrderPayloadInput {
  customerId: string;
  pickup: NewOrderPickupDetails;
  service: { name: string; price: number; kind?: ServiceKind };
  intake: OrderIntakeDraft;
  promo?: OrderPromo | null;
  now?: Date;
  timezone?: string;
}

export interface NewOrderPayloads {
  group: PickupGroup;
  order: {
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
  };
}

export function defaultAddressForCustomer(
  customer: Pick<Customer, 'defaultAddress'> | null | undefined,
): string {
  return (customer?.defaultAddress ?? '').trim();
}

export function fillPickupAddressWithDefault(
  current: PickupAddressFields,
  defaultAddress: string | null | undefined,
  options: { overwrite: boolean },
): PickupAddressFields {
  const nextAddress = (defaultAddress ?? '').trim();

  if (!nextAddress) {
    return current;
  }

  if (!options.overwrite && current.address.trim()) {
    return current;
  }

  if (current.address.trim() === nextAddress) {
    return current;
  }

  return {
    address: nextAddress,
    latitude: null,
    longitude: null,
  };
}

export function defaultPickupDate(now: Date, timezone: string): string {
  return localDateInTimeZone(now, timezone);
}

export function defaultPickupDraft(
  timezone: string,
  now: Date = new Date(),
): PickupGroupDraft {
  return {
    customerId: '',
    pickupMode: DEFAULT_PICKUP_MODE,
    address: '',
    latitude: null,
    longitude: null,
    pickupDate: defaultPickupDate(now, timezone),
    pickupTime: null,
    radiusOverride: false,
    overrideNote: '',
  };
}

export function normalizeNewCustomer(customer: Customer): Customer {
  return {
    ...customer,
    name: customer.name.trim(),
    waNumber: customer.waNumber.trim(),
    defaultAddress: customer.defaultAddress.trim(),
  };
}

export function normalizeOrderIntakeDraft(
  draft: OrderIntakeDraft,
): OrderIntakeDraft {
  return {
    ...draft,
    serviceId: draft.serviceId.trim(),
    material: draft.material.trim(),
    brandModel: draft.brandModel.trim(),
    initialCondition: draft.initialCondition.trim(),
    notes: draft.notes.trim(),
  };
}

export function validateNewOrder(
  input: NewOrderValidationInput,
): NewOrderValidation {
  let customerErrors: NewOrderValidation['customerErrors'] = {};

  if (input.customer.mode === 'existing') {
    if (!input.customer.customerId.trim()) {
      customerErrors = { customerId: 'Pelanggan wajib dipilih.' };
    }
  } else {
    customerErrors = validateCustomer(input.customer.newCustomer).errors;
  }

  const pickupValidation = validatePickupGroup({
    ...input.pickup,
    customerId:
      input.customer.mode === 'existing'
        ? input.customer.customerId.trim() || 'pending-customer'
        : 'new-customer',
  });

  const orderValidation = validateOrderIntake(input.intake, input.orderRules);

  const valid =
    Object.keys(customerErrors).length === 0 &&
    pickupValidation.valid &&
    orderValidation.valid;

  return {
    valid,
    customerErrors,
    pickupErrors: pickupValidation.errors,
    orderErrors: orderValidation.errors,
  };
}

export function buildNewOrderPayload(
  input: NewOrderPayloadInput,
): NewOrderPayloads {
  const intake = normalizeOrderIntakeDraft(input.intake);
  const pickup = input.pickup;
  const antarJemput = isAntarJemputMode(pickup.pickupMode);
  const pickupTime = pickup.pickupTime?.trim();
  const serviceKind = normalizeServiceKind(input.service.kind);
  const pricing = buildOrderPriceSnapshot({
    servicePrice: input.service.price,
    serviceKind,
    promo: input.promo ?? null,
    now: input.now ?? new Date(),
    timezone: input.timezone,
  });

  if (!pricing.valid) {
    throw new Error(pricing.error ?? 'Promo tidak valid.');
  }

  return {
    group: {
      customerId: input.customerId.trim(),
      pickupMode: pickup.pickupMode,
      address: antarJemput ? pickup.address.trim() : '',
      latitude: antarJemput ? pickup.latitude : null,
      longitude: antarJemput ? pickup.longitude : null,
      distanceKm: antarJemput ? pickup.distanceKm : 0,
      ongkir: antarJemput ? pickup.ongkir : 0,
      normalOngkir: antarJemput ? pickup.normalOngkir : 0,
      pickupDate: antarJemput ? pickup.pickupDate : '',
      pickupTime: antarJemput && pickupTime ? pickupTime : null,
      radiusOverride: antarJemput ? pickup.radiusOverride : false,
      overrideNote:
        antarJemput && pickup.radiusOverride
          ? pickup.overrideNote.trim()
          : '',
    },
    order: {
      serviceName: input.service.name.trim(),
      servicePrice: input.service.price,
      serviceKind,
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
    },
  };
}
