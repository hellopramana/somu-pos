import { formatRupiah } from './service';

export const ORDER_STATUSES = [
  'Baru',
  'Diproses',
  'Siap Diambil / Diantar',
  'Selesai',
  'Dibatalkan',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const DEFAULT_ORDER_STATUS: OrderStatus = 'Baru';

export const MAX_ORDER_MATERIAL_LENGTH = 200;
export const MAX_ORDER_BRAND_MODEL_LENGTH = 200;
export const MAX_ORDER_CONDITION_LENGTH = 500;
export const MAX_ORDER_NOTES_LENGTH = 500;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PREFIX_PATTERN = /^[A-Za-z0-9]+$/;

export interface Order {
  id?: string;
  pickupGroupId: string;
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
  status: OrderStatus;
  customerName?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OrderIntakeDraft {
  serviceId: string;
  material: string;
  brandModel: string;
  looseSole: boolean;
  initialCondition: string;
  shoeValue: number;
  riskApproved: boolean;
  notes: string;
  estimatedCompletionDate: string;
}

export type OrderField = keyof OrderIntakeDraft;

export interface OrderIntakeRules {
  rejectedMaterials: string[];
  noLooseSole: boolean;
  maxShoeValue: number;
}

export interface OrderValidation {
  valid: boolean;
  errors: Partial<Record<OrderField, string>>;
}

export function isValidOrderDate(value: string): boolean {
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

export function localDateInTimeZone(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';

  return `${pick('year')}-${pick('month')}-${pick('day')}`;
}

export function formatOrderId(
  prefix: string,
  orderDate: string,
  sequence: number,
): string {
  const trimmedPrefix = prefix.trim();

  if (!PREFIX_PATTERN.test(trimmedPrefix)) {
    throw new Error('Prefix ID Order tidak valid.');
  }

  if (!isValidOrderDate(orderDate)) {
    throw new Error('Tanggal ID Order tidak valid.');
  }

  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error('Nomor urut ID Order tidak valid.');
  }

  const datePart = `${orderDate.slice(2, 4)}${orderDate.slice(5, 7)}${orderDate.slice(8, 10)}`;
  const sequencePart = String(sequence).padStart(3, '0');

  return `${trimmedPrefix}-${datePart}-${sequencePart}`;
}

export function addDaysToDate(dateString: string, days: number): string {
  if (!isValidOrderDate(dateString)) {
    throw new Error('Tanggal tidak valid.');
  }

  if (!Number.isInteger(days)) {
    throw new Error('Jumlah hari harus berupa angka bulat.');
  }

  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));

  return date.toISOString().slice(0, 10);
}

export function calculateEstimatedCompletionDate(
  orderDate: string,
  maxDays: number,
  rainSeasonEnabled: boolean,
): string {
  if (!Number.isInteger(maxDays) || maxDays < 1) {
    throw new Error('Estimasi hari Layanan tidak valid.');
  }

  const extraDays = rainSeasonEnabled ? 1 : 0;
  return addDaysToDate(orderDate, maxDays + extraDays);
}

export function defaultEstimatedCompletionDate(input: {
  now: Date;
  timezone: string;
  maxDays: number;
  rainSeasonEnabled: boolean;
}): string {
  const orderDate = localDateInTimeZone(input.now, input.timezone);
  return calculateEstimatedCompletionDate(
    orderDate,
    input.maxDays,
    input.rainSeasonEnabled,
  );
}

