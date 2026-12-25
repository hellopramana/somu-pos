import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { deleteOrder } from '../../src/lib/order-data';

interface QueryState {
  table: string;
  op: 'select' | 'update' | 'delete';
  filters: [string, unknown][];
  payload?: Record<string, unknown>;
}

interface FakeOptions {
  photoPaths?: string[];
  remainingServicePrices?: number[];
  groupNormalOngkir?: number;
  groupOngkir?: number;
  groupDeleteAllowed?: boolean;
  orderDeleteAllowed?: boolean;
  storageRemoveError?: string;
}

interface FakeCalls {
  removed: string[][];
  orderDeletes: number;
  groupDeletes: number;
  groupUpdates: Record<string, unknown>[];
}

function filterValue(state: QueryState, column: string): unknown {
  return state.filters.find(([name]) => name === column)?.[1];
}

function createFakeClient(options: FakeOptions = {}) {
  const photoPaths = options.photoPaths ?? [];
  const remainingServicePrices = options.remainingServicePrices ?? [];
  const groupNormalOngkir = options.groupNormalOngkir ?? 15000;
  const groupOngkir = options.groupOngkir ?? 0;
  const groupDeleteAllowed = options.groupDeleteAllowed ?? true;
  const orderDeleteAllowed = options.orderDeleteAllowed ?? true;
  const calls: FakeCalls = {
    removed: [],
    orderDeletes: 0,
    groupDeletes: 0,
    groupUpdates: [],
  };

  function respond(
    state: QueryState,
  ): { data: unknown; error: { message: string } | null } {
    if (state.table === 'order_photos' && state.op === 'select') {
      return {
        data: photoPaths.map((storagePath) => ({
          storage_path: storagePath,
        })),
        error: null,
      };
    }

    if (state.table === 'orders' && state.op === 'delete') {
      calls.orderDeletes += 1;
      const id = filterValue(state, 'id');

      return {
        data: orderDeleteAllowed ? [{ id }] : [],
        error: null,
      };
    }

    if (state.table === 'orders' && state.op === 'select') {
      return {
        data: remainingServicePrices.map((servicePrice) => ({
          service_price: servicePrice,
        })),
        error: null,
      };
    }

    if (state.table === 'pickup_groups' && state.op === 'select') {
      return {
        data: {
          pickup_mode: 'antar_jemput',
          normal_ongkir: groupNormalOngkir,
          ongkir: groupOngkir,
        },
        error: null,
      };
    }

    if (state.table === 'pickup_groups' && state.op === 'update') {
      calls.groupUpdates.push(state.payload ?? {});
      return { data: null, error: null };
    }

    if (state.table === 'pickup_groups' && state.op === 'delete') {
      calls.groupDeletes += 1;
      const id = filterValue(state, 'id');

      return {
        data: groupDeleteAllowed ? [{ id }] : [],
        error: null,
      };
    }

    throw new Error(`Query palsu tidak dikenal: ${state.table} ${state.op}`);
  }

  function createQuery(state: QueryState): Record<string, unknown> {
    return {
      select() {
        return createQuery(state);
      },
      eq(column: string, value: unknown) {
        return createQuery({
          ...state,
          filters: [...state.filters, [column, value]],
        });
      },
      neq(column: string, value: unknown) {
        return createQuery({
          ...state,
          filters: [...state.filters, [column, value]],
        });
      },
      update(payload: Record<string, unknown>) {
        return createQuery({ ...state, op: 'update', payload });
      },
      delete() {
        return createQuery({ ...state, op: 'delete' });
      },
      single() {
        return Promise.resolve(respond(state));
      },
      then(
        onFulfilled: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) {
        return Promise.resolve(respond(state)).then(onFulfilled, onRejected);
      },
    };
  }

  async function removePhotoFiles(paths: string[]) {
    calls.removed.push([...paths]);

    if (options.storageRemoveError) {
      return {
        data: null,
        error: { message: options.storageRemoveError },
      };
    }

    return {
      data: paths.map((storagePath) => ({ path: storagePath })),
      error: null,
    };
  }

  const client = {
    from(table: string) {
      return createQuery({ table, op: 'select', filters: [] });
    },
    storage: {
      from() {
        return { remove: removePhotoFiles };
      },
    },
  };

  return {
    client: client as unknown as SupabaseClient,
    calls,
  };
}

