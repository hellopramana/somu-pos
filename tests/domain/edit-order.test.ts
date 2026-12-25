import { describe, expect, it } from 'vitest';
import {
  SNAPSHOT_PROMO_ID,
  SNAPSHOT_SERVICE_ID,
  buildEditOrderPayload,
  buildEditOrderPriceSnapshot,
  calculateEditPickupPricing,
  editPromoOptions,
  multiOrderGroupWarningMessage,
  normalizeEditPickupDraft,
  orderPromoSnapshotFromOrder,
  orderServiceSnapshot,
  pickupGroupSharedFieldsChanged,
  recalculateEditedOrderGroupBilling,
  resolveEditOrderPromoChoice,
  resolveEditOrderService,
  shouldWarnMultiOrderGroupEdit,
  validateEditOrder,
  type EditOrderPayloadInput,
  type EditOrderSourceOrder,
} from '../../src/lib/domain/edit-order';
import type { Order, OrderIntakeDraft } from '../../src/lib/domain/order';
import type { Promo } from '../../src/lib/domain/promo';
import {
  EARTH_RADIUS_KM,
  type DeliveryRules,
  type GeoPoint,
  type PickupGroupDraft,
} from '../../src/lib/domain/pickup';
import type { Service } from '../../src/lib/domain/service';

const ORIGIN: GeoPoint = { latitude: -8.7205, longitude: 115.1755 };
const KM_PER_DEGREE_LATITUDE = (EARTH_RADIUS_KM * Math.PI) / 180;

function pointNorth(km: number): GeoPoint {
  return {
    latitude: ORIGIN.latitude + km / KM_PER_DEGREE_LATITUDE,
    longitude: ORIGIN.longitude,
  };
}

const NEAR_POINT = pointNorth(2);
const FAR_POINT = pointNorth(5.1);

const DELIVERY_RULES: DeliveryRules = {
  courierRadiusKm: 5,
  courierBaseKm: 3,
  courierBaseFee: 10000,
  courierPerKmFee: 5000,
  freeShippingMin: 100000,
};

const ORDER_RULES = {
  rejectedMaterials: ['suede', 'kulit premium'],
  noLooseSole: true,
};

const NOW = new Date('2026-12-24T17:00:00Z');
const TIMEZONE = 'Asia/Makassar';

const ORDER_WITH_PROMO: EditOrderSourceOrder = {
  serviceName: 'Standard Clean',
  servicePrice: 50000,
  serviceKind: 'service',
  promoName: 'Diskon Lama',
  discountType: 'percent',
  discountValue: 10,
};

const ORDER_NO_PROMO: EditOrderSourceOrder = {
  ...ORDER_WITH_PROMO,
  promoName: null,
  discountType: null,
  discountValue: null,
};

const SERVICES: Service[] = [
  {
    id: 'service-1',
    kind: 'service',
    name: 'Standard Clean',
    price: 60000,
    minDays: 2,
    maxDays: 3,
    description: '',
  },
  {
    id: 'service-2',
    kind: 'package',
    name: 'Paket Hemat',
    price: 120000,
    minDays: 3,
    maxDays: 4,
    description: '',
  },
  {
    id: 'service-3',
    kind: 'service',
    name: 'Deep Clean',
    price: 80000,
    minDays: 3,
    maxDays: 5,
    description: '',
  },
];

const ACTIVE_PROMO: Promo = {
  id: 'promo-active',
  name: 'Promo Akhir Tahun',
  discountType: 'percent',
  discountValue: 20,
  validFrom: '2026-12-01',
  validTo: '2026-12-31',
  active: true,
};

const BIG_AMOUNT_PROMO: Promo = {
  id: 'promo-big',
  name: 'Potongan Besar',
  discountType: 'amount',
  discountValue: 200000,
  validFrom: null,
  validTo: null,
  active: true,
};

const EXPIRED_PROMO: Promo = {
  id: 'promo-expired',
  name: 'Promo Kedaluwarsa',
  discountType: 'percent',
  discountValue: 15,
  validFrom: '2026-12-01',
  validTo: '2026-12-20',
  active: true,
};

const INACTIVE_PROMO: Promo = {
  id: 'promo-old',
  name: 'Diskon Lama',
  discountType: 'percent',
  discountValue: 10,
  validFrom: '2026-12-01',
  validTo: '2026-12-31',
  active: false,
};

const PROMOS: Promo[] = [
  ACTIVE_PROMO,
  BIG_AMOUNT_PROMO,
  EXPIRED_PROMO,
  INACTIVE_PROMO,
];

const PICKUP_ANTAR: PickupGroupDraft = {
  customerId: 'customer-1',
  pickupMode: 'antar_jemput',
  address: 'Jalan Contoh No. 1',
  latitude: NEAR_POINT.latitude,
  longitude: NEAR_POINT.longitude,
  pickupDate: '2026-12-25',
  pickupTime: '09:30',
  radiusOverride: false,
  overrideNote: '',
};

const PICKUP_TANPA: PickupGroupDraft = {
  customerId: 'customer-1',
  pickupMode: 'tanpa_antar_jemput',
  address: '',
  latitude: null,
  longitude: null,
  pickupDate: '',
  pickupTime: null,
  radiusOverride: false,
  overrideNote: '',
};

