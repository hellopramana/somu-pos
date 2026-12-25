import { DEFAULT_TIMEZONE } from './brand';
import {
  ORDER_STATUSES,
  isValidOrderDate,
  localDateInTimeZone,
  type OrderStatus,
} from './order';
import { normalizeWaNumber } from './customer';
import {
  formatPickupGroupLocation,
  formatPickupGroupSchedule,
  isAntarJemputMode,
  type PickupMode,
} from './pickup';
import type { ServiceKind } from './service';

export const ORDER_TABLE_PAGE_SIZES = [25, 50] as const;
export type OrderTablePageSize = (typeof ORDER_TABLE_PAGE_SIZES)[number];
export const DEFAULT_ORDER_TABLE_PAGE_SIZE: OrderTablePageSize = 25;

export const ORDER_TABLE_SORT_KEYS = [
  'createdAt',
  'customerName',
  'estimatedCompletionDate',
  'status',
] as const;
export type OrderTableSortKey = (typeof ORDER_TABLE_SORT_KEYS)[number];
export type OrderTableSortDirection = 'asc' | 'desc';

export interface OrderTableSort {
  key: OrderTableSortKey;
  direction: OrderTableSortDirection;
}

export const DEFAULT_ORDER_TABLE_SORT: OrderTableSort = {
  key: 'createdAt',
  direction: 'desc',
};

export interface OrderTableSortOption {
  key: OrderTableSortKey;
  direction: OrderTableSortDirection;
  label: string;
}

export const ORDER_TABLE_SORT_OPTIONS: OrderTableSortOption[] = [
  { key: 'createdAt', direction: 'desc', label: 'Tanggal masuk — terbaru' },
  { key: 'createdAt', direction: 'asc', label: 'Tanggal masuk — terlama' },
  { key: 'customerName', direction: 'asc', label: 'Pelanggan — A ke Z' },
  { key: 'customerName', direction: 'desc', label: 'Pelanggan — Z ke A' },
  {
    key: 'estimatedCompletionDate',
    direction: 'asc',
    label: 'Estimasi selesai — terdekat',
  },
  {
    key: 'estimatedCompletionDate',
    direction: 'desc',
    label: 'Estimasi selesai — terjauh',
  },
  { key: 'status', direction: 'asc', label: 'Status order — awal ke akhir' },
  { key: 'status', direction: 'desc', label: 'Status order — akhir ke awal' },
];

export const ORDER_TABLE_COLUMN_LABELS = {
  id: 'ID Order',
  customer: 'Pelanggan',
  service: 'Layanan',
  pickup: 'Antar jemput',
  estimatedCompletionDate: 'Estimasi selesai',
  status: 'Status order',
  totalTagihan: 'Total tagihan Grup pickup',
  actions: 'Aksi',
} as const;

export type OrderTableColumnKey = keyof typeof ORDER_TABLE_COLUMN_LABELS;

export function orderTableColumnLabel(key: OrderTableColumnKey): string {
  return ORDER_TABLE_COLUMN_LABELS[key];
}

export function orderTableSortValue(sort: OrderTableSort): string {
  return `${sort.key}:${sort.direction}`;
}

export function parseOrderTableSortValue(value: string): OrderTableSort {
  const [key, direction] = value.split(':');
  const match = ORDER_TABLE_SORT_OPTIONS.find(
    (option) => option.key === key && option.direction === direction,
  );

  if (!match) {
    return { ...DEFAULT_ORDER_TABLE_SORT };
  }

  return { key: match.key, direction: match.direction };
}

export function defaultSortDirectionFor(
  key: OrderTableSortKey,
): OrderTableSortDirection {
  return key === 'createdAt' ? 'desc' : 'asc';
}

export function toggleOrderTableSort(
  current: OrderTableSort,
  key: OrderTableSortKey,
): OrderTableSort {
  if (current.key === key) {
    return {
      key,
      direction: current.direction === 'asc' ? 'desc' : 'asc',
    };
  }

  return { key, direction: defaultSortDirectionFor(key) };
}

export interface OrderTableFilterRow {
  id?: string;
  customerName?: string;
  customerWaNumber?: string;
  serviceName: string;
  status: OrderStatus;
  createdAt?: string;
}

export interface OrderTableFilterInput {
  query?: string;
  status?: OrderStatus | '';
  dateFrom?: string;
  dateTo?: string;
  timezone?: string;
}

export function orderCreatedDate(
  createdAt: string | undefined,
  timezone: string = DEFAULT_TIMEZONE,
): string {
  if (!createdAt) {
    return '';
  }

  const date = new Date(createdAt);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  try {
    return localDateInTimeZone(date, timezone || DEFAULT_TIMEZONE);
  } catch {
    return '';
  }
}

function searchDigits(query: string): string {
  const digits = query.replace(/\D/g, '');

  if (!digits) {
    return '';
  }

  if (digits.startsWith('62') && digits.length > 2) {
    return `0${digits.slice(2)}`;
  }

  if (digits.startsWith('8')) {
    return `0${digits}`;
  }

  return digits;
}

