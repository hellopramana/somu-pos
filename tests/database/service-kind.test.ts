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
const KIND_MIGRATION = '0013_service_kind.sql';
const kindMigrationIndex = migrationFiles.indexOf(KIND_MIGRATION);
const migrationsBeforeKind = migrationSqls.slice(0, kindMigrationIndex);
const kindMigrationSql = migrationSqls[kindMigrationIndex] ?? '';

const ACTIVE_USER_ID = '11111111-1111-1111-1111-111111111111';
const INACTIVE_USER_ID = '22222222-2222-2222-2222-222222222222';
const NO_STAFF_USER_ID = '33333333-3333-3333-3333-333333333333';
const LEGACY_SERVICE_NAME = 'Standard Clean Lama';
const LEGACY_ORDER_ID = 'LEGACY-ORDER-1';

let db: PGlite;
let groupId = '';
let legacyServiceId = '';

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

async function seedLegacyServiceAndOrder() {
  const services = await db.query<{ id: string }>(
    `insert into public.services (name, price, min_days, max_days, description)
     values ($1, 50000, 3, 4, 'Layanan lama sebelum jenis Layanan ada')
     returning id`,
    [LEGACY_SERVICE_NAME],
  );
  legacyServiceId = services.rows[0]?.id ?? '';

  const customers = await db.query<{ id: string }>(
    `insert into public.customers (name, wa_number, default_address)
     values ('Budi Santoso', '081234567890', 'Jalan Contoh No. 1')
     returning id`,
  );
  const customerId = customers.rows[0]?.id ?? '';

  const groups = await db.query<{ id: string }>(
    `insert into public.pickup_groups (
      customer_id, address, latitude, longitude, distance_km, ongkir, normal_ongkir,
      pickup_date, pickup_time, radius_override, override_note
    ) values ($1, 'Jalan Contoh No. 1', -8.7205, 115.1755, 4, 15000, 15000, '2026-12-25', '09:30', false, '')
    returning id`,
    [customerId],
  );
  groupId = groups.rows[0]?.id ?? '';

  await db.query(
    `insert into public.orders (
      id, pickup_group_id, service_name, service_price, material, brand_model,
      loose_sole, initial_condition, shoe_value, risk_approved, notes,
      estimated_completion_date, status
    ) values (
      $1, $2, 'Standard Clean', 50000, 'kanvas', '', false,
      'Noda ringan di upper', 300000, true, '',
      '2026-12-27', 'Baru'
    )`,
    [LEGACY_ORDER_ID, groupId],
  );
}

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on public.services to anon, authenticated;
    grant select, insert, update, delete on public.orders to anon, authenticated;
    grant execute on function public.is_active_staff() to anon, authenticated;
    grant execute on function public.next_order_id(timestamptz) to anon, authenticated;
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

const ORDER_COLUMNS = `
  id, pickup_group_id, service_name, service_price, service_kind, material,
  brand_model, loose_sole, initial_condition, shoe_value, risk_approved, notes,
  estimated_completion_date, status
`;

