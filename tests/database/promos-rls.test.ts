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

let db: PGlite;
let baselinePromoId = '';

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

async function seedBaselinePromo() {
  const inserted = await db.query<{ id: string }>(
    `insert into public.promos (
      name, discount_type, discount_value, valid_from, valid_to, active
    ) values (
      'Diskon Awal Tahun', 'percent', 10, '2026-12-01', '2026-12-31', true
    )
    returning id`,
  );
  baselinePromoId = inserted.rows[0]?.id ?? '';
}

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on public.promos to anon, authenticated;
    grant execute on function public.is_active_staff() to anon, authenticated;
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

beforeAll(async () => {
  db = new PGlite();
  await setupSupabaseShim();
  for (const sql of migrationSqls) {
    await db.exec(sql);
  }
  await seedUsersAndStaff();
  await seedBaselinePromo();
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration Promo + RLS', () => {
  it('menjalankan semua migration asli dan membuat tabel promos lengkap', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([
        '0001_staff.sql',
        '0002_brand_settings.sql',
        '0003_services_wa_templates.sql',
        '0004_customers.sql',
        '0005_pickup_groups.sql',
        '0006_orders.sql',
        '0009_payments.sql',
        '0010_expenses.sql',
        '0014_promos.sql',
      ]),
    );

    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'promos'`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'id',
        'name',
        'discount_type',
        'discount_value',
        'valid_from',
        'valid_to',
        'active',
        'created_at',
        'updated_at',
      ]),
    );
  });

  it('menegakkan constraint nama, tipe diskon, nilai, dan periode', async () => {
    await expect(
      db.query(
        `insert into public.promos (name, discount_type, discount_value)
         values (null, 'percent', 10)`,
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    for (const name of ['', '   ']) {
      await expect(
        db.query(
          `insert into public.promos (name, discount_type, discount_value)
           values ($1, 'percent', 10)`,
          [name],
        ),
      ).rejects.toThrow(/check constraint|violates/i);
    }

    await expect(
      db.query(
        `insert into public.promos (name, discount_type, discount_value)
         values ('Tipe Salah', 'voucher', 10)`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.promos (name, discount_type, discount_value)
         values ('Tipe Kosong', null, 10)`,
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    for (const discountValue of [0, 101, -5]) {
      await expect(
        db.query(
          `insert into public.promos (name, discount_type, discount_value)
           values ('Persen Salah', 'percent', $1)`,
          [discountValue],
        ),
      ).rejects.toThrow(/check constraint|violates/i);
    }

    for (const discountValue of [0, -1000]) {
      await expect(
        db.query(
          `insert into public.promos (name, discount_type, discount_value)
           values ('Nominal Salah', 'amount', $1)`,
          [discountValue],
        ),
      ).rejects.toThrow(/check constraint|violates/i);
    }

    await expect(
      db.query(
        `insert into public.promos (
          name, discount_type, discount_value, valid_from, valid_to
        ) values ('Periode Terbalik', 'percent', 10, '2026-12-31', '2026-12-01')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.promos (
          name, discount_type, discount_value, valid_from
        ) values ('Tanggal Salah', 'percent', 10, '2026-02-30')`,
      ),
    ).rejects.toThrow(/invalid|date|range|violates/i);

    const validResult = await db.query<{
      discount_type: string;
      discount_value: number;
      active: boolean;
      valid_from: string | null;
      valid_to: string | null;
    }>(
      `insert into public.promos (
        name, discount_type, discount_value, valid_from, valid_to
      ) values
        ('Persen Minimum', 'percent', 1, null, null),
        ('Persen Maksimum', 'percent', 100, '2026-12-01', '2026-12-01'),
        ('Nominal Minimum', 'amount', 1, null, null)
      returning discount_type, discount_value, active, valid_from::text as valid_from, valid_to::text as valid_to`,
    );
    const valid = validResult.rows;
    expect(valid).toHaveLength(3);
    expect(valid[0]).toMatchObject({
      discount_type: 'percent',
      discount_value: 1,
      active: true,
      valid_from: null,
      valid_to: null,
    });
    expect(valid[1]).toMatchObject({
      discount_type: 'percent',
      discount_value: 100,
      valid_from: '2026-12-01',
      valid_to: '2026-12-01',
    });
    expect(valid[2]).toMatchObject({
      discount_type: 'amount',
      discount_value: 1,
    });
    await db.query(
      `delete from public.promos where name in ('Persen Minimum', 'Persen Maksimum', 'Nominal Minimum')`,
    );
  });

  it('anon ditolak membaca, menambah, mengubah, dan menghapus Promo', async () => {
    const rows = await asRole('anon', null, `select * from public.promos`);
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'anon',
      null,
      `insert into public.promos (name, discount_type, discount_value)
       values ('Coba anon', 'percent', 10)`,
    );

    const updated = await asRole(
      'anon',
      null,
      `update public.promos set name = 'Diubah anon' where id = $1 returning id`,
      [baselinePromoId],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'anon',
      null,
      `delete from public.promos where id = $1 returning id`,
      [baselinePromoId],
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ name: string; discount_value: number }>(
      `select name, discount_value from public.promos where id = $1`,
      [baselinePromoId],
    );
    expect(check.rows[0]).toEqual({
      name: 'Diskon Awal Tahun',
      discount_value: 10,
    });
  });

  it('staf aktif boleh membaca, menambah, mengubah, dan menghapus Promo', async () => {
    const rows = await asRole<{
      id: string;
      name: string;
      discount_type: string;
      discount_value: number;
      valid_from: string | null;
      valid_to: string | null;
      active: boolean;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select id, name, discount_type, discount_value,
              valid_from::text as valid_from, valid_to::text as valid_to, active
       from public.promos order by created_at`,
    );
    expect(rows).toEqual([
      {
        id: baselinePromoId,
        name: 'Diskon Awal Tahun',
        discount_type: 'percent',
        discount_value: 10,
        valid_from: '2026-12-01',
        valid_to: '2026-12-31',
        active: true,
      },
    ]);

    const inserted = await asRole<{
      id: string;
      name: string;
      discount_type: string;
      discount_value: number;
      active: boolean;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.promos (name, discount_type, discount_value, active)
       values ('Potongan Nominal', 'amount', 15000, false)
       returning id, name, discount_type, discount_value, active`,
    );
    expect(inserted[0]).toMatchObject({
      name: 'Potongan Nominal',
      discount_type: 'amount',
      discount_value: 15000,
      active: false,
    });

    const updated = await asRole<{
      name: string;
      discount_value: number;
      active: boolean;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.promos
       set name = 'Potongan Nominal Baru', discount_value = 20000, active = true
       where id = $1
       returning name, discount_value, active`,
      [inserted[0]?.id],
    );
    expect(updated[0]).toEqual({
      name: 'Potongan Nominal Baru',
      discount_value: 20000,
      active: true,
    });

    const deleted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.promos where id = $1 returning id`,
      [inserted[0]?.id],
    );
    expect(deleted).toHaveLength(1);

    const remaining = await db.query<{ count: string }>(
      `select count(*)::text as count from public.promos`,
    );
    expect(remaining.rows[0]?.count).toBe('1');
  });

  it('staf non-aktif dan akun tanpa baris staf ditolak membaca dan menulis Promo', async () => {
    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const rows = await asRole(
        'authenticated',
        userId,
        `select * from public.promos`,
      );
      expect(rows).toHaveLength(0);

      await expectRlsRejection(
        'authenticated',
        userId,
        `insert into public.promos (name, discount_type, discount_value)
         values ('Coba non-aktif', 'percent', 10)`,
      );
    }

    const updated = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `update public.promos set name = 'Diubah non-aktif'
       where id = $1 returning id`,
      [baselinePromoId],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `delete from public.promos where id = $1 returning id`,
      [baselinePromoId],
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ count: string }>(
      `select count(*)::text as count from public.promos`,
    );
    expect(check.rows[0]?.count).toBe('1');
  });
});