const INTAKE: OrderIntakeDraft = {
  serviceId: SNAPSHOT_SERVICE_ID,
  material: 'Kanvas',
  brandModel: 'Nike Air Force 1',
  looseSole: false,
  initialCondition: 'Noda ringan di ujung',
  riskApproved: true,
  notes: 'Hati-hati bagian tumit',
  estimatedCompletionDate: '2026-12-28',
};

const GROUP_ORDERS: Array<Pick<Order, 'id' | 'status' | 'finalPrice'>> = [
  { id: 'ORDER-1', status: 'Baru', finalPrice: 50000 },
  { id: 'ORDER-2', status: 'Diproses', finalPrice: 30000 },
  { id: 'ORDER-3', status: 'Dibatalkan', finalPrice: 90000 },
];

function validationInput(
  overrides: Partial<Parameters<typeof validateEditOrder>[0]> = {},
): Parameters<typeof validateEditOrder>[0] {
  return {
    order: ORDER_NO_PROMO,
    customerId: 'customer-1',
    pickup: PICKUP_ANTAR,
    serviceId: 'service-1',
    promoId: '',
    intake: INTAKE,
    services: SERVICES,
    promos: PROMOS,
    orderRules: ORDER_RULES,
    now: NOW,
    timezone: TIMEZONE,
    ...overrides,
  };
}

function payloadInput(
  overrides: Partial<EditOrderPayloadInput> = {},
): EditOrderPayloadInput {
  return {
    order: ORDER_NO_PROMO,
    customerId: 'customer-1',
    pickup: PICKUP_ANTAR,
    serviceId: 'service-1',
    promoId: '',
    intake: INTAKE,
    services: SERVICES,
    promos: PROMOS,
    origin: ORIGIN,
    rules: { ...DELIVERY_RULES, freeShippingMin: 150000 },
    groupOrders: GROUP_ORDERS,
    editedOrderId: 'ORDER-1',
    freeShippingMin: 150000,
    now: NOW,
    timezone: TIMEZONE,
    ...overrides,
  };
}

describe('snapshot Layanan dan Promo Order lama', () => {
  it('mengambil snapshot Layanan lama walau harga Layanan di Pengaturan berubah', () => {
    expect(orderServiceSnapshot(ORDER_WITH_PROMO)).toEqual({
      source: 'snapshot',
      name: 'Standard Clean',
      price: 50000,
      kind: 'service',
    });
    expect(
      resolveEditOrderService({
        order: ORDER_WITH_PROMO,
        serviceId: SNAPSHOT_SERVICE_ID,
        services: SERVICES,
      }),
    ).toEqual({
      valid: true,
      service: {
        source: 'snapshot',
        name: 'Standard Clean',
        price: 50000,
        kind: 'service',
      },
    });
  });

  it('mengambil Layanan/Paket terpilih dengan nama, harga, dan jenis terbaru', () => {
    expect(
      resolveEditOrderService({
        order: ORDER_WITH_PROMO,
        serviceId: 'service-2',
        services: SERVICES,
      }),
    ).toEqual({
      valid: true,
      service: {
        source: 'service',
        name: 'Paket Hemat',
        price: 120000,
        kind: 'package',
      },
    });
  });

  it('menolak Layanan kosong atau yang tidak ditemukan', () => {
    expect(
      resolveEditOrderService({
        order: ORDER_WITH_PROMO,
        serviceId: ' ',
        services: SERVICES,
      }),
    ).toEqual({
      valid: false,
      error: 'Layanan wajib dipilih.',
      service: null,
    });
    expect(
      resolveEditOrderService({
        order: ORDER_WITH_PROMO,
        serviceId: 'service-hilang',
        services: SERVICES,
      }),
    ).toEqual({
      valid: false,
      error: 'Layanan yang dipilih tidak ditemukan.',
      service: null,
    });
  });

  it('mengambil snapshot Promo lama dari Order', () => {
    expect(orderPromoSnapshotFromOrder(ORDER_WITH_PROMO)).toEqual({
      promoName: 'Diskon Lama',
      discountType: 'percent',
      discountValue: 10,
    });
    expect(orderPromoSnapshotFromOrder(ORDER_NO_PROMO)).toBeNull();
    expect(
      orderPromoSnapshotFromOrder({
        promoName: 'Promo Rusak',
        discountType: null,
        discountValue: 10,
      }),
    ).toBeNull();
  });
});

