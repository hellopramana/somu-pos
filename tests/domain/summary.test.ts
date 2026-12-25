import { describe, expect, it } from 'vitest';
import {
  LATEST_ORDERS_LIMIT,
  buildRingkasanSummary,
  countCompletedOrders,
  isOrderActive,
  isOrderNeedingAction,
  isOrderOverdue,
  isOrderReady,
  resolveSummaryPeriod,
  selectLatestOrders,
  selectOrdersNeedingAction,
  type SummaryHistoryEntry,
} from '../../src/lib/domain/summary';
import type { Order, OrderHistoryEntry } from '../../src/lib/domain/order';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'SOMU-261225-001',
    pickupGroupId: 'group-1',
    serviceName: 'Standard Clean',
    servicePrice: 50000,
    serviceKind: 'service',
    promoName: null,
    discountType: null,
    discountValue: null,
    discountAmount: 0,
    finalPrice: 50000,
    material: 'Kulit',
    brandModel: 'Nike',
    looseSole: false,
    initialCondition: 'Rapi',
    shoeValue: 500000,
    riskApproved: true,
    notes: '',
    estimatedCompletionDate: '2026-12-25',
    status: 'Baru',
    createdAt: '2026-12-24T01:00:00.000Z',
    ...overrides,
  };
}

function historyEntry(
  overrides: Partial<OrderHistoryEntry> = {},
): SummaryHistoryEntry {
  return {
    orderId: 'SOMU-261225-001',
    changeType: 'status',
    toStatus: 'Selesai',
    createdAt: '2026-12-24T04:00:00.000Z',
    ...overrides,
  };
}

describe('periode Ringkasan berdasarkan zona waktu Brand', () => {
  it('menghitung hari ini, minggu Senin–Minggu, dan bulan ini memakai Asia/Makassar', () => {
    const instant = new Date('2026-12-27T17:00:00Z');

    expect(resolveSummaryPeriod('today', instant)).toEqual({
      start: '2026-12-28',
      end: '2026-12-28',
    });
    expect(resolveSummaryPeriod('week', instant)).toEqual({
      start: '2026-12-28',
      end: '2027-01-03',
    });
    expect(resolveSummaryPeriod('month', instant)).toEqual({
      start: '2026-12-01',
      end: '2026-12-31',
    });
    expect(resolveSummaryPeriod('week', instant, 'UTC')).toEqual({
      start: '2026-12-21',
      end: '2026-12-27',
    });
  });

  it('bulan ini mengikuti pergantian bulan lokal Brand', () => {
    expect(
      resolveSummaryPeriod('month', new Date('2026-12-31T17:00:00Z')),
    ).toEqual({
      start: '2027-01-01',
      end: '2027-01-31',
    });
  });
});

describe('Pasang selesai dari transisi terakhir ke Selesai', () => {
  const period = { start: '2026-12-21', end: '2026-12-27' };

  it('menghitung Order yang transisi terakhir ke Selesai berada di periode', () => {
    const history: SummaryHistoryEntry[] = [
      historyEntry({
        orderId: 'ORDER-A',
        createdAt: '2026-12-22T03:00:00.000Z',
      }),
      historyEntry({
        orderId: 'ORDER-B',
        createdAt: '2026-12-20T03:00:00.000Z',
      }),
      historyEntry({
        orderId: 'ORDER-B',
        changeType: 'status',
        toStatus: 'Diproses',
        createdAt: '2026-12-21T03:00:00.000Z',
      }),
      historyEntry({
        orderId: 'ORDER-B',
        createdAt: '2026-12-24T03:00:00.000Z',
      }),
    ];

    expect(countCompletedOrders(history, period, 'Asia/Makassar')).toBe(2);
  });

  it('memakai transisi Selesai terakhir, bukan yang lebih lama', () => {
    const history: SummaryHistoryEntry[] = [
      historyEntry({
        orderId: 'ORDER-A',
        createdAt: '2026-12-22T03:00:00.000Z',
      }),
      historyEntry({
        orderId: 'ORDER-A',
        createdAt: '2026-12-28T03:00:00.000Z',
      }),
      historyEntry({
        orderId: 'ORDER-B',
        createdAt: '2026-12-20T03:00:00.000Z',
      }),
      historyEntry({
        orderId: 'ORDER-B',
        createdAt: '2026-12-24T03:00:00.000Z',
      }),
    ];

    expect(countCompletedOrders(history, period, 'Asia/Makassar')).toBe(1);
  });

  it('mengabaikan perubahan Cuci ulang dan Order tanpa transisi Selesai', () => {
    const history: SummaryHistoryEntry[] = [
      historyEntry({
        orderId: 'ORDER-A',
        changeType: 'rewash',
        toStatus: null,
        createdAt: '2026-12-24T03:00:00.000Z',
      }),
      historyEntry({
        orderId: 'ORDER-B',
        toStatus: 'Diproses',
        createdAt: '2026-12-24T03:00:00.000Z',
      }),
    ];

    expect(countCompletedOrders(history, period, 'Asia/Makassar')).toBe(0);
  });

  it('membatasi hari berdasarkan tanggal lokal zona waktu Brand', () => {
    const history: SummaryHistoryEntry[] = [
      historyEntry({
        orderId: 'ORDER-A',
        createdAt: '2026-12-27T17:00:00.000Z',
      }),
    ];

    expect(countCompletedOrders(history, period, 'Asia/Makassar')).toBe(0);
    expect(countCompletedOrders(history, period, 'UTC')).toBe(1);
  });
});

