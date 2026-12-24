import { describe, expect, it } from 'vitest';
import {
  ALLOWED_PHOTO_MIME_TYPES,
  MAX_PHOTO_SIZE_BYTES,
  ORDER_PHOTO_SLOTS,
  PHOTO_LABELS,
  PHOTO_MIME_EXTENSIONS,
  PHOTO_STAGES,
  buildOrderPhotoPath,
  findOrderPhotoSlot,
  isAllowedPhotoMimeType,
  photoFileExtension,
  photoFileName,
  validatePhotoFile,
  validatePhotoSlot,
} from '../../src/lib/domain/order-photo';

describe('slot foto Order', () => {
  it('menyediakan 12 slot: 6 sebelum dan 6 sesudah dengan label yang benar', () => {
    expect(ORDER_PHOTO_SLOTS).toHaveLength(12);

    const before = ORDER_PHOTO_SLOTS.filter((slot) => slot.stage === 'before');
    const after = ORDER_PHOTO_SLOTS.filter((slot) => slot.stage === 'after');

    expect(before).toHaveLength(6);
    expect(after).toHaveLength(6);
    expect(before.map((slot) => slot.label)).toEqual([...PHOTO_LABELS]);
    expect(after.map((slot) => slot.label)).toEqual([...PHOTO_LABELS]);
    expect(PHOTO_LABELS).toEqual([
      'depan',
      'belakang',
      'kiri',
      'kanan',
      'atas',
      'bawah',
    ]);
    expect(PHOTO_STAGES).toEqual(['before', 'after']);
  });

  it('menerima slot valid dan menolak tahap atau label yang tidak dikenal', () => {
    for (const slot of ORDER_PHOTO_SLOTS) {
      expect(validatePhotoSlot(slot.stage, slot.label)).toEqual({
        valid: true,
        errors: {},
      });
      expect(findOrderPhotoSlot(slot.stage, slot.label)).toEqual(slot);
    }

    expect(findOrderPhotoSlot('during', 'depan')).toBeNull();
    expect(findOrderPhotoSlot('before', 'samping')).toBeNull();

    const invalidStage = validatePhotoSlot('during', 'depan');
    expect(invalidStage.valid).toBe(false);
    expect(invalidStage.errors.stage).toBeDefined();

    const invalidLabel = validatePhotoSlot('before', 'samping');
    expect(invalidLabel.valid).toBe(false);
    expect(invalidLabel.errors.label).toBeDefined();
  });
});

describe('validasi file foto', () => {
  it('hanya menerima JPEG, PNG, dan WebP', () => {
    expect(ALLOWED_PHOTO_MIME_TYPES).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
    ]);
    expect(PHOTO_MIME_EXTENSIONS).toEqual({
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    });

    for (const type of ALLOWED_PHOTO_MIME_TYPES) {
      expect(validatePhotoFile({ type, size: 1024 })).toEqual({
        valid: true,
        errors: {},
      });
      expect(isAllowedPhotoMimeType(type)).toBe(true);
    }

    for (const type of ['image/gif', 'image/svg+xml', 'application/pdf', '']) {
      const result = validatePhotoFile({ type, size: 1024 });
      expect(result.valid).toBe(false);
      expect(result.errors.type).toBeDefined();
      expect(isAllowedPhotoMimeType(type)).toBe(false);
      expect(photoFileExtension(type)).toBeNull();
    }
  });

  it('menerima ukuran 1 byte sampai 10 MB dan menolak di luar batas', () => {
    expect(
      validatePhotoFile({ type: 'image/jpeg', size: 1 }),
    ).toEqual({ valid: true, errors: {} });
    expect(
      validatePhotoFile({ type: 'image/jpeg', size: MAX_PHOTO_SIZE_BYTES }),
    ).toEqual({ valid: true, errors: {} });

    for (const size of [0, -1, MAX_PHOTO_SIZE_BYTES + 1, Number.NaN, 12.5]) {
      const result = validatePhotoFile({ type: 'image/png', size });
      expect(result.valid).toBe(false);
      expect(result.errors.size).toBeDefined();
    }

    expect(
      validatePhotoFile({ type: 'image/png', size: MAX_PHOTO_SIZE_BYTES + 1 })
        .errors.size,
    ).toBe('Ukuran foto maksimal 10 MB.');
  });
});

describe('helper path dan nama file foto', () => {
  it('membuat path privat sesuai Order, tahap, label, dan ekstensi MIME', () => {
    expect(
      buildOrderPhotoPath({
        orderId: 'SOMU-261224-001',
        stage: 'before',
        label: 'depan',
        mimeType: 'image/jpeg',
        uniqueSuffix: 'foto-1',
      }),
    ).toBe('SOMU-261224-001/before/depan-foto-1.jpg');

    expect(
      buildOrderPhotoPath({
        orderId: 'UJI-1',
        stage: 'after',
        label: 'bawah',
        mimeType: 'image/webp',
        uniqueSuffix: 'abc',
      }),
    ).toBe('UJI-1/after/bawah-abc.webp');

    expect(
      buildOrderPhotoPath({
        orderId: 'UJI-1',
        stage: 'after',
        label: 'kiri',
        mimeType: 'image/png',
        uniqueSuffix: 'abc',
      }),
    ).toBe('UJI-1/after/kiri-abc.png');
  });

  it('menolak path dengan slot, MIME, Order, atau suffix tidak valid', () => {
    expect(() =>
      buildOrderPhotoPath({
        orderId: 'UJI-1',
        stage: 'during',
        label: 'depan',
        mimeType: 'image/jpeg',
        uniqueSuffix: 'abc',
      }),
    ).toThrow();

    expect(() =>
      buildOrderPhotoPath({
        orderId: 'UJI-1',
        stage: 'before',
        label: 'depan',
        mimeType: 'image/gif',
        uniqueSuffix: 'abc',
      }),
    ).toThrow();

    expect(() =>
      buildOrderPhotoPath({
        orderId: '   ',
        stage: 'before',
        label: 'depan',
        mimeType: 'image/jpeg',
        uniqueSuffix: 'abc',
      }),
    ).toThrow();

    expect(() =>
      buildOrderPhotoPath({
        orderId: 'UJI-1',
        stage: 'before',
        label: 'depan',
        mimeType: 'image/jpeg',
        uniqueSuffix: '   ',
      }),
    ).toThrow();
  });

  it('membersihkan nama file dan memakai nama cadangan saat kosong', () => {
    expect(photoFileName('C:\\foto\\sepatu depan.JPG', 'image/jpeg')).toBe(
      'sepatu depan.JPG',
    );
    expect(photoFileName('folder/lama.png', 'image/png')).toBe('lama.png');
    expect(photoFileName('', 'image/webp')).toBe('foto.webp');
    expect(photoFileName('   ', 'image/jpeg')).toBe('foto.jpg');
    expect(photoFileName('a'.repeat(300), 'image/png')).toHaveLength(255);
  });
});
