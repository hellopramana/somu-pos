import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ORDER_SERVICE_KIND,
  ORDER_STATUSES,
  calculateEstimatedCompletionDate,
  calculateGroupBilling,
  defaultEstimatedCompletionDate,
  filterOrders,
  formatOrderId,
  isBillableOrder,
  localDateInTimeZone,
  orderServiceKind,
  validateOrderIntake,
  validateOrderServiceKind,
  type Order,
  type OrderIntakeDraft,
  type OrderIntakeRules,
} from '../../src/lib/domain/order';

describe('isBillableOrder', () => {
  it('mengecualikan Order Dibatalkan dari perhitungan tagihan', () => {
    expect(isBillableOrder({ status: 'Baru' })).toBe(true);
    expect(isBillableOrder({ status: 'Diproses' })).toBe(true);
    expect(isBillableOrder({ status: 'Siap Diambil / Diantar' })).toBe(true);
    expect(isBillableOrder({ status: 'Selesai' })).toBe(true);
    expect(isBillableOrder({ status: 'Dibatalkan' })).toBe(false);
  });
});

const VALID_DRAFT: OrderIntakeDraft = {
  serviceId: 'service-1',
  material: 'kanvas',
  brandModel: 'Converse All Star',
  looseSole: false,
  initialCondition: 'Noda di bagian upper, tidak ada robekan.',
  riskApproved: true,
  notes: '',
  estimatedCompletionDate: '2026-12-29',
};

const RULES: OrderIntakeRules = {
  rejectedMaterials: ['suede', 'nubuck', 'kulit premium'],
  noLooseSole: true,
};

describe('format ID Order', () => {
  it('membuat format PREFIX-YYMMDD-NNN dengan nomor urut 3 digit', () => {
    expect(formatOrderId('SOMU', '2026-12-24', 1)).toBe('SOMU-261224-001');
    expect(formatOrderId('SOMU', '2026-12-24', 12)).toBe('SOMU-261224-012');
    expect(formatOrderId('BRAND1', '2027-01-05', 1234)).toBe(
      'BRAND1-270105-1234',
    );
  });

  it('merapikan spasi prefix dan menolak input tidak valid', () => {
    expect(formatOrderId(' SOMU ', '2026-12-24', 7)).toBe('SOMU-261224-007');
    expect(() => formatOrderId('SOMU-1', '2026-12-24', 1)).toThrow();
    expect(() => formatOrderId('SOMU', '2026-02-30', 1)).toThrow();
    expect(() => formatOrderId('SOMU', '2026-12-24', 0)).toThrow();
  });

  it('menentukan tanggal lokal Brand dari zona waktu', () => {
    const instant = new Date('2026-12-24T17:00:00Z');
    expect(localDateInTimeZone(instant, 'Asia/Makassar')).toBe('2026-12-25');
    expect(localDateInTimeZone(instant, 'UTC')).toBe('2026-12-24');
  });
});

describe('perhitungan Estimasi selesai', () => {
  it('menambahkan batas maksimum hari Layanan ke tanggal Order', () => {
    expect(calculateEstimatedCompletionDate('2026-12-24', 4, false)).toBe(
      '2026-12-28',
    );
  });

  it('menambah 1 hari saat musim hujan aktif', () => {
    expect(calculateEstimatedCompletionDate('2026-12-24', 4, true)).toBe(
      '2026-12-29',
    );
  });

  it('menghitung lintas bulan dan tahun dengan benar', () => {
    expect(calculateEstimatedCompletionDate('2026-12-30', 4, false)).toBe(
      '2027-01-03',
    );
    expect(calculateEstimatedCompletionDate('2026-02-27', 2, false)).toBe(
      '2026-03-01',
    );
  });

  it('memakai tanggal lokal zona waktu Brand sebagai tanggal Order', () => {
    const now = new Date('2026-12-24T17:00:00Z');

    expect(
      defaultEstimatedCompletionDate({
        now,
        timezone: 'Asia/Makassar',
        maxDays: 3,
        rainSeasonEnabled: false,
      }),
    ).toBe('2026-12-28');

    expect(
      defaultEstimatedCompletionDate({
        now,
        timezone: 'Asia/Makassar',
        maxDays: 3,
        rainSeasonEnabled: true,
      }),
    ).toBe('2026-12-29');
  });

  it('tetap menerima Estimasi selesai yang diedit manual', () => {
    const result = validateOrderIntake(
      { ...VALID_DRAFT, estimatedCompletionDate: '2027-01-15' },
      RULES,
    );

    expect(result.valid).toBe(true);
  });

  it('menolak Estimasi hari Layanan yang tidak valid', () => {
    expect(() => calculateEstimatedCompletionDate('2026-12-24', 0, false)).toThrow();
    expect(() => calculateEstimatedCompletionDate('2026-12-24', 1.5, false)).toThrow();
  });
});