export function validateOrderIntake(
  input: OrderIntakeDraft,
  rules: OrderIntakeRules,
): OrderValidation {
  const errors: Partial<Record<OrderField, string>> = {};

  if (!input.serviceId.trim()) {
    errors.serviceId = 'Layanan wajib dipilih.';
  }

  const material = (input.material ?? '').trim();
  if (!material) {
    errors.material = 'Bahan sepatu wajib diisi.';
  } else if (material.length > MAX_ORDER_MATERIAL_LENGTH) {
    errors.material = `Bahan maksimal ${MAX_ORDER_MATERIAL_LENGTH} karakter.`;
  } else {
    const rejected = (rules.rejectedMaterials ?? [])
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);

    const normalizedMaterial = material.toLowerCase();
    if (
      rejected.some(
        (item) => normalizedMaterial === item || normalizedMaterial.includes(item),
      )
    ) {
      errors.material = `Bahan "${material}" termasuk bahan yang ditolak Brand.`;
    }
  }

  const brandModel = (input.brandModel ?? '').trim();
  if (brandModel.length > MAX_ORDER_BRAND_MODEL_LENGTH) {
    errors.brandModel = `Merek/model maksimal ${MAX_ORDER_BRAND_MODEL_LENGTH} karakter.`;
  }

  if (input.looseSole && rules.noLooseSole) {
    errors.looseSole = 'Brand belum menerima sepatu dengan sol lepas.';
  }

  const condition = (input.initialCondition ?? '').trim();
  if (!condition) {
    errors.initialCondition = 'Kondisi/kerusakan awal wajib diisi.';
  } else if (condition.length > MAX_ORDER_CONDITION_LENGTH) {
    errors.initialCondition = `Kondisi/kerusakan awal maksimal ${MAX_ORDER_CONDITION_LENGTH} karakter.`;
  }

  if (
    typeof input.shoeValue !== 'number' ||
    !Number.isFinite(input.shoeValue) ||
    !Number.isInteger(input.shoeValue) ||
    input.shoeValue < 0
  ) {
    errors.shoeValue = 'Nilai sepatu harus berupa angka bulat 0 atau lebih.';
  } else if (
    Number.isFinite(rules.maxShoeValue) &&
    rules.maxShoeValue > 0 &&
    input.shoeValue > rules.maxShoeValue
  ) {
    errors.shoeValue = `Nilai sepatu melebihi batas ${formatRupiah(rules.maxShoeValue)}.`;
  }

  if (!input.riskApproved) {
    errors.riskApproved = 'Persetujuan risiko wajib dicentang.';
  }

  const notes = (input.notes ?? '').trim();
  if (notes.length > MAX_ORDER_NOTES_LENGTH) {
    errors.notes = `Catatan maksimal ${MAX_ORDER_NOTES_LENGTH} karakter.`;
  }

  if (!isValidOrderDate(input.estimatedCompletionDate)) {
    errors.estimatedCompletionDate =
      'Estimasi selesai wajib diisi dengan tanggal yang valid.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface GroupBillingInput {
  servicePrices: number[];
  normalOngkir: number;
  freeShippingMin: number;
}

export interface GroupBilling {
  totalServicePrice: number;
  freeShipping: boolean;
  ongkir: number;
  totalTagihan: number;
}

export function calculateGroupBilling(
  input: GroupBillingInput,
): GroupBilling {
  const totalServicePrice = input.servicePrices.reduce(
    (sum, price) =>
      Number.isFinite(price) && price > 0 ? sum + price : sum,
    0,
  );
  const normalOngkir =
    Number.isFinite(input.normalOngkir) && input.normalOngkir > 0
      ? input.normalOngkir
      : 0;
  const freeShippingMin = Number.isFinite(input.freeShippingMin)
    ? Math.max(0, input.freeShippingMin)
    : 0;
  const freeShipping = totalServicePrice >= freeShippingMin;
  const ongkir = freeShipping ? 0 : normalOngkir;

  return {
    totalServicePrice,
    freeShipping,
    ongkir,
    totalTagihan: totalServicePrice + ongkir,
  };
}

export interface OrderFilters {
  query?: string;
  status?: OrderStatus | '';
}

export function filterOrders<
  T extends Pick<Order, 'id' | 'customerName' | 'serviceName' | 'status'>,
>(orders: T[], filters: OrderFilters): T[] {
  const term = (filters.query ?? '').trim().toLowerCase();
  const status = filters.status ?? '';

  return orders.filter((order) => {
    if (status && order.status !== status) {
      return false;
    }

    if (!term) {
      return true;
    }

    return (
      (order.id ?? '').toLowerCase().includes(term) ||
      (order.customerName ?? '').toLowerCase().includes(term) ||
      order.serviceName.toLowerCase().includes(term)
    );
  });
}

export function formatOrderDate(dateString: string): string {
  if (!isValidOrderDate(dateString)) {
    return dateString;
  }

  const [year, month, day] = dateString.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(
    new Date(year, month - 1, day),
  );
}
