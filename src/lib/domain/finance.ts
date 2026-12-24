import { DEFAULT_TIMEZONE } from './brand';
import {
  addDaysToDate,
  isValidOrderDate,
  localDateInTimeZone,
} from './order';
import type { Payment } from './payment';

export const MAX_EXPENSE_DESCRIPTION_LENGTH = 500;

export const REPORT_PERIOD_KINDS = [
  'today',
  'week',
  'month',
  'custom',
] as const;

export type ReportPeriodKind = (typeof REPORT_PERIOD_KINDS)[number];

export interface Expense {
  id?: string;
  expenseDate: string;
  amount: number;
  description: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ExpenseField = 'expenseDate' | 'amount' | 'description';

export interface ExpenseValidation {
  valid: boolean;
  errors: Partial<Record<ExpenseField, string>>;
}

export interface DateRange {
  start: string;
  end: string;
}

export interface ResolveReportPeriodInput {
  now: Date;
  timezone?: string;
  customStart?: string;
  customEnd?: string;
}

export interface FinancialSummary {
  omset: number;
  pengeluaran: number;
  labaKotor: number;
}

export interface FinancialSummaryInput {
  payments: Pick<Payment, 'amount' | 'paymentDate'>[];
  expenses: Pick<Expense, 'amount' | 'expenseDate'>[];
  period: DateRange;
}

export function isValidExpenseDate(value: string): boolean {
  return typeof value === 'string' && isValidOrderDate(value);
}

export function emptyExpense(defaultDate = ''): Expense {
  return {
    expenseDate: defaultDate,
    amount: Number.NaN,
    description: '',
  };
}

export function validateExpense(input: Expense): ExpenseValidation {
  const errors: Partial<Record<ExpenseField, string>> = {};

  if (!isValidExpenseDate(input.expenseDate)) {
    errors.expenseDate =
      'Tanggal Pengeluaran wajib diisi dengan format yang benar.';
  }

  if (
    typeof input.amount !== 'number' ||
    !Number.isFinite(input.amount) ||
    !Number.isInteger(input.amount) ||
    input.amount <= 0
  ) {
    errors.amount = 'Nominal harus berupa angka bulat lebih dari 0.';
  }

  const description = (input.description ?? '').trim();
  if (!description) {
    errors.description = 'Deskripsi Pengeluaran wajib diisi.';
  } else if (description.length > MAX_EXPENSE_DESCRIPTION_LENGTH) {
    errors.description = `Deskripsi maksimal ${MAX_EXPENSE_DESCRIPTION_LENGTH} karakter.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function expenseFromDraft(input: Expense): Expense {
  const validation = validateExpense(input);

  if (!validation.valid) {
    throw new Error(
      Object.values(validation.errors)[0] ?? 'Pengeluaran tidak valid.',
    );
  }

  return {
    ...input,
    expenseDate: input.expenseDate,
    amount: input.amount,
    description: input.description.trim(),
  };
}

export function formatExpenseDate(dateString: string): string {
  if (!isValidExpenseDate(dateString)) {
    return dateString;
  }

  const [year, month, day] = dateString.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(
    new Date(year, month - 1, day),
  );
}

export function formatFinanceRupiah(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  const sign = safe < 0 ? '-' : '';
  return `${sign}Rp ${Math.abs(safe).toLocaleString('id-ID')}`;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function weekdayMondayFirst(dateString: string): number {
  const [year, month, day] = dateString.split('-').map(Number);
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (jsDay + 6) % 7;
}

export function periodForToday(
  now: Date,
  timezone: string = DEFAULT_TIMEZONE,
): DateRange {
  const today = localDateInTimeZone(now, timezone || DEFAULT_TIMEZONE);
  return { start: today, end: today };
}

export function periodForWeek(
  now: Date,
  timezone: string = DEFAULT_TIMEZONE,
): DateRange {
  const today = localDateInTimeZone(now, timezone || DEFAULT_TIMEZONE);
  const start = addDaysToDate(today, -weekdayMondayFirst(today));

  return {
    start,
    end: addDaysToDate(start, 6),
  };
}

export function periodForMonth(
  now: Date,
  timezone: string = DEFAULT_TIMEZONE,
): DateRange {
  const today = localDateInTimeZone(now, timezone || DEFAULT_TIMEZONE);
  const [year, month] = today.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();

  return {
    start: `${year}-${pad(month)}-01`,
    end: `${year}-${pad(month)}-${pad(lastDay)}`,
  };
}

export function customPeriodError(start: string, end: string): string | null {
  if (!start || !end) {
    return 'Tanggal awal dan tanggal akhir wajib diisi.';
  }

  if (!isValidExpenseDate(start) || !isValidExpenseDate(end)) {
    return 'Tanggal awal dan tanggal akhir harus berupa tanggal yang valid.';
  }

  if (start > end) {
    return 'Tanggal akhir harus sama atau setelah tanggal awal.';
  }

  return null;
}

export function resolveReportPeriod(
  kind: ReportPeriodKind,
  input: ResolveReportPeriodInput,
): DateRange | null {
  const timezone = input.timezone?.trim() || DEFAULT_TIMEZONE;

  if (kind === 'today') {
    return periodForToday(input.now, timezone);
  }

  if (kind === 'week') {
    return periodForWeek(input.now, timezone);
  }

  if (kind === 'month') {
    return periodForMonth(input.now, timezone);
  }

  if (kind === 'custom') {
    const start = input.customStart ?? '';
    const end = input.customEnd ?? '';

    if (customPeriodError(start, end)) {
      return null;
    }

    return { start, end };
  }

  return null;
}

export function isDateInPeriod(date: string, period: DateRange): boolean {
  return date >= period.start && date <= period.end;
}

export function summarizeFinance(
  input: FinancialSummaryInput,
): FinancialSummary {
  let omset = 0;

  for (const payment of input.payments) {
    const amount = Number(payment.amount);
    if (!Number.isFinite(amount)) {
      continue;
    }

    if (!isDateInPeriod(payment.paymentDate, input.period)) {
      continue;
    }

    omset += amount;
  }

  let pengeluaran = 0;

  for (const expense of input.expenses) {
    const amount = Number(expense.amount);
    if (!Number.isFinite(amount)) {
      continue;
    }

    if (!isDateInPeriod(expense.expenseDate, input.period)) {
      continue;
    }

    pengeluaran += amount;
  }

  return {
    omset,
    pengeluaran,
    labaKotor: omset - pengeluaran,
  };
}

export function filterExpensesByPeriod<T extends Pick<Expense, 'expenseDate'>>(
  expenses: T[],
  period: DateRange,
): T[] {
  return expenses.filter((expense) =>
    isDateInPeriod(expense.expenseDate, period),
  );
}

export function sortExpensesNewestFirst<
  T extends Pick<Expense, 'expenseDate' | 'createdAt'>,
>(expenses: T[]): T[] {
  return [...expenses].sort((a, b) => {
    const dateCompare = b.expenseDate.localeCompare(a.expenseDate);

    if (dateCompare !== 0) {
      return dateCompare;
    }

    return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
  });
}
