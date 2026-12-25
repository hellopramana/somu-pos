import { describe, expect, it } from 'vitest';
import {
  DISCOUNT_TYPES,
  discountTypeLabel,
  emptyPromo,
  formatPromoDiscount,
  formatPromoPeriod,
  isDiscountType,
  isPromoActiveOnDate,
  isPromoActiveToday,
  promoFromDraft,
  validatePromo,
  type Promo,
} from '../../src/lib/domain/promo';

const VALID_PROMO: Promo = {
  name: 'Diskon Awal Tahun',
  discountType: 'percent',
  discountValue: 10,
  validFrom: '2026-12-01',
  validTo: '2026-12-31',
  active: true,
};

describe('validasi Promo', () => {
  it('menerima Promo persen dan nominal yang valid', () => {
    expect(validatePromo(VALID_PROMO)).toEqual({ valid: true, errors: {} });
    expect(
      validatePromo({
        ...VALID_PROMO,
        discountType: 'amount',
        discountValue: 25000,
      }),
    ).toEqual({ valid: true, errors: {} });
  });

  it('menerima periode kosong, hanya mulai, atau hanya selesai', () => {
    for (const [validFrom, validTo] of [
      [null, null],
      ['2026-12-01', null],
      [null, '2026-12-31'],
    ] as const) {
      expect(
        validatePromo({ ...VALID_PROMO, validFrom, validTo }).valid,
      ).toBe(true);
    }
  });

  it('menolak nama kosong', () => {
    for (const name of ['', '   ']) {
      const result = validatePromo({ ...VALID_PROMO, name });
      expect(result.valid).toBe(false);
      expect(result.errors.name).toBeDefined();
    }
  });

  it('menolak tipe diskon yang tidak dikenal', () => {
    const result = validatePromo({
      ...VALID_PROMO,
      discountType: 'voucher' as Promo['discountType'],
    });

    expect(result.valid).toBe(false);
    expect(result.errors.discountType).toBeDefined();
  });

  it('menolak persen di luar 1–100 atau bukan bilangan bulat', () => {
    for (const discountValue of [0, 101, -5, 12.5, Number.NaN]) {
      const result = validatePromo({ ...VALID_PROMO, discountValue });
      expect(result.valid, String(discountValue)).toBe(false);
      expect(result.errors.discountValue, String(discountValue)).toBeDefined();
    }

    expect(validatePromo({ ...VALID_PROMO, discountValue: 1 }).valid).toBe(true);
    expect(validatePromo({ ...VALID_PROMO, discountValue: 100 }).valid).toBe(
      true,
    );
  });

  it('menolak nominal nol, negatif, atau bukan bilangan bulat', () => {
    for (const discountValue of [0, -1000, 1500.5, Number.NaN]) {
      const result = validatePromo({
        ...VALID_PROMO,
        discountType: 'amount',
        discountValue,
      });
      expect(result.valid, String(discountValue)).toBe(false);
      expect(result.errors.discountValue, String(discountValue)).toBeDefined();
    }

    expect(
      validatePromo({
        ...VALID_PROMO,
        discountType: 'amount',
        discountValue: 1,
      }).valid,
    ).toBe(true);
  });

  it('menolak tanggal mulai/selesai tidak valid dan urutan terbalik', () => {
    const invalidFrom = validatePromo({
      ...VALID_PROMO,
      validFrom: '2026-02-30',
    });
    expect(invalidFrom.valid).toBe(false);
    expect(invalidFrom.errors.validFrom).toBeDefined();

    const invalidTo = validatePromo({
      ...VALID_PROMO,
      validTo: '31-12-2026',
    });
    expect(invalidTo.valid).toBe(false);
    expect(invalidTo.errors.validTo).toBeDefined();

    const reversed = validatePromo({
      ...VALID_PROMO,
      validFrom: '2026-12-31',
      validTo: '2026-12-01',
    });
    expect(reversed.valid).toBe(false);
    expect(reversed.errors.validTo).toBeDefined();

    expect(
      validatePromo({
        ...VALID_PROMO,
        validFrom: '2026-12-31',
        validTo: '2026-12-31',
      }).valid,
    ).toBe(true);
  });

  it('merapikan nama dan tanggal kosong lewat promoFromDraft', () => {
    expect(
      promoFromDraft({
        ...VALID_PROMO,
        name: '  Diskon Awal Tahun  ',
        validFrom: '',
        validTo: '   ',
      }),
    ).toMatchObject({
      name: 'Diskon Awal Tahun',
      validFrom: null,
      validTo: null,
    });

    expect(() =>
      promoFromDraft({ ...VALID_PROMO, discountValue: 0 }),
    ).toThrow();
  });
});

