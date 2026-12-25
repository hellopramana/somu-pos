import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { updateOrderWithPickupGroup } from '../../src/lib/order-data';

interface QueryState {
  table: string;
  op: 'select' | 'update';
  filters: [string, unknown][];
  payload?: Record<string, unknown>;
}

interface FakeOptions {
  orderFinalPrice: number;
  groupNormalOngkir: number;
  groupMode?: string;
  remainingFinalPrices: number[];
}

function filterValue(state: QueryState, column: string): unknown {
  return state.filters.find(([name]) => name === column)?.[1];
}

function createFakeClient(options: FakeOptions) {
  const calls: string[] = [];
  const updates: Array<{ table: string; payload: Record<string, unknown> }> = [];
  const filters: Array<[string, unknown]> = [];
  let groupUpdateCount = 0;

  function respond(
    state: QueryState,
    single: boolean,
  ): { data: unknown; error: { message: string } | null } {
    if (state.table === 'pickup_groups' && state.op === 'update') {
      groupUpdateCount += 1;
      if (state.payload) {
        updates.push({ table: 'pickup_groups', payload: state.payload });
      }

      if (single) {
        return {
          data: {
            id: filterValue(state, 'id'),
            ...state.payload,
            address: state.payload?.address ?? null,
            latitude: state.payload?.latitude ?? null,
            longitude: state.payload?.longitude ?? null,
            pickup_time: state.payload?.pickup_time ?? null,
            customers: {
              name: 'Sari Dewi',
              wa_number: '085712345678',
            },
            created_at: '2026-12-01T00:00:00Z',
          },
          error: null,
        };
      }

      return { data: null, error: null };
    }

    if (state.table === 'orders' && state.op === 'update') {
      if (state.payload) {
        updates.push({ table: 'orders', payload: state.payload });
      }

      const servicePrice = Number(state.payload?.service_price ?? 0);
      const discountAmount = Number(state.payload?.discount_amount ?? 0);

      return {
        data: {
          id: filterValue(state, 'id'),
          pickup_group_id: 'group-1',
          ...state.payload,
          brand_model: state.payload?.brand_model ?? '',
          notes: state.payload?.notes ?? '',
          shoe_value: 0,
          final_price: servicePrice - discountAmount,
          status: 'Baru',
          rewash: false,
          created_at: '2026-12-01T00:00:00Z',
          pickup_groups: {
            id: 'group-1',
            normal_ongkir: options.groupNormalOngkir,
            ongkir: 0,
            pickup_date: '2026-12-25',
            customers: {
              name: 'Sari Dewi',
              wa_number: '085712345678',
            },
          },
        },
        error: null,
      };
    }

    if (state.table === 'pickup_groups' && state.op === 'select' && single) {
      return {
        data: {
          pickup_mode: options.groupMode ?? 'antar_jemput',
          normal_ongkir: options.groupNormalOngkir,
          ongkir: 0,
        },
        error: null,
      };
    }

    if (state.table === 'orders' && state.op === 'select') {
      return {
        data: options.remainingFinalPrices.map((finalPrice) => ({
          final_price: finalPrice,
        })),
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
        filters.push([column, value]);
        return createQuery(state);
      },
      update(payload: Record<string, unknown>) {
        calls.push(`${state.table}:update`);
        return createQuery({ ...state, op: 'update', payload });
      },
      single() {
        return Promise.resolve(respond(state, true));
      },
      then(
        onFulfilled: (value: unknown) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) {
        return Promise.resolve(respond(state, false)).then(
          onFulfilled,
          onRejected,
        );
      },
    };
  }

  const client = {
    from(table: string) {
      calls.push(`${table}:select`);
      return createQuery({ table, op: 'select', filters: [] });
    },
  };

  return {
    client: client as unknown as SupabaseClient,
    calls,
    updates,
    filters,
  };
}

