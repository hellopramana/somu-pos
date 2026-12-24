import { describe, expect, it } from 'vitest';
import {
  EARTH_RADIUS_KM,
  calculateOngkir,
  formatPickupGroupLocation,
  formatPickupGroupSchedule,
  formatPickupSchedule,
  haversineDistanceKm,
  roundUpKm,
  validatePickupGroup,
  type DeliveryRules,
  type GeoPoint,
  type PickupGroup,
  type PickupGroupDraft,
} from '../../src/lib/domain/pickup';

const ORIGIN: GeoPoint = { latitude: -8.7205, longitude: 115.1755 };
const KM_PER_DEGREE_LATITUDE = (EARTH_RADIUS_KM * Math.PI) / 180;

function pointNorth(km: number): GeoPoint {
  return {
    latitude: ORIGIN.latitude + km / KM_PER_DEGREE_LATITUDE,
    longitude: ORIGIN.longitude,
  };
}

const RULES: DeliveryRules = {
  courierRadiusKm: 5,
  courierBaseKm: 3,
  courierBaseFee: 10000,
  courierPerKmFee: 5000,
  freeShippingMin: 100000,
};

const VALID_DRAFT: PickupGroupDraft = {
  customerId: 'customer-1',
  pickupMode: 'antar_jemput',
  address: 'Jalan Contoh No. 1',
  latitude: -8.72,
  longitude: 115.17,
  pickupDate: '2026-12-25',
  pickupTime: '09:30',
  radiusOverride: false,
  overrideNote: '',
};

describe('jarak garis lurus dan pembulatan', () => {
  it('menghasilkan 0 untuk titik yang sama', () => {
    expect(haversineDistanceKm(ORIGIN, ORIGIN)).toBe(0);
  });

  it('menghitung jarak haversine satu derajat lintang', () => {
    const distance = haversineDistanceKm(
      { latitude: 0, longitude: 0 },
      { latitude: 1, longitude: 0 },
    );

    expect(distance).toBeCloseTo(KM_PER_DEGREE_LATITUDE, 6);
  });

  it('menghitung jarak dari Titik asal ke koordinat alamat', () => {
    expect(haversineDistanceKm(ORIGIN, pointNorth(3))).toBeCloseTo(3, 6);
  });

  it('membulatkan jarak ke atas ke km penuh', () => {
    expect(roundUpKm(0)).toBe(0);
    expect(roundUpKm(-1)).toBe(0);
    expect(roundUpKm(3)).toBe(3);
    expect(roundUpKm(3.0001)).toBe(4);
    expect(roundUpKm(0.2)).toBe(1);
    expect(roundUpKm(4.999)).toBe(5);
  });

  it('tidak membulatkan jarak yang hanya meleset karena presisi floating point', () => {
    expect(roundUpKm(3.0000000001)).toBe(3);
  });
});

describe('perhitungan Ongkir', () => {
  it('memakai tarif km pertama untuk base_km pertama', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(2.8),
      rules: RULES,
    });

    expect(result).toMatchObject({
      status: 'ok',
      roundedKm: 3,
      ongkir: 10000,
      freeShipping: false,
      outOfRadius: false,
      overridden: false,
    });
  });

  it('tetap memakai tarif km pertama untuk jarak di bawah base_km', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(1.1),
      rules: RULES,
    });

    expect(result).toMatchObject({
      status: 'ok',
      roundedKm: 2,
      ongkir: 10000,
      freeShipping: false,
    });
  });

  it('membebaskan Ongkir saat batas gratis nol', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(4.9),
      rules: { ...RULES, freeShippingMin: 0 },
      totalServicePrice: 0,
    });

    expect(result).toMatchObject({
      status: 'ok',
      ongkir: 0,
      freeShipping: true,
    });
  });

  it('menambah tarif per km untuk km di atas base_km', () => {
    expect(
      calculateOngkir({
        origin: ORIGIN,
        destination: pointNorth(3.2),
        rules: RULES,
      }),
    ).toMatchObject({ status: 'ok', roundedKm: 4, ongkir: 15000 });

    expect(
      calculateOngkir({
        origin: ORIGIN,
        destination: pointNorth(4.9),
        rules: RULES,
      }),
    ).toMatchObject({ status: 'ok', roundedKm: 5, ongkir: 20000 });
  });

  it('menghitung tarif per km saat base_km nol', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(2.1),
      rules: { ...RULES, courierBaseKm: 0, courierBaseFee: 0 },
    });

    expect(result).toMatchObject({ status: 'ok', roundedKm: 3, ongkir: 15000 });
  });

  it('membebaskan Ongkir bila total harga Layanan mencapai batas gratis', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(4.9),
      rules: RULES,
      totalServicePrice: 100000,
    });

    expect(result).toMatchObject({
      status: 'ok',
      roundedKm: 5,
      ongkir: 0,
      freeShipping: true,
    });
  });

  it('tetap menagih Ongkir bila total harga Layanan di bawah batas gratis', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(4.9),
      rules: RULES,
      totalServicePrice: 99999,
    });

    expect(result).toMatchObject({
      status: 'ok',
      ongkir: 20000,
      freeShipping: false,
    });
  });

  it('menghitung gratis ongkir dari total Layanan sebelum Ongkir ditambahkan', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(4.9),
      rules: RULES,
      totalServicePrice: 90000,
    });

    expect(result).toMatchObject({
      status: 'ok',
      ongkir: 20000,
      freeShipping: false,
    });
  });

  it('menerima alamat yang tepat di batas radius', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(4.9),
      rules: RULES,
    });

    expect(result).toMatchObject({ status: 'ok', roundedKm: 5 });
  });

  it('menolak alamat di luar radius tanpa override', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(5.1),
      rules: RULES,
    });

    expect(result).toEqual({
      status: 'out_of_radius',
      distanceKm: expect.any(Number),
      roundedKm: 6,
    });
  });

  it('mengizinkan alamat di luar radius bila override manual aktif', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(5.1),
      rules: RULES,
      override: true,
    });

    expect(result).toMatchObject({
      status: 'ok',
      roundedKm: 6,
      ongkir: 25000,
      outOfRadius: true,
      overridden: true,
    });
  });

  it('tidak menandai override bila alamat masih di dalam radius', () => {
    const result = calculateOngkir({
      origin: ORIGIN,
      destination: pointNorth(2.1),
      rules: RULES,
      override: true,
    });

    expect(result).toMatchObject({
      status: 'ok',
      outOfRadius: false,
      overridden: false,
    });
  });
});

