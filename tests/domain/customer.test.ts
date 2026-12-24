import { describe, expect, it } from 'vitest';
import {
  EMPTY_CUSTOMER,
  MAX_CUSTOMER_ADDRESS_LENGTH,
  findCustomerByExactWaNumber,
  isValidWaNumber,
  matchCustomers,
  normalizeWaNumber,
  searchCustomers,
  suggestCustomers,
  validateCustomer,
  type Customer,
} from '../../src/lib/domain/customer';

const validCustomer: Customer = {
  name: 'Budi Santoso',
  waNumber: '081234567890',
  defaultAddress: 'Jalan Contoh No. 1',
};

describe('validateCustomer', () => {
  it('menerima Pelanggan yang valid', () => {
    expect(validateCustomer(validCustomer)).toEqual({
      valid: true,
      errors: {},
    });
  });

  it('menerima alamat default kosong', () => {
    expect(
      validateCustomer({ ...validCustomer, defaultAddress: '' }).valid,
    ).toBe(true);
    expect(validateCustomer(EMPTY_CUSTOMER).valid).toBe(false);
  });

  it('menolak nama Pelanggan kosong', () => {
    const result = validateCustomer({ ...validCustomer, name: '   ' });

    expect(result.valid).toBe(false);
    expect(result.errors.name).toContain('wajib');
  });

  it('menolak nomor WA kosong', () => {
    const result = validateCustomer({ ...validCustomer, waNumber: '  ' });

    expect(result.valid).toBe(false);
    expect(result.errors.waNumber).toContain('wajib');
  });

  it('menolak nomor WA yang formatnya tidak wajar', () => {
    for (const waNumber of [
      'abc',
      '12345',
      '0812',
      '0812abc',
      '+1 555 1234',
      '0123456789',
    ]) {
      const result = validateCustomer({ ...validCustomer, waNumber });
      expect(result.valid, waNumber).toBe(false);
      expect(result.errors.waNumber, waNumber).toBeDefined();
    }
  });

  it('menerima variasi penulisan nomor WA Indonesia', () => {
    for (const waNumber of [
      '081234567890',
      '0812-3456-7890',
      '0812 3456 7890',
      '(0812) 3456 7890',
      '+62 812-3456-7890',
      '6281234567890',
      '81234567890',
    ]) {
      expect(isValidWaNumber(waNumber), waNumber).toBe(true);
      expect(
        validateCustomer({ ...validCustomer, waNumber }).valid,
        waNumber,
      ).toBe(true);
    }
  });

  it('menolak alamat default melebihi batas panjang', () => {
    const result = validateCustomer({
      ...validCustomer,
      defaultAddress: 'a'.repeat(MAX_CUSTOMER_ADDRESS_LENGTH + 1),
    });

    expect(result.valid).toBe(false);
    expect(result.errors.defaultAddress).toBeDefined();
  });

  it('menerima alamat default tepat di batas panjang', () => {
    expect(
      validateCustomer({
        ...validCustomer,
        defaultAddress: 'a'.repeat(MAX_CUSTOMER_ADDRESS_LENGTH),
      }).valid,
    ).toBe(true);
  });
});

describe('normalizeWaNumber', () => {
  it('menyeragamkan nomor WA ke format 08', () => {
    expect(normalizeWaNumber('081234567890')).toBe('081234567890');
    expect(normalizeWaNumber('0812-3456-7890')).toBe('081234567890');
    expect(normalizeWaNumber('+62 812-3456-7890')).toBe('081234567890');
    expect(normalizeWaNumber('6281234567890')).toBe('081234567890');
    expect(normalizeWaNumber('81234567890')).toBe('081234567890');
  });

  it('membiarkan nilai yang tidak bisa dinormalkan apa adanya', () => {
    expect(normalizeWaNumber('  ')).toBe('');
    expect(normalizeWaNumber('bukan nomor')).toBe('bukannomor');
    expect(normalizeWaNumber('+1 555 1234')).toBe('+15551234');
  });
});