describe('Order aktif, siap, dan terlambat', () => {
  it('mengklasifikasikan Order aktif dan siap diambil / diantar', () => {
    expect(isOrderActive(makeOrder({ status: 'Baru' }))).toBe(true);
    expect(isOrderActive(makeOrder({ status: 'Diproses' }))).toBe(true);
    expect(isOrderActive(makeOrder({ status: 'Siap Diambil / Diantar' }))).toBe(false);
    expect(isOrderReady(makeOrder({ status: 'Siap Diambil / Diantar' }))).toBe(true);
    expect(isOrderActive(makeOrder({ status: 'Selesai' }))).toBe(false);
  });

  it('hanya menandai Terlambat bila Estimasi selesai sebelum hari ini dan belum selesai/batal', () => {
    const today = '2026-12-25';

    expect(
      isOrderOverdue(
        makeOrder({ status: 'Baru', estimatedCompletionDate: '2026-12-24' }),
        today,
      ),
    ).toBe(true);
    expect(
      isOrderOverdue(
        makeOrder({ status: 'Diproses', estimatedCompletionDate: '2026-12-25' }),
        today,
      ),
    ).toBe(false);
    expect(
      isOrderOverdue(
        makeOrder({ status: 'Selesai', estimatedCompletionDate: '2026-12-24' }),
        today,
      ),
    ).toBe(false);
    expect(
      isOrderOverdue(
        makeOrder({
          status: 'Dibatalkan',
          estimatedCompletionDate: '2026-12-24',
        }),
        today,
      ),
    ).toBe(false);
    expect(
      isOrderNeedingAction(
        makeOrder({
          status: 'Siap Diambil / Diantar',
          estimatedCompletionDate: '2026-12-26',
        }),
        today,
      ),
    ).toBe(true);
  });

  it('mengambil Order yang perlu tindakan tanpa Order selesai/dibatalkan', () => {
    const today = '2026-12-25';
    const orders = [
      makeOrder({
        id: 'ORDER-READY',
        status: 'Siap Diambil / Diantar',
        estimatedCompletionDate: '2026-12-26',
      }),
      makeOrder({
        id: 'ORDER-OVERDUE',
        status: 'Diproses',
        estimatedCompletionDate: '2026-12-23',
      }),
      makeOrder({
        id: 'ORDER-ACTIVE',
        status: 'Baru',
        estimatedCompletionDate: '2026-12-27',
      }),
      makeOrder({
        id: 'ORDER-DONE',
        status: 'Selesai',
        estimatedCompletionDate: '2026-12-20',
      }),
      makeOrder({
        id: 'ORDER-CANCELLED',
        status: 'Dibatalkan',
        estimatedCompletionDate: '2026-12-20',
      }),
    ];

    expect(
      selectOrdersNeedingAction(orders, today).map((order) => order.id),
    ).toEqual(['ORDER-OVERDUE', 'ORDER-READY', 'ORDER-ACTIVE']);
    expect(selectOrdersNeedingAction(orders, today, 1).map((order) => order.id)).toEqual([
      'ORDER-OVERDUE',
    ]);
  });
});

