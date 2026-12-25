import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const migrationsDir = fileURLToPath(
  new URL('../../supabase/migrations', import.meta.url),
);
const migrationFiles = readdirSync(migrationsDir)
  .filter((file) => file.endsWith('.sql'))
  .sort();
const migrationSqls = migrationFiles.map((file) =>
  readFileSync(path.join(migrationsDir, file), 'utf8'),
);

const ACTIVE_USER_ID = '11111111-1111-1111-1111-111111111111';
const INACTIVE_USER_ID = '22222222-2222-2222-2222-222222222222';
const NO_STAFF_USER_ID = '33333333-3333-3333-3333-333333333333';
const MISSING_CUSTOMER_ID = '99999999-9999-9999-9999-999999999999';
const UPDATE_ORDER_ID = 'ORDER-UPDATE-1';
const CONSTRAINT_ORDER_ID = 'ORDER-CONSTRAINT-1';
const OTHER_ORDER_ID = 'ORDER-OTHER-1';

let db: PGlite;
let customerId = '';
let otherCustomerId = '';
let baselineGroupId = '';
let updateGroupId = '';
let constraintGroupId = '';

async function setupSupabaseShim() {
  await db.exec(`
    create schema auth;

    create table auth.users (
      id uuid primary key,
      email text not null unique
    );

    create function auth.uid()
    returns uuid
    language sql
    stable
    as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;

    do $$
    begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then
        create role anon nologin;
      end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then
        create role authenticated nologin;
      end if;
    end
    $$;

    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
}

async function seedUsersAndStaff() {
  await db.query(
    `insert into auth.users (id, email) values ($1, $2), ($3, $4), ($5, $6)`,
    [
      ACTIVE_USER_ID,
      'aktif@example.com',
      INACTIVE_USER_ID,
      'nonaktif@example.com',
      NO_STAFF_USER_ID,
      'tanpabaris@example.com',
    ],
  );

  await db.query(
    `insert into public.staff (user_id, name, role, active) values
      ($1, 'Pemilik Aktif', 'owner', true),
      ($2, 'Operator Nonaktif', 'operator', false)`,
    [ACTIVE_USER_ID, INACTIVE_USER_ID],
  );
}

async function seedCustomersGroupsAndOrders() {
  const customers = await db.query<{ id: string }>(
    `insert into public.customers (name, wa_number, default_address)
     values ('Budi Santoso', '081234567890', 'Jalan Contoh No. 1')
     returning id`,
  );
  customerId = customers.rows[0]?.id ?? '';

  const otherCustomers = await db.query<{ id: string }>(
    `insert into public.customers (name, wa_number, default_address)
     values ('Sari Dewi', '085712345678', 'Jalan Contoh No. 2')
     returning id`,
  );
  otherCustomerId = otherCustomers.rows[0]?.id ?? '';

  const baselineGroups = await db.query<{ id: string }>(
    `insert into public.pickup_groups (
      customer_id, pickup_mode, address, latitude, longitude, distance_km,
      ongkir, normal_ongkir, pickup_date, pickup_time, radius_override, override_note
    ) values ($1, 'antar_jemput', 'Jalan Baseline No. 1', -8.7205, 115.1755,
      4, 15000, 15000, '2026-12-25', '09:30', false, '')
    returning id`,
    [customerId],
  );
  baselineGroupId = baselineGroups.rows[0]?.id ?? '';

  const updateGroups = await db.query<{ id: string }>(
    `insert into public.pickup_groups (
      customer_id, pickup_mode, address, latitude, longitude, distance_km,
      ongkir, normal_ongkir, pickup_date, pickup_time, radius_override, override_note
    ) values ($1, 'antar_jemput', 'Jalan Ubah No. 1', -8.7205, 115.1755,
      4, 15000, 15000, '2026-12-25', '09:30', false, '')
    returning id`,
    [customerId],
  );
  updateGroupId = updateGroups.rows[0]?.id ?? '';

  const constraintGroups = await db.query<{ id: string }>(
    `insert into public.pickup_groups (
      customer_id, pickup_mode, address, latitude, longitude, distance_km,
      ongkir, normal_ongkir, pickup_date, pickup_time, radius_override, override_note
    ) values ($1, 'tanpa_antar_jemput', null, null, null,
      0, 0, 0, null, null, false, '')
    returning id`,
    [customerId],
  );
  constraintGroupId = constraintGroups.rows[0]?.id ?? '';

  await db.query(
    `insert into public.orders (
      id, pickup_group_id, service_name, service_price, service_kind, material,
      brand_model, loose_sole, initial_condition, shoe_value, risk_approved, notes,
      estimated_completion_date, status
    ) values
      ($1, $4, 'Standard Clean', 50000, 'service', 'kanvas', '', false,
        'Noda ringan di upper', 0, true, '', '2026-12-27', 'Baru'),
      ($2, $4, 'Standard Clean', 50000, 'service', 'kanvas', '', false,
        'Noda ringan di upper', 0, true, '', '2026-12-27', 'Baru'),
      ($3, $4, 'Standard Clean', 50000, 'service', 'kanvas', '', false,
        'Noda ringan di upper', 0, true, '', '2026-12-27', 'Baru')`,
    [UPDATE_ORDER_ID, CONSTRAINT_ORDER_ID, OTHER_ORDER_ID, baselineGroupId],
  );
}

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant execute on function public.is_active_staff() to authenticated;
  `);
}

