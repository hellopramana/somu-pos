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
const PROMO_MIGRATION = '0015_order_promo_snapshot.sql';
const promoMigrationIndex = migrationFiles.indexOf(PROMO_MIGRATION);
const migrationsBeforePromo = migrationSqls.slice(0, promoMigrationIndex);
const promoMigrationSql = migrationSqls[promoMigrationIndex] ?? '';

const ACTIVE_USER_ID = '11111111-1111-1111-1111-111111111111';
const INACTIVE_USER_ID = '22222222-2222-2222-2222-222222222222';
const NO_STAFF_USER_ID = '33333333-3333-3333-3333-333333333333';
const LEGACY_ORDER_ID = 'LEGACY-PROMO-ORDER-1';
const LEGACY_PACKAGE_ORDER_ID = 'LEGACY-PROMO-ORDER-2';

let db: PGlite;
let groupId = '';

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

async function seedCustomerGroupAndLegacyOrders() {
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
      id, pickup_group_id, service_name, service_price, service_kind, material,
      brand_model, loose_sole, initial_condition, shoe_value, risk_approved, notes,
      estimated_completion_date, status
    ) values
      ($1, $3, 'Standard Clean', 50000, 'service', 'kanvas', '', false,
        'Noda ringan di upper', 300000, true, '', '2026-12-27', 'Baru'),
      ($2, $3, 'Paket Hemat', 120000, 'package', 'kanvas', '', false,
        'Noda ringan di upper', 300000, true, '', '2026-12-29', 'Baru')`,
    [LEGACY_ORDER_ID, LEGACY_PACKAGE_ORDER_ID, groupId],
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
  role: 'anon' | 'authenticated',
  userId: string | null,
  sql: string,
  params: unknown[] = [],
) {
  await expect(asRole(role, userId, sql, params)).rejects.toThrow(
    /row-level security|permission denied|check constraint|violates|generated|non-DEFAULT/i,
  );
}

const ORDER_COLUMNS = `
  id, pickup_group_id, service_name, service_price, service_kind,
  promo_name, promo_discount_type, promo_discount_value, discount_amount,
  material, brand_model, loose_sole, initial_condition, shoe_value,
  risk_approved, notes, estimated_completion_date, status
