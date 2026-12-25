import { DEFAULT_TIMEZONE } from './brand';
import {
  discountTypeLabel,
  formatPromoDiscount,
  isDiscountType,
  isPromoActiveToday,
  type DiscountType,
  type Promo,
} from './promo';
import {
  normalizeServiceKind,
  type ServiceKind,
} from './service';

export type OrderPromo = Pick<
  Promo,
  'name' | 'discountType' | 'discountValue' | 'validFrom' | 'validTo' | 'active'
>;

export interface OrderPriceSnapshot {
  promoName: string | null;
  discountType: DiscountType | null;
  discountValue: number | null;
  discountAmount: number;
  finalPrice: number;
}

export interface OrderPromoValidation {
  valid: boolean;
  error?: string;
}

export interface OrderPriceSnapshotResult extends OrderPromoValidation {
  snapshot: OrderPriceSnapshot;
}

export interface BuildOrderPriceSnapshotInput {
  servicePrice: number;
  serviceKind?: ServiceKind;
  promo?: OrderPromo | null;
  now: Date;
  timezone?: string;
}

function sanitizeServicePrice(servicePrice: number): number {
  if (!Number.isFinite(servicePrice) || servicePrice <= 0) {
    return 0;
  }

  return Math.round(servicePrice);
}

function noPromoSnapshot(servicePrice: number): OrderPriceSnapshot {
  const price = sanitizeServicePrice(servicePrice);

  return {
    promoName: null,
    discountType: null,
    discountValue: null,
    discountAmount: 0,
    finalPrice: price,
  };
}

export function isValidPromoDiscount(
  discountType: unknown,
  discountValue: unknown,
): boolean {
  if (!isDiscountType(discountType) || typeof discountValue !== 'number') {
    return false;
  }

  if (!Number.isFinite(discountValue) || !Number.isInteger(discountValue)) {
    return false;
  }

  if (discountType === 'percent') {
    return discountValue >= 1 && discountValue <= 100;
  }

  return discountValue > 0;
}

export function validateOrderPromo(input: {
  promo?: OrderPromo | null;
  serviceKind?: ServiceKind;
  now: Date;
  timezone?: string;
}): OrderPromoValidation {
  if (!input.promo) {
    return { valid: true };
  }

  if (normalizeServiceKind(input.serviceKind) === 'package') {
    return {
      valid: false,
      error: 'Promo tidak dapat dipakai untuk Layanan Paket.',
    };
  }

  if (
    typeof input.promo.name !== 'string' ||
    !input.promo.name.trim()
  ) {
    return { valid: false, error: 'Nama Promo wajib diisi.' };
  }

  if (
    !isValidPromoDiscount(
      input.promo.discountType,
      input.promo.discountValue,
    )
  ) {
    return { valid: false, error: 'Tipe atau nilai diskon Promo tidak valid.' };
  }

  if (!input.promo.active) {
    return { valid: false, error: 'Promo tidak aktif.' };
  }

  const timezone = input.timezone?.trim() || DEFAULT_TIMEZONE;
  if (!isPromoActiveToday(input.promo, input.now, timezone)) {
    return { valid: false, error: 'Promo tidak berlaku hari ini.' };
  }

  return { valid: true };
}

export function calculateDiscountAmount(input: {
  servicePrice: number;
  discountType: DiscountType;
  discountValue: number;
}): number {
  const price = sanitizeServicePrice(input.servicePrice);

  if (!Number.isFinite(input.discountValue)) {
    return 0;
  }

  const raw =
    input.discountType === 'percent'
      ? Math.round((price * input.discountValue) / 100)
      : Math.round(input.discountValue);

  return Math.min(price, Math.max(0, raw));
}

export function calculateFinalPrice(
  servicePrice: number,
  discountAmount: number,
): number {
  const price = sanitizeServicePrice(servicePrice);
  const discount =
    Number.isFinite(discountAmount) && discountAmount > 0
      ? Math.round(discountAmount)
      : 0;

  return Math.max(0, price - discount);
}

export interface OrderPromoSnapshotInfo {
  promoName: string;
  discountType: DiscountType;
  discountValue: number;
}