describe('pilihan Promo saat mengubah Order', () => {
  it('menampilkan Tanpa promo, snapshot Promo lama, dan Promo aktif yang berlaku hari ini', () => {
    const options = editPromoOptions({
      order: ORDER_WITH_PROMO,
      promos: PROMOS,
      serviceKind: 'service',
      now: NOW,
      timezone: TIMEZONE,
    });

    expect(options.map((option) => option.id)).toEqual([
      '',
      SNAPSHOT_PROMO_ID,
      'promo-active',
      'promo-big',
    ]);
    expect(options[0]).toEqual({
      id: '',
      label: 'Tanpa promo',
      source: 'none',
    });
    expect(options[1].source).toBe('snapshot');
    expect(options[1].label).toContain('Pertahankan snapshot');
    expect(options[1].label).toContain('Diskon Lama');
    expect(options[1].label).toContain('10%');
  });

  it('tetap menampilkan snapshot Promo lama walau Promo sudah nonaktif atau dihapus', () => {
    const options = editPromoOptions({
      order: ORDER_WITH_PROMO,
      promos: [],
      serviceKind: 'service',
      now: NOW,
      timezone: TIMEZONE,
    });

    expect(options.map((option) => option.id)).toEqual([
      '',
      SNAPSHOT_PROMO_ID,
    ]);
  });

  it('tidak menampilkan Promo apa pun untuk Layanan Paket', () => {
    expect(
      editPromoOptions({
        order: ORDER_WITH_PROMO,
        promos: PROMOS,
        serviceKind: 'package',
        now: NOW,
        timezone: TIMEZONE,
      }),
    ).toEqual([
      {
        id: '',
        label: 'Tanpa promo (tidak berlaku untuk Paket)',
        source: 'none',
      },
    ]);
  });

  it('menerima Promo aktif yang berlaku hari ini', () => {
    expect(
      resolveEditOrderPromoChoice({
        order: ORDER_NO_PROMO,
        promoId: 'promo-active',
        promos: PROMOS,
        serviceKind: 'service',
        now: NOW,
        timezone: TIMEZONE,
      }),
    ).toEqual({
      valid: true,
      selection: { source: 'active', promo: ACTIVE_PROMO },
    });
  });

  it('menolak Promo nonaktif atau di luar periode saat dipilih sebagai Promo aktif', () => {
    for (const promoId of ['promo-old', 'promo-expired']) {
      const result = resolveEditOrderPromoChoice({
        order: ORDER_NO_PROMO,
        promoId,
        promos: PROMOS,
        serviceKind: 'service',
        now: NOW,
        timezone: TIMEZONE,
      });

      expect(result.valid).toBe(false);
      expect(result.error).toContain('tidak aktif');
      expect(result.selection).toEqual({ source: 'none' });
    }
  });

  it('mempertahankan snapshot Promo lama/nonaktif sebagai pilihan yang valid', () => {
    const result = resolveEditOrderPromoChoice({
      order: ORDER_WITH_PROMO,
      promoId: SNAPSHOT_PROMO_ID,
      promos: [INACTIVE_PROMO],
      serviceKind: 'service',
      now: NOW,
      timezone: TIMEZONE,
    });

    expect(result).toEqual({
      valid: true,
      selection: {
        source: 'snapshot',
        snapshot: {
          promoName: 'Diskon Lama',
          discountType: 'percent',
          discountValue: 10,
        },
      },
    });
  });

  it('menolak mempertahankan snapshot bila Order tidak punya snapshot Promo', () => {
    const result = resolveEditOrderPromoChoice({
      order: ORDER_NO_PROMO,
      promoId: SNAPSHOT_PROMO_ID,
      promos: [],
      serviceKind: 'service',
      now: NOW,
      timezone: TIMEZONE,
    });

    expect(result.valid).toBe(false);
    expect(result.error).toContain('snapshot Promo');
  });

  it('melarang Promo apa pun untuk Layanan Paket, termasuk snapshot lama', () => {
    for (const promoId of ['', 'promo-active', SNAPSHOT_PROMO_ID]) {
      const result = resolveEditOrderPromoChoice({
        order: ORDER_WITH_PROMO,
        promoId,
        promos: PROMOS,
        serviceKind: 'package',
        now: NOW,
        timezone: TIMEZONE,
      });

      if (!promoId) {
        expect(result).toEqual({
          valid: true,
          selection: { source: 'none' },
        });
      } else {
        expect(result).toEqual({
          valid: false,
          error: 'Promo tidak dapat dipakai untuk Layanan Paket.',
          selection: { source: 'none' },
        });
      }
    }
  });

  it('menerima Tanpa promo', () => {
    expect(
      resolveEditOrderPromoChoice({
        order: ORDER_WITH_PROMO,
        promoId: '',
        promos: PROMOS,
        serviceKind: 'service',
        now: NOW,
        timezone: TIMEZONE,
      }),
    ).toEqual({
      valid: true,
      selection: { source: 'none' },
    });
  });
});

describe('snapshot harga akhir saat mengubah Order', () => {
  it('menghitung Diskon snapshot Promo lama terhadap harga Layanan baru', () => {
    expect(
      buildEditOrderPriceSnapshot({
        service: {
          source: 'service',
          name: 'Deep Clean',
          price: 80000,
          kind: 'service',
        },
        promo: {
          source: 'snapshot',
          snapshot: {
            promoName: 'Diskon Lama',
            discountType: 'percent',
            discountValue: 10,
          },
        },
        now: NOW,
        timezone: TIMEZONE,
      }),
    ).toEqual({
      valid: true,
      snapshot: {
        promoName: 'Diskon Lama',
        discountType: 'percent',
        discountValue: 10,
        discountAmount: 8000,
        finalPrice: 72000,
      },
    });
  });

  it('membatasi nilai Diskon nominal agar tidak melebihi harga Layanan', () => {
    const snapshot = buildEditOrderPriceSnapshot({
      service: {
        source: 'service',
        name: 'Standard Clean',
        price: 60000,
        kind: 'service',
      },
      promo: { source: 'active', promo: BIG_AMOUNT_PROMO },
      now: NOW,
      timezone: TIMEZONE,
    });

    expect(snapshot).toEqual({
      valid: true,
      snapshot: {
        promoName: 'Potongan Besar',
        discountType: 'amount',
        discountValue: 200000,
        discountAmount: 60000,
        finalPrice: 0,
      },
    });

    expect(
      buildEditOrderPriceSnapshot({
        service: {
          source: 'service',
          name: 'Standard Clean',
          price: 60000,
          kind: 'service',
        },
        promo: {
          source: 'snapshot',
          snapshot: {
            promoName: 'Potongan Lama',
            discountType: 'amount',
            discountValue: 100000,
          },
        },
        now: NOW,
        timezone: TIMEZONE,
      }).snapshot,
    ).toMatchObject({
      discountAmount: 60000,
      finalPrice: 0,
    });
  });

  it('menolak Promo untuk Layanan Paket', () => {
    const result = buildEditOrderPriceSnapshot({
      service: {
        source: 'service',
        name: 'Paket Hemat',
        price: 120000,
        kind: 'package',
      },
      promo: { source: 'active', promo: ACTIVE_PROMO },
      now: NOW,
      timezone: TIMEZONE,
    });

    expect(result.valid).toBe(false);
    expect(result.error).toBe('Promo tidak dapat dipakai untuk Layanan Paket.');
    expect(result.snapshot).toMatchObject({
      promoName: null,
      discountAmount: 0,
      finalPrice: 120000,
    });
  });
});