describe('searchCustomers', () => {
  const customers: Customer[] = [
    {
      id: '1',
      name: 'Budi Santoso',
      waNumber: '081234567890',
      defaultAddress: '',
    },
    {
      id: '2',
      name: 'Sari Dewi',
      waNumber: '085712345678',
      defaultAddress: '',
    },
    {
      id: '3',
      name: 'Andi Wijaya',
      waNumber: '081399998888',
      defaultAddress: '',
    },
  ];

  it('mengembalikan semua Pelanggan bila pencarian kosong', () => {
    expect(searchCustomers(customers, '')).toHaveLength(3);
    expect(searchCustomers(customers, '   ')).toHaveLength(3);
  });

  it('mencari Pelanggan berdasarkan nama tanpa membedakan huruf besar', () => {
    expect(searchCustomers(customers, 'budi').map((c) => c.name)).toEqual([
      'Budi Santoso',
    ]);
    expect(searchCustomers(customers, 'ANDI').map((c) => c.name)).toEqual([
      'Andi Wijaya',
    ]);
  });

  it('mencari Pelanggan berdasarkan nomor WA lengkap maupun sebagian', () => {
    expect(searchCustomers(customers, '0812').map((c) => c.name)).toEqual([
      'Budi Santoso',
    ]);
    expect(searchCustomers(customers, '0813').map((c) => c.name)).toEqual([
      'Andi Wijaya',
    ]);
    expect(searchCustomers(customers, '3456').map((c) => c.name)).toEqual([
      'Budi Santoso',
      'Sari Dewi',
    ]);
  });

  it('mencari nomor WA dengan prefix +62 atau 62', () => {
    expect(searchCustomers(customers, '+62 857').map((c) => c.name)).toEqual([
      'Sari Dewi',
    ]);
    expect(searchCustomers(customers, '62812').map((c) => c.name)).toEqual([
      'Budi Santoso',
    ]);
    expect(searchCustomers(customers, '62')).toEqual([]);
  });

  it('mengembalikan daftar kosong bila tidak ada yang cocok', () => {
    expect(searchCustomers(customers, 'tidakada')).toEqual([]);
  });
});

describe('pencocokan Pelanggan untuk wizard Order Baru', () => {
  const customers: Customer[] = [
    {
      id: '1',
      name: 'Budi Santoso',
      waNumber: '081234567890',
      defaultAddress: 'Jalan Contoh No. 1',
    },
    {
      id: '2',
      name: 'Sari Dewi',
      waNumber: '085712345678',
      defaultAddress: '',
    },
    {
      id: '3',
      name: 'Andi Wijaya',
      waNumber: '081399998888',
      defaultAddress: '',
    },
  ];

  it('memakai Pelanggan secara otomatis bila No HP sama persis setelah normalisasi', () => {
    expect(findCustomerByExactWaNumber(customers, '081234567890')?.id).toBe(
      '1',
    );
    expect(findCustomerByExactWaNumber(customers, '+62 812-3456-7890')?.id).toBe(
      '1',
    );
    expect(findCustomerByExactWaNumber(customers, '6281234567890')?.id).toBe(
      '1',
    );
    expect(findCustomerByExactWaNumber(customers, '0812')).toBeNull();
    expect(findCustomerByExactWaNumber(customers, '')).toBeNull();
  });

  it('menyarankan Pelanggan yang cocok berdasarkan nama atau nomor WA ternormalisasi', () => {
    expect(
      suggestCustomers(customers, { name: 'budi' }).map((c) => c.id),
    ).toEqual(['1']);
    expect(
      suggestCustomers(customers, { waNumber: '+62 857' }).map((c) => c.id),
    ).toEqual(['2']);
    expect(
      suggestCustomers(customers, { name: 'sari', waNumber: '0813' }).map(
        (c) => c.id,
      ),
    ).toEqual(['2', '3']);
    expect(suggestCustomers(customers, {})).toEqual([]);
  });

  it('membedakan No HP persis dari saran nama yang nomornya berbeda', () => {
    const result = matchCustomers(customers, {
      name: 'Budi',
      waNumber: '081299990000',
    });

    expect(result.exactMatch).toBeNull();
    expect(result.suggestions.map((c) => c.id)).toEqual(['1']);
  });

  it('mengembalikan exactMatch dan saran saat No HP sama persis', () => {
    const result = matchCustomers(customers, {
      name: 'Budi',
      waNumber: '0812-3456-7890',
    });

    expect(result.exactMatch?.id).toBe('1');
    expect(result.suggestions.map((c) => c.id)).toEqual(['1']);
  });
});