export interface BuildOrderPriceSnapshotFromSnapshotInput {
  servicePrice: number;
  serviceKind?: ServiceKind;
  snapshot: OrderPromoSnapshotInfo | null;
}

export function validateOrderPromoSnapshot(input: {
  snapshot: OrderPromoSnapshotInfo | null;
  serviceKind?: ServiceKind;
}): OrderPromoValidation {
  if (!input.snapshot) {
    return { valid: true };
  }

  if (normalizeServiceKind(input.serviceKind) === 'package') {
    return {
      valid: false,
      error: 'Promo tidak dapat dipakai untuk Layanan Paket.',
    };
  }

  if (
    typeof input.snapshot.promoName !== 'string' ||
    !input.snapshot.promoName.trim()
  ) {
    return { valid: false, error: 'Nama Promo wajib diisi.' };
  }

  if (
    !isValidPromoDiscount(
      input.snapshot.discountType,
      input.snapshot.discountValue,
    )
  ) {
    return { valid: false, error: 'Tipe atau nilai diskon Promo tidak valid.' };
  }

  return { valid: true };
}

export function buildOrderPriceSnapshotFromPromoSnapshot(
  input: BuildOrderPriceSnapshotFromSnapshotInput,
): OrderPriceSnapshotResult {
  const validation = validateOrderPromoSnapshot({
    snapshot: input.snapshot,
    serviceKind: input.serviceKind,
  });

  if (!validation.valid || !input.snapshot) {
    return {
      valid: validation.valid,
      error: validation.error,
      snapshot: noPromoSnapshot(input.servicePrice),
    };
  }

  const discountAmount = calculateDiscountAmount({
    servicePrice: input.servicePrice,
    discountType: input.snapshot.discountType,
    discountValue: input.snapshot.discountValue,
  });

  return {
    valid: true,
    snapshot: {
      promoName: input.snapshot.promoName.trim(),
      discountType: input.snapshot.discountType,
      discountValue: input.snapshot.discountValue,
      discountAmount,
      finalPrice: calculateFinalPrice(input.servicePrice, discountAmount),
    },
  };
}

export function buildOrderPriceSnapshot(
  input: BuildOrderPriceSnapshotInput,
): OrderPriceSnapshotResult {
  const serviceKind = normalizeServiceKind(input.serviceKind);
  const validation = validateOrderPromo({
    promo: input.promo,
    serviceKind,
    now: input.now,
    timezone: input.timezone,
  });

  if (!validation.valid || !input.promo) {
    return {
      valid: validation.valid,
      error: validation.error,
      snapshot: noPromoSnapshot(input.servicePrice),
    };
  }

  const discountAmount = calculateDiscountAmount({
    servicePrice: input.servicePrice,
    discountType: input.promo.discountType,
    discountValue: input.promo.discountValue,
  });

  return {
    valid: true,
    snapshot: {
      promoName: input.promo.name.trim(),
      discountType: input.promo.discountType,
      discountValue: input.promo.discountValue,
      discountAmount,
      finalPrice: calculateFinalPrice(input.servicePrice, discountAmount),
    },
  };
}

export function availablePromosForOrder(input: {
  promos: Promo[];
  serviceKind?: ServiceKind;
  now: Date;
  timezone?: string;
}): Promo[] {
  if (normalizeServiceKind(input.serviceKind) === 'package') {
    return [];
  }

  const timezone = input.timezone?.trim() || DEFAULT_TIMEZONE;

  return input.promos.filter((promo) =>
    isPromoActiveToday(promo, input.now, timezone),
  );
}

export function formatOrderPromoSnapshot(input: {
  promoName: string | null;
  discountType: DiscountType | null;
  discountValue: number | null;
}): string | null {
  if (
    !input.promoName ||
    !input.discountType ||
    input.discountValue === null ||
    !Number.isFinite(input.discountValue)
  ) {
    return null;
  }

  return `${input.promoName.trim()} (${discountTypeLabel(input.discountType)} ${formatPromoDiscount({
    discountType: input.discountType,
    discountValue: input.discountValue,
  })})`;
}