describe('update Order + Grup pickup di data layer', () => {
  it('memperbarui Grup pickup, Order, lalu menghitung ulang Ongkir berdasarkan harga akhir grup', async () => {
    const { client, calls, updates, filters } = createFakeClient({
      orderFinalPrice: 72000,
      groupNormalOngkir: 10000,
      remainingFinalPrices: [72000, 30000],
    });

    const result = await updateOrderWithPickupGroup(client, {
      orderId: 'ORDER-1',
      pickupGroupId: 'group-1',
      freeShippingMin: 150000,
      group: {
        customerId: 'customer-2',
        pickupMode: 'antar_jemput',
        address: ' Jalan Baru No. 2 ',
        latitude: -8.72,
        longitude: 115.17,
        distanceKm: 2,
        ongkir: 10000,
        normalOngkir: 10000,
        pickupDate: '2026-12-26',
        pickupTime: '10:15',
        radiusOverride: true,
        overrideNote: ' Pelanggan langganan ',
      },
      order: {
        serviceName: ' Deep Clean ',
        servicePrice: 80000,
        serviceKind: 'service',
        promoName: 'Promo Lama',
        discountType: 'percent',
        discountValue: 10,
        discountAmount: 8000,
        finalPrice: 72000,
        material: ' mesh ',
        brandModel: ' Adidas ',
        looseSole: true,
        initialCondition: ' Robek ringan ',
        riskApproved: true,
        notes: ' Sudah diubah ',
        estimatedCompletionDate: '2026-12-30',
      },
    });

    expect(calls).toEqual([
      'pickup_groups:select',
      'pickup_groups:update',
      'orders:select',
      'orders:update',
      'pickup_groups:select',
      'orders:select',
      'pickup_groups:select',
      'pickup_groups:update',
    ]);
    expect(filters).toContainEqual(['status', 'Dibatalkan']);

    expect(updates[0]).toEqual({
      table: 'pickup_groups',
      payload: expect.objectContaining({
        customer_id: 'customer-2',
        pickup_mode: 'antar_jemput',
        address: 'Jalan Baru No. 2',
        latitude: -8.72,
        longitude: 115.17,
        distance_km: 2,
        ongkir: 10000,
        normal_ongkir: 10000,
        pickup_date: '2026-12-26',
        pickup_time: '10:15',
        radius_override: true,
        override_note: 'Pelanggan langganan',
      }),
    });
    expect(updates[1]).toEqual({
      table: 'orders',
      payload: expect.objectContaining({
        service_name: 'Deep Clean',
        service_price: 80000,
        service_kind: 'service',
        promo_name: 'Promo Lama',
        promo_discount_type: 'percent',
        promo_discount_value: 10,
        discount_amount: 8000,
        material: 'mesh',
        brand_model: 'Adidas',
        loose_sole: true,
        initial_condition: 'Robek ringan',
        risk_approved: true,
        notes: 'Sudah diubah',
        estimated_completion_date: '2026-12-30',
      }),
    });
    expect(updates[1].payload).not.toHaveProperty('final_price');
    expect(updates[2]).toEqual({
      table: 'pickup_groups',
      payload: expect.objectContaining({ ongkir: 10000 }),
    });

    expect(result.order).toMatchObject({
      id: 'ORDER-1',
      serviceName: 'Deep Clean',
      servicePrice: 80000,
      serviceKind: 'service',
      promoName: 'Promo Lama',
      discountAmount: 8000,
      finalPrice: 72000,
      customerName: 'Sari Dewi',
      customerWaNumber: '085712345678',
    });
    expect(result.group).toMatchObject({
      id: 'group-1',
      customerId: 'customer-2',
      pickupMode: 'antar_jemput',
      ongkir: 10000,
      normalOngkir: 10000,
      customerName: 'Sari Dewi',
    });
    expect(result.billing).toEqual({
      totalFinalPrice: 102000,
      freeShipping: false,
      ongkir: 10000,
      totalTagihan: 112000,
    });
  });

  it('mengosongkan Grup pickup saat dikonversi ke tanpa antar jemput', async () => {
    const { client, updates } = createFakeClient({
      orderFinalPrice: 50000,
      groupNormalOngkir: 0,
      groupMode: 'tanpa_antar_jemput',
      remainingFinalPrices: [50000],
    });

    const result = await updateOrderWithPickupGroup(client, {
      orderId: 'ORDER-1',
      pickupGroupId: 'group-1',
      freeShippingMin: 100000,
      group: {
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
      },
      order: {
        serviceName: 'Standard Clean',
        servicePrice: 50000,
        serviceKind: 'service',
        promoName: null,
        discountType: null,
        discountValue: null,
        discountAmount: 0,
        finalPrice: 50000,
        material: 'kanvas',
        brandModel: '',
        looseSole: false,
        initialCondition: 'Noda ringan',
        riskApproved: true,
        notes: '',
        estimatedCompletionDate: '2026-12-28',
      },
    });

    expect(updates[0].payload).toMatchObject({
      customer_id: 'customer-1',
      pickup_mode: 'tanpa_antar_jemput',
      address: null,
      latitude: null,
      longitude: null,
      distance_km: 0,
      ongkir: 0,
      normal_ongkir: 0,
      pickup_date: null,
      pickup_time: null,
      radius_override: false,
      override_note: '',
    });
    expect(result.group).toMatchObject({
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
    expect(result.billing).toEqual({
      totalFinalPrice: 50000,
      freeShipping: false,
      ongkir: 0,
      totalTagihan: 50000,
    });
  });

  it('menolak Order atau Grup pickup kosong dan snapshot harga tidak konsisten', async () => {
    const { client, updates } = createFakeClient({
      orderFinalPrice: 50000,
      groupNormalOngkir: 0,
      remainingFinalPrices: [],
    });

    await expect(
      updateOrderWithPickupGroup(client, {
        orderId: ' ',
        pickupGroupId: 'group-1',
        freeShippingMin: 100000,
        group: {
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
        },
        order: {
          serviceName: 'Standard Clean',
          servicePrice: 50000,
          serviceKind: 'service',
          promoName: null,
          discountType: null,
          discountValue: null,
          discountAmount: 0,
          finalPrice: 50000,
          material: 'kanvas',
          brandModel: '',
          looseSole: false,
          initialCondition: 'Noda ringan',
          riskApproved: true,
          notes: '',
          estimatedCompletionDate: '2026-12-28',
        },
      }),
    ).rejects.toThrow('Order tidak ditemukan.');

    await expect(
      updateOrderWithPickupGroup(client, {
        orderId: 'ORDER-1',
        pickupGroupId: 'group-1',
        freeShippingMin: 100000,
        group: {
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
        },
        order: {
          serviceName: 'Standard Clean',
          servicePrice: 50000,
          serviceKind: 'service',
          promoName: 'Promo Salah',
          discountType: 'percent',
          discountValue: 10,
          discountAmount: 9999,
          finalPrice: 40001,
          material: 'kanvas',
          brandModel: '',
          looseSole: false,
          initialCondition: 'Noda ringan',
          riskApproved: true,
          notes: '',
          estimatedCompletionDate: '2026-12-28',
        },
      }),
    ).rejects.toThrow(/Diskon tidak sesuai/i);

    expect(updates).toHaveLength(0);
  });
});