describe('validasi Ubah Order lengkap', () => {
  it('menerima perubahan valid dengan antar jemput', () => {
    expect(validateEditOrder(validationInput())).toEqual({
      valid: true,
      customerErrors: {},
      pickupErrors: {},
      orderErrors: {},
    });
  });

  it('menerima perubahan valid dengan tanpa antar jemput dan membersihkan sisa alamat lama', () => {
    expect(
      validateEditOrder(
        validationInput({
          pickup: {
            ...PICKUP_ANTAR,
            pickupMode: 'tanpa_antar_jemput',
          },
        }),
      ),
    ).toEqual({
      valid: true,
      customerErrors: {},
      pickupErrors: {},
      orderErrors: {},
    });
  });

  it('mewajibkan Pelanggan dipilih', () => {
    const result = validateEditOrder(validationInput({ customerId: '   ' }));

    expect(result.valid).toBe(false);
    expect(result.customerErrors.customerId).toBeDefined();
  });

  it('memvalidasi alamat, koordinat, jadwal, dan override antar jemput', () => {
    const result = validateEditOrder(
      validationInput({
        pickup: {
          ...PICKUP_ANTAR,
          address: '',
          latitude: null,
          longitude: null,
          pickupDate: '',
          pickupTime: '25:99',
          radiusOverride: true,
          overrideNote: ' ',
        },
      }),
    );

    expect(result.valid).toBe(false);
    expect(result.pickupErrors.address).toBeDefined();
    expect(result.pickupErrors.latitude).toBeDefined();
    expect(result.pickupErrors.pickupDate).toBeDefined();
    expect(result.pickupErrors.pickupTime).toBeDefined();
    expect(result.pickupErrors.overrideNote).toBeDefined();
  });

  it('memvalidasi intake: bahan ditolak, sol lepas, risiko, dan tanggal Estimasi selesai', () => {
    const result = validateEditOrder(
      validationInput({
        intake: {
          ...INTAKE,
          material: '  Suede  ',
          looseSole: true,
          initialCondition: '',
          riskApproved: false,
          estimatedCompletionDate: '2026-02-30',
        },
      }),
    );

    expect(result.valid).toBe(false);
    expect(result.orderErrors.material).toBeDefined();
    expect(result.orderErrors.looseSole).toBeDefined();
    expect(result.orderErrors.initialCondition).toBeDefined();
    expect(result.orderErrors.riskApproved).toBeDefined();
    expect(result.orderErrors.estimatedCompletionDate).toBeDefined();
    expect(result.orderErrors).not.toHaveProperty('shoeValue');
  });

  it('menolak Layanan yang tidak ditemukan', () => {
    const result = validateEditOrder(
      validationInput({ serviceId: 'service-hilang' }),
    );

    expect(result.valid).toBe(false);
    expect(result.orderErrors.serviceId).toBe(
      'Layanan yang dipilih tidak ditemukan.',
    );
  });

  it('menerima pertahankan snapshot Promo lama walau Promo sudah nonaktif', () => {
    const result = validateEditOrder(
      validationInput({
        order: ORDER_WITH_PROMO,
        promoId: SNAPSHOT_PROMO_ID,
        promos: [INACTIVE_PROMO],
      }),
    );

    expect(result).toEqual({
      valid: true,
      customerErrors: {},
      pickupErrors: {},
      orderErrors: {},
    });
  });

  it('menolak Promo untuk Layanan Paket', () => {
    const withActive = validateEditOrder(
      validationInput({
        serviceId: 'service-2',
        promoId: 'promo-active',
      }),
    );
    expect(withActive.valid).toBe(false);
    expect(withActive.promoError).toBe(
      'Promo tidak dapat dipakai untuk Layanan Paket.',
    );

    const withSnapshot = validateEditOrder(
      validationInput({
        order: ORDER_WITH_PROMO,
        serviceId: 'service-2',
        promoId: SNAPSHOT_PROMO_ID,
      }),
    );
    expect(withSnapshot.valid).toBe(false);
    expect(withSnapshot.promoError).toBe(
      'Promo tidak dapat dipakai untuk Layanan Paket.',
    );

    const packageWithoutPromo = validateEditOrder(
      validationInput({
        serviceId: 'service-2',
        promoId: '',
      }),
    );
    expect(packageWithoutPromo.valid).toBe(true);
  });

  it('menolak Promo aktif yang tidak berlaku hari ini', () => {
    const result = validateEditOrder(
      validationInput({
        promoId: 'promo-expired',
      }),
    );

    expect(result.valid).toBe(false);
    expect(result.promoError).toBe(
      'Promo yang dipilih tidak aktif atau tidak berlaku hari ini.',
    );
  });

  it('menggabungkan error Pelanggan, antar jemput, dan intake', () => {
    const result = validateEditOrder(
      validationInput({
        customerId: '',
        pickup: {
          ...PICKUP_ANTAR,
          address: '',
          latitude: null,
          longitude: null,
          pickupDate: '',
        },
        serviceId: 'service-hilang',
        intake: { ...INTAKE, material: 'kulit premium' },
        promoId: 'promo-expired',
      }),
    );

    expect(result.valid).toBe(false);
    expect(result.customerErrors.customerId).toBeDefined();
    expect(result.pickupErrors.address).toBeDefined();
    expect(result.pickupErrors.latitude).toBeDefined();
    expect(result.pickupErrors.pickupDate).toBeDefined();
    expect(result.orderErrors.serviceId).toBeDefined();
    expect(result.orderErrors.material).toBeDefined();
    expect(result.promoError).toBeDefined();
  });

  it('menormalkan mode tanpa antar jemput dengan mengosongkan field jemput', () => {
    expect(
      normalizeEditPickupDraft({
        ...PICKUP_ANTAR,
        pickupMode: 'tanpa_antar_jemput',
        customerId: ' customer-1 ',
      }),
    ).toEqual({
      customerId: 'customer-1',
      pickupMode: 'tanpa_antar_jemput',
      address: '',
      latitude: null,
      longitude: null,
      pickupDate: '',
      pickupTime: null,
      radiusOverride: false,
      overrideNote: '',
    });
  });

  it('merapikan input antar jemput yang valid', () => {
    expect(
      normalizeEditPickupDraft({
        ...PICKUP_ANTAR,
        customerId: ' customer-1 ',
        address: '  Jalan Baru No. 2  ',
        pickupTime: '  ',
        radiusOverride: false,
        overrideNote: 'Catatan lama',
      }),
    ).toEqual({
      customerId: 'customer-1',
      pickupMode: 'antar_jemput',
      address: 'Jalan Baru No. 2',
      latitude: NEAR_POINT.latitude,
      longitude: NEAR_POINT.longitude,
      pickupDate: '2026-12-25',
      pickupTime: null,
      radiusOverride: false,
      overrideNote: '',
    });
  });
});

