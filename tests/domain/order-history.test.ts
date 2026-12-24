import { describe, expect, it } from 'vitest';
import {
  ORDER_STATUSES,
  REWASH_WARRANTY_HOURS,
  calculateRewashWarrantyDeadline,
  formatRewashWarrantyDeadline,
  isWithinRewashWarranty,
  lastCompletedAt,
  planOrderRewashChange,
  planOrderStatusChange,
  sortOrderHistoryNewestFirst,
  validateOrderStatusChange,
  type OrderHistoryEntry,
} from '../../src/lib/domain/order';

const ACTOR = { id: 'user-1', name: 'Pemilik Aktif' };
const AT = '2026-12-24T04:00:00.000Z';

describe('perubahan Status order bebas', () => {
  it('mengizinkan semua 5 Status order dipilih dari status mana pun', () => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        const plan = planOrderStatusChange({
          orderId: 'ORDER-1',
          fromStatus: from,
          toStatus: to,
          note: to === 'Dibatalkan' ? 'Pelanggan membatalkan' : '',
          actor: ACTOR,
          at: AT,
        });

        expect(plan.valid).toBe(true);
        expect(plan.entry?.fromStatus).toBe(from);
        expect(plan.entry?.toStatus).toBe(to);
      }
    }
  });

  it('mengizinkan lompatan maju dan kembali ke status sebelumnya', () => {
    const jump = planOrderStatusChange({
      orderId: 'ORDER-1',
      fromStatus: 'Baru',
      toStatus: 'Selesai',
      note: '',
      actor: ACTOR,
      at: AT,
    });
    expect(jump.valid).toBe(true);

    const back = planOrderStatusChange({
      orderId: 'ORDER-1',
      fromStatus: 'Selesai',
      toStatus: 'Baru',
      note: '',
      actor: ACTOR,
      at: AT,
    });
    expect(back.valid).toBe(true);
  });

  it('menolak status yang tidak dikenal', () => {
    const result = validateOrderStatusChange({ toStatus: 'Dikerjakan', note: '' });
    expect(result.valid).toBe(false);
    expect(result.errors.toStatus).toBeDefined();
  });

  it('mewajibkan catatan alasan saat memilih Dibatalkan', () => {
    expect(
      validateOrderStatusChange({ toStatus: 'Dibatalkan', note: '   ' }).valid,
    ).toBe(false);

    const blocked = planOrderStatusChange({
      orderId: 'ORDER-1',
      fromStatus: 'Diproses',
      toStatus: 'Dibatalkan',
      note: '   ',
      actor: ACTOR,
      at: AT,
    });
    expect(blocked.valid).toBe(false);
    expect(blocked.errors.note).toBeDefined();
    expect(blocked.entry).toBeNull();

    const allowed = planOrderStatusChange({
      orderId: 'ORDER-1',
      fromStatus: 'Diproses',
      toStatus: 'Dibatalkan',
      note: '  Pelanggan tidak jadi membersihkan  ',
      actor: ACTOR,
      at: AT,
    });
    expect(allowed.valid).toBe(true);
    expect(allowed.note).toBe('Pelanggan tidak jadi membersihkan');
    expect(allowed.entry?.note).toBe('Pelanggan tidak jadi membersihkan');
  });

  it('menolak catatan lebih dari 500 karakter', () => {
    const result = validateOrderStatusChange({
      toStatus: 'Selesai',
      note: 'a'.repeat(501),
    });
    expect(result.valid).toBe(false);
    expect(result.errors.note).toBeDefined();
  });

  it('membuat catatan riwayat lengkap dengan aktor dan waktu', () => {
    const plan = planOrderStatusChange({
      orderId: 'ORDER-1',
      fromStatus: 'Baru',
      toStatus: 'Diproses',
      note: ' Mulai dikerjakan ',
      actor: ACTOR,
      at: AT,
    });

    expect(plan.entry).toMatchObject({
      orderId: 'ORDER-1',
      changeType: 'status',
      fromStatus: 'Baru',
      toStatus: 'Diproses',
      fromRewash: null,
      toRewash: null,
      note: 'Mulai dikerjakan',
      actorId: 'user-1',
      actorName: 'Pemilik Aktif',
      createdAt: AT,
    });
  });
});

