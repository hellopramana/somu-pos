import { describe, expect, it } from 'vitest';
import { formatOrderDate } from '../../src/lib/domain/order';
import {
  buildOrderWaData,
  buildPickupGroupWaData,
  buildWhatsAppLink,
  isValidWhatsAppNumber,
  renderOrderWaMessage,
  renderPickupGroupWaMessage,
  toWhatsAppNumber,
} from '../../src/lib/domain/wa-message';

const TEMPLATE = [
  'Halo {nama_pelanggan}!',
  'Order {id_order} - Layanan {layanan}.',
  'Total tagihan {total_tagihan}.',
  'Estimasi selesai {estimasi_selesai}.',
].join('\n');

describe('buildOrderWaData / renderOrderWaMessage', () => {
  it('mengisi semua placeholder dari data Order dan tagihan Grup pickup', () => {
    const input = {
      customerName: 'Budi Santoso',
      orderId: 'SOMU-261224-001',
      serviceName: 'Deep Clean',
      totalTagihan: 125000,
      estimatedCompletionDate: '2026-12-29',
    };

    expect(buildOrderWaData(input)).toEqual({
      customerName: 'Budi Santoso',
      orderId: 'SOMU-261224-001',
      serviceName: 'Deep Clean',
      totalAmount: 125000,
      estimatedDone: formatOrderDate('2026-12-29'),
    });

    expect(renderOrderWaMessage(TEMPLATE, input)).toBe(
      [
        'Halo Budi Santoso!',
        'Order SOMU-261224-001 - Layanan Deep Clean.',
        'Total tagihan Rp 125.000.',
        `Estimasi selesai ${formatOrderDate('2026-12-29')}.`,
      ].join('\n'),
    );
  });

  it('menangani data Order yang hilang tanpa undefined atau NaN', () => {
    const rendered = renderOrderWaMessage(TEMPLATE, {
      customerName: null,
      orderId: '   ',
      serviceName: undefined,
      totalTagihan: Number.NaN,
      estimatedCompletionDate: 'bukan tanggal',
    });

    expect(rendered).not.toContain('undefined');
    expect(rendered).not.toContain('NaN');
    expect(rendered).toContain('Halo -!');
    expect(rendered).toContain('Order - - Layanan -.');
    expect(rendered).toContain('Total tagihan -.');
    expect(rendered).toContain('Estimasi selesai -.');
  });
});

describe('buildPickupGroupWaData / renderPickupGroupWaMessage', () => {
  it('menggabungkan ID Order dan Layanan, memakai Estimasi selesai paling akhir, dan total tagihan grup', () => {
    const input = {
      customerName: 'Sari Dewi',
      orders: [
        {
          id: 'SOMU-261224-001',
          serviceName: 'Standard Clean',
          estimatedCompletionDate: '2026-12-27',
        },
        {
          id: 'SOMU-261224-002',
          serviceName: 'Deep Clean',
          estimatedCompletionDate: '2026-12-29',
        },
        {
          id: 'SOMU-261224-003',
          serviceName: 'Unyellowing + Deep Clean',
          estimatedCompletionDate: '2026-12-28',
        },
      ],
      totalTagihan: 245000,
    };

    expect(buildPickupGroupWaData(input)).toEqual({
      customerName: 'Sari Dewi',
      orderId: 'SOMU-261224-001, SOMU-261224-002, SOMU-261224-003',
      serviceName:
        'Standard Clean, Deep Clean, Unyellowing + Deep Clean',
      totalAmount: 245000,
      estimatedDone: formatOrderDate('2026-12-29'),
    });

    expect(renderPickupGroupWaMessage(TEMPLATE, input)).toBe(
      [
        'Halo Sari Dewi!',
        'Order SOMU-261224-001, SOMU-261224-002, SOMU-261224-003 - Layanan Standard Clean, Deep Clean, Unyellowing + Deep Clean.',
        'Total tagihan Rp 245.000.',
        `Estimasi selesai ${formatOrderDate('2026-12-29')}.`,
      ].join('\n'),
    );
  });

  it('menangani Grup pickup tanpa Order dan data yang hilang dengan aman', () => {
    const rendered = renderPickupGroupWaMessage(TEMPLATE, {
      customerName: '',
      orders: [],
      totalTagihan: null,
    });

    expect(rendered).not.toContain('undefined');
    expect(rendered).not.toContain('NaN');
    expect(rendered).toContain('Halo -!');
    expect(rendered).toContain('Order - - Layanan -.');
    expect(rendered).toContain('Total tagihan -.');
    expect(rendered).toContain('Estimasi selesai -.');
  });

  it('mengabaikan Estimasi selesai yang tidak valid saat memilih tanggal paling akhir', () => {
    const data = buildPickupGroupWaData({
      customerName: 'Andi',
      orders: [
        {
          id: 'SOMU-261224-001',
          serviceName: 'Standard Clean',
          estimatedCompletionDate: 'tidak valid',
        },
        {
          id: 'SOMU-261224-002',
          serviceName: 'Deep Clean',
          estimatedCompletionDate: '2026-12-28',
        },
      ],
      totalTagihan: 100000,
    });

    expect(data.estimatedDone).toBe(formatOrderDate('2026-12-28'));
  });
});

describe('normalisasi nomor dan tautan WhatsApp', () => {
  it('menormalkan variasi nomor Indonesia ke format 62', () => {
    for (const phone of [
      '081234567890',
      '0812-3456-7890',
      '0812 3456 7890',
      '(0812) 3456 7890',
      '+62 812-3456-7890',
      '+6281234567890',
      '6281234567890',
      '81234567890',
    ]) {
      expect(toWhatsAppNumber(phone), phone).toBe('6281234567890');
      expect(isValidWhatsAppNumber(phone), phone).toBe(true);
    }
  });

  it('menolak nomor kosong atau tidak valid', () => {
    for (const phone of [
      '',
      '   ',
      null,
      undefined,
      'abc',
      '12345',
      '0812',
      '0123456789',
      '+1 555 1234',
    ]) {
      expect(toWhatsAppNumber(phone), String(phone)).toBeNull();
      expect(isValidWhatsAppNumber(phone), String(phone)).toBe(false);
      expect(
        buildWhatsAppLink({ phone, message: 'Halo' }),
        String(phone),
      ).toBeNull();
    }
  });

  it('membuat tautan wa.me dengan pesan ter-encode', () => {
    const message = 'Halo Budi,\nTotal Rp 125.000 & siap? Cek: https://contoh.id/a b';

    expect(
      buildWhatsAppLink({ phone: '0812-3456-7890', message }),
    ).toBe(
      `https://wa.me/6281234567890?text=${encodeURIComponent(message)}`,
    );
    expect(
      buildWhatsAppLink({ phone: '0812-3456-7890', message }),
    ).toBe(
      'https://wa.me/6281234567890?text=Halo%20Budi%2C%0ATotal%20Rp%20125.000%20%26%20siap%3F%20Cek%3A%20https%3A%2F%2Fcontoh.id%2Fa%20b',
    );
  });

  it('tetap membuat tautan wa.me untuk pesan kosong bila nomor valid', () => {
    expect(
      buildWhatsAppLink({ phone: '081234567890', message: '' }),
    ).toBe('https://wa.me/6281234567890?text=');
    expect(buildWhatsAppLink({ phone: '081234567890' })).toBe(
      'https://wa.me/6281234567890?text=',
    );
  });
});
