import type { StaffRecord } from './staff';

export const DEFAULT_ACCENT_COLOR = '#1f4fd8';
export const DEFAULT_TIMEZONE = 'Asia/Makassar';

export interface BrandIdentity {
  brandName: string;
  logoUrl: string | null;
  accentColor: string;
}

export interface BrandSettings {
  brandName: string;
  logoUrl: string | null;
  accentColor: string;
  orderPrefix: string;
  timezone: string;
  openingTime: string | null;
  closingTime: string | null;
  courierRadiusKm: number;
  courierBaseKm: number;
  courierBaseFee: number;
  courierPerKmFee: number;
  freeShippingMin: number;
  originAddress: string;
  originLatitude: number | null;
  originLongitude: number | null;
  rainSeasonEnabled: boolean;
  rejectedMaterials: string[];
  noLooseSole: boolean;
  maxShoeValue: number;
}

export type BrandField = keyof BrandSettings;

export interface BrandSettingsValidation {
  valid: boolean;
  errors: Partial<Record<BrandField, string>>;
}

export interface AccentPalette {
  primary: string;
  hover: string;
  soft: string;
  focusRing: string;
}

export const DEFAULT_BRAND_SETTINGS: BrandSettings = {
  brandName: '',
  logoUrl: null,
  accentColor: DEFAULT_ACCENT_COLOR,
  orderPrefix: '',
  timezone: DEFAULT_TIMEZONE,
  openingTime: null,
  closingTime: null,
  courierRadiusKm: 0,
  courierBaseKm: 0,
  courierBaseFee: 0,
  courierPerKmFee: 0,
  freeShippingMin: 0,
  originAddress: '',
  originLatitude: null,
  originLongitude: null,
  rainSeasonEnabled: false,
  rejectedMaterials: [],
  noLooseSole: false,
  maxShoeValue: 0,
};

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const ORDER_PREFIX_PATTERN = /^[A-Za-z0-9]+$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function normalizeAccentColor(input: string | null | undefined): string | null {
  const trimmed = (input ?? '').trim();
  return HEX_COLOR_PATTERN.test(trimmed) ? trimmed.toLowerCase() : null;
}

