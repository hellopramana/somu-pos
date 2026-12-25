export const MAX_SERVICE_DESCRIPTION_LENGTH = 500;

export const SERVICE_KINDS = ['service', 'package'] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number];
export const DEFAULT_SERVICE_KIND: ServiceKind = 'service';

export function isServiceKind(value: unknown): value is ServiceKind {
  return (
    typeof value === 'string' &&
    (SERVICE_KINDS as readonly string[]).includes(value)
  );
}

export function normalizeServiceKind(value: unknown): ServiceKind {
  return isServiceKind(value) ? value : DEFAULT_SERVICE_KIND;
}

export function serviceKindLabel(kind: ServiceKind): string {
  return kind === 'package' ? 'Paket' : 'Layanan biasa';
}

export interface Service {
  id?: string;
  kind: ServiceKind;
  name: string;
  price: number;
  minDays: number;
  maxDays: number;
  description: string;
}

export type ServiceField =
  | 'kind'
  | 'name'
  | 'price'
  | 'minDays'
  | 'maxDays'
  | 'description';

export interface ServiceValidation {
  valid: boolean;
  errors: Partial<Record<ServiceField, string>>;
}

export const EMPTY_SERVICE: Service = {
  kind: DEFAULT_SERVICE_KIND,
  name: '',
  price: 0,
  minDays: 1,
  maxDays: 1,
  description: '',
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validateService(input: Service): ServiceValidation {
  const errors: Partial<Record<ServiceField, string>> = {};

  if (!isServiceKind(input.kind)) {
    errors.kind = 'Jenis Layanan harus Layanan biasa atau Paket.';
  }

  if (!input.name.trim()) {
    errors.name = 'Nama Layanan wajib diisi.';
  }

  if (
    !isFiniteNumber(input.price) ||
    !Number.isInteger(input.price) ||
    input.price < 0
  ) {
    errors.price = 'Harga harus berupa angka bulat 0 atau lebih.';
  }

  if (
    !isFiniteNumber(input.minDays) ||
    !Number.isInteger(input.minDays) ||
    input.minDays < 1
  ) {
    errors.minDays = 'Estimasi hari minimum harus berupa angka bulat 1 atau lebih.';
  }

  if (
    !isFiniteNumber(input.maxDays) ||
    !Number.isInteger(input.maxDays) ||
    input.maxDays < 1
  ) {
    errors.maxDays = 'Estimasi hari maksimum harus berupa angka bulat 1 atau lebih.';
  } else if (
    isFiniteNumber(input.minDays) &&
    Number.isInteger(input.minDays) &&
    input.minDays >= 1 &&
    input.maxDays < input.minDays
  ) {
    errors.maxDays = 'Estimasi hari maksimum tidak boleh lebih kecil dari minimum.';
  }

  if (typeof input.description !== 'string') {
    errors.description = 'Deskripsi tidak valid.';
  } else if (
    input.description.trim().length > MAX_SERVICE_DESCRIPTION_LENGTH
  ) {
    errors.description = `Deskripsi maksimal ${MAX_SERVICE_DESCRIPTION_LENGTH} karakter.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function serviceEstimateLabel(service: Pick<Service, 'minDays' | 'maxDays'>): string {
  if (service.minDays === service.maxDays) {
    return `${service.minDays} hari`;
  }

  return `${service.minDays}–${service.maxDays} hari`;
}

export function formatRupiah(value: number): string {
  if (!Number.isFinite(value) || value < 0) {
    return '-';
  }

  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}
