import { DEFAULT_TIMEZONE } from './brand';
import { isValidOrderDate, localDateInTimeZone } from './order';
import { formatRupiah } from './service';

export const DISCOUNT_TYPES = ['percent', 'amount'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export const PERCENT_DISCOUNT_MIN = 1;
export const PERCENT_DISCOUNT_MAX = 100;

export interface Promo {
  id?: string;
  name: string;
  discountType: DiscountType;
  discountValue: number;
  validFrom: string | null;
  validTo: string | null;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type PromoField =
  | 'name'
  | 'discountType'
  | 'discountValue'
  | 'validFrom'
  | 'validTo'
  | 'active';

export interface PromoValidation {
  valid: boolean;
  errors: Partial<Record<PromoField, string>>;
}

export function emptyPromo(): Promo {
  return {
    name: '',
    discountType: 'percent',
    discountValue: Number.NaN,
    validFrom: null,
    validTo: null,
    active: true,
  };
}

export function isDiscountType(value: unknown): value is DiscountType {
  return (
    typeof value === 'string' &&
    (DISCOUNT_TYPES as readonly string[]).includes(value)
  );
}

export function discountTypeLabel(type: DiscountType): string {
  return type === 'percent' ? 'Persen' : 'Nominal';
}

function normalizeOptionalDate(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed : null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validatePromo(input: Promo): PromoValidation {
  const errors: Partial<Record<PromoField, string>> = {};

  if (typeof input.name !== 'string' || !input.name.trim()) {
    errors.name = 'Nama Promo wajib diisi.';
  }

  if (!isDiscountType(input.discountType)) {
    errors.discountType = 'Tipe diskon harus Persen atau Nominal.';
  } else if (input.discountType === 'percent') {
    if (
      !isFiniteNumber(input.discountValue) ||
      !Number.isInteger(input.discountValue) ||
      input.discountValue < PERCENT_DISCOUNT_MIN ||
      input.discountValue > PERCENT_DISCOUNT_MAX
    ) {
      errors.discountValue =
        'Diskon persen harus berupa angka bulat 1 sampai 100.';
    }
  } else if (
    !isFiniteNumber(input.discountValue) ||
    !Number.isInteger(input.discountValue) ||
    input.discountValue <= 0
  ) {
    errors.discountValue =
      'Diskon nominal harus berupa angka bulat lebih dari 0.';
  }

  const validFrom = normalizeOptionalDate(input.validFrom);
  const validTo = normalizeOptionalDate(input.validTo);

  if (validFrom && !isValidOrderDate(validFrom)) {
    errors.validFrom = 'Tanggal mulai harus berupa tanggal yang valid.';
  }

  if (validTo && !isValidOrderDate(validTo)) {
    errors.validTo = 'Tanggal selesai harus berupa tanggal yang valid.';
  }

  if (
    validFrom &&
    validTo &&
    isValidOrderDate(validFrom) &&
    isValidOrderDate(validTo) &&
    validTo < validFrom
  ) {
    errors.validTo =
      'Tanggal selesai harus sama atau setelah tanggal mulai.';
  }

  if (typeof input.active !== 'boolean') {
    errors.active = 'Status aktif Promo tidak valid.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function promoFromDraft(input: Promo): Promo {
  const normalized: Promo = {
    ...input,
    name: input.name.trim(),
    validFrom: normalizeOptionalDate(input.validFrom),
    validTo: normalizeOptionalDate(input.validTo),
  };
  const validation = validatePromo(normalized);

  if (!validation.valid) {
    throw new Error(
      Object.values(validation.errors)[0] ?? 'Promo tidak valid.',
    );
  }

  return normalized;
}

export function isPromoActiveOnDate(
  promo: Pick<Promo, 'active' | 'validFrom' | 'validTo'>,
  date: string,
): boolean {
  if (!promo.active) {
    return false;
  }

  const validFrom = normalizeOptionalDate(promo.validFrom);
  const validTo = normalizeOptionalDate(promo.validTo);

  if (validFrom && date < validFrom) {
    return false;
  }

  if (validTo && date > validTo) {
    return false;
  }

  return true;
}

export function isPromoActiveToday(
  promo: Pick<Promo, 'active' | 'validFrom' | 'validTo'>,
  now: Date,
  timezone: string = DEFAULT_TIMEZONE,
): boolean {
  const zone = timezone.trim() || DEFAULT_TIMEZONE;
  const today = localDateInTimeZone(now, zone);
  return isPromoActiveOnDate(promo, today);
}

export function formatPromoDiscount(
  promo: Pick<Promo, 'discountType' | 'discountValue'>,
): string {
  if (promo.discountType === 'percent') {
    return `${promo.discountValue}%`;
  }

  return formatRupiah(promo.discountValue);
}

export function formatPromoDate(dateString: string): string {
  if (!isValidOrderDate(dateString)) {
    return dateString;
  }

  const [year, month, day] = dateString.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(
    new Date(year, month - 1, day),
  );
}

export function formatPromoPeriod(
  promo: Pick<Promo, 'validFrom' | 'validTo'>,
): string {
  const validFrom = normalizeOptionalDate(promo.validFrom);
  const validTo = normalizeOptionalDate(promo.validTo);

  if (!validFrom && !validTo) {
    return 'Tanpa batas waktu';
  }

  if (validFrom && !validTo) {
    return `Mulai ${formatPromoDate(validFrom)}`;
  }

  if (!validFrom && validTo) {
    return `Sampai ${formatPromoDate(validTo)}`;
  }

  return `${formatPromoDate(validFrom!)} – ${formatPromoDate(validTo!)}`;
}