describe('perhitungan jarak, Ongkir, dan override saat mengubah antar jemput', () => {
  it('mengosongkan jarak dan Ongkir untuk tanpa antar jemput', () => {
    expect(
      calculateEditPickupPricing({
        pickup: PICKUP_TANPA,
        origin: ORIGIN,
        rules: DELIVERY_RULES,
      }),
    ).toMatchObject({
      status: 'tanpa_antar_jemput',
      distanceKm: 0,
      rawDistanceKm: 0,
      ongkir: 0,
      normalOngkir: 0,
      freeShipping: false,
      outOfRadius: false,
      useOverride: false,
      overrideNote: '',
    });
  });

  it('menghitung jarak bulat ke atas, Ongkir normal, dan Ongkir sesuai total harga', () => {
    const result = calculateEditPickupPricing({
      pickup: PICKUP_ANTAR,
      origin: ORIGIN,
      rules: DELIVERY_RULES,
      totalServicePrice: 50000,
    });

    expect(result).toMatchObject({
      status: 'ok',
      distanceKm: 2,
      normalOngkir: 10000,
      ongkir: 10000,
      freeShipping: false,
      outOfRadius: false,
      useOverride: false,
    });
  });

  it('membebaskan Ongkir saat total harga Layanan mencapai batas gratis ongkir', () => {
    const result = calculateEditPickupPricing({
      pickup: PICKUP_ANTAR,
      origin: ORIGIN,
      rules: DELIVERY_RULES,
      totalServicePrice: 100000,
    });

    expect(result).toMatchObject({
      status: 'ok',
      distanceKm: 2,
      normalOngkir: 10000,
      ongkir: 0,
      freeShipping: true,
    });
  });

  it('menandai alamat di luar radius dan membutuhkan override', () => {
    const withoutOverride = calculateEditPickupPricing({
      pickup: {
        ...PICKUP_ANTAR,
        latitude: FAR_POINT.latitude,
        longitude: FAR_POINT.longitude,
      },
      origin: ORIGIN,
      rules: DELIVERY_RULES,
    });

    expect(withoutOverride).toMatchObject({
      status: 'out_of_radius',
      distanceKm: 6,
      outOfRadius: true,
      useOverride: false,
    });

    const withOverride = calculateEditPickupPricing({
      pickup: {
        ...PICKUP_ANTAR,
        latitude: FAR_POINT.latitude,
        longitude: FAR_POINT.longitude,
        radiusOverride: true,
        overrideNote: '  Pelanggan langganan  ',
      },
      origin: ORIGIN,
      rules: DELIVERY_RULES,
    });

    expect(withOverride).toMatchObject({
      status: 'ok',
      distanceKm: 6,
      normalOngkir: 25000,
      ongkir: 25000,
      outOfRadius: true,
      useOverride: true,
      overrideNote: 'Pelanggan langganan',
    });
  });

  it('mengabaikan override bila alamat tetap di dalam radius', () => {
    expect(
      calculateEditPickupPricing({
        pickup: {
          ...PICKUP_ANTAR,
          radiusOverride: true,
          overrideNote: 'Catatan',
        },
        origin: ORIGIN,
        rules: DELIVERY_RULES,
      }),
    ).toMatchObject({
      status: 'ok',
      outOfRadius: false,
      useOverride: false,
      overrideNote: '',
    });
  });

  it('melaporkan Titik asal atau lokasi alamat yang belum ada', () => {
    expect(
      calculateEditPickupPricing({
        pickup: PICKUP_ANTAR,
        origin: null,
        rules: DELIVERY_RULES,
      }).status,
    ).toBe('missing_origin');

    expect(
      calculateEditPickupPricing({
        pickup: { ...PICKUP_ANTAR, latitude: null, longitude: null },
        origin: ORIGIN,
        rules: DELIVERY_RULES,
      }).status,
    ).toBe('missing_location');
  });
});

