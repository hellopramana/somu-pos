import { describe, expect, it } from 'vitest';
import {
  calculateDiscountAmount,
  calculateFinalPrice,
  availablePromosForOrder,
  buildOrderPriceSnapshot,
  formatOrderPromoSnapshot,
  validateOrderPromo,
} from '../../src/lib/domain/order-pricing';
import type { Promo } from '../../src/lib/domain/promo';

const NOW_WITHIN_PERIOD = new Date('2026-12-24T17:00:00Z');

const PROMO: Promo = {
  id: 'promo-1',
  name: '  Diskon Awal Tahun  ',
  discountType: 'percent',
  discountValue: 10,
  validFrom: '2026-12-01',
  validTo: '2026-12-31',
  active: true,
};

function promo(overrides: Partial<Promo> = {}): Promo {
  return { ...PROMO, ...overrides };
}

describe('validasi Promo pada Order', () => {
  it('Tanpa promo selalu valid termasuk untuk Layanan Paket', () => {
    expect(
      validateOrderPromo({
        promo: null,
        serviceKind: 'service',
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual({ valid: true });
    expect(
      validateOrderPromo({
        promo: null,
        serviceKind: 'package',
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual({ valid: true });
  });

  it('menerima Promo aktif yang berlaku hari ini untuk Layanan biasa', () => {
    expect(
      validateOrderPromo({
        promo: promo(),
        serviceKind: 'service',
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual({ valid: true });
  });

  it('memakai tanggal lokal zona waktu Brand untuk batas berlaku Promo', () => {
    const boundary = promo({
      validFrom: '2026-12-25',
      validTo: '2026-12-25',
    });

    expect(
      validateOrderPromo({
        promo: boundary,
        serviceKind: 'service',
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual({ valid: true });

    expect(
      validateOrderPromo({
        promo: boundary,
        serviceKind: 'service',
        now: NOW_WITHIN_PERIOD,
        timezone: 'UTC',
      }),
    ).toEqual({ valid: false, error: 'Promo tidak berlaku hari ini.' });
  });

  it('menolak Promo nonaktif dan Promo di luar periode', () => {
    expect(
      validateOrderPromo({
        promo: promo({ active: false }),
        serviceKind: 'service',
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual({ valid: false, error: 'Promo tidak aktif.' });

    expect(
      validateOrderPromo({
        promo: promo({ validFrom: '2027-01-01', validTo: null }),
        serviceKind: 'service',
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual({ valid: false, error: 'Promo tidak berlaku hari ini.' });
  });

  it('melarang Promo untuk Layanan Paket walau Promo aktif', () => {
    expect(
      validateOrderPromo({
        promo: promo(),
        serviceKind: 'package',
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual({
      valid: false,
      error: 'Promo tidak dapat dipakai untuk Layanan Paket.',
    });
  });
});

describe('perhitungan Diskon dan harga akhir', () => {
  it('menghitung Diskon persen dengan pembulatan rupiah terdekat', () => {
    expect(
      calculateDiscountAmount({
        servicePrice: 33333,
        discountType: 'percent',
        discountValue: 10,
      }),
    ).toBe(3333);
    expect(
      calculateDiscountAmount({
        servicePrice: 12345,
        discountType: 'percent',
        discountValue: 10,
      }),
    ).toBe(1235);
    expect(
      calculateDiscountAmount({
        servicePrice: 50000,
        discountType: 'percent',
        discountValue: 100,
      }),
    ).toBe(50000);
  });

  it('memakai nilai nominal langsung dan clamp ke 0..harga Layanan', () => {
    expect(
      calculateDiscountAmount({
        servicePrice: 50000,
        discountType: 'amount',
        discountValue: 20000,
      }),
    ).toBe(20000);
    expect(
      calculateDiscountAmount({
        servicePrice: 50000,
        discountType: 'amount',
        discountValue: 80000,
      }),
    ).toBe(50000);
    expect(
      calculateDiscountAmount({
        servicePrice: 50000,
        discountType: 'percent',
        discountValue: -10,
      }),
    ).toBe(0);
    expect(
      calculateDiscountAmount({
        servicePrice: 50000,
        discountType: 'amount',
        discountValue: Number.NaN,
      }),
    ).toBe(0);
    expect(
      calculateDiscountAmount({
        servicePrice: 0,
        discountType: 'percent',
        discountValue: 50,
      }),
    ).toBe(0);
  });

  it('menghitung harga akhir minimal Rp0', () => {
    expect(calculateFinalPrice(50000, 5000)).toBe(45000);
    expect(calculateFinalPrice(50000, 50000)).toBe(0);
    expect(calculateFinalPrice(50000, 80000)).toBe(0);
    expect(calculateFinalPrice(50000, -1000)).toBe(50000);
  });
});

describe('snapshot harga Order', () => {
  it('membuat snapshot tanpa Promo dengan harga akhir sama dengan harga Layanan', () => {
    expect(
      buildOrderPriceSnapshot({
        servicePrice: 50000,
        serviceKind: 'service',
        promo: null,
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual({
      valid: true,
      snapshot: {
        promoName: null,
        discountType: null,
        discountValue: null,
        discountAmount: 0,
        finalPrice: 50000,
      },
    });
  });

  it('menyimpan snapshot nama, tipe, nilai, Diskon, dan harga akhir Promo persen', () => {
    expect(
      buildOrderPriceSnapshot({
        servicePrice: 50000,
        serviceKind: 'service',
        promo: promo(),
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual({
      valid: true,
      snapshot: {
        promoName: 'Diskon Awal Tahun',
        discountType: 'percent',
        discountValue: 10,
        discountAmount: 5000,
        finalPrice: 45000,
      },
    });
  });

  it('menyimpan snapshot Promo nominal dan clamp Diskon ke harga Layanan', () => {
    expect(
      buildOrderPriceSnapshot({
        servicePrice: 50000,
        serviceKind: 'service',
        promo: promo({
          name: 'Potongan Rp75.000',
          discountType: 'amount',
          discountValue: 75000,
        }),
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual({
      valid: true,
      snapshot: {
        promoName: 'Potongan Rp75.000',
        discountType: 'amount',
        discountValue: 75000,
        discountAmount: 50000,
        finalPrice: 0,
      },
    });
  });

  it('tidak menerapkan Promo untuk Paket dan mengembalikan error', () => {
    const result = buildOrderPriceSnapshot({
      servicePrice: 120000,
      serviceKind: 'package',
      promo: promo(),
      now: NOW_WITHIN_PERIOD,
      timezone: 'Asia/Makassar',
    });

    expect(result.valid).toBe(false);
    expect(result.error).toBe('Promo tidak dapat dipakai untuk Layanan Paket.');
    expect(result.snapshot).toEqual({
      promoName: null,
      discountType: null,
      discountValue: null,
      discountAmount: 0,
      finalPrice: 120000,
    });
  });

  it('tidak menerapkan Promo yang tidak berlaku hari ini', () => {
    const result = buildOrderPriceSnapshot({
      servicePrice: 50000,
      serviceKind: 'service',
      promo: promo({ validFrom: '2026-12-25', validTo: '2026-12-25' }),
      now: NOW_WITHIN_PERIOD,
      timezone: 'UTC',
    });

    expect(result.valid).toBe(false);
    expect(result.snapshot).toMatchObject({
      promoName: null,
      discountAmount: 0,
      finalPrice: 50000,
    });
  });
});

describe('daftar Promo untuk Order', () => {
  it('hanya menampilkan Promo aktif dan berlaku hari ini di zona waktu Brand', () => {
    const boundary = promo({
      id: 'promo-boundary',
      name: 'Promo Tanggal 25',
      validFrom: '2026-12-25',
      validTo: '2026-12-25',
    });
    const list = [
      promo(),
      promo({ id: 'nonaktif', active: false }),
      promo({ id: 'kedaluwarsa', validTo: '2026-12-20' }),
      boundary,
    ];

    expect(
      availablePromosForOrder({
        promos: list,
        serviceKind: 'service',
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }).map((item) => item.id),
    ).toEqual(['promo-1', 'promo-boundary']);

    expect(
      availablePromosForOrder({
        promos: list,
        serviceKind: 'service',
        now: NOW_WITHIN_PERIOD,
        timezone: 'UTC',
      }).map((item) => item.id),
    ).toEqual(['promo-1']);
  });

  it('mengembalikan daftar kosong untuk Layanan Paket', () => {
    expect(
      availablePromosForOrder({
        promos: [promo()],
        serviceKind: 'package',
        now: NOW_WITHIN_PERIOD,
        timezone: 'Asia/Makassar',
      }),
    ).toEqual([]);
  });
});

describe('label snapshot Promo', () => {
  it('menampilkan nama, tipe, dan nilai diskon snapshot', () => {
    expect(
      formatOrderPromoSnapshot({
        promoName: 'Diskon Awal Tahun',
        discountType: 'percent',
        discountValue: 10,
      }),
    ).toBe('Diskon Awal Tahun (Persen 10%)');

    expect(
      formatOrderPromoSnapshot({
        promoName: 'Potongan Nominal',
        discountType: 'amount',
        discountValue: 20000,
      }),
    ).toBe('Potongan Nominal (Nominal Rp 20.000)');
  });

  it('mengembalikan null untuk Order tanpa Promo', () => {
    expect(
      formatOrderPromoSnapshot({
        promoName: null,
        discountType: null,
        discountValue: null,
      }),
    ).toBeNull();
  });
});