export function filterOrderTableRows<T extends OrderTableFilterRow>(
  rows: T[],
  filters: OrderTableFilterInput,
): T[] {
  const term = (filters.query ?? '').trim().toLowerCase();
  const digits = term ? searchDigits(term) : '';
  const status = filters.status ?? '';
  const timezone = filters.timezone?.trim() || DEFAULT_TIMEZONE;
  const dateFrom = isValidOrderDate(filters.dateFrom ?? '')
    ? (filters.dateFrom as string)
    : '';
  const dateTo = isValidOrderDate(filters.dateTo ?? '')
    ? (filters.dateTo as string)
    : '';
  const hasDateRange = Boolean(dateFrom || dateTo);

  return rows.filter((row) => {
    if (status && row.status !== status) {
      return false;
    }

    if (term) {
      const waNumber = row.customerWaNumber ?? '';
      const matchesWa =
        waNumber.toLowerCase().includes(term) ||
        (Boolean(digits) && normalizeWaNumber(waNumber).includes(digits));

      const matchesSearch =
        (row.id ?? '').toLowerCase().includes(term) ||
        (row.customerName ?? '').toLowerCase().includes(term) ||
        matchesWa ||
        row.serviceName.toLowerCase().includes(term);

      if (!matchesSearch) {
        return false;
      }
    }

    if (hasDateRange) {
      const entryDate = orderCreatedDate(row.createdAt, timezone);

      if (!entryDate) {
        return false;
      }

      if (dateFrom && entryDate < dateFrom) {
        return false;
      }

      if (dateTo && entryDate > dateTo) {
        return false;
      }
    }

    return true;
  });
}

export interface OrderTableSortable extends OrderTableFilterRow {
  estimatedCompletionDate: string;
}

function statusRank(status: OrderStatus): number {
  const index = (ORDER_STATUSES as readonly string[]).indexOf(status);
  return index === -1 ? ORDER_STATUSES.length : index;
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, 'id-ID', { sensitivity: 'base' });
}

export function sortOrderTableRows<T extends OrderTableSortable>(
  rows: T[],
  sort: OrderTableSort = DEFAULT_ORDER_TABLE_SORT,
): T[] {
  const direction = sort.direction === 'asc' ? 1 : -1;

  return [...rows].sort((a, b) => {
    if (sort.key === 'createdAt') {
      const aTime = a.createdAt ? Date.parse(a.createdAt) : Number.NaN;
      const bTime = b.createdAt ? Date.parse(b.createdAt) : Number.NaN;
      const aValid = Number.isFinite(aTime);
      const bValid = Number.isFinite(bTime);

      if (!aValid && !bValid) {
        return 0;
      }

      if (!aValid) {
        return 1;
      }

      if (!bValid) {
        return -1;
      }

      if (aTime === bTime) {
        return 0;
      }

      return (aTime - bTime) * direction;
    }

    if (sort.key === 'customerName') {
      return compareText(a.customerName ?? '', b.customerName ?? '') * direction;
    }

    if (sort.key === 'estimatedCompletionDate') {
      return (
        a.estimatedCompletionDate.localeCompare(b.estimatedCompletionDate) *
        direction
      );
    }

    return (statusRank(a.status) - statusRank(b.status)) * direction;
  });
}

export interface OrderTablePageInput {
  page?: number;
  pageSize?: number;
}

export interface OrderTablePageResult<T> {
  rows: T[];
  page: number;
  pageSize: OrderTablePageSize;
  totalRows: number;
  totalPages: number;
  startRow: number;
  endRow: number;
}

export function normalizeOrderTablePageSize(
  value: number | string | undefined,
): OrderTablePageSize {
  const numeric = typeof value === 'string' ? Number(value) : value;

  if (
    typeof numeric === 'number' &&
    (ORDER_TABLE_PAGE_SIZES as readonly number[]).includes(numeric)
  ) {
    return numeric as OrderTablePageSize;
  }

  return DEFAULT_ORDER_TABLE_PAGE_SIZE;
}

export function paginateOrderTableRows<T>(
  rows: T[],
  input: OrderTablePageInput = {},
): OrderTablePageResult<T> {
  const pageSize = normalizeOrderTablePageSize(input.pageSize);
  const totalRows = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
  const requestedPage =
    typeof input.page === 'number' && Number.isFinite(input.page)
      ? Math.trunc(input.page)
      : 1;
  const page = Math.min(totalPages, Math.max(1, requestedPage));
  const startIndex = (page - 1) * pageSize;
  const pageRows = rows.slice(startIndex, startIndex + pageSize);

  return {
    rows: pageRows,
    page,
    pageSize,
    totalRows,
    totalPages,
    startRow: totalRows === 0 ? 0 : startIndex + 1,
    endRow: totalRows === 0 ? 0 : startIndex + pageRows.length,
  };
}

export function packageBadgeLabel(kind: ServiceKind): string | null {
  return kind === 'package' ? 'Paket' : null;
}

export interface OrderPickupCellInput {
  pickupMode?: PickupMode | null;
  address?: string;
  pickupDate?: string;
  pickupTime?: string | null;
}

export function formatOrderPickupCell(
  group: OrderPickupCellInput | null | undefined,
): string {
  if (!group) {
    return 'Grup pickup tidak ditemukan';
  }

  if (!isAntarJemputMode((group.pickupMode ?? 'tanpa_antar_jemput') as PickupMode)) {
    return 'Tanpa antar jemput';
  }

  const pickupGroup = {
    pickupMode: group.pickupMode as PickupMode,
    address: group.address ?? '',
    pickupDate: group.pickupDate ?? '',
    pickupTime: group.pickupTime ?? null,
  };

  return `${formatPickupGroupSchedule(pickupGroup)} · ${formatPickupGroupLocation(pickupGroup)}`;
}
