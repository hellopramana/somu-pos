import { describe, expect, it } from 'vitest';
import {
  calculateTotalTagihan,
  derivePaymentStatus,
  paymentFromDraft,
  signedPaymentAmount,
  sortPaymentsNewestFirst,
  summarizePayments,
  validatePayment,
  type Payment,
  type PaymentDraft,
} from '../../src/lib/domain/payment';

const VALID_PAYMENT: PaymentDraft = {
  pickupGroupId: 'group-1',
  kind: 'payment',
  nominal: 50000,
  paymentDate: '2026-12-25',
  method: 'Tunai',
  note: 'DP separuh',
};

function payment(amount: number, date = '2026-12-25'): Pick<Payment, 'amount' | 'paymentDate'> {
  return { amount, paymentDate: date };
}

describe('validasi Pembayaran', () => {
  it('menerima Pembayaran dan Refund yang valid', () => {
    expect(validatePayment(VALID_PAYMENT)).toEqual({
      valid: true,
      errors: {},
    });

    expect(
      validatePayment({
        ...VALID_PAYMENT,
        kind: 'refund',
        nominal: 25000,
        paymentDate: '2026-12-26',
        method: 'Transfer',
        note: '',
      }),
    ).toEqual({ valid: true, errors: {} });
  });

  it('menolak nominal nol, negatif, desimal, atau bukan angka', () => {
    for (const nominal of [0, -1000, 1000.5, Number.NaN]) {
      const result = validatePayment({ ...VALID_PAYMENT, nominal });
      expect(result.valid).toBe(false);
      expect(result.errors.nominal).toBeDefined();
    }
  });

  it('menolak Grup pickup, jenis, tanggal, dan metode yang tidak valid', () => {
    const result = validatePayment({
      ...VALID_PAYMENT,
      pickupGroupId: '   ',
      kind: 'transfer' as PaymentDraft['kind'],
      paymentDate: '2026-02-30',
      method: 'Cash',
    });

    expect(result.valid).toBe(false);
    expect(result.errors.pickupGroupId).toBeDefined();
    expect(result.errors.kind).toBeDefined();
    expect(result.errors.paymentDate).toBeDefined();
    expect(result.errors.method).toBeDefined();
  });

  it('menerima metode Tunai, Transfer, dan QRIS', () => {
    for (const method of ['Tunai', 'Transfer', 'QRIS']) {
      expect(validatePayment({ ...VALID_PAYMENT, method }).valid).toBe(true);
    }
  });

  it('menolak catatan yang lebih dari 500 karakter', () => {
    const result = validatePayment({
      ...VALID_PAYMENT,
      note: 'a'.repeat(501),
    });

    expect(result.valid).toBe(false);
    expect(result.errors.note).toBeDefined();
  });

  it('menyimpan Pembayaran sebagai nominal positif dan Refund sebagai nominal negatif', () => {
    expect(signedPaymentAmount('payment', 50000)).toBe(50000);
    expect(signedPaymentAmount('refund', 50000)).toBe(-50000);

    expect(paymentFromDraft(VALID_PAYMENT)).toEqual({
      pickupGroupId: 'group-1',
      amount: 50000,
      paymentDate: '2026-12-25',
      method: 'Tunai',
      note: 'DP separuh',
    });

    expect(
      paymentFromDraft({
        ...VALID_PAYMENT,
        kind: 'refund',
        nominal: 20000,
        note: '  Batal satu Layanan  ',
      }),
    ).toMatchObject({
      amount: -20000,
      note: 'Batal satu Layanan',
    });

    expect(() =>
      paymentFromDraft({ ...VALID_PAYMENT, nominal: 0 }),
    ).toThrow();
  });
});

describe('total tagihan Grup pickup', () => {
  it('menjumlahkan harga Layanan semua Order ditambah Ongkir grup', () => {
    expect(calculateTotalTagihan([50000, 70000], 15000)).toBe(135000);
  });

  it('mengabaikan harga Layanan yang tidak masuk akal dan Ongkir gratis', () => {
    expect(calculateTotalTagihan([50000, -1000, Number.NaN], 0)).toBe(50000);
  });
});

