import { describe, expect, it } from 'vitest';
import {
  validateWaTemplate,
  renderWaTemplate,
  type WaTemplate,
} from '../../src/lib/domain/wa-template';

const validTemplate: WaTemplate = {
  name: 'Update proses',
  content: 'Halo {nama_pelanggan}, Order {id_order} sedang diproses.',
};

describe('validateWaTemplate', () => {
  it('menerima template yang valid', () => {
    expect(validateWaTemplate(validTemplate)).toEqual({
      valid: true,
      errors: {},
    });
  });

  it('menolak nama template kosong', () => {
    const result = validateWaTemplate({ ...validTemplate, name: '  ' });

    expect(result.valid).toBe(false);
    expect(result.errors.name).toBeDefined();
  });

  it('menolak isi pesan kosong', () => {
    const result = validateWaTemplate({ ...validTemplate, content: '\n  ' });

    expect(result.valid).toBe(false);
    expect(result.errors.content).toBeDefined();
  });
});

describe('renderWaTemplate', () => {
  it('mengganti semua placeholder untuk data contoh', () => {
    const rendered = renderWaTemplate(
      [
        'Halo {nama_pelanggan}!',
        'Order {id_order} untuk Layanan {layanan} sudah siap.',
        'Total tagihan: {total_tagihan}.',
        'Estimasi selesai: {estimasi_selesai}.',
      ].join('\n'),
      {
        customerName: 'Budi',
        orderId: 'SOMU-260101-001',
        serviceName: 'Deep Clean',
        totalAmount: 125000,
        estimatedDone: '5 Januari 2026',
      },
    );

    expect(rendered).toBe(
      [
        'Halo Budi!',
        'Order SOMU-260101-001 untuk Layanan Deep Clean sudah siap.',
        'Total tagihan: Rp 125.000.',
        'Estimasi selesai: 5 Januari 2026.',
      ].join('\n'),
    );
  });

  it('mengganti placeholder berulang dan menerima spasi di dalam kurung kurawal', () => {
    expect(
      renderWaTemplate('{nama_pelanggan} / { nama_pelanggan }', {
        customerName: 'Sari',
      }),
    ).toBe('Sari / Sari');
  });

  it('menangani data kosong tanpa menghasilkan undefined atau NaN', () => {
    const rendered = renderWaTemplate(
      '{nama_pelanggan}|{id_order}|{layanan}|{total_tagihan}|{estimasi_selesai}',
      {
        customerName: null,
        orderId: '  ',
        serviceName: undefined,
        totalAmount: Number.NaN,
        estimatedDone: null,
      },
    );

    expect(rendered).toBe('-|-|-|-|-');
    expect(rendered).not.toContain('undefined');
    expect(rendered).not.toContain('NaN');
  });

  it('menangani pemanggilan tanpa data sama sekali', () => {
    const rendered = renderWaTemplate('Halo {nama_pelanggan}');

    expect(rendered).toBe('Halo -');
  });

  it('membiarkan placeholder tidak dikenal apa adanya', () => {
    expect(
      renderWaTemplate('Halo {nama_pelanggan}, {placeholder_lain}', {
        customerName: 'Budi',
      }),
    ).toBe('Halo Budi, {placeholder_lain}');
  });
});