export function isValidTimeZone(timezone: string): boolean {
  const trimmed = timezone.trim();

  if (!trimmed) {
    return false;
  }

  try {
    new Intl.DateTimeFormat('id-ID', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidTime(value: string | null | undefined): value is string {
  return typeof value === 'string' && TIME_PATTERN.test(value);
}

function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function validateNonNegative(
  errors: Partial<Record<BrandField, string>>,
  field: BrandField,
  value: unknown,
  label: string,
) {
  if (!isFiniteNumber(value) || value < 0) {
    errors[field] = `${label} harus berupa angka 0 atau lebih.`;
  }
}

export function validateBrandSettings(
  input: BrandSettings,
): BrandSettingsValidation {
  const errors: Partial<Record<BrandField, string>> = {};

  if (!input.brandName.trim()) {
    errors.brandName = 'Nama Brand wajib diisi.';
  }

  if (!normalizeAccentColor(input.accentColor)) {
    errors.accentColor = 'Warna aksen harus berformat hex, misalnya #1f4fd8.';
  }

  if (!ORDER_PREFIX_PATTERN.test(input.orderPrefix.trim())) {
    errors.orderPrefix =
      'Prefix ID Order wajib diisi dan hanya boleh berisi huruf atau angka.';
  }

  if (!isValidTimeZone(input.timezone)) {
    errors.timezone = 'Zona waktu tidak valid. Contoh: Asia/Makassar.';
  }

  const hasOpening = input.openingTime !== null && input.openingTime !== '';
  const hasClosing = input.closingTime !== null && input.closingTime !== '';

  if (hasOpening || hasClosing) {
    if (!isValidTime(input.openingTime)) {
      errors.openingTime = 'Jam buka harus berformat HH:MM.';
    }

    if (!isValidTime(input.closingTime)) {
      errors.closingTime = 'Jam tutup harus berformat HH:MM.';
    }

    if (
      isValidTime(input.openingTime) &&
      isValidTime(input.closingTime) &&
      timeToMinutes(input.closingTime) <= timeToMinutes(input.openingTime)
    ) {
      errors.closingTime = 'Jam tutup harus lebih lambat dari jam buka.';
    }
  }

  validateNonNegative(
    errors,
    'courierRadiusKm',
    input.courierRadiusKm,
    'Radius Ongkir',
  );
  validateNonNegative(
    errors,
    'courierBaseKm',
    input.courierBaseKm,
    'Base km',
  );
  validateNonNegative(
    errors,
    'courierBaseFee',
    input.courierBaseFee,
    'Tarif km pertama',
  );
  validateNonNegative(
    errors,
    'courierPerKmFee',
    input.courierPerKmFee,
    'Tarif per km berikutnya',
  );
  validateNonNegative(
    errors,
    'freeShippingMin',
    input.freeShippingMin,
    'Batas gratis ongkir',
  );

  if (
    isFiniteNumber(input.courierRadiusKm) &&
    isFiniteNumber(input.courierBaseKm) &&
    input.courierBaseKm > input.courierRadiusKm
  ) {
    errors.courierBaseKm = 'Base km tidak boleh lebih besar dari radius.';
  }

  if (!input.originAddress.trim()) {
    errors.originAddress = 'Alamat Titik asal wajib diisi.';
  }

  if (
    !isFiniteNumber(input.originLatitude) ||
    input.originLatitude < -90 ||
    input.originLatitude > 90
  ) {
    errors.originLatitude = 'Latitude harus berada di antara -90 dan 90.';
  }

  if (
    !isFiniteNumber(input.originLongitude) ||
    input.originLongitude < -180 ||
    input.originLongitude > 180
  ) {
    errors.originLongitude = 'Longitude harus berada di antara -180 dan 180.';
  }

  validateNonNegative(
    errors,
    'maxShoeValue',
    input.maxShoeValue,
    'Batas nilai sepatu',
  );

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function identityFromSettings(settings: BrandSettings): BrandIdentity {
  return {
    brandName: settings.brandName,
    logoUrl: settings.logoUrl,
    accentColor: settings.accentColor,
  };
}

export function normalizeIdentity(
  identity: Partial<BrandIdentity> | null | undefined,
): BrandIdentity | null {
  if (!identity || !identity.brandName) {
    return null;
  }

  return {
    brandName: identity.brandName,
    logoUrl: identity.logoUrl ?? null,
    accentColor:
      normalizeAccentColor(identity.accentColor) ?? DEFAULT_ACCENT_COLOR,
  };
}

export function brandInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) {
    return 'POS';
  }

  const initials = words
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');

  return initials || 'POS';
}

function hexToRgb(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value)))
      .toString(16)
      .padStart(2, '0');

  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

export function deriveAccentPalette(accentColor: string): AccentPalette {
  const primary = normalizeAccentColor(accentColor) ?? DEFAULT_ACCENT_COLOR;
  const [r, g, b] = hexToRgb(primary);

  return {
    primary,
    hover: rgbToHex([r * 0.82, g * 0.82, b * 0.82]),
    soft: `rgba(${r}, ${g}, ${b}, 0.12)`,
    focusRing: `rgba(${r}, ${g}, ${b}, 0.28)`,
  };
}

export type BrandGate =
  | { state: 'ready'; settings: BrandSettings }
  | { state: 'setup' }
  | { state: 'waiting_owner' };

export function evaluateBrandGate(
  settings: BrandSettings | null | undefined,
  staff: StaffRecord,
): BrandGate {
  if (settings) {
    return { state: 'ready', settings };
  }

  return staff.role === 'owner' ? { state: 'setup' } : { state: 'waiting_owner' };
}