describe('derivasi Status pembayaran dari ledger', () => {
  const TOTAL_TAGIHAN = 100000;

  it('menghitung tagihan grup tanpa antar jemput hanya dari Layanan', () => {
    const totalTagihan = calculateTotalTagihan([60000, 40000], 0);
    const paid = summarizePayments({
      totalTagihan,
      payments: [payment(40000), payment(60000, '2026-12-26')],
    });
    const dp = summarizePayments({
      totalTagihan: calculateTotalTagihan([60000], 0),
      payments: [payment(20000)],
    });

    expect(paid).toMatchObject({
      totalTagihan: 100000,
      sisaTagihan: 0,
      status: 'Lunas',
    });
    expect(dp).toMatchObject({
      totalTagihan: 60000,
      sisaTagihan: 40000,
      status: 'DP',
    });
  });

  it('Belum Dibayar bila total bersih 0', () => {
    const summary = summarizePayments({
      totalTagihan: TOTAL_TAGIHAN,
      payments: [],
    });

    expect(summary).toMatchObject({
      totalTagihan: TOTAL_TAGIHAN,
      totalBersih: 0,
      sisaTagihan: TOTAL_TAGIHAN,
      status: 'Belum Dibayar',
      hasRefund: false,
    });
  });

  it('DP bila 0 < total bersih < total tagihan', () => {
    const summary = summarizePayments({
      totalTagihan: TOTAL_TAGIHAN,
      payments: [payment(40000)],
    });

    expect(summary).toMatchObject({
      totalBersih: 40000,
      sisaTagihan: 60000,
      totalDibayar: 40000,
      status: 'DP',
    });
  });

  it('DP lalu Lunas setelah beberapa pembayaran mencapai total tagihan', () => {
    const afterDp = summarizePayments({
      totalTagihan: TOTAL_TAGIHAN,
      payments: [payment(40000)],
    });
    expect(afterDp.status).toBe('DP');

    const afterSecond = summarizePayments({
      totalTagihan: TOTAL_TAGIHAN,
      payments: [payment(40000), payment(60000, '2026-12-26')],
    });
    expect(afterSecond).toMatchObject({
      totalBersih: 100000,
      sisaTagihan: 0,
      status: 'Lunas',
    });
  });

  it('Lunas bila total bersih lebih besar dari total tagihan, sisa minimal 0', () => {
    const summary = summarizePayments({
      totalTagihan: TOTAL_TAGIHAN,
      payments: [payment(120000)],
    });

    expect(summary).toMatchObject({
      totalBersih: 120000,
      sisaTagihan: 0,
      status: 'Lunas',
    });
  });

  it('Refund penuh bila ada pengembalian dan total bersih 0', () => {
    const summary = summarizePayments({
      totalTagihan: TOTAL_TAGIHAN,
      payments: [payment(100000, '2026-12-25'), payment(-100000, '2026-12-26')],
    });

    expect(summary).toMatchObject({
      totalBersih: 0,
      totalDibayar: 100000,
      totalRefund: 100000,
      hasRefund: true,
      status: 'Refund',
      sisaTagihan: TOTAL_TAGIHAN,
    });
  });

  it('Refund sebagian menghasilkan DP saat total bersih masih positif di bawah tagihan', () => {
    const summary = summarizePayments({
      totalTagihan: TOTAL_TAGIHAN,
      payments: [payment(100000, '2026-12-25'), payment(-30000, '2026-12-26')],
    });

    expect(summary).toMatchObject({
      totalBersih: 70000,
      totalDibayar: 100000,
      totalRefund: 30000,
      hasRefund: true,
      status: 'DP',
      sisaTagihan: 30000,
    });
  });

  it('Refund bila pengembalian melebihi pembayaran sehingga total bersih negatif', () => {
    const summary = summarizePayments({
      totalTagihan: TOTAL_TAGIHAN,
      payments: [payment(20000), payment(-50000)],
    });

    expect(summary).toMatchObject({
      totalBersih: -30000,
      hasRefund: true,
      status: 'Refund',
      sisaTagihan: 130000,
    });
  });

  it('menangani beberapa pembayaran ditambah refund', () => {
    const summary = summarizePayments({
      totalTagihan: 150000,
      payments: [
        payment(60000, '2026-12-25'),
        payment(50000, '2026-12-26'),
        payment(-20000, '2026-12-27'),
      ],
    });

    expect(summary).toMatchObject({
      totalTagihan: 150000,
      totalBersih: 90000,
      totalDibayar: 110000,
      totalRefund: 20000,
      hasRefund: true,
      sisaTagihan: 60000,
      status: 'DP',
    });
  });

  it('derivePaymentStatus memprioritaskan Refund untuk total bersih ≤ 0 dengan pengembalian', () => {
    expect(
      derivePaymentStatus({
        totalTagihan: 100000,
        totalBersih: 0,
        hasRefund: true,
      }),
    ).toBe('Refund');

    expect(
      derivePaymentStatus({
        totalTagihan: 100000,
        totalBersih: 0,
        hasRefund: false,
      }),
    ).toBe('Belum Dibayar');

    expect(
      derivePaymentStatus({
        totalTagihan: 100000,
        totalBersih: -1000,
        hasRefund: false,
      }),
    ).toBe('Belum Dibayar');
  });
});

describe('urutan Riwayat Pembayaran', () => {
  it('mengurutkan transaksi terbaru lebih dulu berdasarkan tanggal lalu waktu catat', () => {
    const sorted = sortPaymentsNewestFirst([
      { paymentDate: '2026-12-25', createdAt: '2026-12-25T10:00:00Z' },
      { paymentDate: '2026-12-26', createdAt: '2026-12-26T08:00:00Z' },
      { paymentDate: '2026-12-25', createdAt: '2026-12-25T12:00:00Z' },
    ]);

    expect(sorted).toEqual([
      { paymentDate: '2026-12-26', createdAt: '2026-12-26T08:00:00Z' },
      { paymentDate: '2026-12-25', createdAt: '2026-12-25T12:00:00Z' },
      { paymentDate: '2026-12-25', createdAt: '2026-12-25T10:00:00Z' },
    ]);
  });
});