describe('Promo berlaku hari ini', () => {
  it('memeriksa periode inklusif dan status aktif', () => {
    const promo = {
      active: true,
      validFrom: '2026-12-10',
      validTo: '2026-12-20',
    };

    expect(isPromoActiveOnDate(promo, '2026-12-09')).toBe(false);
    expect(isPromoActiveOnDate(promo, '2026-12-10')).toBe(true);
    expect(isPromoActiveOnDate(promo, '2026-12-15')).toBe(true);
    expect(isPromoActiveOnDate(promo, '2026-12-20')).toBe(true);
    expect(isPromoActiveOnDate(promo, '2026-12-21')).toBe(false);
    expect(isPromoActiveOnDate({ ...promo, active: false }, '2026-12-15')).toBe(
      false,
    );
  });

  it('batas kosong berarti tanpa batas', () => {
    expect(
      isPromoActiveOnDate(
        { active: true, validFrom: null, validTo: null },
        '2026-12-15',
      ),
    ).toBe(true);
    expect(
      isPromoActiveOnDate(
        { active: true, validFrom: '2026-12-10', validTo: null },
        '2030-01-01',
      ),
    ).toBe(true);
    expect(
      isPromoActiveOnDate(
        { active: true, validFrom: null, validTo: '2026-12-20' },
        '2020-01-01',
      ),
    ).toBe(true);
    expect(
      isPromoActiveOnDate(
        { active: true, validFrom: null, validTo: '2026-12-20' },
        '2026-12-21',
      ),
    ).toBe(false);
  });

  it('memakai tanggal lokal zona waktu Brand, default Asia/Makassar', () => {
    const promo = {
      active: true,
      validFrom: '2026-12-25',
      validTo: '2026-12-25',
    };
    const nearUtcMidnight = new Date('2026-12-24T17:00:00Z');

    expect(isPromoActiveToday(promo, nearUtcMidnight)).toBe(true);
    expect(isPromoActiveToday(promo, nearUtcMidnight, 'Asia/Makassar')).toBe(
      true,
    );
    expect(isPromoActiveToday(promo, nearUtcMidnight, 'UTC')).toBe(false);

    const beforeBrandMidnight = new Date('2026-12-25T16:00:00Z');
    expect(isPromoActiveToday(promo, beforeBrandMidnight, 'Asia/Makassar')).toBe(
      false,
    );
    expect(isPromoActiveToday(promo, beforeBrandMidnight, 'UTC')).toBe(true);
  });

  it('Promo nonaktif tidak pernah berlaku', () => {
    expect(
      isPromoActiveToday(
        { active: false, validFrom: null, validTo: null },
        new Date('2026-12-25T03:00:00Z'),
      ),
    ).toBe(false);
  });
});

describe('label dan format Promo', () => {
  it('menyediakan konstanta tipe diskon', () => {
    expect(DISCOUNT_TYPES).toEqual(['percent', 'amount']);
    expect(isDiscountType('percent')).toBe(true);
    expect(isDiscountType('amount')).toBe(true);
    expect(isDiscountType('voucher')).toBe(false);
    expect(discountTypeLabel('percent')).toBe('Persen');
    expect(discountTypeLabel('amount')).toBe('Nominal');
  });

  it('memformat nilai diskon persen dan nominal', () => {
    expect(
      formatPromoDiscount({ discountType: 'percent', discountValue: 10 }),
    ).toBe('10%');
    expect(
      formatPromoDiscount({ discountType: 'amount', discountValue: 25000 }),
    ).toBe('Rp 25.000');
  });

  it('memformat periode tampilan singkat', () => {
    expect(
      formatPromoPeriod({ validFrom: null, validTo: null }),
    ).toBe('Tanpa batas waktu');
    expect(
      formatPromoPeriod({ validFrom: '2026-12-01', validTo: null }),
    ).toBe('Mulai 1 Desember 2026');
    expect(
      formatPromoPeriod({ validFrom: null, validTo: '2026-12-31' }),
    ).toBe('Sampai 31 Desember 2026');
    expect(
      formatPromoPeriod({ validFrom: '2026-12-01', validTo: '2026-12-31' }),
    ).toBe('1 Desember 2026 – 31 Desember 2026');
  });

  it('Promo kosong default aktif dan tipe persen', () => {
    expect(emptyPromo()).toMatchObject({
      name: '',
      discountType: 'percent',
      validFrom: null,
      validTo: null,
      active: true,
    });
  });
});