describe('toggle Cuci ulang dan log riwayat', () => {
  it('mencatat penanda Cuci ulang saat dicentang dan dilepas', () => {
    const checked = planOrderRewashChange({
      orderId: 'ORDER-1',
      fromRewash: false,
      toRewash: true,
      note: 'Noda masih tersisa',
      actor: ACTOR,
      at: AT,
    });
    expect(checked.valid).toBe(true);
    expect(checked.entry).toMatchObject({
      orderId: 'ORDER-1',
      changeType: 'rewash',
      fromStatus: null,
      toStatus: null,
      fromRewash: false,
      toRewash: true,
      note: 'Noda masih tersisa',
      actorId: 'user-1',
      actorName: 'Pemilik Aktif',
      createdAt: AT,
    });

    const unchecked = planOrderRewashChange({
      orderId: 'ORDER-1',
      fromRewash: true,
      toRewash: false,
      actor: ACTOR,
      at: AT,
    });
    expect(unchecked.valid).toBe(true);
    expect(unchecked.entry?.toRewash).toBe(false);
    expect(unchecked.entry?.note).toBe('');
  });

  it('menolak catatan Cuci ulang yang terlalu panjang', () => {
    const plan = planOrderRewashChange({
      orderId: 'ORDER-1',
      fromRewash: false,
      toRewash: true,
      note: 'a'.repeat(501),
      actor: ACTOR,
      at: AT,
    });
    expect(plan.valid).toBe(false);
    expect(plan.entry).toBeNull();
  });

  it('mengurutkan riwayat dengan perubahan terbaru lebih dulu', () => {
    const entries: OrderHistoryEntry[] = [
      {
        id: 'a',
        orderId: 'ORDER-1',
        changeType: 'status',
        fromStatus: 'Baru',
        toStatus: 'Diproses',
        fromRewash: null,
        toRewash: null,
        note: '',
        actorId: 'user-1',
        actorName: 'Pemilik Aktif',
        createdAt: '2026-12-24T01:00:00.000Z',
      },
      {
        id: 'b',
        orderId: 'ORDER-1',
        changeType: 'status',
        fromStatus: 'Diproses',
        toStatus: 'Selesai',
        fromRewash: null,
        toRewash: null,
        note: '',
        actorId: 'user-1',
        actorName: 'Pemilik Aktif',
        createdAt: '2026-12-24T03:00:00.000Z',
      },
    ];

    expect(sortOrderHistoryNewestFirst(entries).map((entry) => entry.id)).toEqual([
      'b',
      'a',
    ]);
  });
});

describe('batas Garansi cuci ulang', () => {
  it('menghitung 48 jam dari waktu terakhir Order menjadi Selesai', () => {
    const deadline = calculateRewashWarrantyDeadline('2026-12-24T04:00:00.000Z');
    expect(REWASH_WARRANTY_HOURS).toBe(48);
    expect(deadline.toISOString()).toBe('2026-12-26T04:00:00.000Z');
  });

  it('mengambil waktu Selesai terakhir dari riwayat', () => {
    const history = [
      {
        changeType: 'status' as const,
        toStatus: 'Selesai' as const,
        createdAt: '2026-12-20T01:00:00.000Z',
      },
      {
        changeType: 'status' as const,
        toStatus: 'Diproses' as const,
        createdAt: '2026-12-21T01:00:00.000Z',
      },
      {
        changeType: 'status' as const,
        toStatus: 'Selesai' as const,
        createdAt: '2026-12-24T04:00:00.000Z',
      },
      {
        changeType: 'rewash' as const,
        toStatus: null,
        createdAt: '2026-12-25T04:00:00.000Z',
      },
    ];

    expect(lastCompletedAt(history)).toBe('2026-12-24T04:00:00.000Z');
  });

  it('mengembalikan null bila Order belum pernah Selesai', () => {
    expect(
      lastCompletedAt([
        {
          changeType: 'status',
          toStatus: 'Diproses',
          createdAt: '2026-12-24T04:00:00.000Z',
        },
      ]),
    ).toBeNull();
  });

  it('hanya informasi: memeriksa aktif/lewat tanpa mengubah transisi', () => {
    expect(
      isWithinRewashWarranty(
        '2026-12-24T04:00:00.000Z',
        new Date('2026-12-25T04:00:00.000Z'),
      ),
    ).toBe(true);
    expect(
      isWithinRewashWarranty(
        '2026-12-24T04:00:00.000Z',
        new Date('2026-12-26T04:00:01.000Z'),
      ),
    ).toBe(false);

    const afterWarranty = planOrderStatusChange({
      orderId: 'ORDER-1',
      fromStatus: 'Selesai',
      toStatus: 'Diproses',
      note: '',
      actor: ACTOR,
      at: '2026-12-30T04:00:00.000Z',
    });
    expect(afterWarranty.valid).toBe(true);
  });

  it('memformat batas garansi memakai zona waktu Brand', () => {
    const formatted = formatRewashWarrantyDeadline(
      '2026-12-24T04:00:00.000Z',
      'Asia/Makassar',
    );
    expect(formatted).toContain('2026');
    expect(formatted).toContain('26');
    expect(formatted).toMatch(/12\.00|12:00/);
  });
});