beforeAll(async () => {
  db = new PGlite();
  await setupSupabaseShim();
  expect(kindMigrationIndex).toBeGreaterThan(0);

  for (const sql of migrationsBeforeKind) {
    await db.exec(sql);
  }

  await seedUsersAndStaff();
  await seedLegacyServiceAndOrder();
  await db.exec(kindMigrationSql);
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration jenis Layanan dan snapshot jenis Order', () => {
  it('menjalankan migration asli dan menambah kolom jenis', async () => {
    expect(migrationFiles).toContain(KIND_MIGRATION);

    const serviceColumns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'services'`,
    );
    expect(serviceColumns.rows.map((row) => row.column_name)).toContain('kind');

    const orderColumns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'orders'`,
    );
    expect(orderColumns.rows.map((row) => row.column_name)).toContain(
      'service_kind',
    );
  });

  it('mengisi data lama secara otomatis dengan Layanan biasa', async () => {
    const service = await db.query<{ kind: string }>(
      `select kind from public.services where id = $1`,
      [legacyServiceId],
    );
    expect(service.rows[0]?.kind).toBe('service');

    const order = await db.query<{ service_kind: string }>(
      `select service_kind from public.orders where id = $1`,
      [LEGACY_ORDER_ID],
    );
    expect(order.rows[0]?.service_kind).toBe('service');
  });

  it('menegakkan constraint jenis Layanan service/package', async () => {
    await expect(
      db.query(
        `insert into public.services (kind, name, price, min_days, max_days) values ('bundle', 'Salah', 50000, 1, 1)`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(`update public.services set kind = 'bundle' where id = $1`, [
        legacyServiceId,
      ]),
    ).rejects.toThrow(/check constraint|violates/i);

    const defaulted = await db.query<{ id: string; kind: string }>(
      `insert into public.services (name, price, min_days, max_days)
       values ('Default Jenis', 40000, 1, 2) returning id, kind`,
    );
    expect(defaulted.rows[0]?.kind).toBe('service');
    await db.query(`delete from public.services where id = $1`, [
      defaulted.rows[0]?.id,
    ]);

    const packageService = await db.query<{ id: string; kind: string }>(
      `insert into public.services (kind, name, price, min_days, max_days)
       values ('package', 'Paket Hemat', 120000, 5, 7) returning id, kind`,
    );
    expect(packageService.rows[0]?.kind).toBe('package');
    await db.query(`delete from public.services where id = $1`, [
      packageService.rows[0]?.id,
    ]);
  });

  it('menegakkan constraint snapshot jenis Layanan Order service/package', async () => {
    await expect(
      db.query(
        `insert into public.orders (${ORDER_COLUMNS}) values (
          'jenis-salah', $1, 'Deep Clean', 70000, 'bundle', 'kanvas', '', false,
          'Kondisi', 500000, true, '', '2026-12-28', 'Baru'
        )`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `update public.orders set service_kind = 'bundle' where id = $1`,
        [LEGACY_ORDER_ID],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    const defaulted = await db.query<{ id: string; service_kind: string }>(
      `insert into public.orders (
        id, pickup_group_id, service_name, service_price, material,
        initial_condition, shoe_value, risk_approved, estimated_completion_date
      ) values ('default-jenis-order', $1, 'Standard Clean', 50000, 'kanvas',
        'Kondisi', 300000, true, '2026-12-27')
      returning id, service_kind`,
      [groupId],
    );
    expect(defaulted.rows[0]?.service_kind).toBe('service');
    await db.query(`delete from public.orders where id = 'default-jenis-order'`);

    const packageOrder = await db.query<{ id: string; service_kind: string }>(
      `insert into public.orders (${ORDER_COLUMNS}) values (
        'jenis-paket', $1, 'Paket Hemat', 120000, 'package', 'kanvas', '', false,
        'Kondisi', 500000, true, '', '2026-12-28', 'Baru'
      ) returning id, service_kind`,
      [groupId],
    );
    expect(packageOrder.rows[0]?.service_kind).toBe('package');
    await db.query(`delete from public.orders where id = 'jenis-paket'`);
  });

  it('anon ditolak membaca dan menulis Layanan', async () => {
    const services = await asRole('anon', null, `select * from public.services`);
    expect(services).toHaveLength(0);

    await expectRlsRejection(
      'anon',
      null,
      `insert into public.services (kind, name, price, min_days, max_days) values ('package', 'Anon', 10000, 1, 1)`,
    );

    const updated = await asRole(
      'anon',
      null,
      `update public.services set kind = 'package' returning id`,
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'anon',
      null,
      `delete from public.services returning id`,
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ kind: string }>(
      `select kind from public.services where id = $1`,
      [legacyServiceId],
    );
    expect(check.rows[0]?.kind).toBe('service');
  });

  it('staf aktif boleh CRUD Layanan termasuk memilih jenis Paket', async () => {
    const services = await asRole<{ name: string; kind: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select name, kind from public.services`,
    );
    expect(services).toEqual([
      { name: LEGACY_SERVICE_NAME, kind: 'service' },
    ]);

    const inserted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.services (kind, name, price, min_days, max_days)
       values ('package', 'Paket Lengkap', 150000, 4, 6) returning id`,
    );
    const serviceId = inserted[0]?.id;

    const updated = await asRole<{ kind: string; name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.services set kind = 'service', name = 'Paket Kini Biasa' where id = $1 returning kind, name`,
      [serviceId],
    );
    expect(updated[0]).toEqual({ kind: 'service', name: 'Paket Kini Biasa' });

    const deleted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.services where id = $1 returning id`,
      [serviceId],
    );
    expect(deleted).toHaveLength(1);
  });

  it('staf non-aktif dan akun tanpa staf ditolak membaca dan menulis Layanan', async () => {
    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const services = await asRole(
        'authenticated',
        userId,
        `select * from public.services`,
      );
      expect(services).toHaveLength(0);

      await expectRlsRejection(
        'authenticated',
        userId,
        `insert into public.services (kind, name, price, min_days, max_days) values ('package', 'Nonaktif', 10000, 1, 1)`,
      );

      const updated = await asRole(
        'authenticated',
        userId,
        `update public.services set kind = 'package' returning id`,
      );
      expect(updated).toHaveLength(0);

      const deleted = await asRole(
        'authenticated',
        userId,
        `delete from public.services returning id`,
      );
      expect(deleted).toHaveLength(0);
    }
  });

  it('snapshot jenis Layanan pada Order tetap tunduk pada RLS Order', async () => {
    const anonOrders = await asRole(
      'anon',
      null,
      `select id, service_kind from public.orders`,
    );
    expect(anonOrders).toHaveLength(0);

    const activeOrders = await asRole<{ id: string; service_kind: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select id, service_kind from public.orders where id = $1`,
      [LEGACY_ORDER_ID],
    );
    expect(activeOrders[0]?.service_kind).toBe('service');
  });
});
