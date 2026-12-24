export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface DeliveryRules {
  courierRadiusKm: number;
  courierBaseKm: number;
  courierBaseFee: number;
  courierPerKmFee: number;
  freeShippingMin: number;
}

export const EARTH_RADIUS_KM = 6371.0088;
export const MAX_PICKUP_ADDRESS_LENGTH = 500;
export const MAX_OVERRIDE_NOTE_LENGTH = 500;

export const PICKUP_MODES = ['antar_jemput', 'tanpa_antar_jemput'] as const;

export type PickupMode = (typeof PICKUP_MODES)[number];

export const DEFAULT_PICKUP_MODE: PickupMode = 'tanpa_antar_jemput';
export const ANTAR_JEMPUT_MODE: PickupMode = 'antar_jemput';
export const TANPA_ANTAR_JEMPUT_MODE: PickupMode = 'tanpa_antar_jemput';

export function isAntarJemputMode(mode: PickupMode): boolean {
  return mode === ANTAR_JEMPUT_MODE;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidCoordinate(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function haversineDistanceKm(from: GeoPoint, to: GeoPoint): number {
  if (
    !isValidCoordinate(from.latitude, from.longitude) ||
    !isValidCoordinate(to.latitude, to.longitude)
  ) {
    return Number.NaN;
  }

  const deltaLatitude = toRadians(to.latitude - from.latitude);
  const deltaLongitude = toRadians(to.longitude - from.longitude);
  const latitude1 = toRadians(from.latitude);
  const latitude2 = toRadians(to.latitude);

  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(latitude1) *
      Math.cos(latitude2) *
      Math.sin(deltaLongitude / 2) ** 2;

  return (
    2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)))
  );
}

export function roundUpKm(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return 0;
  }

  const sanitized = Math.round(distanceKm * 1e9) / 1e9;
  return Math.ceil(sanitized);
}

export interface OngkirOk {
  status: 'ok';
  distanceKm: number;
  roundedKm: number;
  ongkir: number;
  freeShipping: boolean;
  outOfRadius: boolean;
  overridden: boolean;
}

export interface OngkirOutOfRadius {
  status: 'out_of_radius';
  distanceKm: number;
  roundedKm: number;
}

export type OngkirResult = OngkirOk | OngkirOutOfRadius;

export interface OngkirInput {
  origin: GeoPoint;
  destination: GeoPoint;
  rules: DeliveryRules;
  totalServicePrice?: number;
  override?: boolean;
}

export function calculateOngkir(input: OngkirInput): OngkirResult {
  const { origin, destination, rules } = input;

  if (
    !isValidCoordinate(origin.latitude, origin.longitude) ||
    !isValidCoordinate(destination.latitude, destination.longitude)
  ) {
    throw new Error('Koordinat tidak valid.');
  }

  const totalServicePrice = Math.max(0, Number(input.totalServicePrice ?? 0));
  const override = input.override ?? false;
  const distanceKm = haversineDistanceKm(origin, destination);
  const roundedKm = roundUpKm(distanceKm);
  const outOfRadius = roundedKm > rules.courierRadiusKm;

  if (outOfRadius && !override) {
    return { status: 'out_of_radius', distanceKm, roundedKm };
  }

  const freeShipping = totalServicePrice >= rules.freeShippingMin;

  let ongkir = 0;

  if (!freeShipping) {
    const baseKm = Math.max(0, rules.courierBaseKm);
    const extraKm = Math.max(0, roundedKm - baseKm);
    const rawFee = rules.courierBaseFee + extraKm * rules.courierPerKmFee;
    ongkir = Math.max(0, Math.round(rawFee));
  }

  return {
    status: 'ok',
    distanceKm,
    roundedKm,
    ongkir,
    freeShipping,
    outOfRadius,
    overridden: outOfRadius,
  };
}

export interface PickupGroupInput {
  customerId: string;
  pickupMode: PickupMode;
  address: string;
  latitude: number | null;
  longitude: number | null;
  pickupDate: string;
  pickupTime: string | null;
  radiusOverride: boolean;
  overrideNote: string;
}

export interface PickupGroup extends PickupGroupInput {
  id?: string;
  customerName?: string;
  customerWaNumber?: string;
  distanceKm: number;
  ongkir: number;
  normalOngkir: number;
  createdAt?: string;
  updatedAt?: string;
}

export type PickupGroupDraft = PickupGroupInput;

export type PickupGroupField = keyof PickupGroupDraft;

export interface PickupGroupValidation {
  valid: boolean;
  errors: Partial<Record<PickupGroupField, string>>;
}

function isValidDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function validatePickupGroup(
  input: PickupGroupDraft,
): PickupGroupValidation {
  const errors: Partial<Record<PickupGroupField, string>> = {};

  if (!input.customerId.trim()) {
    errors.customerId = 'Pelanggan wajib dipilih.';
  }

  if (!(PICKUP_MODES as readonly string[]).includes(input.pickupMode)) {
    errors.pickupMode = 'Mode antar jemput tidak valid.';
  }

  if (isAntarJemputMode(input.pickupMode)) {
    const address = input.address.trim();
    if (!address) {
      errors.address = 'Alamat jemput wajib diisi.';
    } else if (address.length > MAX_PICKUP_ADDRESS_LENGTH) {
      errors.address = `Alamat jemput maksimal ${MAX_PICKUP_ADDRESS_LENGTH} karakter.`;
    }

    if (!isValidCoordinate(input.latitude, input.longitude)) {
      errors.latitude = 'Pilih lokasi alamat di peta terlebih dahulu.';
    }

    if (!isValidDateString(input.pickupDate)) {
      errors.pickupDate = 'Tanggal jemput wajib diisi dengan format yang benar.';
    }

    if (
      input.pickupTime !== null &&
      input.pickupTime.trim() !== '' &&
      !TIME_PATTERN.test(input.pickupTime.trim())
    ) {
      errors.pickupTime = 'Jam jemput harus berformat HH:MM.';
    }

    const note = input.overrideNote.trim();
    if (input.radiusOverride && !note) {
      errors.overrideNote = 'Catatan override wajib diisi.';
    } else if (note.length > MAX_OVERRIDE_NOTE_LENGTH) {
      errors.overrideNote = `Catatan override maksimal ${MAX_OVERRIDE_NOTE_LENGTH} karakter.`;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function formatPickupSchedule(
  pickupDate: string,
  pickupTime: string | null,
): string {
  let dateLabel = pickupDate;

  if (isValidDateString(pickupDate)) {
    const [year, month, day] = pickupDate.split('-').map(Number);
    dateLabel = new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'long',
    }).format(new Date(year, month - 1, day));
  }

  const time = pickupTime?.trim();
  return time ? `${dateLabel}, ${time}` : `${dateLabel} (jam belum diatur)`;
}

export function formatPickupGroupSchedule(
  group: Pick<PickupGroup, 'pickupMode' | 'pickupDate' | 'pickupTime'>,
): string {
  if (!isAntarJemputMode(group.pickupMode)) {
    return 'Tanpa antar jemput';
  }

  return formatPickupSchedule(group.pickupDate, group.pickupTime);
}

export function formatPickupGroupLocation(
  group: Pick<PickupGroup, 'pickupMode' | 'address'>,
): string {
  if (!isAntarJemputMode(group.pickupMode)) {
    return 'Tanpa antar jemput';
  }

  return group.address;
}
