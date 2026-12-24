import { describe, expect, it } from 'vitest';
import {
  customPeriodError,
  expenseFromDraft,
  filterExpensesByPeriod,
  formatFinanceRupiah,
  isValidExpenseDate,
  periodForMonth,
  periodForToday,
  periodForWeek,
  resolveReportPeriod,
  sortExpensesNewestFirst,
  summarizeFinance,
  validateExpense,
  type Expense,
} from '../../src/lib/domain/finance';

const VALID_EXPENSE: Expense = {
  expenseDate: '2026-12-25',
  amount: 25000,
  description: 'Sabun pembersih',
};

describe('validasi Pengeluaran', () => {
  it('menerima Pengeluaran yang valid', () => {
    expect(validateExpense(VALID_EXPENSE)).toEqual({
      valid: true,
      errors: {},
    });
  });

  it('menolak tanggal yang tidak valid atau kosong', () => {
    for (const expenseDate of ['', '2026-02-30', '25-12-2026']) {
      const result = validateExpense({ ...VALID_EXPENSE, expenseDate });
      expect(result.valid).toBe(false);
      expect(result.errors.expenseDate).toBeDefined();
    }

    expect(isValidExpenseDate('2026-12-31')).toBe(true);
    expect(isValidExpenseDate('2026-13-01')).toBe(false);
  });

  it('menolak nominal nol, negatif, desimal, atau bukan angka', () => {
    for (const amount of [0, -5000, 12000.5, Number.NaN]) {
      const result = validateExpense({ ...VALID_EXPENSE, amount });
      expect(result.valid).toBe(false);
      expect(result.errors.amount).toBeDefined();
    }
  });

  it('menolak deskripsi kosong dan lebih dari 500 karakter', () => {
    const empty = validateExpense({ ...VALID_EXPENSE, description: '   ' });
    expect(empty.valid).toBe(false);
    expect(empty.errors.description).toBeDefined();

    const tooLong = validateExpense({
      ...VALID_EXPENSE,
      description: 'a'.repeat(501),
    });
    expect(tooLong.valid).toBe(false);
    expect(tooLong.errors.description).toBeDefined();
  });

  it('merapikan deskripsi lewat expenseFromDraft', () => {
    expect(
      expenseFromDraft({
        ...VALID_EXPENSE,
        description: '  Sabun pembersih  ',
      }),
    ).toMatchObject({ description: 'Sabun pembersih' });

    expect(() => expenseFromDraft({ ...VALID_EXPENSE, amount: 0 })).toThrow();
  });
});

describe('periode laporan berdasarkan zona waktu Brand', () => {
  it('hari ini memakai tanggal lokal Brand, bukan tanggal UTC', () => {
    const instant = new Date('2026-12-24T17:00:00Z');

    expect(periodForToday(instant, 'Asia/Makassar')).toEqual({
      start: '2026-12-25',
      end: '2026-12-25',
    });

    expect(periodForToday(instant)).toEqual({
      start: '2026-12-25',
      end: '2026-12-25',
    });

    expect(periodForToday(instant, 'UTC')).toEqual({
      start: '2026-12-24',
      end: '2026-12-24',
    });
  });

  it('minggu ini selalu Senin sampai Minggu', () => {
    const friday = new Date('2026-12-25T03:00:00Z');
    expect(periodForWeek(friday, 'Asia/Makassar')).toEqual({
      start: '2026-12-21',
      end: '2026-12-27',
    });

    const sunday = new Date('2026-12-27T03:00:00Z');
    expect(periodForWeek(sunday, 'Asia/Makassar')).toEqual({
      start: '2026-12-21',
      end: '2026-12-27',
    });

    const monday = new Date('2026-12-28T03:00:00Z');
    expect(periodForWeek(monday, 'Asia/Makassar')).toEqual({
      start: '2026-12-28',
      end: '2027-01-03',
    });
  });

  it('minggu ini memakai tanggal lokal Brand saat dekat tengah malam UTC', () => {
    const instant = new Date('2026-12-27T17:00:00Z');

    expect(periodForWeek(instant, 'Asia/Makassar')).toEqual({
      start: '2026-12-28',
      end: '2027-01-03',
    });

    expect(periodForWeek(instant, 'UTC')).toEqual({
      start: '2026-12-21',
      end: '2026-12-27',
    });
  });

  it('bulan ini memakai awal dan akhir bulan lokal Brand', () => {
    const instant = new Date('2026-12-31T17:00:00Z');

    expect(periodForMonth(instant, 'Asia/Makassar')).toEqual({
      start: '2027-01-01',
      end: '2027-01-31',
    });

    expect(periodForMonth(instant, 'UTC')).toEqual({
      start: '2026-12-01',
      end: '2026-12-31',
    });

    expect(periodForMonth(new Date('2028-02-10T03:00:00Z'), 'UTC')).toEqual({
      start: '2028-02-01',
      end: '2028-02-29',
    });
  });

  it('rentang tanggal custom inklusif dan divalidasi', () => {
    expect(
      resolveReportPeriod('custom', {
        now: new Date('2026-12-25T03:00:00Z'),
        customStart: '2026-12-01',
        customEnd: '2026-12-10',
      }),
    ).toEqual({ start: '2026-12-01', end: '2026-12-10' });

    expect(
      resolveReportPeriod('custom', {
        now: new Date('2026-12-25T03:00:00Z'),
        customStart: '2026-12-10',
        customEnd: '2026-12-01',
      }),
    ).toBeNull();

    expect(customPeriodError('2026-12-10', '2026-12-01')).toBeDefined();
    expect(customPeriodError('2026-12-01', '2026-12-10')).toBeNull();
    expect(customPeriodError('2026-02-30', '2026-12-10')).toBeDefined();
  });

  it('resolveReportPeriod mendukung semua jenis periode', () => {
    const now = new Date('2026-12-24T17:00:00Z');

    expect(resolveReportPeriod('today', { now, timezone: 'Asia/Makassar' })).toEqual(
      { start: '2026-12-25', end: '2026-12-25' },
    );
    expect(resolveReportPeriod('week', { now, timezone: 'Asia/Makassar' })).toEqual(
      { start: '2026-12-21', end: '2026-12-27' },
    );
    expect(resolveReportPeriod('month', { now, timezone: 'Asia/Makassar' })).toEqual(
      { start: '2026-12-01', end: '2026-12-31' },
    );
  });
});