describe('hitung ulang Ongkir dan gratis ongkir Grup pickup setelah edit', () => {
  it('memakai harga akhir Order hasil edit dan mengecualikan Order Dibatalkan', () => {
    expect(
      recalculateEditedOrderGroupBilling({
        orders: GROUP_ORDERS,
        editedOrderId: 'ORDER-1',
        editedFinalPrice: 54000,
        pickupMode: 'antar_jemput',
        normalOngkir: 10000,
        freeShippingMin: 150000,
      }),
    ).toEqual({
      totalFinalPrice: 84000,
      freeShipping: false,
      ongkir: 10000,
      totalTagihan: 94000,
    });
  });

  it('membebaskan Ongkir saat total harga akhir grup mencapai batas', () => {
    expect(
      recalculateEditedOrderGroupBilling({
        orders: GROUP_ORDERS,
        editedOrderId: 'ORDER-1',
        editedFinalPrice: 54000,
        pickupMode: 'antar_jemput',
        normalOngkir: 10000,
        freeShippingMin: 80000,
      }),
    ).toEqual({
      totalFinalPrice: 84000,
      freeShipping: true,
      ongkir: 0,
      totalTagihan: 84000,
    });
  });

  it('menagih Ongkir normal lagi saat harga akhir turun di bawah batas', () => {
    expect(
      recalculateEditedOrderGroupBilling({
        orders: GROUP_ORDERS,
        editedOrderId: 'ORDER-1',
        editedFinalPrice: 40000,
        pickupMode: 'antar_jemput',
        normalOngkir: 15000,
        freeShippingMin: 80000,
      }),
    ).toEqual({
      totalFinalPrice: 70000,
      freeShipping: false,
      ongkir: 15000,
      totalTagihan: 85000,
    });
  });

  it('tidak menagih Ongkir untuk Grup pickup tanpa antar jemput', () => {
    expect(
      recalculateEditedOrderGroupBilling({
        orders: GROUP_ORDERS,
        editedOrderId: 'ORDER-1',
        editedFinalPrice: 54000,
        pickupMode: 'tanpa_antar_jemput',
        normalOngkir: 15000,
        freeShippingMin: 80000,
      }),
    ).toEqual({
      totalFinalPrice: 84000,
      freeShipping: true,
      ongkir: 0,
      totalTagihan: 84000,
    });
  });

  it('mengecualikan Order yang diedit bila statusnya Dibatalkan', () => {
    expect(
      recalculateEditedOrderGroupBilling({
        orders: [
          { id: 'ORDER-1', status: 'Dibatalkan', finalPrice: 50000 },
          { id: 'ORDER-2', status: 'Diproses', finalPrice: 30000 },
        ],
        editedOrderId: 'ORDER-1',
        editedFinalPrice: 90000,
        pickupMode: 'antar_jemput',
        normalOngkir: 10000,
        freeShippingMin: 80000,
      }),
    ).toEqual({
      totalFinalPrice: 30000,
      freeShipping: false,
      ongkir: 10000,
      totalTagihan: 40000,
    });
  });
});

