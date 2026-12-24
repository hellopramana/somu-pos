import { DEFAULT_TIMEZONE } from './brand';
import {
  isDateInPeriod,
  resolveReportPeriod,
  summarizeFinance,
  type DateRange,
  type Expense,
  type FinancialSummary,
} from './finance';
import {
  isValidOrderDate,
  lastCompletedAt,
  localDateInTimeZone,
  type Order,
  type OrderHistoryEntry,
} from './order';
import type { Payment } from './payment';

export const SUMMARY_PERIOD_KINDS = ['today', 'week', 'month'] as const;

export type SummaryPeriodKind = (typeof SUMMARY_PERIOD_KINDS)[number];

export const LATEST_ORDERS_LIMIT = 5;

export type SummaryHistoryEntry = Pick<
  OrderHistoryEntry,
  'orderId' | 'changeType' | 'toStatus' | 'createdAt'
>;

export interface RingkasanSummaryInput {
  now: Date;
  timezone?: string;
  periodKind: SummaryPeriodKind;
  orders: Order[];
  history: SummaryHistoryEntry[];
  payments: Pick<Payment, 'amount' | 'paymentDate'>[];
  expenses: Pick<Expense, 'amount' | 'expenseDate'>[];
}

export interface RingkasanSummary extends FinancialSummary {
  period: DateRange;
  today: string;
  pasangSelesai: number;
  orderAktif: number;
  siapDiambilDiantar: number;
  orderTerlambat: number;
  latestOrders: Order[];
  actionOrders: Order[];
  hasPaymentsInPeriod: boolean;
  hasExpensesInPeriod: boolean;
  hasOrders: boolean;
}

export function resolveSummaryPeriod(
  kind: SummaryPeriodKind,
  now: Date,
  timezone: string = DEFAULT_TIMEZONE,
): DateRange {
  const period = resolveReportPeriod(kind, { now, timezone });

  if (!period) {
    throw new Error('Periode Ringkasan tidak valid.');
  }

  return period;
}

export function isOrderActive(order: Pick<Order, 'status'>): boolean {
  return order.status === 'Baru' || order.status === 'Diproses';
}

export function isOrderReady(order: Pick<Order, 'status'>): boolean {
  return order.status === 'Siap Diambil / Diantar';
}

export function isOrderOverdue(
  order: Pick<Order, 'status' | 'estimatedCompletionDate'>,
  today: string,
): boolean {
  if (order.status === 'Selesai' || order.status === 'Dibatalkan') {
    return false;
  }

  if (!isValidOrderDate(order.estimatedCompletionDate)) {
    return false;
  }

  return order.estimatedCompletionDate < today;
}

export function isOrderNeedingAction(
  order: Pick<Order, 'status' | 'estimatedCompletionDate'>,
  today: string,
): boolean {
  return (
    isOrderActive(order) ||
    isOrderReady(order) ||
    isOrderOverdue(order, today)
  );
}

export function countCompletedOrders(
  history: SummaryHistoryEntry[],
  period: DateRange,
  timezone: string = DEFAULT_TIMEZONE,
): number {
  const historyByOrder = new Map<string, SummaryHistoryEntry[]>();

  for (const entry of history) {
    const entries = historyByOrder.get(entry.orderId) ?? [];
    entries.push(entry);
    historyByOrder.set(entry.orderId, entries);
  }

  let total = 0;

  for (const entries of historyByOrder.values()) {
    const completedAt = lastCompletedAt(entries);

    if (!completedAt) {
      continue;
    }

    const completedDate = localDateInTimeZone(new Date(completedAt), timezone);

    if (isDateInPeriod(completedDate, period)) {
      total += 1;
    }
  }

  return total;
}

function timestampValue(value: string | undefined): number {
  if (!value) {
    return Number.NEGATIVE_INFINITY;
  }

  const time = new Date(value).getTime();
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

export function selectLatestOrders<T extends Pick<Order, 'id' | 'createdAt'>>(
  orders: T[],
  limit: number = LATEST_ORDERS_LIMIT,
): T[] {
  if (limit <= 0) {
    return [];
  }

  return [...orders]
    .sort((a, b) => {
      const timeCompare =
        timestampValue(b.createdAt) - timestampValue(a.createdAt);

      if (timeCompare !== 0) {
        return timeCompare;
      }

      return (b.id ?? '').localeCompare(a.id ?? '');
    })
    .slice(0, limit);
}

export function selectOrdersNeedingAction<T extends Order>(
  orders: T[],
  today: string,
  limit?: number,
): T[] {
  if (limit !== undefined && limit <= 0) {
    return [];
  }

  const filtered = orders
    .filter((order) => isOrderNeedingAction(order, today))
    .sort((a, b) => {
      const dateCompare = a.estimatedCompletionDate.localeCompare(
        b.estimatedCompletionDate,
      );

      if (dateCompare !== 0) {
        return dateCompare;
      }

      return timestampValue(b.createdAt) - timestampValue(a.createdAt);
    });

  return limit === undefined ? filtered : filtered.slice(0, limit);
}

export function buildRingkasanSummary(
  input: RingkasanSummaryInput,
): RingkasanSummary {
  const timezone = input.timezone?.trim() || DEFAULT_TIMEZONE;
  const period = resolveSummaryPeriod(input.periodKind, input.now, timezone);
  const today = localDateInTimeZone(input.now, timezone);
  const finance = summarizeFinance({
    payments: input.payments,
    expenses: input.expenses,
    period,
  });

  const orderAktif = input.orders.filter(isOrderActive).length;
  const siapDiambilDiantar = input.orders.filter(isOrderReady).length;
  const orderTerlambat = input.orders.filter((order) =>
    isOrderOverdue(order, today),
  ).length;

  const hasPaymentsInPeriod = input.payments.some(
    (payment) =>
      Number.isFinite(Number(payment.amount)) &&
      isDateInPeriod(payment.paymentDate, period),
  );
  const hasExpensesInPeriod = input.expenses.some(
    (expense) =>
      Number.isFinite(Number(expense.amount)) &&
      isDateInPeriod(expense.expenseDate, period),
  );

  return {
    period,
    today,
    pasangSelesai: countCompletedOrders(input.history, period, timezone),
    omset: finance.omset,
    pengeluaran: finance.pengeluaran,
    labaKotor: finance.labaKotor,
    orderAktif,
    siapDiambilDiantar,
    orderTerlambat,
    latestOrders: selectLatestOrders(input.orders),
    actionOrders: selectOrdersNeedingAction(input.orders, today),
    hasPaymentsInPeriod,
    hasExpensesInPeriod,
    hasOrders: input.orders.length > 0,
  };
}
