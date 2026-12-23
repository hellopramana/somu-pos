import { describe, expect, it } from 'vitest';
import {
  EMPTY_SERVICE,
  MAX_SERVICE_DESCRIPTION_LENGTH,
  formatRupiah,
  serviceEstimateLabel,
  validateService,
  type Service,
} from '../../src/lib/domain/service';

const validService: Service = {
  name: 'Standard Clean',
  price: 50000,
  minDays: 3,
  maxDays: 4,
  description: 'Cuci menyeluruh untuk sepatu sehari-hari.',
};

describe('validateService', () => {
  it('menerima Layanan yang valid', () => {
    expect(validateService(validService)).toEqual({ valid: true, errors: {} });
  });

  it('menerima harga 0 dan estimasi min sama dengan max', () => {
    expect(
      validateService({
        ...validService,
        price: 0,
        minDays: 1,
        maxDays: 1,
        description: '',
      }).valid,
    ).toBe(true);
  });

  it('menolak nama Layanan kosong', () => {
    const result = validateService({ ...validService, name: '   ' });

    expect(result.valid).toBe(false);
    expect(result.errors.name).toBeDefined();
  });

  it('menolak harga negatif, pecahan, dan bukan angka', () => {
    for (const price of [-1, 1.5, Number.NaN]) {
      const result = validateService({ ...validService, price });
      expect(result.valid, String(price)).toBe(false);
      expect(result.errors.price, String(price)).toBeDefined();
    }
  });

  it('menolak estimasi hari minimum kurang dari 1', () => {
    for (const minDays of [0, -2]) {
      const result = validateService({ ...validService, minDays });
      expect(result.valid, String(minDays)).toBe(false);
      expect(result.errors.minDays, String(minDays)).toBeDefined();
    }
  });

  it('menolak estimasi hari maksimum lebih kecil dari minimum', () => {
    const result = validateService({
      ...validService,
      minDays: 4,
      maxDays: 3,
    });

    expect(result.valid).toBe(false);
    expect(result.errors.maxDays).toBeDefined();
  });

  it('menolak estimasi hari yang bukan angka bulat', () => {
    const result = validateService({
      ...validService,
      minDays: 2.5,
      maxDays: Number.NaN,
    });

    expect(result.valid).toBe(false);
    expect(result.errors.minDays).toBeDefined();
    expect(result.errors.maxDays).toBeDefined();
  });

  it('menolak deskripsi melebihi batas wajar', () => {
    const result = validateService({
      ...EMPTY_SERVICE,
      ...validService,
      description: 'a'.repeat(MAX_SERVICE_DESCRIPTION_LENGTH + 1),
    });

    expect(result.valid).toBe(false);
    expect(result.errors.description).toBeDefined();
  });

  it('menerima deskripsi tepat di batas panjang', () => {
    expect(
      validateService({
        ...validService,
        description: 'a'.repeat(MAX_SERVICE_DESCRIPTION_LENGTH),
      }).valid,
    ).toBe(true);
  });
});

describe('label dan format Layanan', () => {
  it('menampilkan estimasi satu hari atau rentang hari', () => {
    expect(serviceEstimateLabel({ minDays: 3, maxDays: 3 })).toBe('3 hari');
    expect(serviceEstimateLabel({ minDays: 3, maxDays: 5 })).toBe('3–5 hari');
  });

  it('memformat rupiah dan menangani nilai tidak valid', () => {
    expect(formatRupiah(50000)).toBe('Rp 50.000');
    expect(formatRupiah(0)).toBe('Rp 0');
    expect(formatRupiah(Number.NaN)).toBe('-');
    expect(formatRupiah(-1)).toBe('-');
  });
});