async function asRole<T>(
  role: 'anon' | 'authenticated' | 'postgres',
  userId: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  await db.query(`set role ${role}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [
    userId ?? '',
  ]);

  try {
    const result = await db.query<T>(sql, params);
    return result.rows;
  } finally {
    await db.query('reset role');
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`);
  }
}

async function expectRejection(
  userId: string | null,
  sql: string,
  params: unknown[] = [],
  pattern = /row-level security|permission denied|check constraint|violates/i,
) {
  await expect(asRole('authenticated', userId, sql, params)).rejects.toThrow(
    pattern,
  );
}

async function expectAnonRejection(
  sql: string,
  params: unknown[] = [],
  pattern = /row-level security|permission denied|check constraint|violates/i,
) {
  await expect(asRole('anon', null, sql, params)).rejects.toThrow(pattern);
}

async function expectPostgresRejection(
  sql: string,
  params: unknown[] = [],
  pattern = /check constraint|violates|invalid/i,
) {
  await expect(db.query(sql, params)).rejects.toThrow(pattern);
}

beforeAll(async () => {
  db = new PGlite();
  await setupSupabaseShim();
  for (const sql of migrationSqls) {
    await db.exec(sql);
  }
  await seedUsersAndStaff();
  await seedCustomersGroupsAndOrders();
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('update Order untuk semua field Ubah Order + RLS', () => {
  it('menjalankan semua migration asli dan memuat kolom Ubah Order', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([
        '0006_orders.sql',
        '0011_pickup_groups_mode.sql',
        '0013_service_kind.sql',
        '0015_order_promo_snapshot.sql',
      ]),
    );

    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'orders'`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'service_name',
        'service_price',
        'service_kind',
        'promo_name',
        'promo_discount_type',
        'promo_discount_value',
        'discount_amount',
        'final_price',
        'material',
        'brand_model',
        'loose_sole',
        'initial_condition',
        'risk_approved',
        'notes',
        'estimated_completion_date',
      ]),
    );
  });

  it('staf aktif boleh memperbarui semua field Order dan harga akhir dihitung ulang', async () => {
    const updated = await asRole<{
      service_name: string;
      service_price: number;
      service_kind: string;
      promo_name: string;
      promo_discount_type: string;
      promo_discount_value: number;
      discount_amount: number;
      final_price: number;
      material: string;
      brand_model: string;
      loose_sole: boolean;
      initial_condition: string;
      risk_approved: boolean;
      notes: string;
      estimated_completion_date: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.orders
       set service_name = 'Deep Clean',
           service_price = 80000,
           service_kind = 'service',
           promo_name = 'Promo Lama',
           promo_discount_type = 'percent',
           promo_discount_value = 10,
           discount_amount = 8000,
           material = 'mesh',
           brand_model = 'Adidas',
           loose_sole = true,
           initial_condition = 'Robek ringan',
           risk_approved = true,
           notes = 'Sudah diubah',
           estimated_completion_date = '2026-12-30'
       where id = $1
       returning service_name, service_price, service_kind, promo_name,
         promo_discount_type, promo_discount_value, discount_amount,
         final_price, material, brand_model, loose_sole, initial_condition,
         risk_approved, notes,
         to_char(estimated_completion_date, 'YYYY-MM-DD') as estimated_completion_date`,
      [UPDATE_ORDER_ID],
    );

    expect(updated[0]).toEqual({
      service_name: 'Deep Clean',
      service_price: 80000,
      service_kind: 'service',
      promo_name: 'Promo Lama',
      promo_discount_type: 'percent',
      promo_discount_value: 10,
      discount_amount: 8000,
      final_price: 72000,
      material: 'mesh',
      brand_model: 'Adidas',
      loose_sole: true,
      initial_condition: 'Robek ringan',
      risk_approved: true,
      notes: 'Sudah diubah',
      estimated_completion_date: '2026-12-30',
    });

    const packageOrder = await asRole<{
      service_kind: string;
      promo_name: string | null;
      discount_amount: number;
      final_price: number;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.orders
       set service_name = 'Paket Hemat',
           service_price = 120000,
           service_kind = 'package',
           promo_name = null,
           promo_discount_type = null,
           promo_discount_value = null,
           discount_amount = 0
       where id = $1
       returning service_kind, promo_name, discount_amount, final_price`,
      [UPDATE_ORDER_ID],
    );

    expect(packageOrder[0]).toEqual({
      service_kind: 'package',
      promo_name: null,
      discount_amount: 0,
      final_price: 120000,
    });

    const clamped = await asRole<{
      discount_amount: number;
      final_price: number;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.orders
       set service_kind = 'service',
           service_price = 60000,
           discount_amount = 60000,
           promo_name = 'Potongan Besar',
           promo_discount_type = 'amount',
           promo_discount_value = 200000
       where id = $1
       returning discount_amount, final_price`,
      [UPDATE_ORDER_ID],
    );

    expect(clamped[0]).toEqual({
      discount_amount: 60000,
      final_price: 0,
    });

    const snapshot = await asRole<{ service_price: number; final_price: number }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.orders
       set service_name = 'Standard Clean',
           service_price = 50000,
           service_kind = 'service',
           promo_name = null,
           promo_discount_type = null,
           promo_discount_value = null,
           discount_amount = 0
       where id = $1
       returning service_price, final_price`,
      [UPDATE_ORDER_ID],
    );

    expect(snapshot[0]).toEqual({ service_price: 50000, final_price: 50000 });
  });

  it('menegakkan constraint saat update Order', async () => {
    const invalidCases: Array<[string, unknown[]]> = [
      [
        `update public.orders set discount_amount = 60000 where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set discount_amount = -1 where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set promo_name = 'Promo Tanpa Tipe',
           promo_discount_type = null, promo_discount_value = null,
           discount_amount = 0
         where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set promo_name = null,
           promo_discount_type = null, promo_discount_value = null,
           discount_amount = 5000
         where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set promo_name = 'Promo Salah',
           promo_discount_type = 'voucher', promo_discount_value = 10,
           discount_amount = 5000
         where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set promo_name = 'Promo Persen Salah',
           promo_discount_type = 'percent', promo_discount_value = 101,
           discount_amount = 0
         where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set service_kind = 'package',
           promo_name = 'Promo Paket', promo_discount_type = 'percent',
           promo_discount_value = 10, discount_amount = 5000
         where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set material = '   ' where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set initial_condition = '' where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set risk_approved = false where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set service_price = -1 where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set service_name = '   ' where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set service_kind = 'bundle' where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
      [
        `update public.orders set final_price = 1000 where id = $1`,
        [CONSTRAINT_ORDER_ID],
      ],
    ];

    for (const [sql, params] of invalidCases) {
      await expectPostgresRejection(
        sql,
        params,
        /check constraint|violates|generated|non-DEFAULT|only be updated to DEFAULT/i,
      );
    }

    const unchanged = await db.query<{
      service_name: string;
      service_kind: string;
      discount_amount: number;
      final_price: number;
      risk_approved: boolean;
    }>(
      `select service_name, service_kind, discount_amount, final_price, risk_approved
       from public.orders where id = $1`,
      [CONSTRAINT_ORDER_ID],
    );
    expect(unchanged.rows[0]).toEqual({
      service_name: 'Standard Clean',
      service_kind: 'service',
      discount_amount: 0,
      final_price: 50000,
      risk_approved: true,
    });

    await expectRejection(
      ACTIVE_USER_ID,
      `update public.orders set status = 'Selesai' where id = $1`,
      [CONSTRAINT_ORDER_ID],
      /permission denied/i,
    );
    await expectPostgresRejection(
      `update public.orders set status = 'Selesai' where id = $1`,
      [CONSTRAINT_ORDER_ID],
      /harus melalui/i,
    );
  });

  it('anon dan staf non-aktif ditolak memperbarui Order, staf aktif boleh', async () => {
    await expectAnonRejection(
      `update public.orders set notes = 'Anon' where id = $1`,
      [OTHER_ORDER_ID],
      /permission denied|row-level security/i,
    );

    await expect(
      asRole('anon', null, `select * from public.orders`),
    ).rejects.toThrow(/permission denied|row-level security/i);

    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const rows = await asRole(
        'authenticated',
        userId,
        `select * from public.orders`,
      );
      expect(rows).toHaveLength(0);

      const rejected = await asRole<{ id: string }>(
        'authenticated',
        userId,
        `update public.orders set notes = 'Ditolak' where id = $1 returning id`,
        [OTHER_ORDER_ID],
      );
      expect(rejected).toHaveLength(0);
    }

    const unchanged = await db.query<{ notes: string }>(
      `select notes from public.orders where id = $1`,
      [OTHER_ORDER_ID],
    );
    expect(unchanged.rows[0]?.notes).toBe('');
  });
});

