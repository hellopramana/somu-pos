import {
  DEFAULT_SERVICE_KIND,
  isServiceKind,
  normalizeServiceKind,
  type ServiceKind,
} from './service';
import type { DiscountType } from './promo';

export const ORDER_STATUSES = [
  'Baru',
  'Diproses',
  'Siap Diambil / Diantar',
  'Selesai',
  'Dibatalkan',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const DEFAULT_ORDER_STATUS: OrderStatus = 'Baru';
export const DEFAULT_ORDER_SERVICE_KIND: ServiceKind = DEFAULT_SERVICE_KIND;

export const MAX_ORDER_MATERIAL_LENGTH = 200;
export const MAX_ORDER_BRAND_MODEL_LENGTH = 200;
export const MAX_ORDER_CONDITION_LENGTH = 500;
export const MAX_ORDER_NOTES_LENGTH = 500;
export const MAX_ORDER_HISTORY_NOTE_LENGTH = 500;
export const REWASH_WARRANTY_HOURS = 48;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PREFIX_PATTERN = /^[A-Za-z0-9]+$/;

export interface Order {
  id?: string;
  pickupGroupId: string;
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
  shoeValue: number;
  riskApproved: boolean;
  notes: string;
  estimatedCompletionDate: string;
  status: OrderStatus;
  rewash?: boolean;
  customerName?: string;
  customerWaNumber?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OrderIntakeDraft {
  serviceId: string;
  material: string;
  brandModel: string;
  looseSole: boolean;
  initialCondition: string;
  riskApproved: boolean;
  notes: string;
  estimatedCompletionDate: string;
}

export type OrderField = keyof OrderIntakeDraft;

export interface OrderIntakeRules {
  rejectedMaterials: string[];
  noLooseSole: boolean;
}

export interface OrderValidation {
  valid: boolean;
  errors: Partial<Record<OrderField, string>>;
}

export interface OrderServiceKindValidation {
  valid: boolean;
  error?: string;
}

export function validateOrderServiceKind(kind: unknown): OrderServiceKindValidation {
  if (!isServiceKind(kind)) {
    return {
      valid: false,
      error: 'Jenis Layanan Order harus Layanan biasa atau Paket.',
    };
  }

  return { valid: true };
}

export function orderServiceKind(kind: unknown): ServiceKind {
  return normalizeServiceKind(kind);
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
  finalPrices: number[];
  normalOngkir: number;
  freeShippingMin: number;
}

export interface GroupBilling {
  totalFinalPrice: number;
  freeShipping: boolean;
  ongkir: number;
  totalTagihan: number;
}

export function calculateGroupBilling(
  input: GroupBillingInput,
): GroupBilling {
  const totalFinalPrice = input.finalPrices.reduce(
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
  const freeShipping = totalFinalPrice >= freeShippingMin;
  const ongkir = freeShipping ? 0 : normalOngkir;

  return {
    totalFinalPrice,
    freeShipping,
    ongkir,
    totalTagihan: totalFinalPrice + ongkir,
  };
}

export function isBillableOrder(order: Pick<Order, 'status'>): boolean {
  return order.status !== 'Dibatalkan';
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

export type OrderHistoryChangeType = 'status' | 'rewash';

export interface OrderHistoryEntry {
  id?: string;
  orderId: string;
  changeType: OrderHistoryChangeType;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null;
  fromRewash: boolean | null;
  toRewash: boolean | null;
  note: string;
  actorId: string;
  actorName: string;
  createdAt: string;
}

export interface OrderHistoryActor {
  id: string;
  name: string;
}

export interface OrderStatusChangeRequest {
  orderId: string;
  fromStatus: OrderStatus;
  toStatus: OrderStatus;
  note?: string;
  actor: OrderHistoryActor;
  at?: Date | string;
}

export interface OrderRewashChangeRequest {
  orderId: string;
  fromRewash: boolean;
  toRewash: boolean;
  note?: string;
  actor: OrderHistoryActor;
  at?: Date | string;
}

export interface OrderHistoryPlan {
  valid: boolean;
  errors: Partial<Record<'toStatus' | 'note', string>>;
  note: string;
  entry: OrderHistoryEntry | null;
}

export interface OrderRewashPlan {
  valid: boolean;
  errors: Partial<Record<'note', string>>;
  note: string;
  entry: OrderHistoryEntry | null;
}

export function normalizeOrderHistoryNote(note: string | null | undefined): string {
  return (note ?? '').trim();
}

export function validateOrderStatusChange(input: {
  toStatus: string;
  note?: string | null;
}): {
  valid: boolean;
  errors: Partial<Record<'toStatus' | 'note', string>>;
  note: string;
} {
  const errors: Partial<Record<'toStatus' | 'note', string>> = {};
  const note = normalizeOrderHistoryNote(input.note);

  if (!(ORDER_STATUSES as readonly string[]).includes(input.toStatus)) {
    errors.toStatus = 'Status order tidak valid.';
  }

  if (note.length > MAX_ORDER_HISTORY_NOTE_LENGTH) {
    errors.note = `Catatan maksimal ${MAX_ORDER_HISTORY_NOTE_LENGTH} karakter.`;
  } else if (input.toStatus === 'Dibatalkan' && !note) {
    errors.note = 'Status Dibatalkan wajib disertai catatan alasan.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    note,
  };
}

function normalizeHistoryTimestamp(at: Date | string | undefined): string {
  const date = at === undefined ? new Date() : at instanceof Date ? at : new Date(at);

  if (Number.isNaN(date.getTime())) {
    throw new Error('Waktu perubahan Order tidak valid.');
  }

  return date.toISOString();
}

export function planOrderStatusChange(
  request: OrderStatusChangeRequest,
): OrderHistoryPlan {
  const validation = validateOrderStatusChange({
    toStatus: request.toStatus,
    note: request.note,
  });

  if (!validation.valid) {
    return {
      valid: false,
      errors: validation.errors,
      note: validation.note,
      entry: null,
    };
  }

  return {
    valid: true,
    errors: {},
    note: validation.note,
    entry: {
      orderId: request.orderId,
      changeType: 'status',
      fromStatus: request.fromStatus,
      toStatus: request.toStatus,
      fromRewash: null,
      toRewash: null,
      note: validation.note,
      actorId: request.actor.id,
      actorName: request.actor.name,
      createdAt: normalizeHistoryTimestamp(request.at),
    },
  };
}

export function planOrderRewashChange(
  request: OrderRewashChangeRequest,
): OrderRewashPlan {
  const errors: Partial<Record<'note', string>> = {};
  const note = normalizeOrderHistoryNote(request.note);

  if (note.length > MAX_ORDER_HISTORY_NOTE_LENGTH) {
    errors.note = `Catatan maksimal ${MAX_ORDER_HISTORY_NOTE_LENGTH} karakter.`;
  }

  const valid = Object.keys(errors).length === 0;

  if (!valid) {
    return { valid: false, errors, note, entry: null };
  }

  return {
    valid: true,
    errors: {},
    note,
    entry: {
      orderId: request.orderId,
      changeType: 'rewash',
      fromStatus: null,
      toStatus: null,
      fromRewash: request.fromRewash,
      toRewash: request.toRewash,
      note,
      actorId: request.actor.id,
      actorName: request.actor.name,
      createdAt: normalizeHistoryTimestamp(request.at),
    },
  };
}

export function sortOrderHistoryNewestFirst<T extends Pick<OrderHistoryEntry, 'createdAt'>>(
  entries: T[],
): T[] {
  return [...entries].sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function lastCompletedAt(
  history: Pick<OrderHistoryEntry, 'changeType' | 'toStatus' | 'createdAt'>[],
): string | null {
  let latestTime: number | null = null;

  for (const entry of history) {
    if (entry.changeType !== 'status' || entry.toStatus !== 'Selesai') {
      continue;
    }

    const time = new Date(entry.createdAt).getTime();

    if (
      Number.isNaN(time) ||
      (latestTime !== null && time <= latestTime)
    ) {
      continue;
    }

    latestTime = time;
  }

  return latestTime === null ? null : new Date(latestTime).toISOString();
}

export function calculateRewashWarrantyDeadline(
  completedAt: Date | string,
): Date {
  const date =
    completedAt instanceof Date ? new Date(completedAt.getTime()) : new Date(completedAt);

  if (Number.isNaN(date.getTime())) {
    throw new Error('Waktu selesai Order tidak valid.');
  }

  return new Date(
    date.getTime() + REWASH_WARRANTY_HOURS * 60 * 60 * 1000,
  );
}

export function isWithinRewashWarranty(
  completedAt: Date | string,
  now: Date = new Date(),
): boolean {
  return now.getTime() <= calculateRewashWarrantyDeadline(completedAt).getTime();
}

export function formatDateTimeInTimeZone(
  value: Date | string,
  timezone: string,
): string {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: timezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  }
}

export function formatRewashWarrantyDeadline(
  completedAt: Date | string,
  timezone: string,
): string {
  return formatDateTimeInTimeZone(
    calculateRewashWarrantyDeadline(completedAt),
    timezone,
  );
}

export function formatOrderHistoryTime(
  createdAt: Date | string,
  timezone: string,
): string {
  return formatDateTimeInTimeZone(createdAt, timezone);
}
