import { validateCustomer, type Customer, type CustomerField } from './customer';
import {
  localDateInTimeZone,
  validateOrderIntake,
  type OrderField,
  type OrderIntakeDraft,
  type OrderIntakeRules,
} from './order';
import {
  validatePickupGroup,
  type PickupGroup,
  type PickupGroupDraft,
  type PickupGroupField,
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
  address: string;
  latitude: number;
  longitude: number;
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
  service: { name: string; price: number };
  intake: OrderIntakeDraft;
}

export interface NewOrderPayloads {
  group: PickupGroup;
  order: {
    serviceName: string;
    servicePrice: number;
    material: string;
    brandModel: string;
    looseSole: boolean;
    initialCondition: string;
    shoeValue: number;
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
  const pickupTime = input.pickup.pickupTime?.trim();

  return {
    group: {
      customerId: input.customerId.trim(),
      address: input.pickup.address.trim(),
      latitude: input.pickup.latitude,
      longitude: input.pickup.longitude,
      distanceKm: input.pickup.distanceKm,
      ongkir: input.pickup.ongkir,
      normalOngkir: input.pickup.normalOngkir,
      pickupDate: input.pickup.pickupDate,
      pickupTime: pickupTime ? pickupTime : null,
      radiusOverride: input.pickup.radiusOverride,
      overrideNote: input.pickup.radiusOverride
        ? input.pickup.overrideNote.trim()
        : '',
    },
    order: {
      serviceName: input.service.name.trim(),
      servicePrice: input.service.price,
      material: intake.material,
      brandModel: intake.brandModel,
      looseSole: intake.looseSole,
      initialCondition: intake.initialCondition,
      shoeValue: intake.shoeValue,
      riskApproved: intake.riskApproved,
      notes: intake.notes,
      estimatedCompletionDate: intake.estimatedCompletionDate,
    },
  };
}