`;

beforeAll(async () => {
  db = new PGlite();
  await setupSupabaseShim();
  expect(promoMigrationIndex).toBeGreaterThan(0);

  for (const sql of migrationsBeforePromo) {
    await db.exec(sql);
  }

  await seedUsersAndStaff();
  await seedCustomerGroupAndLegacyOrders();
  await db.exec(promoMigrationSql);
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration snapshot Promo, Diskon, dan harga akhir Order', () => {
  it('menjalankan migration asli dan menambah kolom snapshot harga', async () => {
    expect(migrationFiles).toContain(PROMO_MIGRATION);

    const columns = await db.query<{
      column_name: string;
      is_nullable: string;
      is_generated: string;
    }>(
      `select column_name, is_nullable, is_generated
       from information_schema.columns
       where table_schema = 'public' and table_name = 'orders'`,
    );
    const byName = new Map(columns.rows.map((row) => [row.column_name, row]));

    expect(byName.has('promo_name')).toBe(true);
    expect(byName.get('promo_name')?.is_nullable).toBe('YES');
    expect(byName.has('promo_discount_type')).toBe(true);
    expect(byName.get('promo_discount_type')?.is_nullable).toBe('YES');
    expect(byName.has('promo_discount_value')).toBe(true);
    expect(byName.get('promo_discount_value')?.is_nullable).toBe('YES');
    expect(byName.get('discount_amount')).toMatchObject({
      is_nullable: 'NO',
    });
    expect(byName.get('final_price')).toMatchObject({
      is_nullable: 'NO',
      is_generated: 'ALWAYS',
    });
  });

  it('mengisi backfill Order lama: Diskon 0, harga akhir = harga Layanan, snapshot Promo null', async () => {
    const result = await db.query<{
      service_price: number;
      service_kind: string;
      promo_name: string | null;
      promo_discount_type: string | null;
      promo_discount_value: number | null;
      discount_amount: number;
      final_price: number;
    }>(
      `select service_price, service_kind, promo_name, promo_discount_type,
              promo_discount_value, discount_amount, final_price
       from public.orders
       where id in ($1, $2)
       order by id`,
      [LEGACY_ORDER_ID, LEGACY_PACKAGE_ORDER_ID],
    );

    expect(result.rows).toEqual([
      {
        service_price: 50000,
        service_kind: 'service',
        promo_name: null,
        promo_discount_type: null,
        promo_discount_value: null,
        discount_amount: 0,
        final_price: 50000,
      },
      {
        service_price: 120000,
        service_kind: 'package',
        promo_name: null,
        promo_discount_type: null,
        promo_discount_value: null,
        discount_amount: 0,
        final_price: 120000,
      },
    ]);
  });

  it('menyimpan snapshot Promo dan menghitung harga akhir otomatis', async () => {
    const percentOrder = await db.query<{
      promo_name: string;
      promo_discount_type: string;
      promo_discount_value: number;
      discount_amount: number;
      final_price: number;
    }>(
      `insert into public.orders (${ORDER_COLUMNS}) values (
        'promo-percent', $1, 'Standard Clean', 50000, 'service',
        'Diskon Awal Tahun', 'percent', 10, 5000,
        'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
      ) returning promo_name, promo_discount_type, promo_discount_value,
        discount_amount, final_price`,
      [groupId],
    );
    expect(percentOrder.rows[0]).toEqual({
      promo_name: 'Diskon Awal Tahun',
      promo_discount_type: 'percent',
      promo_discount_value: 10,
      discount_amount: 5000,
      final_price: 45000,
    });

    const amountOrder = await db.query<{
      promo_name: string;
      discount_amount: number;
      final_price: number;
    }>(
      `insert into public.orders (${ORDER_COLUMNS}) values (
        'promo-amount', $1, 'Deep Clean', 50000, 'service',
        'Potongan Nominal', 'amount', 20000, 20000,
        'mesh', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
      ) returning promo_name, discount_amount, final_price`,
      [groupId],
    );
    expect(amountOrder.rows[0]).toEqual({
      promo_name: 'Potongan Nominal',
      discount_amount: 20000,
      final_price: 30000,
    });

    const clampedOrder = await db.query<{ final_price: number }>(
      `insert into public.orders (${ORDER_COLUMNS}) values (
        'promo-clamp', $1, 'Deep Clean', 50000, 'service',
        'Potongan Besar', 'amount', 80000, 50000,
        'mesh', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
      ) returning final_price`,
      [groupId],
    );
    expect(clampedOrder.rows[0]?.final_price).toBe(0);
  });

  it('menolak Diskon negatif, Diskon melebihi harga Layanan, dan harga akhir tidak konsisten', async () => {
    await expect(
      db.query(
        `insert into public.orders (${ORDER_COLUMNS}) values (
          'diskon-negatif', $1, 'Standard Clean', 50000, 'service',
          null, null, null, -1,
          'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
        )`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${ORDER_COLUMNS}) values (
          'diskon-lebih', $1, 'Standard Clean', 50000, 'service',
          'Potongan Besar', 'amount', 60000, 60000,
          'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
        )`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${ORDER_COLUMNS}, final_price) values (
          'harga-akhir-eksplisit', $1, 'Standard Clean', 50000, 'service',
          'Potongan Nominal', 'amount', 20000, 20000,
          'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru',
          30000
        )`,
        [groupId],
      ),
    ).rejects.toThrow(/generated|non-DEFAULT/i);

    await expect(
      db.query(
        `update public.orders
         set discount_amount = 60000
         where id = 'promo-percent'`,
      ),
    ).rejects.toThrow(/check constraint|violates/);

    await expect(
      db.query(
        `update public.orders
         set service_price = 3000
         where id = 'promo-percent'`,
      ),
    ).rejects.toThrow(/check constraint|violates/);

    const unchanged = await db.query<{ final_price: number }>(
      `select final_price from public.orders where id = 'promo-percent'`,
    );
    expect(unchanged.rows[0]?.final_price).toBe(45000);
  });

  it('menegakkan kelengkapan snapshot Promo dan tipe/nilai diskon', async () => {
    await expect(
      db.query(
        `insert into public.orders (${ORDER_COLUMNS}) values (
          'promo-tanpa-tipe', $1, 'Standard Clean', 50000, 'service',
          'Promo Tanpa Tipe', null, null, 0,
          'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
        )`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${ORDER_COLUMNS}) values (
          'diskon-tanpa-promo', $1, 'Standard Clean', 50000, 'service',
          null, null, null, 5000,
          'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
        )`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${ORDER_COLUMNS}) values (
          'nama-promo-kosong', $1, 'Standard Clean', 50000, 'service',
          '   ', 'percent', 10, 5000,
          'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
        )`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${ORDER_COLUMNS}) values (
          'tipe-salah', $1, 'Standard Clean', 50000, 'service',
          'Promo Salah', 'voucher', 10, 5000,
          'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
        )`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    for (const [discountType, discountValue] of [
      ['percent', 0],
      ['percent', 101],
      ['amount', 0],
    ] as const) {
      await expect(
        db.query(
          `insert into public.orders (${ORDER_COLUMNS}) values (
            $1, $2, 'Standard Clean', 50000, 'service',
            'Promo Nilai Salah', $3, $4, 0,
            'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
          )`,
          [
            `nilai-salah-${discountType}-${discountValue}`,
            groupId,
            discountType,
            discountValue,
          ],
        ),
      ).rejects.toThrow(/check constraint|violates/i);
    }
  });

  it('melarang Promo pada Order Layanan Paket', async () => {
    await expect(
      db.query(
        `insert into public.orders (${ORDER_COLUMNS}) values (
          'paket-promo', $1, 'Paket Hemat', 120000, 'package',
          'Diskon Awal Tahun', 'percent', 10, 12000,
          'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
        )`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `update public.orders
         set service_kind = 'package'
         where id = 'promo-amount'`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);
  });

  it('mempertahankan RLS Order hanya untuk staf aktif dengan snapshot baru', async () => {
    const policies = await db.query<{
      cmd: string;
      roles: string[];
      qual: string | null;
      with_check: string | null;
    }>(
      `select cmd, roles::text[] as roles, qual, with_check
       from pg_policies
       where schemaname = 'public' and tablename = 'orders'
       order by cmd`,
    );

    expect(policies.rows.map((row) => row.cmd).sort()).toEqual([
      'DELETE',
      'INSERT',
      'SELECT',
      'UPDATE',
    ]);
    for (const policy of policies.rows) {
      expect(policy.roles).toEqual(['authenticated']);
      expect(policy.qual ?? policy.with_check).toContain('is_active_staff');
    }

    const readLegacy = await asRole<{
      id: string;
      discount_amount: number;
      final_price: number;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select id, discount_amount, final_price from public.orders where id = $1`,
      [LEGACY_ORDER_ID],
    );
    expect(readLegacy[0]).toEqual({
      id: LEGACY_ORDER_ID,
      discount_amount: 0,
      final_price: 50000,
    });

    const inserted = await asRole<{
      id: string;
      promo_name: string | null;
      discount_amount: number;
      final_price: number;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.orders (${ORDER_COLUMNS}) values (
        'ACTIVE-PROMO-1', $1, 'Standard Clean', 50000, 'service',
        'Diskon Awal Tahun', 'percent', 10, 5000,
        'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
      ) returning id, promo_name, discount_amount, final_price`,
      [groupId],
    );
    expect(inserted[0]).toEqual({
      id: 'ACTIVE-PROMO-1',
      promo_name: 'Diskon Awal Tahun',
      discount_amount: 5000,
      final_price: 45000,
    });

    const updated = await asRole<{
      notes: string;
      promo_name: string;
      promo_discount_type: string;
      promo_discount_value: number;
      discount_amount: number;
      final_price: number;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.orders
       set notes = 'Diubah staf',
           promo_name = 'Potongan Nominal',
           promo_discount_type = 'amount',
           promo_discount_value = 20000,
           discount_amount = 20000
       where id = 'ACTIVE-PROMO-1'
       returning notes, promo_name, promo_discount_type, promo_discount_value,
         discount_amount, final_price`,
    );
    expect(updated[0]).toEqual({
      notes: 'Diubah staf',
      promo_name: 'Potongan Nominal',
      promo_discount_type: 'amount',
      promo_discount_value: 20000,
      discount_amount: 20000,
      final_price: 30000,
    });

    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const rows = await asRole(
        'authenticated',
        userId,
        `select * from public.orders`,
      );
      expect(rows).toHaveLength(0);

      await expectRejection(
        'authenticated',
        userId,
        `insert into public.orders (${ORDER_COLUMNS}) values (
          'NONAKTIF-PROMO-1', $1, 'Standard Clean', 50000, 'service',
          'Diskon Awal Tahun', 'percent', 10, 5000,
          'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
        )`,
        [groupId],
      );

      const updatedRows = await asRole(
        'authenticated',
        userId,
        `update public.orders set notes = 'Ditolak' where id = $1 returning id`,
        [LEGACY_ORDER_ID],
      );
      expect(updatedRows).toHaveLength(0);
    }

    await expectRejection(
      'anon',
      null,
      `select * from public.orders`,
    );
    await expectRejection(
      'anon',
      null,
      `insert into public.orders (${ORDER_COLUMNS}) values (
        'ANON-PROMO-1', $1, 'Standard Clean', 50000, 'service',
        'Diskon Awal Tahun', 'percent', 10, 5000,
        'kanvas', '', false, 'Kondisi', 300000, true, '', '2026-12-28', 'Baru'
      )`,
      [groupId],
    );
    await expectRejection(
      'anon',
      null,
      `update public.orders set discount_amount = 1000 where id = $1`,
      [LEGACY_ORDER_ID],
    );
    await expectRejection(
      'anon',
      null,
      `delete from public.orders where id = $1`,
      [LEGACY_ORDER_ID],
    );

    const deleted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.orders where id = 'ACTIVE-PROMO-1' returning id`,
    );
    expect(deleted[0]?.id).toBe('ACTIVE-PROMO-1');
  });
});