describe('aturan peringatan grup multi-Order', () => {
  it('tidak pernah memperingatkan untuk Grup pickup berisi satu Order', () => {
    expect(
      shouldWarnMultiOrderGroupEdit({
        orderCount: 1,
        previous: PICKUP_ANTAR,
        next: { ...PICKUP_ANTAR, customerId: 'customer-2', address: 'Alamat lain' },
      }),
    ).toBe(false);
  });

  it('memperingatkan perubahan Pelanggan, mode, alamat, koordinat, atau jadwal', () => {
    const cases: PickupGroupDraft[] = [
      { ...PICKUP_ANTAR, customerId: 'customer-2' },
      { ...PICKUP_ANTAR, pickupMode: 'tanpa_antar_jemput' },
      { ...PICKUP_ANTAR, address: 'Jalan Lain No. 2' },
      { ...PICKUP_ANTAR, latitude: NEAR_POINT.latitude + 0.001 },
      { ...PICKUP_ANTAR, pickupDate: '2026-12-26' },
      { ...PICKUP_ANTAR, pickupTime: '10:00' },
    ];

    for (const next of cases) {
      expect(
        shouldWarnMultiOrderGroupEdit({
          orderCount: 2,
          previous: PICKUP_ANTAR,
          next,
        }),
      ).toBe(true);
    }
  });

  it('tidak memperingatkan bila field bersama Grup pickup tidak berubah', () => {
    expect(
      shouldWarnMultiOrderGroupEdit({
        orderCount: 3,
        previous: PICKUP_ANTAR,
        next: {
          ...PICKUP_ANTAR,
          customerId: ' customer-1 ',
          address: '  Jalan Contoh No. 1  ',
          radiusOverride: true,
          overrideNote: 'Catatan override baru',
        },
      }),
    ).toBe(false);
  });

  it('memperingatkan konversi antar jemput ke tanpa antar jemput pada grup multi-Order', () => {
    expect(
      shouldWarnMultiOrderGroupEdit({
        orderCount: 2,
        previous: PICKUP_ANTAR,
        next: { ...PICKUP_ANTAR, pickupMode: 'tanpa_antar_jemput' },
      }),
    ).toBe(true);
  });

  it('menjelaskan bahwa perubahan berlaku untuk seluruh Order di grup', () => {
    const message = multiOrderGroupWarningMessage(3);

    expect(message).toContain('3 Order');
    expect(message).toContain('seluruh Order');
    expect(message).toContain('Pelanggan');
    expect(message).toContain('alamat');
  });

  it('mendeteksi perubahan field bersama secara murni', () => {
    expect(pickupGroupSharedFieldsChanged(PICKUP_ANTAR, PICKUP_ANTAR)).toBe(
      false,
    );
    expect(
      pickupGroupSharedFieldsChanged(PICKUP_ANTAR, {
        ...PICKUP_ANTAR,
        pickupTime: null,
      }),
    ).toBe(true);
  });
});

