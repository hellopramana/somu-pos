import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_BRAND_SETTINGS,
  deriveAccentPalette,
  evaluateBrandGate,
  identityFromSettings,
  isValidTimeZone,
  normalizeAccentColor,
  validateBrandSettings,
  type BrandSettings,
} from '../../src/lib/domain/brand';
import type { StaffRecord } from '../../src/lib/domain/staff';

const validSettings: BrandSettings = {
  ...DEFAULT_BRAND_SETTINGS,
  brandName: 'Contoh Shoecare',
  logoUrl: null,
  accentColor: '#12abcd',
  orderPrefix: 'CONTOH1',
  timezone: 'Asia/Makassar',
  openingTime: '08:00',
  closingTime: '20:00',
  courierRadiusKm: 5,
  courierBaseKm: 3,
  courierBaseFee: 10000,
  courierPerKmFee: 5000,
  freeShippingMin: 100000,
  originAddress: 'Jalan Contoh No. 1',
  originLatitude: -8.72,
  originLongitude: 115.17,
  rainSeasonEnabled: false,
  rejectedMaterials: ['suede'],
  noLooseSole: true,
  maxShoeValue: 2000000,
};

const owner: StaffRecord = {
  id: 'staff-1',
  userId: 'user-1',
  name: 'Pemilik',
  role: 'owner',
  active: true,
};

const operator: StaffRecord = {
  ...owner,
  id: 'staff-2',
  userId: 'user-2',
  name: 'Operator',
  role: 'operator',
};

describe('validateBrandSettings', () => {
  it('menerima pengaturan yang valid', () => {
    expect(validateBrandSettings(validSettings)).toEqual({
      valid: true,
      errors: {},
    });
  });

  it('menolak nama Brand kosong dan prefix tidak alfanumerik', () => {
    const result = validateBrandSettings({
      ...validSettings,
      brandName: '  ',
      orderPrefix: 'AB-12_',
    });

    expect(result.valid).toBe(false);
    expect(result.errors.brandName).toBeDefined();
    expect(result.errors.orderPrefix).toBeDefined();
  });

  it('menerima prefix ID alfanumerik', () => {
    for (const prefix of ['SOMU', 'AB12', 'x']) {
      expect(
        validateBrandSettings({ ...validSettings, orderPrefix: prefix }).valid,
      ).toBe(true);
    }
  });

  it('menolak angka radius, tarif, dan batas yang negatif', () => {
    const fields = [
      'courierRadiusKm',
      'courierBaseKm',
      'courierBaseFee',
      'courierPerKmFee',
      'freeShippingMin',
    ] as const;

    for (const field of fields) {
      const result = validateBrandSettings({ ...validSettings, [field]: -1 });
      expect(result.valid, field).toBe(false);
      expect(result.errors[field], field).toBeDefined();
    }
  });

  it('tidak lagi memvalidasi batas nilai sepatu', () => {
    const result = validateBrandSettings({
      ...validSettings,
      maxShoeValue: -1,
    });

    expect(result.valid).toBe(true);
    expect(result.errors.maxShoeValue).toBeUndefined();
  });

  it('menolak angka yang bukan finite number', () => {
    const result = validateBrandSettings({
      ...validSettings,
      courierRadiusKm: Number.NaN,
    });

    expect(result.valid).toBe(false);
    expect(result.errors.courierRadiusKm).toBeDefined();
  });

  it('menolak base km lebih besar dari radius', () => {
    const result = validateBrandSettings({
      ...validSettings,
      courierRadiusKm: 3,
      courierBaseKm: 3.5,
    });

    expect(result.valid).toBe(false);
    expect(result.errors.courierBaseKm).toBeDefined();
  });

  it('menerima base km sama dengan radius', () => {
    expect(
      validateBrandSettings({
        ...validSettings,
        courierRadiusKm: 5,
        courierBaseKm: 5,
      }).valid,
    ).toBe(true);
  });

  it('memvalidasi zona waktu lewat Intl', () => {
    expect(isValidTimeZone('Asia/Makassar')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);

    const result = validateBrandSettings({
      ...validSettings,
      timezone: 'Zona/TidakAda',
    });
    expect(result.valid).toBe(false);
    expect(result.errors.timezone).toBeDefined();
  });

  it('memvalidasi koordinat Titik asal', () => {
    expect(
      validateBrandSettings({
        ...validSettings,
        originLatitude: null,
        originLongitude: null,
      }).valid,
    ).toBe(false);

    expect(
      validateBrandSettings({
        ...validSettings,
        originLatitude: 91,
      }).valid,
    ).toBe(false);

    expect(
      validateBrandSettings({
        ...validSettings,
        originLongitude: -181,
      }).valid,
    ).toBe(false);

    expect(
      validateBrandSettings({
        ...validSettings,
        originLatitude: 0,
        originLongitude: 0,
        originAddress: '',
      }).errors.originAddress,
    ).toBeDefined();
  });

  it('menolak warna aksen yang bukan hex', () => {
    const result = validateBrandSettings({
      ...validSettings,
      accentColor: 'blue',
    });

    expect(result.valid).toBe(false);
    expect(result.errors.accentColor).toBeDefined();
  });

  it('menolak jam tutup yang tidak lebih lambat dari jam buka', () => {
    const result = validateBrandSettings({
      ...validSettings,
      openingTime: '10:00',
      closingTime: '09:00',
    });

    expect(result.valid).toBe(false);
    expect(result.errors.closingTime).toBeDefined();
  });

  it('mengizinkan jam buka dan jam tutup kosong', () => {
    expect(
      validateBrandSettings({
        ...validSettings,
        openingTime: null,
        closingTime: null,
      }).valid,
    ).toBe(true);
  });
});

describe('identitas dan tema Brand', () => {
  it('menormalkan warna aksen hex', () => {
    expect(normalizeAccentColor('#AbCdEf')).toBe('#abcdef');
    expect(normalizeAccentColor('bukan-warna')).toBeNull();
    expect(normalizeAccentColor(null)).toBeNull();
  });

  it('menurunkan palet aksen dari warna primer', () => {
    const palette = deriveAccentPalette('#1f4fd8');

    expect(palette.primary).toBe('#1f4fd8');
    expect(palette.hover).toMatch(/^#[0-9a-f]{6}$/);
    expect(palette.hover).not.toBe(palette.primary);
    expect(palette.soft).toContain('rgba(31, 79, 216');
  });

  it('memakai warna default bila aksen tidak valid', () => {
    expect(deriveAccentPalette('salah').primary).toBe(DEFAULT_ACCENT_COLOR);
  });

  it('mengambil identitas publik dari pengaturan', () => {
    expect(identityFromSettings(validSettings)).toEqual({
      brandName: 'Contoh Shoecare',
      logoUrl: null,
      accentColor: '#12abcd',
    });
  });
});

describe('evaluateBrandGate', () => {
  it('meminta pemilik mengisi Setup Brand bila pengaturan belum ada', () => {
    expect(evaluateBrandGate(null, owner)).toEqual({ state: 'setup' });
  });

  it('menahan operator menunggu pemilik bila pengaturan belum ada', () => {
    expect(evaluateBrandGate(null, operator)).toEqual({
      state: 'waiting_owner',
    });
  });

  it('membuka aplikasi bila pengaturan sudah ada', () => {
    expect(evaluateBrandGate(validSettings, owner)).toEqual({
      state: 'ready',
      settings: validSettings,
    });
    expect(evaluateBrandGate(validSettings, operator)).toEqual({
      state: 'ready',
      settings: validSettings,
    });
  });
});