describe('daftar Order terbaru', () => {
  it('mengurutkan Order terbaru lebih dulu dan membatasi jumlahnya', () => {
    const orders = Array.from({ length: LATEST_ORDERS_LIMIT + 2 }, (_, index) =>
      makeOrder({
        id: `ORDER-${index + 1}`,
        createdAt: `2026-12-${String(index + 10).padStart(2, '0')}T03:00:00.000Z`,
      }),
    );

    const latest = selectLatestOrders(orders);

    expect(latest).toHaveLength(LATEST_ORDERS_LIMIT);
    expect(latest[0].id).toBe(`ORDER-${LATEST_ORDERS_LIMIT + 2}`);
    expect(latest.map((order) => order.id)).not.toContain('ORDER-1');
  });

  it('mengembalikan daftar kosong saat batas nol', () => {
    expect(selectLatestOrders([makeOrder()], 0)).toEqual([]);
  });
});

describe('ringkasan lengkap Ringkasan', () => {
  const now = new Date('2026-12-24T17:00:00Z');

  it('mengembalikan state kosong tanpa data', () => {
    const summary = buildRingkasanSummary({
      now,
      periodKind: 'today',
      orders: [],
      history: [],
      payments: [],
      expenses: [],
    });

    expect(summary).toMatchObject({
      period: { start: '2026-12-25', end: '2026-12-25' },
      today: '2026-12-25',
      pasangSelesai: 0,
      omset: 0,
      pengeluaran: 0,
      labaKotor: 0,
      orderAktif: 0,
      siapDiambilDiantar: 0,
      orderTerlambat: 0,
      latestOrders: [],
      actionOrders: [],
      hasPaymentsInPeriod: false,
      hasExpensesInPeriod: false,
      hasOrders: false,
    });
  });

  it('menghitung Omset termasuk Refund, Pengeluaran, dan Laba kotor pada periode', () => {
    const summary = buildRingkasanSummary({
      now,
      timezone: 'Asia/Makassar',
      periodKind: 'week',
      orders: [],
      history: [],
      payments: [
        { amount: 150000, paymentDate: '2026-12-21' },
        { amount: -25000, paymentDate: '2026-12-25' },
        { amount: 999000, paymentDate: '2026-12-28' },
      ],
      expenses: [
        { amount: 40000, expenseDate: '2026-12-22' },
        { amount: 80000, expenseDate: '2026-12-28' },
      ],
    });

    expect(summary).toMatchObject({
      omset: 125000,
      pengeluaran: 40000,
      labaKotor: 85000,
      hasPaymentsInPeriod: true,
      hasExpensesInPeriod: true,
    });
  });

  it('menghitung Order aktif, siap, terlambat, dan daftar Order', () => {
    const orders = [
      makeOrder({
        id: 'ORDER-1',
        status: 'Baru',
        estimatedCompletionDate: '2026-12-24',
        createdAt: '2026-12-24T03:00:00.000Z',
      }),
      makeOrder({
        id: 'ORDER-2',
        status: 'Diproses',
        estimatedCompletionDate: '2026-12-26',
        createdAt: '2026-12-24T05:00:00.000Z',
      }),
      makeOrder({
        id: 'ORDER-3',
        status: 'Siap Diambil / Diantar',
        estimatedCompletionDate: '2026-12-25',
        createdAt: '2026-12-24T04:00:00.000Z',
      }),
      makeOrder({
        id: 'ORDER-4',
        status: 'Selesai',
        estimatedCompletionDate: '2026-12-20',
        createdAt: '2026-12-23T04:00:00.000Z',
      }),
    ];

    const summary = buildRingkasanSummary({
      now,
      periodKind: 'today',
      orders,
      history: [
        historyEntry({
          orderId: 'ORDER-4',
          createdAt: '2026-12-25T02:00:00.000Z',
        }),
      ],
      payments: [{ amount: 50000, paymentDate: '2026-12-25' }],
      expenses: [{ amount: 10000, expenseDate: '2026-12-25' }],
    });

    expect(summary).toMatchObject({
      pasangSelesai: 1,
      orderAktif: 2,
      siapDiambilDiantar: 1,
      orderTerlambat: 1,
      hasOrders: true,
    });
    expect(summary.latestOrders.map((order) => order.id)).toEqual([
      'ORDER-2',
      'ORDER-3',
      'ORDER-1',
      'ORDER-4',
    ]);
    expect(summary.actionOrders.map((order) => order.id)).toEqual([
      'ORDER-1',
      'ORDER-3',
      'ORDER-2',
    ]);
  });
});