describe('validasi intake Order', () => {
  it('menerima intake yang lengkap dan valid', () => {
    expect(validateOrderIntake(VALID_DRAFT, RULES)).toEqual({
      valid: true,
      errors: {},
    });
  });

  it('mewajibkan field wajib dan persetujuan risiko', () => {
    const result = validateOrderIntake(
      {
        ...VALID_DRAFT,
        serviceId: ' ',
        material: '',
        initialCondition: '   ',
        riskApproved: false,
        estimatedCompletionDate: '',
      },
      RULES,
    );

    expect(result.valid).toBe(false);
    expect(result.errors.serviceId).toBeDefined();
    expect(result.errors.material).toBeDefined();
    expect(result.errors.initialCondition).toBeDefined();
    expect(result.errors.riskApproved).toBeDefined();
    expect(result.errors.estimatedCompletionDate).toBeDefined();
  });

  it('memblokir bahan yang ada di daftar bahan ditolak secara case-insensitive', () => {
    const result = validateOrderIntake(
      { ...VALID_DRAFT, material: '  Suede  ' },
      RULES,
    );

    expect(result.valid).toBe(false);
    expect(result.errors.material).toBeDefined();

    expect(
      validateOrderIntake({ ...VALID_DRAFT, material: 'KULIT PREMIUM' }, RULES)
        .valid,
    ).toBe(false);

    expect(
      validateOrderIntake(
        { ...VALID_DRAFT, material: 'Suede (kulit)' },
        RULES,
      ).valid,
    ).toBe(false);

    expect(
      validateOrderIntake({ ...VALID_DRAFT, material: 'kanvas' }, RULES).valid,
    ).toBe(true);
  });

  it('memblokir sol lepas hanya bila Brand melarang sol lepas', () => {
    const blocked = validateOrderIntake(
      { ...VALID_DRAFT, looseSole: true },
      RULES,
    );
    expect(blocked.valid).toBe(false);
    expect(blocked.errors.looseSole).toBeDefined();

    const allowed = validateOrderIntake(
      { ...VALID_DRAFT, looseSole: true },
      { ...RULES, noLooseSole: false },
    );
    expect(allowed.valid).toBe(true);
  });

  it('memvalidasi intake tanpa nilai sepatu', () => {
    expect(VALID_DRAFT).not.toHaveProperty('shoeValue');

    const legacy = { ...VALID_DRAFT, shoeValue: -1 } as OrderIntakeDraft;
    const result = validateOrderIntake(legacy, RULES);
    expect(result).toEqual({ valid: true, errors: {} });
    expect(result.errors).not.toHaveProperty('shoeValue');
  });

  it('menerima merek/model kosong karena opsional', () => {
    expect(
      validateOrderIntake({ ...VALID_DRAFT, brandModel: '' }, RULES).valid,
    ).toBe(true);
  });
});

describe('aturan total tagihan dan gratis ongkir Grup pickup', () => {
  it('menagih Ongkir normal bila total Layanan di bawah batas gratis', () => {
    expect(
      calculateGroupBilling({
        finalPrices: [50000],
        normalOngkir: 15000,
        freeShippingMin: 100000,
      }),
    ).toEqual({
      totalFinalPrice: 50000,
      freeShipping: false,
      ongkir: 15000,
      totalTagihan: 65000,
    });
  });

  it('membebaskan Ongkir bila total Layanan mencapai batas gratis sebelum Ongkir', () => {
    expect(
      calculateGroupBilling({
        finalPrices: [50000, 50000],
        normalOngkir: 20000,
        freeShippingMin: 100000,
      }),
    ).toEqual({
      totalFinalPrice: 100000,
      freeShipping: true,
      ongkir: 0,
      totalTagihan: 100000,
    });
  });

  it('membebaskan Ongkir saat batas gratis nol', () => {
    expect(
      calculateGroupBilling({
        finalPrices: [50000],
        normalOngkir: 15000,
        freeShippingMin: 0,
      }),
    ).toEqual({
      totalFinalPrice: 50000,
      freeShipping: true,
      ongkir: 0,
      totalTagihan: 50000,
    });
  });

  it('mengembalikan Ongkir normal saat total Layanan turun di bawah batas', () => {
    const free = calculateGroupBilling({
      finalPrices: [50000, 50000],
      normalOngkir: 20000,
      freeShippingMin: 100000,
    });
    expect(free.ongkir).toBe(0);

    const below = calculateGroupBilling({
      finalPrices: [50000],
      normalOngkir: 20000,
      freeShippingMin: 100000,
    });
    expect(below.freeShipping).toBe(false);
    expect(below.ongkir).toBe(20000);
    expect(below.totalTagihan).toBe(70000);
  });

  it('menagih Rp0 Ongkir untuk Grup pickup tanpa antar jemput', () => {
    expect(
      calculateGroupBilling({
        finalPrices: [50000, 70000],
        normalOngkir: 0,
        freeShippingMin: 100000,
      }),
    ).toEqual({
      totalFinalPrice: 120000,
      freeShipping: true,
      ongkir: 0,
      totalTagihan: 120000,
    });

    expect(
      calculateGroupBilling({
        finalPrices: [50000],
        normalOngkir: 0,
        freeShippingMin: 100000,
      }),
    ).toMatchObject({
      totalFinalPrice: 50000,
      ongkir: 0,
      totalTagihan: 50000,
    });
  });

  it('memakai harga akhir Order untuk total tagihan dan batas gratis ongkir', () => {
    const orders = [
      { status: 'Baru' as const, servicePrice: 100000, finalPrice: 90000 },
      { status: 'Diproses' as const, servicePrice: 50000, finalPrice: 40000 },
      { status: 'Dibatalkan' as const, servicePrice: 70000, finalPrice: 60000 },
    ];
    const finalPrices = orders
      .filter(isBillableOrder)
      .map((order) => order.finalPrice);

    expect(finalPrices).toEqual([90000, 40000]);
    expect(
      calculateGroupBilling({
        finalPrices,
        normalOngkir: 15000,
        freeShippingMin: 130000,
      }),
    ).toEqual({
      totalFinalPrice: 130000,
      freeShipping: true,
      ongkir: 0,
      totalTagihan: 130000,
    });
    expect(
      calculateGroupBilling({
        finalPrices: [90000],
        normalOngkir: 15000,
        freeShippingMin: 100000,
      }),
    ).toEqual({
      totalFinalPrice: 90000,
      freeShipping: false,
      ongkir: 15000,
      totalTagihan: 105000,
    });
  });
});