describe('update Grup pickup untuk mode antar jemput/tanpa antar jemput + RLS', () => {
  it('staf aktif boleh memperbarui semua field Grup pickup dan konversi dua arah', async () => {
    const updated = await asRole<{
      customer_id: string;
      pickup_mode: string;
      address: string;
      latitude: number;
      longitude: number;
      distance_km: number;
      ongkir: number;
      normal_ongkir: number;
      pickup_date: string;
      pickup_time: string;
      radius_override: boolean;
      override_note: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.pickup_groups
       set customer_id = $2,
           pickup_mode = 'antar_jemput',
           address = 'Jalan Diubah No. 9',
           latitude = -8.71,
           longitude = 115.18,
           distance_km = 5,
           ongkir = 20000,
           normal_ongkir = 20000,
           pickup_date = '2026-12-26',
           pickup_time = '10:00',
           radius_override = true,
           override_note = 'Pelanggan langganan di luar radius'
       where id = $1
       returning customer_id, pickup_mode, address, latitude, longitude,
         distance_km, ongkir, normal_ongkir,
         to_char(pickup_date, 'YYYY-MM-DD') as pickup_date,
         to_char(pickup_time, 'HH24:MI') as pickup_time,
         radius_override, override_note`,
      [updateGroupId, otherCustomerId],
    );

    expect(updated[0]).toEqual({
      customer_id: otherCustomerId,
      pickup_mode: 'antar_jemput',
      address: 'Jalan Diubah No. 9',
      latitude: -8.71,
      longitude: 115.18,
      distance_km: 5,
      ongkir: 20000,
      normal_ongkir: 20000,
      pickup_date: '2026-12-26',
      pickup_time: '10:00',
      radius_override: true,
      override_note: 'Pelanggan langganan di luar radius',
    });

    const convertedToTanpa = await asRole<{
      customer_id: string;
      pickup_mode: string;
      address: string | null;
      latitude: number | null;
      longitude: number | null;
      distance_km: number;
      ongkir: number;
      normal_ongkir: number;
      pickup_date: string | null;
      pickup_time: string | null;
      radius_override: boolean;
      override_note: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.pickup_groups
       set customer_id = $2,
           pickup_mode = 'tanpa_antar_jemput',
           address = null,
           latitude = null,
           longitude = null,
           distance_km = 0,
           ongkir = 0,
           normal_ongkir = 0,
           pickup_date = null,
           pickup_time = null,
           radius_override = false,
           override_note = ''
       where id = $1
       returning customer_id, pickup_mode, address, latitude, longitude,
         distance_km, ongkir, normal_ongkir,
         to_char(pickup_date, 'YYYY-MM-DD') as pickup_date,
         to_char(pickup_time, 'HH24:MI') as pickup_time,
         radius_override, override_note`,
      [updateGroupId, customerId],
    );

    expect(convertedToTanpa[0]).toEqual({
      customer_id: customerId,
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

    const convertedBack = await asRole<{
      pickup_mode: string;
      address: string;
      latitude: number;
      longitude: number;
      distance_km: number;
      ongkir: number;
      normal_ongkir: number;
      pickup_date: string;
      pickup_time: string | null;
      radius_override: boolean;
      override_note: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.pickup_groups
       set pickup_mode = 'antar_jemput',
           address = 'Jalan Kembali No. 3',
           latitude = -8.72,
           longitude = 115.17,
           distance_km = 2,
           ongkir = 10000,
           normal_ongkir = 10000,
           pickup_date = '2026-12-27',
           pickup_time = null,
           radius_override = false,
           override_note = ''
       where id = $1
       returning pickup_mode, address, latitude, longitude, distance_km,
         ongkir, normal_ongkir,
         to_char(pickup_date, 'YYYY-MM-DD') as pickup_date,
         to_char(pickup_time, 'HH24:MI') as pickup_time,
         radius_override, override_note`,
      [updateGroupId],
    );

    expect(convertedBack[0]).toEqual({
      pickup_mode: 'antar_jemput',
      address: 'Jalan Kembali No. 3',
      latitude: -8.72,
      longitude: 115.17,
      distance_km: 2,
      ongkir: 10000,
      normal_ongkir: 10000,
      pickup_date: '2026-12-27',
      pickup_time: null,
      radius_override: false,
      override_note: '',
    });
  });

  it('menegakkan constraint mode tanpa antar jemput dan antar jemput saat update', async () => {
    const tanpaInvalidCases: Array<[string, unknown[]]> = [
      [
        `update public.pickup_groups set address = 'Jalan Terlarang' where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups set latitude = -8.72 where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups set longitude = 115.17 where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups set pickup_date = '2026-12-25' where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups set pickup_time = '09:00' where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups set distance_km = 1 where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups set ongkir = 1 where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups set normal_ongkir = 1 where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups set radius_override = true where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups set override_note = 'Catatan' where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups set customer_id = $2 where id = $1`,
        [constraintGroupId, MISSING_CUSTOMER_ID],
      ],
    ];

    for (const [sql, params] of tanpaInvalidCases) {
      await expectPostgresRejection(
        sql,
        params,
        /check constraint|violates|foreign key/i,
      );
    }

    const antarInvalidCases: Array<[string, unknown[]]> = [
      [
        `update public.pickup_groups
         set pickup_mode = 'antar_jemput'
         where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups
         set pickup_mode = 'antar_jemput', address = 'Jalan Valid',
             latitude = -8.72, longitude = 115.17, distance_km = 2,
             ongkir = 10000, normal_ongkir = 10000, pickup_date = null
         where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups
         set pickup_mode = 'antar_jemput', address = 'Jalan Valid',
             latitude = -8.72, longitude = 115.17, distance_km = 2,
             ongkir = 10000, normal_ongkir = 10000, pickup_date = '2026-12-25',
             radius_override = true, override_note = ''
         where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups
         set pickup_mode = 'diantar', address = 'Jalan Valid',
             latitude = -8.72, longitude = 115.17, distance_km = 2,
             ongkir = 10000, pickup_date = '2026-12-25'
         where id = $1`,
        [constraintGroupId],
      ],
      [
        `update public.pickup_groups
         set pickup_mode = 'antar_jemput', address = $2,
             latitude = -8.72, longitude = 115.17, distance_km = 2,
             ongkir = 10000, pickup_date = '2026-12-25'
         where id = $1`,
        [constraintGroupId, 'a'.repeat(501)],
      ],
    ];

    for (const [sql, params] of antarInvalidCases) {
      await expectPostgresRejection(
        sql,
        params,
        /check constraint|violates/i,
      );
    }

    await expectRejection(
      ACTIVE_USER_ID,
      `update public.pickup_groups
       set distance_km = -1
       where id = $1`,
      [baselineGroupId],
      /check constraint|violates/i,
    );
  });

  it('anon dan staf non-aktif ditolak memperbarui Grup pickup, staf aktif boleh', async () => {
    await expect(
      asRole('anon', null, `select * from public.pickup_groups`),
    ).rejects.toThrow(/permission denied|row-level security/i);

    await expectAnonRejection(
      `update public.pickup_groups set address = 'Anon' where id = $1`,
      [baselineGroupId],
      /permission denied|row-level security/i,
    );

    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const rows = await asRole(
        'authenticated',
        userId,
        `select * from public.pickup_groups`,
      );
      expect(rows).toHaveLength(0);

      const rejected = await asRole<{ id: string }>(
        'authenticated',
        userId,
        `update public.pickup_groups
         set address = 'Ditolak'
         where id = $1
         returning id`,
        [baselineGroupId],
      );
      expect(rejected).toHaveLength(0);
    }

    const unchanged = await db.query<{ address: string }>(
      `select address from public.pickup_groups where id = $1`,
      [baselineGroupId],
    );
    expect(unchanged.rows[0]?.address).toBe('Jalan Baseline No. 1');

    const activeUpdate = await asRole<{ address: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.pickup_groups
       set address = 'Jalan Baseline Diubah'
       where id = $1
       returning address`,
      [baselineGroupId],
    );
    expect(activeUpdate[0]?.address).toBe('Jalan Baseline Diubah');
  });
});
