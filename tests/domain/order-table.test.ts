import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ORDER_TABLE_PAGE_SIZE,
  DEFAULT_ORDER_TABLE_SORT,
  ORDER_TABLE_COLUMN_LABELS,
  ORDER_TABLE_SORT_OPTIONS,
  filterOrderTableRows,
  formatOrderPickupCell,
  orderCreatedDate,
  orderTableColumnLabel,
  orderTableSortValue,
  packageBadgeLabel,
  paginateOrderTableRows,
  parseOrderTableSortValue,
  sortOrderTableRows,
  toggleOrderTableSort,
  type OrderTableSortable,
} from '../../src/lib/domain/order-table';

function makeRow(
  overrides: Partial<OrderTableSortable> = {},
): OrderTableSortable {
  return {
    id: 'SOMU-261225-001',
    pickupGroupId: 'group-1',
    serviceName: 'Standard Clean',
    customerName: 'Budi Santoso',
    customerWaNumber: '081234567890',
    status: 'Baru',
    estimatedCompletionDate: '2026-12-27',
    createdAt: '2026-12-25T03:00:00Z',
    ...overrides,
  } as OrderTableSortable;
}

describe('label kolom dan urutan tabel Order', () => {
  it('menyediakan label kolom berbahasa Indonesia', () => {
    expect(ORDER_TABLE_COLUMN_LABELS).toEqual({
      id: 'ID Order',
      customer: 'Pelanggan',
      service: 'Layanan',
      pickup: 'Antar jemput',
      estimatedCompletionDate: 'Estimasi selesai',
      status: 'Status order',
      totalTagihan: 'Total tagihan Grup pickup',
      actions: 'Aksi',
    });
    expect(orderTableColumnLabel('pickup')).toBe('Antar jemput');
  });

  it('memiliki opsi urut untuk tanggal masuk, Pelanggan, Estimasi selesai, dan Status order', () => {
    const keys = new Set(ORDER_TABLE_SORT_OPTIONS.map((option) => option.key));

    expect(keys).toEqual(
      new Set(['createdAt', 'customerName', 'estimatedCompletionDate', 'status']),
    );
    expect(DEFAULT_ORDER_TABLE_SORT).toEqual({
      key: 'createdAt',
      direction: 'desc',
    });
  });

  it('mengubah nilai urutan menjadi teks dan kembali dengan aman', () => {
    const sort = { key: 'customerName', direction: 'desc' } as const;

    expect(orderTableSortValue(sort)).toBe('customerName:desc');
    expect(parseOrderTableSortValue('customerName:desc')).toEqual(sort);
    expect(parseOrderTableSortValue('tidak-valid')).toEqual(
      DEFAULT_ORDER_TABLE_SORT,
    );
  });

  it('membalik arah urutan saat kolom yang sama dipilih lagi', () => {
    expect(
      toggleOrderTableSort({ key: 'customerName', direction: 'asc' }, 'customerName'),
    ).toEqual({ key: 'customerName', direction: 'desc' });

    expect(
      toggleOrderTableSort({ key: 'customerName', direction: 'asc' }, 'status'),
    ).toEqual({ key: 'status', direction: 'asc' });
  });
});

describe('pencarian tabel Order', () => {
  const ROWS = [
    makeRow(),
    makeRow({
      id: 'SOMU-261225-002',
      customerName: 'Sari Dewi',
      customerWaNumber: '089876543210',
      serviceName: 'Deep Clean',
      status: 'Diproses',
    }),
    makeRow({
      id: 'SOMU-261225-003',
      customerName: 'Andi Wijaya',
      customerWaNumber: '081122334455',
      serviceName: 'Paket Lengkap',
      status: 'Selesai',
    }),
  ];

  it('mencari berdasarkan ID Order, nama Pelanggan, nomor WA, dan Layanan', () => {
    expect(filterOrderTableRows(ROWS, { query: '261225-003' }).map((r) => r.id)).toEqual([
      'SOMU-261225-003',
    ]);
    expect(filterOrderTableRows(ROWS, { query: 'sari' }).map((r) => r.id)).toEqual([
      'SOMU-261225-002',
    ]);
    expect(filterOrderTableRows(ROWS, { query: 'deep clean' }).map((r) => r.id)).toEqual([
      'SOMU-261225-002',
    ]);
  });

  it('mencari nomor WA dalam format lokal maupun +62', () => {
    expect(filterOrderTableRows(ROWS, { query: '0898' }).map((r) => r.id)).toEqual([
      'SOMU-261225-002',
    ]);
    expect(
      filterOrderTableRows(ROWS, { query: '+62 812-3456-7890' }).map((r) => r.id),
    ).toEqual(['SOMU-261225-001']);
    expect(filterOrderTableRows(ROWS, { query: '62 811' }).map((r) => r.id)).toEqual([
      'SOMU-261225-003',
    ]);
  });

  it('menggabungkan pencarian dengan filter Status order', () => {
    expect(
      filterOrderTableRows(ROWS, { query: 'sari', status: 'Baru' }),
    ).toHaveLength(0);
    expect(
      filterOrderTableRows(ROWS, { status: 'Selesai' }).map((r) => r.id),
    ).toEqual(['SOMU-261225-003']);
  });
});