describe('snapshot jenis Layanan di Order', () => {
  it('menerima snapshot jenis Layanan biasa dan Paket', () => {
    expect(validateOrderServiceKind('service')).toEqual({ valid: true });
    expect(validateOrderServiceKind('package')).toEqual({ valid: true });
  });

  it('menolak snapshot jenis Layanan yang tidak valid', () => {
    const result = validateOrderServiceKind('bundle');
    expect(result.valid).toBe(false);
    expect(result.error).toBeDefined();
  });

  it('default Order lama bernilai Layanan biasa dan nilai lama dinormalkan', () => {
    expect(DEFAULT_ORDER_SERVICE_KIND).toBe('service');
    expect(orderServiceKind(undefined)).toBe('service');
    expect(orderServiceKind('')).toBe('service');
    expect(orderServiceKind('package')).toBe('package');
  });
});

describe('pencarian dan filter Order', () => {
  const ORDERS: Order[] = [
    {
      id: 'SOMU-261224-001',
      pickupGroupId: 'group-1',
      serviceName: 'Standard Clean',
      servicePrice: 50000,
      serviceKind: 'service',
      promoName: null,
      discountType: null,
      discountValue: null,
      discountAmount: 0,
      finalPrice: 50000,
      material: 'kanvas',
      brandModel: '',
      looseSole: false,
      initialCondition: 'Noda ringan',
      shoeValue: 300000,
      riskApproved: true,
      notes: '',
      estimatedCompletionDate: '2026-12-27',
      status: 'Baru',
      customerName: 'Budi Santoso',
    },
    {
      id: 'SOMU-261224-002',
      pickupGroupId: 'group-2',
      serviceName: 'Deep Clean',
      servicePrice: 70000,
      serviceKind: 'package',
      promoName: null,
      discountType: null,
      discountValue: null,
      discountAmount: 0,
      finalPrice: 70000,
      material: 'mesh',
      brandModel: '',
      looseSole: false,
      initialCondition: 'Noda berat',
      shoeValue: 500000,
      riskApproved: true,
      notes: '',
      estimatedCompletionDate: '2026-12-28',
      status: 'Diproses',
      customerName: 'Sari Dewi',
    },
  ];

  it('mencari berdasarkan ID Order, nama Pelanggan, dan Layanan', () => {
    expect(filterOrders(ORDERS, { query: '261224-002' }).map((o) => o.id)).toEqual([
      'SOMU-261224-002',
    ]);
    expect(filterOrders(ORDERS, { query: 'budi' }).map((o) => o.id)).toEqual([
      'SOMU-261224-001',
    ]);
    expect(filterOrders(ORDERS, { query: 'deep clean' }).map((o) => o.id)).toEqual([
      'SOMU-261224-002',
    ]);
  });

  it('memfilter berdasarkan Status order dan menggabungkan pencarian', () => {
    expect(filterOrders(ORDERS, { status: 'Baru' }).map((o) => o.id)).toEqual([
      'SOMU-261224-001',
    ]);
    expect(
      filterOrders(ORDERS, { query: 'sari', status: 'Baru' }),
    ).toHaveLength(0);
    expect(ORDER_STATUSES).toContain('Siap Diambil / Diantar');
  });
});