describe('penggabungan payload Ubah Order', () => {
  it('menyusun payload Grup pickup, snapshot Order, dan tagihan yang dihitung ulang', () => {
    const payload = buildEditOrderPayload(
      payloadInput({
        order: ORDER_WITH_PROMO,
        customerId: ' customer-2 ',
        pickup: {
          ...PICKUP_ANTAR,
          address: '  Jalan Baru No. 2  ',
          pickupTime: ' 10:15 ',
          radiusOverride: false,
          overrideNote: 'Catatan lama',
        },
        serviceId: 'service-1',
        promoId: SNAPSHOT_PROMO_ID,
        intake: {
          ...INTAKE,
          material: '  Kanvas  ',
          brandModel: '  Nike Air Force 1  ',
          initialCondition: '  Noda ringan  ',
          notes: '  Hati-hati  ',
        },
      }),
    );

    expect(payload.group).toEqual({
      customerId: 'customer-2',
      pickupMode: 'antar_jemput',
      address: 'Jalan Baru No. 2',
      latitude: NEAR_POINT.latitude,
      longitude: NEAR_POINT.longitude,
      distanceKm: 2,
      ongkir: 10000,
      normalOngkir: 10000,
      pickupDate: '2026-12-25',
      pickupTime: '10:15',
      radiusOverride: false,
      overrideNote: '',
    });
    expect(payload.order).toEqual({
      serviceName: 'Standard Clean',
      servicePrice: 60000,
      serviceKind: 'service',
      promoName: 'Diskon Lama',
      discountType: 'percent',
      discountValue: 10,
      discountAmount: 6000,
      finalPrice: 54000,
      material: 'Kanvas',
      brandModel: 'Nike Air Force 1',
      looseSole: false,
      initialCondition: 'Noda ringan',
      riskApproved: true,
      notes: 'Hati-hati',
      estimatedCompletionDate: '2026-12-28',
    });
    expect(payload.pricing).toEqual({
      promoName: 'Diskon Lama',
      discountType: 'percent',
      discountValue: 10,
      discountAmount: 6000,
      finalPrice: 54000,
    });
    expect(payload.billing).toEqual({
      totalFinalPrice: 84000,
      freeShipping: false,
      ongkir: 10000,
      totalTagihan: 94000,
    });
  });

  it('mengosongkan alamat, koordinat, jadwal, jarak, dan Ongkir saat dikonversi ke tanpa antar jemput', () => {
    const payload = buildEditOrderPayload(
      payloadInput({
        pickup: {
          ...PICKUP_ANTAR,
          pickupMode: 'tanpa_antar_jemput',
          radiusOverride: true,
          overrideNote: 'Catatan lama',
        },
        serviceId: 'service-1',
      }),
    );

    expect(payload.group).toEqual({
      customerId: 'customer-1',
      pickupMode: 'tanpa_antar_jemput',
      address: '',
      latitude: null,
      longitude: null,
      distanceKm: 0,
      ongkir: 0,
      normalOngkir: 0,
      pickupDate: '',
      pickupTime: null,
      radiusOverride: false,
      overrideNote: '',
    });
    expect(payload.billing.ongkir).toBe(0);
    expect(payload.pickupPricing).toMatchObject({
      status: 'tanpa_antar_jemput',
      ongkir: 0,
      normalOngkir: 0,
      freeShipping: false,
    });
  });

  it('mendukung konversi dua arah dari tanpa antar jemput ke antar jemput', () => {
    const payload = buildEditOrderPayload(
      payloadInput({
        pickup: {
          ...PICKUP_TANPA,
          pickupMode: 'antar_jemput',
          address: 'Jalan Contoh No. 1',
          latitude: NEAR_POINT.latitude,
          longitude: NEAR_POINT.longitude,
          pickupDate: '2026-12-25',
        },
        serviceId: 'service-1',
      }),
    );

    expect(payload.group).toMatchObject({
      pickupMode: 'antar_jemput',
      address: 'Jalan Contoh No. 1',
      latitude: NEAR_POINT.latitude,
      longitude: NEAR_POINT.longitude,
      distanceKm: 2,
      pickupDate: '2026-12-25',
      normalOngkir: 10000,
    });
    expect(payload.group.ongkir).toBe(10000);
  });

  it('mempertahankan snapshot Layanan lama bila memilih snapshot, dan memakai Layanan terpilih bila diganti', () => {
    const retained = buildEditOrderPayload(
      payloadInput({
        order: ORDER_WITH_PROMO,
        serviceId: SNAPSHOT_SERVICE_ID,
        promoId: '',
        groupOrders: [{ id: 'ORDER-1', status: 'Baru', finalPrice: 50000 }],
        freeShippingMin: 150000,
      }),
    );

    expect(retained.order).toMatchObject({
      serviceName: 'Standard Clean',
      servicePrice: 50000,
      serviceKind: 'service',
      finalPrice: 50000,
    });

    const changed = buildEditOrderPayload(
      payloadInput({
        order: ORDER_WITH_PROMO,
        serviceId: 'service-1',
        promoId: '',
        groupOrders: [{ id: 'ORDER-1', status: 'Baru', finalPrice: 50000 }],
        freeShippingMin: 150000,
      }),
    );

    expect(changed.order).toMatchObject({
      serviceName: 'Standard Clean',
      servicePrice: 60000,
      serviceKind: 'service',
      finalPrice: 60000,
    });
  });

  it('menerapkan Promo aktif, Diskon, dan sumber harga akhir Order', () => {
    const payload = buildEditOrderPayload(
      payloadInput({
        serviceId: 'service-3',
        promoId: 'promo-active',
        groupOrders: [{ id: 'ORDER-1', status: 'Baru', finalPrice: 50000 }],
        freeShippingMin: 150000,
      }),
    );

    expect(payload.order).toMatchObject({
      serviceName: 'Deep Clean',
      servicePrice: 80000,
      serviceKind: 'service',
      promoName: 'Promo Akhir Tahun',
      discountType: 'percent',
      discountValue: 20,
      discountAmount: 16000,
      finalPrice: 64000,
    });
    expect(payload.billing.totalFinalPrice).toBe(64000);
  });

  it('menghitung ulang gratis ongkir setelah harga akhir Order berubah', () => {
    const payload = buildEditOrderPayload(
      payloadInput({
        order: ORDER_WITH_PROMO,
        serviceId: 'service-1',
        promoId: SNAPSHOT_PROMO_ID,
        groupOrders: GROUP_ORDERS,
        freeShippingMin: 80000,
      }),
    );

    expect(payload.order.finalPrice).toBe(54000);
    expect(payload.billing).toEqual({
      totalFinalPrice: 84000,
      freeShipping: true,
      ongkir: 0,
      totalTagihan: 84000,
    });
    expect(payload.group.ongkir).toBe(0);
    expect(payload.group.normalOngkir).toBe(10000);
  });

  it('menyimpan Layanan Paket tanpa Promo dan menolak Promo untuk Paket', () => {
    const payload = buildEditOrderPayload(
      payloadInput({
        serviceId: 'service-2',
        promoId: '',
        groupOrders: [{ id: 'ORDER-1', status: 'Baru', finalPrice: 50000 }],
      }),
    );

    expect(payload.order).toMatchObject({
      serviceName: 'Paket Hemat',
      servicePrice: 120000,
      serviceKind: 'package',
      promoName: null,
      discountType: null,
      discountValue: null,
      discountAmount: 0,
      finalPrice: 120000,
    });

    expect(() =>
      buildEditOrderPayload(
        payloadInput({
          serviceId: 'service-2',
          promoId: 'promo-active',
        }),
      ),
    ).toThrow(/Paket/i);
  });

  it('membatasi Diskon nominal yang melebihi harga Layanan', () => {
    const payload = buildEditOrderPayload(
      payloadInput({
        serviceId: 'service-1',
        promoId: 'promo-big',
        groupOrders: [{ id: 'ORDER-1', status: 'Diproses', finalPrice: 50000 }],
      }),
    );

    expect(payload.order).toMatchObject({
      promoName: 'Potongan Besar',
      discountType: 'amount',
      discountValue: 200000,
      discountAmount: 60000,
      finalPrice: 0,
    });
  });

  it('menolak alamat di luar radius tanpa override dan menerima dengan override bercatatan', () => {
    const far = {
      ...PICKUP_ANTAR,
      latitude: FAR_POINT.latitude,
      longitude: FAR_POINT.longitude,
    };

    expect(() =>
      buildEditOrderPayload(
        payloadInput({
          pickup: far,
          groupOrders: [{ id: 'ORDER-1', status: 'Baru', finalPrice: 50000 }],
        }),
      ),
    ).toThrow(/luar radius/i);

    const payload = buildEditOrderPayload(
      payloadInput({
        pickup: {
          ...far,
          radiusOverride: true,
          overrideNote: '  Pelanggan langganan  ',
        },
        groupOrders: [{ id: 'ORDER-1', status: 'Baru', finalPrice: 50000 }],
      }),
    );

    expect(payload.group).toMatchObject({
      distanceKm: 6,
      normalOngkir: 25000,
      ongkir: 25000,
      radiusOverride: true,
      overrideNote: 'Pelanggan langganan',
    });
  });
});
