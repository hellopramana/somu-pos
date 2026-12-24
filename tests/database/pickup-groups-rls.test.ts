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
const BASELINE_ADDRESS = 'Jalan Uji No. 1';

let db: PGlite;
let customerId = '';
let baselineGroupId = '';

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

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on public.pickup_groups to anon, authenticated;
    grant execute on function public.is_active_staff() to anon, authenticated;
  `);
}

async function seedCustomerAndBaselineGroup() {
  const customers = await db.query<{ id: string }>(
    `insert into public.customers (name, wa_number, default_address)
     values ('Budi Santoso', '081234567890', 'Jalan Contoh No. 1')
     returning id`,
  );
  customerId = customers.rows[0]?.id ?? '';

  const groups = await db.query<{ id: string }>(
    `insert into public.pickup_groups (
      customer_id, address, latitude, longitude, distance_km, ongkir,
      pickup_date, pickup_time, radius_override, override_note
    ) values ($1, $2, -8.7205, 115.1755, 4, 15000, '2026-12-25', '09:30', false, '')
    returning id`,
    [customerId, BASELINE_ADDRESS],
  );
  baselineGroupId = groups.rows[0]?.id ?? '';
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

async function expectRlsRejection(
  role: 'anon' | 'authenticated',
  userId: string | null,
  sql: string,
  params: unknown[] = [],
) {
  await expect(asRole(role, userId, sql, params)).rejects.toThrow(
    /row-level security|permission denied/i,
  );
}

beforeAll(async () => {
  db = new PGlite();
  await setupSupabaseShim();
  for (const sql of migrationSqls) {
    await db.exec(sql);
  }
  await seedUsersAndStaff();
  await seedCustomerAndBaselineGroup();
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration Grup pickup + RLS', () => {
  it('menjalankan semua migration asli dan membuat kolom Grup pickup lengkap', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([
        '0001_staff.sql',
        '0002_brand_settings.sql',
        '0003_services_wa_templates.sql',
        '0004_customers.sql',
        '0005_pickup_groups.sql',
      ]),
    );

    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'pickup_groups'`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'id',
        'customer_id',
        'address',
        'latitude',
        'longitude',
        'distance_km',
        'ongkir',
        'pickup_date',
        'pickup_time',
        'radius_override',
        'override_note',
        'created_at',
        'updated_at',
        'pickup_mode',
      ]),
    );
  });

  it('mewajibkan customer_id dan merujuk Pelanggan yang ada', async () => {
    await expect(
      db.query(
        `insert into public.pickup_groups (
          address, latitude, longitude, distance_km, ongkir, pickup_date
        ) values ('Tanpa Pelanggan', -8.72, 115.17, 4, 15000, '2026-12-25')`,
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, address, latitude, longitude, distance_km, ongkir, pickup_date
        ) values ($1, 'Pelanggan Hilang', -8.72, 115.17, 4, 15000, '2026-12-25')`,
        [MISSING_CUSTOMER_ID],
      ),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  it('menegakkan constraint alamat, koordinat, jarak, Ongkir, jadwal, dan override', async () => {
    const baseParams = [customerId];

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, address, latitude, longitude, distance_km, ongkir, pickup_date
        ) values ($1, '   ', -8.72, 115.17, 4, 15000, '2026-12-25')`,
        baseParams,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, address, latitude, longitude, distance_km, ongkir, pickup_date
        ) values ($1, $2, -8.72, 115.17, 4, 15000, '2026-12-25')`,
        [customerId, 'a'.repeat(501)],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, address, latitude, longitude, distance_km, ongkir, pickup_date
        ) values ($1, 'Koordinat Salah', 91, 181, 4, 15000, '2026-12-25')`,
        baseParams,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, address, latitude, longitude, distance_km, ongkir, pickup_date
        ) values ($1, 'Jarak Negatif', -8.72, 115.17, -1, 15000, '2026-12-25')`,
        baseParams,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, address, latitude, longitude, distance_km, ongkir, pickup_date
        ) values ($1, 'Ongkir Negatif', -8.72, 115.17, 4, -1, '2026-12-25')`,
        baseParams,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, address, latitude, longitude, distance_km, ongkir
        ) values ($1, 'Tanpa Tanggal', -8.72, 115.17, 4, 15000)`,
        baseParams,
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, address, latitude, longitude, distance_km, ongkir,
          pickup_date, radius_override, override_note
        ) values ($1, 'Override Tanpa Catatan', -8.72, 115.17, 4, 15000, '2026-12-25', true, '')`,
        baseParams,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, address, latitude, longitude, distance_km, ongkir,
          pickup_date, override_note
        ) values ($1, 'Catatan Panjang', -8.72, 115.17, 4, 15000, '2026-12-25', $2)`,
        [customerId, 'b'.repeat(501)],
      ),
    ).rejects.toThrow(/check constraint|violates/i);
  });

  it('memberi default mode antar jemput pada data lama dan data baru tanpa penanda', async () => {
    const baseline = await db.query<{ pickup_mode: string }>(
      `select pickup_mode from public.pickup_groups where id = $1`,
      [baselineGroupId],
    );
    expect(baseline.rows[0]?.pickup_mode).toBe('antar_jemput');

    const inserted = await asRole<{ pickup_mode: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.pickup_groups (
        customer_id, address, latitude, longitude, distance_km, ongkir, pickup_date
      ) values ($1, 'Jalan Default Mode', -8.72, 115.17, 2, 10000, '2026-12-25')
      returning pickup_mode`,
      [customerId],
    );
    expect(inserted[0]?.pickup_mode).toBe('antar_jemput');
    await db.query(
      `delete from public.pickup_groups where address = 'Jalan Default Mode'`,
    );
  });

  it('menerima Grup pickup tanpa antar jemput dengan alamat, koordinat, jadwal kosong dan Ongkir 0', async () => {
    const inserted = await asRole<{
      id: string;
      pickup_mode: string;
      address: string | null;
      latitude: number | null;
      longitude: number | null;
      pickup_date: string | null;
      pickup_time: string | null;
      distance_km: number;
      ongkir: number;
      normal_ongkir: number;
      radius_override: boolean;
      override_note: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.pickup_groups (
        customer_id, pickup_mode, address, latitude, longitude, distance_km,
        ongkir, normal_ongkir, pickup_date, pickup_time, radius_override, override_note
      ) values ($1, 'tanpa_antar_jemput', null, null, null, 0, 0, 0, null, null, false, '')
      returning id, pickup_mode, address, latitude, longitude, pickup_date,
        pickup_time, distance_km, ongkir, normal_ongkir, radius_override, override_note`,
      [customerId],
    );

    expect(inserted[0]).toMatchObject({
      pickup_mode: 'tanpa_antar_jemput',
      address: null,
      latitude: null,
      longitude: null,
      pickup_date: null,
      pickup_time: null,
      distance_km: 0,
      ongkir: 0,
      normal_ongkir: 0,
      radius_override: false,
      override_note: '',
    });

    await db.query(`delete from public.pickup_groups where id = $1`, [
      inserted[0]?.id,
    ]);
  });

  it('menegakkan aturan mode tanpa antar jemput menolak sisa data antar jemput', async () => {
    const insertSql = `insert into public.pickup_groups (
      customer_id, pickup_mode, address, latitude, longitude, distance_km,
      ongkir, normal_ongkir, pickup_date, pickup_time, radius_override, override_note
    ) values ($1, 'tanpa_antar_jemput', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`;

    const invalidCases: unknown[][] = [
      [customerId, 'Jalan Terlarang', null, null, 0, 0, 0, null, null, false, ''],
      [customerId, null, -8.72, null, 0, 0, 0, null, null, false, ''],
      [customerId, null, null, 115.17, 0, 0, 0, null, null, false, ''],
      [customerId, null, null, null, 0, 0, 0, '2026-12-25', null, false, ''],
      [customerId, null, null, null, 0, 0, 0, null, '09:00', false, ''],
      [customerId, null, null, null, 1, 0, 0, null, null, false, ''],
      [customerId, null, null, null, 0, 1, 0, null, null, false, ''],
      [customerId, null, null, null, 0, 0, 1, null, null, false, ''],
      [customerId, null, null, null, 0, 0, 0, null, null, true, ''],
      [customerId, null, null, null, 0, 0, 0, null, null, false, 'Catatan'],
    ];

    for (const params of invalidCases) {
      await expect(db.query(insertSql, params)).rejects.toThrow(
        /check constraint|violates/i,
      );
    }
  });

  it('menegakkan aturan mode antar jemput dan menolak mode tidak dikenal', async () => {
    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, pickup_mode, address, latitude, longitude, distance_km,
          ongkir, pickup_date
        ) values ($1, 'antar_jemput', null, null, null, 0, 0, null)`,
        [customerId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, pickup_mode, distance_km, ongkir
        ) values ($1, 'diantar', 0, 0)`,
        [customerId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.pickup_groups (
          customer_id, pickup_mode, address, latitude, longitude, distance_km,
          ongkir, pickup_date
        ) values ($1, 'antar_jemput', 'Jalan Valid', -8.72, 115.17, 2, 10000, '2026-12-25')`,
        [customerId],
      ),
    ).resolves.toBeDefined();
    await db.query(
      `delete from public.pickup_groups where address = 'Jalan Valid'`,
    );
  });

  it('anon ditolak membaca dan menulis Grup pickup', async () => {
    const rows = await asRole('anon', null, `select * from public.pickup_groups`);
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'anon',
      null,
      `insert into public.pickup_groups (
        customer_id, address, latitude, longitude, distance_km, ongkir, pickup_date
      ) values ($1, 'Anon', -8.72, 115.17, 4, 15000, '2026-12-25')`,
      [customerId],
    );

    const updated = await asRole(
      'anon',
      null,
      `update public.pickup_groups set address = 'Diubah Anon' where id = $1 returning id`,
      [baselineGroupId],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'anon',
      null,
      `delete from public.pickup_groups where id = $1 returning id`,
      [baselineGroupId],
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ address: string }>(
      `select address from public.pickup_groups where id = $1`,
      [baselineGroupId],
    );
    expect(check.rows[0]?.address).toBe(BASELINE_ADDRESS);
  });

  it('staf aktif boleh membaca, menambah, dan mengubah Grup pickup', async () => {
    const rows = await asRole<{ address: string; customer_id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select address, customer_id from public.pickup_groups order by created_at`,
    );
    expect(rows.map((row) => row.address)).toEqual([BASELINE_ADDRESS]);
    expect(rows[0]?.customer_id).toBe(customerId);

    const inserted = await asRole<{
      id: string;
      customer_id: string;
      address: string;
      distance_km: number;
      ongkir: number;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.pickup_groups (
        customer_id, address, latitude, longitude, distance_km, ongkir,
        pickup_date, pickup_time, radius_override, override_note
      ) values ($1, 'Jalan Baru No. 2', -8.72, 115.17, 4, 15000, '2026-12-26', '10:00', false, '')
      returning id, customer_id, address, distance_km, ongkir`,
      [customerId],
    );
    const createdId = inserted[0]?.id ?? '';
    expect(inserted[0]).toMatchObject({
      customer_id: customerId,
      address: 'Jalan Baru No. 2',
      distance_km: 4,
      ongkir: 15000,
    });

    const updated = await asRole<{
      address: string;
      distance_km: number;
      ongkir: number;
      radius_override: boolean;
      override_note: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.pickup_groups
       set address = 'Jalan Baru Diubah', distance_km = 5, ongkir = 20000,
           pickup_time = null, radius_override = true,
           override_note = 'Pelanggan langganan'
       where id = $1
       returning address, distance_km, ongkir, radius_override, override_note`,
      [createdId],
    );
    expect(updated[0]).toEqual({
      address: 'Jalan Baru Diubah',
      distance_km: 5,
      ongkir: 20000,
      radius_override: true,
      override_note: 'Pelanggan langganan',
    });

    const deleted = await asRole(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.pickup_groups where id = $1 returning id`,
      [createdId],
    );
    expect(deleted).toHaveLength(0);

    await db.query(`delete from public.pickup_groups where id = $1`, [createdId]);
  });

  it('staf non-aktif ditolak membaca dan menulis Grup pickup', async () => {
    const rows = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `select * from public.pickup_groups`,
    );
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'authenticated',
      INACTIVE_USER_ID,
      `insert into public.pickup_groups (
        customer_id, address, latitude, longitude, distance_km, ongkir, pickup_date
      ) values ($1, 'Nonaktif', -8.72, 115.17, 4, 15000, '2026-12-25')`,
      [customerId],
    );

    const updated = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `update public.pickup_groups set address = 'Diubah Nonaktif' where id = $1 returning id`,
      [baselineGroupId],
    );
    expect(updated).toHaveLength(0);

    const check = await db.query<{ address: string }>(
      `select address from public.pickup_groups where id = $1`,
      [baselineGroupId],
    );
    expect(check.rows[0]?.address).toBe(BASELINE_ADDRESS);
  });

  it('akun tanpa baris staf ditolak membaca dan menulis Grup pickup', async () => {
    const rows = await asRole(
      'authenticated',
      NO_STAFF_USER_ID,
      `select * from public.pickup_groups`,
    );
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'authenticated',
      NO_STAFF_USER_ID,
      `insert into public.pickup_groups (
        customer_id, address, latitude, longitude, distance_km, ongkir, pickup_date
      ) values ($1, 'Tanpa Staf', -8.72, 115.17, 4, 15000, '2026-12-25')`,
      [customerId],
    );
  });
});