describe('hapus Order di data layer', () => {
  it('menghapus file foto dari Storage, menghapus Order, menghitung ulang Ongkir, lalu menghapus grup kosong tanpa Pembayaran', async () => {
    const { client, calls } = createFakeClient({
      photoPaths: [
        'DEL-1/before/depan-a.jpg',
        'DEL-1/after/depan-b.jpg',
      ],
      remainingServicePrices: [],
      groupDeleteAllowed: true,
    });

    const result = await deleteOrder(client, 'DEL-1', 'group-1', 100000);

    expect(calls.removed).toEqual([
      ['DEL-1/before/depan-a.jpg', 'DEL-1/after/depan-b.jpg'],
    ]);
    expect(calls.orderDeletes).toBe(1);
    expect(calls.groupUpdates).toEqual([
      expect.objectContaining({ ongkir: 15000 }),
    ]);
    expect(calls.groupDeletes).toBe(1);
    expect(result).toEqual({ groupDeleted: true, billing: null });
  });

  it('mempertahankan grup dan menghitung ulang gratis ongkir dari Order yang tersisa', async () => {
    const { client, calls } = createFakeClient({
      photoPaths: [],
      remainingServicePrices: [100000],
      groupNormalOngkir: 15000,
      groupDeleteAllowed: false,
    });

    const result = await deleteOrder(client, 'DEL-2', 'group-2', 100000);

    expect(calls.removed).toEqual([]);
    expect(calls.orderDeletes).toBe(1);
    expect(calls.groupUpdates).toEqual([
      expect.objectContaining({ ongkir: 0 }),
    ]);
    expect(calls.groupDeletes).toBe(1);
    expect(result).toEqual({
      groupDeleted: false,
      billing: {
        totalServicePrice: 100000,
        freeShipping: true,
        ongkir: 0,
        totalTagihan: 100000,
      },
    });
  });

  it('mempertahankan grup yang punya Pembayaran walau Order terakhir sudah dihapus dan tetap menghitung ulang Ongkir', async () => {
    const { client, calls } = createFakeClient({
      photoPaths: [],
      remainingServicePrices: [],
      groupNormalOngkir: 15000,
      groupDeleteAllowed: false,
    });

    const result = await deleteOrder(client, 'DEL-3', 'group-3', 100000);

    expect(calls.orderDeletes).toBe(1);
    expect(calls.groupUpdates).toEqual([
      expect.objectContaining({ ongkir: 15000 }),
    ]);
    expect(result).toEqual({
      groupDeleted: false,
      billing: {
        totalServicePrice: 0,
        freeShipping: false,
        ongkir: 15000,
        totalTagihan: 15000,
      },
    });
  });

  it('menghentikan proses tanpa menghapus Order bila file foto gagal dihapus dari Storage', async () => {
    const { client, calls } = createFakeClient({
      photoPaths: ['DEL-4/before/depan.jpg'],
      storageRemoveError: 'Gagal menghapus file foto.',
    });

    await expect(
      deleteOrder(client, 'DEL-4', 'group-4', 100000),
    ).rejects.toThrow('Gagal menghapus file foto.');

    expect(calls.orderDeletes).toBe(0);
    expect(calls.groupDeletes).toBe(0);
  });

  it('tidak mencoba menghapus Grup pickup bila Order ditolak atau tidak ditemukan', async () => {
    const { client, calls } = createFakeClient({
      photoPaths: [],
      orderDeleteAllowed: false,
    });

    await expect(
      deleteOrder(client, 'DEL-5', 'group-5', 100000),
    ).rejects.toThrow(/tidak ditemukan atau tidak boleh dihapus/i);

    expect(calls.groupDeletes).toBe(0);
  });
});