describe('validasi Grup pickup', () => {
  it('menerima data Grup pickup yang valid', () => {
    expect(validatePickupGroup(VALID_DRAFT)).toEqual({
      valid: true,
      errors: {},
    });
  });

  it('menerima jam jemput opsional yang kosong', () => {
    expect(
      validatePickupGroup({ ...VALID_DRAFT, pickupTime: null }).valid,
    ).toBe(true);
  });

  it('menolak Pelanggan, alamat, lokasi, dan tanggal yang kosong', () => {
    const result = validatePickupGroup({
      ...VALID_DRAFT,
      customerId: ' ',
      address: '',
      latitude: null,
      longitude: null,
      pickupDate: '',
    });

    expect(result.valid).toBe(false);
    expect(result.errors.customerId).toBeDefined();
    expect(result.errors.address).toBeDefined();
    expect(result.errors.latitude).toBeDefined();
    expect(result.errors.pickupDate).toBeDefined();
  });

  it('menolak tanggal dan jam jemput yang tidak valid', () => {
    const result = validatePickupGroup({
      ...VALID_DRAFT,
      pickupDate: '2026-02-30',
      pickupTime: '25:00',
    });

    expect(result.valid).toBe(false);
    expect(result.errors.pickupDate).toBeDefined();
    expect(result.errors.pickupTime).toBeDefined();
  });

  it('mewajibkan catatan bila override radius aktif', () => {
    const withoutNote = validatePickupGroup({
      ...VALID_DRAFT,
      radiusOverride: true,
      overrideNote: '   ',
    });

    expect(withoutNote.valid).toBe(false);
    expect(withoutNote.errors.overrideNote).toBeDefined();

    expect(
      validatePickupGroup({
        ...VALID_DRAFT,
        radiusOverride: true,
        overrideNote: 'Pelanggan langganan di luar radius.',
      }).valid,
    ).toBe(true);
  });

  it('menolak alamat dan catatan override yang terlalu panjang', () => {
    const result = validatePickupGroup({
      ...VALID_DRAFT,
      address: 'a'.repeat(501),
      radiusOverride: true,
      overrideNote: 'b'.repeat(501),
    });

    expect(result.valid).toBe(false);
    expect(result.errors.address).toBeDefined();
    expect(result.errors.overrideNote).toBeDefined();
  });

  it('menerima mode tanpa antar jemput tanpa alamat, koordinat, jadwal, maupun override', () => {
    expect(
      validatePickupGroup({
        customerId: 'customer-1',
        pickupMode: 'tanpa_antar_jemput',
        address: '',
        latitude: null,
        longitude: null,
        pickupDate: '',
        pickupTime: null,
        radiusOverride: false,
        overrideNote: '',
      }),
    ).toEqual({ valid: true, errors: {} });
  });

  it('menolak mode antar jemput yang tidak dikenal', () => {
    const result = validatePickupGroup({
      ...VALID_DRAFT,
      pickupMode: 'diantar' as PickupGroupDraft['pickupMode'],
    });

    expect(result.valid).toBe(false);
    expect(result.errors.pickupMode).toBeDefined();
  });
});

describe('format mode Grup pickup', () => {
  it('menampilkan jadwal dan lokasi untuk grup antar jemput', () => {
    const group: Pick<PickupGroup, 'pickupMode' | 'pickupDate' | 'pickupTime' | 'address'> = {
      pickupMode: 'antar_jemput',
      pickupDate: '2026-12-25',
      pickupTime: '09:30',
      address: 'Jalan Contoh No. 1',
    };

    expect(formatPickupGroupSchedule(group)).toContain('09:30');
    expect(formatPickupGroupLocation(group)).toBe('Jalan Contoh No. 1');
  });

  it('menampilkan penanda tanpa antar jemput untuk grup tanpa antar jemput', () => {
    const group: Pick<PickupGroup, 'pickupMode' | 'pickupDate' | 'pickupTime' | 'address'> = {
      pickupMode: 'tanpa_antar_jemput',
      pickupDate: '',
      pickupTime: null,
      address: '',
    };

    expect(formatPickupGroupSchedule(group)).toBe('Tanpa antar jemput');
    expect(formatPickupGroupLocation(group)).toBe('Tanpa antar jemput');
  });
});

describe('formatPickupSchedule', () => {
  it('menampilkan tanggal dan jam jemput', () => {
    const label = formatPickupSchedule('2026-12-25', '09:30');
    expect(label).toContain('2026');
    expect(label).toContain('09:30');
  });

  it('menampilkan tanggal tanpa jam bila jam opsional kosong', () => {
    expect(formatPickupSchedule('2026-12-25', null)).toContain(
      'jam belum diatur',
    );
  });
});