describe('filter rentang tanggal Order masuk', () => {
  const ROWS = [
    makeRow({
      id: 'A',
      createdAt: '2026-12-24T17:00:00Z',
    }),
    makeRow({
      id: 'B',
      createdAt: '2026-12-25T16:00:00Z',
    }),
    makeRow({
      id: 'C',
      createdAt: '2026-12-20T01:00:00Z',
    }),
    makeRow({
      id: 'D',
      createdAt: undefined,
    }),
  ];

  it('menghitung tanggal Order masuk dari zona waktu Brand', () => {
    expect(orderCreatedDate('2026-12-24T17:00:00Z', 'Asia/Makassar')).toBe(
      '2026-12-25',
    );
    expect(orderCreatedDate('2026-12-24T17:00:00Z', 'UTC')).toBe('2026-12-24');
    expect(orderCreatedDate('bukan-tanggal', 'Asia/Makassar')).toBe('');
  });

  it('menyaring rentang tanggal lokal secara inklusif', () => {
    expect(
      filterOrderTableRows(ROWS, {
        timezone: 'Asia/Makassar',
        dateFrom: '2026-12-25',
        dateTo: '2026-12-25',
      }).map((r) => r.id),
    ).toEqual(['A']);

    expect(
      filterOrderTableRows(ROWS, {
        timezone: 'Asia/Makassar',
        dateFrom: '2026-12-25',
        dateTo: '2026-12-26',
      }).map((r) => r.id),
    ).toEqual(['A', 'B']);

    expect(
      filterOrderTableRows(ROWS, {
        timezone: 'Asia/Makassar',
        dateFrom: '2026-12-25',
      }).map((r) => r.id),
    ).toEqual(['A', 'B']);
  });

  it('mengecualikan Order tanpa tanggal masuk yang valid saat rentang dipakai', () => {
    expect(
      filterOrderTableRows(ROWS, {
        timezone: 'Asia/Makassar',
        dateFrom: '2026-12-01',
        dateTo: '2026-12-31',
      }).map((r) => r.id),
    ).toEqual(['A', 'B', 'C']);
  });

  it('mengabaikan batas tanggal yang tidak valid', () => {
    expect(
      filterOrderTableRows(ROWS, {
        timezone: 'Asia/Makassar',
        dateFrom: '2026-02-30',
        dateTo: '',
      }).map((r) => r.id),
    ).toEqual(['A', 'B', 'C', 'D']);
  });
});

