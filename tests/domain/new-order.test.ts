import { describe, expect, it } from 'vitest';
import type { Customer } from '../../src/lib/domain/customer';
import type { OrderIntakeDraft, OrderIntakeRules } from '../../src/lib/domain/order';
import type { PickupGroupDraft } from '../../src/lib/domain/pickup';
import {
  buildNewOrderPayload,
  defaultAddressForCustomer,
  defaultPickupDate,
  defaultPickupDraft,
  fillPickupAddressWithDefault,
  normalizeNewCustomer,
  validateNewOrder,
} from '../../src/lib/domain/new-order';

const CUSTOMER: Customer = {
  id: 'customer-1',
  name: '  Budi Santoso  ',
  waNumber: ' 081234567890 ',
  defaultAddress: '  Jalan Contoh No. 1  ',
};

const PICKUP: PickupGroupDraft = {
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

const INTAKE: OrderIntakeDraft = {
  serviceId: 'service-1',
  material: 'Kanvas',
  brandModel: 'Nike Air Force 1',
  looseSole: false,
  initialCondition: 'Noda ringan di ujung',
  riskApproved: true,
  notes: 'Hati-hati bagian tumit',
  estimatedCompletionDate: '2026-12-27',
};

const RULES: OrderIntakeRules = {
  rejectedMaterials: ['kulit eksotis'],
  noLooseSole: true,
};

describe('alamat default Pelanggan', () => {
  it('mengembalikan alamat default yang sudah dirapikan', () => {
    expect(defaultAddressForCustomer(CUSTOMER)).toBe('Jalan Contoh No. 1');
    expect(defaultAddressForCustomer(null)).toBe('');
    expect(defaultAddressForCustomer({ defaultAddress: '' })).toBe('');
  });

  it('mengisi alamat jemput dengan alamat default dan membersihkan pin lama', () => {
    const result = fillPickupAddressWithDefault(
      {
        address: '',
        latitude: -8.72,
        longitude: 115.17,
      },
      CUSTOMER.defaultAddress,
      { overwrite: true },
    );

    expect(result).toEqual({
      address: 'Jalan Contoh No. 1',
      latitude: null,
      longitude: null,
    });
  });

  it('tidak menimpa alamat manual bila overwrite false', () => {
    const current = {
      address: 'Alamat manual Pelanggan',
      latitude: -8.7,
      longitude: 115.2,
    };

    expect(
      fillPickupAddressWithDefault(current, CUSTOMER.defaultAddress, {
        overwrite: false,
      }),
    ).toEqual(current);
  });

  it('mempertahankan pin bila alamat default sama dengan alamat saat ini', () => {
    const current = {
      address: 'Jalan Contoh No. 1',
      latitude: -8.7,
      longitude: 115.2,
    };

    expect(
      fillPickupAddressWithDefault(current, CUSTOMER.defaultAddress, {
        overwrite: true,
      }),
    ).toEqual(current);
  });

  it('tidak mengubah apa pun bila alamat default kosong', () => {
    const current = {
      address: 'Alamat manual',
      latitude: null,
      longitude: null,
    };

    expect(
      fillPickupAddressWithDefault(current, '', { overwrite: true }),
    ).toEqual(current);
  });
});

describe('tanggal jemput default', () => {
  it('memakai tanggal hari ini di zona waktu Brand', () => {
    const now = new Date('2026-12-24T17:30:00Z');

    expect(defaultPickupDate(now, 'Asia/Makassar')).toBe('2026-12-25');
    expect(defaultPickupDate(now, 'UTC')).toBe('2026-12-24');
  });

  it('menghitung pergantian hari mengikuti zona waktu Brand', () => {
    const now = new Date('2026-12-24T23:59:00Z');

    expect(defaultPickupDate(now, 'Asia/Makassar')).toBe('2026-12-25');
    expect(defaultPickupDate(now, 'Asia/Jayapura')).toBe('2026-12-25');
  });

  it('default mode Grup pickup wizard adalah tanpa antar jemput', () => {
    const draft = defaultPickupDraft(
      'Asia/Makassar',
      new Date('2026-12-24T17:30:00Z'),
    );

    expect(draft).toEqual({
      customerId: '',
      pickupMode: 'tanpa_antar_jemput',
      address: '',
      latitude: null,
      longitude: null,
      pickupDate: '2026-12-25',
      pickupTime: null,
      radiusOverride: false,
      overrideNote: '',
    });
  });
});

describe('validasi gabungan Order Baru', () => {
  it('menerima Pelanggan lama, alamat, dan intake yang valid', () => {
    expect(
      validateNewOrder({
        customer: {
          mode: 'existing',
          customerId: 'customer-1',
          newCustomer: { name: '', waNumber: '', defaultAddress: '' },
        },
        pickup: PICKUP,
        intake: INTAKE,
        orderRules: RULES,
      }),
    ).toEqual({
      valid: true,
      customerErrors: {},
      pickupErrors: {},
      orderErrors: {},
    });
  });

  it('menerima Pelanggan baru yang valid tanpa menuntut id Pelanggan lama', () => {
    expect(
      validateNewOrder({
        customer: {
          mode: 'new',
          customerId: '',
          newCustomer: {
            name: 'Sari Dewi',
            waNumber: '085712345678',
            defaultAddress: '',
          },
        },
        pickup: { ...PICKUP, customerId: '' },
        intake: INTAKE,
        orderRules: RULES,
      }).valid,
    ).toBe(true);
  });

  it('menerima mode tanpa antar jemput tanpa menuntut alamat, koordinat, maupun jadwal', () => {
    const result = validateNewOrder({
      customer: {
        mode: 'existing',
        customerId: 'customer-1',
        newCustomer: { name: '', waNumber: '', defaultAddress: '' },
      },
      pickup: {
        customerId: 'customer-1',
        pickupMode: 'tanpa_antar_jemput',
        address: '',
        latitude: null,
        longitude: null,
        pickupDate: '',
        pickupTime: null,
        radiusOverride: false,
        overrideNote: '',
      },
      intake: INTAKE,
      orderRules: RULES,
    });

    expect(result).toEqual({
      valid: true,
      customerErrors: {},
      pickupErrors: {},
      orderErrors: {},
    });
  });

  it('menolak Pelanggan lama yang belum dipilih', () => {
    const result = validateNewOrder({
      customer: {
        mode: 'existing',
        customerId: '  ',
        newCustomer: { name: '', waNumber: '', defaultAddress: '' },
      },
      pickup: PICKUP,
      intake: INTAKE,
      orderRules: RULES,
    });

    expect(result.valid).toBe(false);
    expect(result.customerErrors.customerId).toBeDefined();
  });

  it('menolak Pelanggan baru yang datanya tidak valid', () => {
    const result = validateNewOrder({
      customer: {
        mode: 'new',
        customerId: '',
        newCustomer: { name: '', waNumber: '123', defaultAddress: '' },
      },
      pickup: PICKUP,
      intake: INTAKE,
      orderRules: RULES,
    });

    expect(result.valid).toBe(false);
    expect(result.customerErrors.name).toBeDefined();
    expect(result.customerErrors.waNumber).toBeDefined();
  });

  it('menggabungkan error Pelanggan, jemput, dan Detail Order', () => {
    const result = validateNewOrder({
      customer: {
        mode: 'new',
        customerId: '',
        newCustomer: { name: '', waNumber: '', defaultAddress: '' },
      },
      pickup: {
        ...PICKUP,
        address: '',
        latitude: null,
        longitude: null,
        pickupDate: '',
        pickupTime: '25:99',
        radiusOverride: true,
        overrideNote: ' ',
      },
      intake: {
        ...INTAKE,
        serviceId: '',
        material: 'kulit eksotis',
        looseSole: true,
        initialCondition: '',
        riskApproved: false,
        estimatedCompletionDate: '',
      },
      orderRules: RULES,
    });

    expect(result.valid).toBe(false);
    expect(result.customerErrors.name).toBeDefined();
    expect(result.pickupErrors.address).toBeDefined();
    expect(result.pickupErrors.latitude).toBeDefined();
    expect(result.pickupErrors.pickupDate).toBeDefined();
    expect(result.pickupErrors.pickupTime).toBeDefined();
    expect(result.pickupErrors.overrideNote).toBeDefined();
    expect(result.orderErrors.serviceId).toBeDefined();
    expect(result.orderErrors.material).toBeDefined();
    expect(result.orderErrors.looseSole).toBeDefined();
    expect(result.orderErrors.initialCondition).toBeDefined();
    expect(result.orderErrors.riskApproved).toBeDefined();
    expect(result.orderErrors.estimatedCompletionDate).toBeDefined();
    expect(result.orderErrors).not.toHaveProperty('shoeValue');
  });
});

describe('penggabungan payload Order Baru', () => {
  it('membuat payload Grup pickup dan snapshot Order dari data form', () => {
    const payload = buildNewOrderPayload({
      customerId: ' customer-1 ',
      pickup: {
        pickupMode: 'antar_jemput',
        address: '  Jalan Contoh No. 1  ',
        latitude: -8.72,
        longitude: 115.17,
        distanceKm: 3,
        ongkir: 0,
        normalOngkir: 10000,
        pickupDate: '2026-12-25',
        pickupTime: ' 09:30 ',
        radiusOverride: true,
        overrideNote: '  Pelanggan langganan  ',
      },
      service: { name: '  Standard Clean  ', price: 120000, kind: 'package' },
      intake: {
        ...INTAKE,
        serviceId: ' service-1 ',
        material: '  Kanvas  ',
        brandModel: '  Nike Air Force 1  ',
        initialCondition: '  Noda ringan  ',
        notes: '  Hati-hati  ',
      },
    });

    expect(payload.group).toEqual({
      customerId: 'customer-1',
      pickupMode: 'antar_jemput',
      address: 'Jalan Contoh No. 1',
      latitude: -8.72,
      longitude: 115.17,
      distanceKm: 3,
      ongkir: 0,
      normalOngkir: 10000,
      pickupDate: '2026-12-25',
      pickupTime: '09:30',
      radiusOverride: true,
      overrideNote: 'Pelanggan langganan',
    });

    expect(payload.order).toEqual({
      serviceName: 'Standard Clean',
      servicePrice: 120000,
      serviceKind: 'package',
      promoName: null,
      discountType: null,
      discountValue: null,
      discountAmount: 0,
      finalPrice: 120000,
      material: 'Kanvas',
      brandModel: 'Nike Air Force 1',
      looseSole: false,
      initialCondition: 'Noda ringan',
      riskApproved: true,
      notes: 'Hati-hati',
      estimatedCompletionDate: '2026-12-27',
    });
    expect(payload.order).not.toHaveProperty('shoeValue');
  });

  it('menyimpan snapshot Promo, Diskon, dan harga akhir pada payload Order', () => {
    const payload = buildNewOrderPayload({
      customerId: 'customer-1',
      pickup: {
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
      },
      service: { name: 'Standard Clean', price: 50000, kind: 'service' },
      intake: INTAKE,
      promo: {
        name: '  Diskon Awal Tahun  ',
        discountType: 'percent',
        discountValue: 10,
        validFrom: '2026-12-01',
        validTo: '2026-12-31',
        active: true,
      },
      now: new Date('2026-12-24T17:00:00Z'),
      timezone: 'Asia/Makassar',
    });

    expect(payload.order).toMatchObject({
      serviceName: 'Standard Clean',
      servicePrice: 50000,
      serviceKind: 'service',
      promoName: 'Diskon Awal Tahun',
      discountType: 'percent',
      discountValue: 10,
      discountAmount: 5000,
      finalPrice: 45000,
    });
  });

  it('menolak Promo pada payload Layanan Paket', () => {
    expect(() =>
      buildNewOrderPayload({
        customerId: 'customer-1',
        pickup: {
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
        },
        service: { name: 'Paket Hemat', price: 120000, kind: 'package' },
        intake: INTAKE,
        promo: {
          name: 'Diskon Awal Tahun',
          discountType: 'percent',
          discountValue: 10,
          validFrom: null,
          validTo: null,
          active: true,
        },
        now: new Date('2026-12-24T17:00:00Z'),
        timezone: 'Asia/Makassar',
      }),
    ).toThrow(/Paket/i);
  });

  it('mengosongkan jemput dan Ongkir untuk payload Grup pickup tanpa antar jemput', () => {
    const payload = buildNewOrderPayload({
      customerId: 'customer-1',
      pickup: {
        pickupMode: 'tanpa_antar_jemput',
        address: 'Alamat lama',
        latitude: -8.72,
        longitude: 115.17,
        distanceKm: 4,
        ongkir: 15000,
        normalOngkir: 15000,
        pickupDate: '2026-12-25',
        pickupTime: '09:30',
        radiusOverride: true,
        overrideNote: 'Catatan lama',
      },
      service: { name: 'Standard Clean', price: 50000 },
      intake: INTAKE,
    });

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
  });

  it('mengosongkan jam jemput dan catatan override bila tidak dipakai', () => {
    const payload = buildNewOrderPayload({
      customerId: 'customer-1',
      pickup: {
        pickupMode: 'antar_jemput',
        address: 'Jalan Contoh No. 1',
        latitude: -8.72,
        longitude: 115.17,
        distanceKm: 2,
        ongkir: 10000,
        normalOngkir: 10000,
        pickupDate: '2026-12-25',
        pickupTime: '   ',
        radiusOverride: false,
        overrideNote: 'Catatan lama',
      },
      service: { name: 'Standard Clean', price: 50000 },
      intake: INTAKE,
    });

    expect(payload.group.pickupTime).toBeNull();
    expect(payload.group.overrideNote).toBe('');
  });

  it('menyalin jenis Layanan biasa dan default ke Layanan biasa bila tidak diisi', () => {
    const explicit = buildNewOrderPayload({
      customerId: 'customer-1',
      pickup: {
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
      },
      service: { name: 'Standard Clean', price: 50000, kind: 'service' },
      intake: INTAKE,
    });
    expect(explicit.order.serviceKind).toBe('service');

    const defaulted = buildNewOrderPayload({
      customerId: 'customer-1',
      pickup: {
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
      },
      service: { name: 'Standard Clean', price: 50000 },
      intake: INTAKE,
    });
    expect(defaulted.order.serviceKind).toBe('service');
  });

  it('merapikan data Pelanggan baru', () => {
    expect(normalizeNewCustomer(CUSTOMER)).toEqual({
      id: 'customer-1',
      name: 'Budi Santoso',
      waNumber: '081234567890',
      defaultAddress: 'Jalan Contoh No. 1',
    });
  });
});