describe('ringkasan keuangan', () => {
  const period = { start: '2026-12-21', end: '2026-12-27' };

  it('mengembalikan nol semua saat data kosong', () => {
    expect(summarizeFinance({ payments: [], expenses: [], period })).toEqual({
      omset: 0,
      pengeluaran: 0,
      labaKotor: 0,
    });
  });

  it('menjumlahkan Pembayaran pada batas periode inklusif dan mengurangi Refund', () => {
    const summary = summarizeFinance({
      period,
      payments: [
        { amount: 100000, paymentDate: '2026-12-20' },
        { amount: 150000, paymentDate: '2026-12-21' },
        { amount: 50000, paymentDate: '2026-12-24' },
        { amount: -30000, paymentDate: '2026-12-24' },
        { amount: 75000, paymentDate: '2026-12-27' },
        { amount: 200000, paymentDate: '2026-12-28' },
      ],
      expenses: [],
    });

    expect(summary.omset).toBe(245000);
    expect(summary.pengeluaran).toBe(0);
    expect(summary.labaKotor).toBe(245000);
  });

  it('menjumlahkan Pengeluaran pada batas periode inklusif dan menghitung Laba kotor', () => {
    const summary = summarizeFinance({
      period,
      payments: [
        { amount: 300000, paymentDate: '2026-12-22' },
        { amount: -25000, paymentDate: '2026-12-26' },
      ],
      expenses: [
        { amount: 100000, expenseDate: '2026-12-20' },
        { amount: 40000, expenseDate: '2026-12-21' },
        { amount: 60000, expenseDate: '2026-12-27' },
        { amount: 90000, expenseDate: '2026-12-28' },
      ],
    });

    expect(summary).toEqual({
      omset: 275000,
      pengeluaran: 100000,
      labaKotor: 175000,
    });
  });

  it('Laba kotor bisa negatif saat Pengeluaran lebih besar dari Omset', () => {
    const summary = summarizeFinance({
      period,
      payments: [{ amount: 50000, paymentDate: '2026-12-23' }],
      expenses: [{ amount: 80000, expenseDate: '2026-12-23' }],
    });

    expect(summary).toEqual({
      omset: 50000,
      pengeluaran: 80000,
      labaKotor: -30000,
    });
  });

  it('mengabaikan nilai yang tidak masuk akal', () => {
    const summary = summarizeFinance({
      period,
      payments: [
        { amount: Number.NaN, paymentDate: '2026-12-23' },
        { amount: 40000, paymentDate: '2026-12-23' },
      ],
      expenses: [
        { amount: Number.NaN, expenseDate: '2026-12-23' },
        { amount: 10000, expenseDate: '2026-12-23' },
      ],
    });

    expect(summary).toEqual({
      omset: 40000,
      pengeluaran: 10000,
      labaKotor: 30000,
    });
  });
});

describe('daftar Pengeluaran', () => {
  const period = { start: '2026-12-21', end: '2026-12-27' };

  it('menyaring Pengeluaran pada periode inklusif', () => {
    const expenses = [
      { expenseDate: '2026-12-20', amount: 1 },
      { expenseDate: '2026-12-21', amount: 2 },
      { expenseDate: '2026-12-27', amount: 3 },
      { expenseDate: '2026-12-28', amount: 4 },
    ];

    expect(filterExpensesByPeriod(expenses, period)).toEqual([
      { expenseDate: '2026-12-21', amount: 2 },
      { expenseDate: '2026-12-27', amount: 3 },
    ]);
  });

  it('mengurutkan Pengeluaran terbaru lebih dulu', () => {
    const sorted = sortExpensesNewestFirst([
      { expenseDate: '2026-12-21', createdAt: '2026-12-21T10:00:00Z' },
      { expenseDate: '2026-12-22', createdAt: '2026-12-22T08:00:00Z' },
      { expenseDate: '2026-12-21', createdAt: '2026-12-21T12:00:00Z' },
    ]);

    expect(sorted).toEqual([
      { expenseDate: '2026-12-22', createdAt: '2026-12-22T08:00:00Z' },
      { expenseDate: '2026-12-21', createdAt: '2026-12-21T12:00:00Z' },
      { expenseDate: '2026-12-21', createdAt: '2026-12-21T10:00:00Z' },
    ]);
  });

  it('memformat rupiah termasuk nilai negatif', () => {
    expect(formatFinanceRupiah(125000)).toBe('Rp 125.000');
    expect(formatFinanceRupiah(-30000)).toBe('-Rp 30.000');
    expect(formatFinanceRupiah(0)).toBe('Rp 0');
  });
});