describe('pengurutan tabel Order', () => {
  const ROWS = [
    makeRow({
      id: 'C',
      customerName: 'Citra',
      status: 'Selesai',
      estimatedCompletionDate: '2026-12-29',
      createdAt: '2026-12-24T01:00:00Z',
    }),
    makeRow({
      id: 'A',
      customerName: 'Andi',
      status: 'Baru',
      estimatedCompletionDate: '2026-12-27',
      createdAt: '2026-12-25T01:00:00Z',
    }),
    makeRow({
      id: 'B',
      customerName: 'Budi',
      status: 'Diproses',
      estimatedCompletionDate: '2026-12-28',
      createdAt: '2026-12-26T01:00:00Z',
    }),
  ];

  it('default mengurutkan tanggal masuk terbaru lebih dulu', () => {
    expect(sortOrderTableRows(ROWS).map((r) => r.id)).toEqual(['B', 'A', 'C']);
  });

  it('mengurutkan tanggal masuk secara naik dan turun', () => {
    expect(
      sortOrderTableRows(ROWS, { key: 'createdAt', direction: 'asc' }).map((r) => r.id),
    ).toEqual(['C', 'A', 'B']);
  });

  it('meletakkan Order tanpa tanggal masuk di akhir urutan', () => {
    const rows = [
      ...ROWS,
      makeRow({ id: 'D', createdAt: undefined }),
    ];

    expect(
      sortOrderTableRows(rows, { key: 'createdAt', direction: 'desc' }).map((r) => r.id),
    ).toEqual(['B', 'A', 'C', 'D']);
    expect(
      sortOrderTableRows(rows, { key: 'createdAt', direction: 'asc' }).map((r) => r.id),
    ).toEqual(['C', 'A', 'B', 'D']);
  });

  it('mengurutkan nama Pelanggan A-Z dan Z-A', () => {
    expect(
      sortOrderTableRows(ROWS, { key: 'customerName', direction: 'asc' }).map((r) => r.id),
    ).toEqual(['A', 'B', 'C']);
    expect(
      sortOrderTableRows(ROWS, { key: 'customerName', direction: 'desc' }).map((r) => r.id),
    ).toEqual(['C', 'B', 'A']);
  });

  it('mengurutkan Estimasi selesai terdekat dan terjauh', () => {
    expect(
      sortOrderTableRows(ROWS, {
        key: 'estimatedCompletionDate',
        direction: 'asc',
      }).map((r) => r.id),
    ).toEqual(['A', 'B', 'C']);
    expect(
      sortOrderTableRows(ROWS, {
        key: 'estimatedCompletionDate',
        direction: 'desc',
      }).map((r) => r.id),
    ).toEqual(['C', 'B', 'A']);
  });

  it('mengurutkan Status order mengikuti urutan Status order', () => {
    expect(
      sortOrderTableRows(ROWS, { key: 'status', direction: 'asc' }).map((r) => r.id),
    ).toEqual(['A', 'B', 'C']);
    expect(
      sortOrderTableRows(ROWS, { key: 'status', direction: 'desc' }).map((r) => r.id),
    ).toEqual(['C', 'B', 'A']);
  });
});

describe('paginasi tabel Order', () => {
  const ROWS = Array.from({ length: 30 }, (_, index) => ({ id: index + 1 }));

  it('memakai default 25 baris per halaman', () => {
    const page = paginateOrderTableRows(ROWS);

    expect(DEFAULT_ORDER_TABLE_PAGE_SIZE).toBe(25);
    expect(page).toMatchObject({
      page: 1,
      pageSize: 25,
      totalRows: 30,
      totalPages: 2,
      startRow: 1,
      endRow: 25,
    });
    expect(page.rows).toHaveLength(25);
    expect(page.rows[0]).toEqual({ id: 1 });
  });

  it('menampilkan halaman kedua dan memotong baris terakhir', () => {
    const page = paginateOrderTableRows(ROWS, { page: 2 });

    expect(page).toMatchObject({
      page: 2,
      totalPages: 2,
      startRow: 26,
      endRow: 30,
    });
    expect(page.rows.map((row) => row.id)).toEqual([26, 27, 28, 29, 30]);
  });

  it('mendukung 50 baris per halaman dan membatasi halaman di rentang valid', () => {
    const page = paginateOrderTableRows(ROWS, { page: 99, pageSize: 50 });

    expect(page).toMatchObject({
      page: 1,
      pageSize: 50,
      totalPages: 1,
      startRow: 1,
      endRow: 30,
    });
    expect(page.rows).toHaveLength(30);

    expect(
      paginateOrderTableRows(ROWS, { page: 0, pageSize: 30 }).pageSize,
    ).toBe(25);
  });

  it('mengembalikan hasil kosong yang aman untuk daftar tanpa baris', () => {
    expect(paginateOrderTableRows([])).toEqual({
      rows: [],
      page: 1,
      pageSize: 25,
      totalRows: 0,
      totalPages: 1,
      startRow: 0,
      endRow: 0,
    });
  });
});

describe('label sel tabel Order', () => {
  it('menandai Layanan Paket saja', () => {
    expect(packageBadgeLabel('package')).toBe('Paket');
    expect(packageBadgeLabel('service')).toBeNull();
  });

  it('menampilkan jadwal dan alamat untuk Grup pickup antar jemput', () => {
    const label = formatOrderPickupCell({
      pickupMode: 'antar_jemput',
      address: 'Jalan Contoh No. 1',
      pickupDate: '2026-12-25',
      pickupTime: '09:30',
    });

    expect(label).toContain('09:30');
    expect(label).toContain('Jalan Contoh No. 1');
  });

  it('menampilkan Tanpa antar jemput untuk grup tanpa antar jemput', () => {
    expect(
      formatOrderPickupCell({
        pickupMode: 'tanpa_antar_jemput',
        address: '',
        pickupDate: '',
        pickupTime: null,
      }),
    ).toBe('Tanpa antar jemput');
  });

  it('menampilkan teks aman bila Grup pickup tidak ditemukan', () => {
    expect(formatOrderPickupCell(null)).toBe('Grup pickup tidak ditemukan');
  });
});
