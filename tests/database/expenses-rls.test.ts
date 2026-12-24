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
let baselineExpenseId = '';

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

async function seedBaselineExpense() {
  const inserted = await db.query<{ id: string }>(
    `insert into public.expenses (expense_date, amount, description)
     values ('2026-12-25', 30000, 'Sabun pembersih')
     returning id`,
  );
  baselineExpenseId = inserted.rows[0]?.id ?? '';
}

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on public.expenses to anon, authenticated;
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
  await seedBaselineExpense();
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration Pengeluaran + RLS', () => {
  it('menjalankan semua migration asli dan membuat tabel expenses lengkap', async () => {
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
      ]),
    );

    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'expenses'`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'id',
        'expense_date',
        'amount',
        'description',
        'created_at',
        'updated_at',
      ]),
    );
  });

  it('menegakkan constraint tanggal, nominal, dan deskripsi', async () => {
    await expect(
      db.query(
        `insert into public.expenses (expense_date, amount, description)
         values (null, 25000, 'Sabun')`,
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    await expect(
      db.query(
        `insert into public.expenses (expense_date, amount, description)
         values ('2026-02-30', 25000, 'Sabun')`,
      ),
    ).rejects.toThrow(/invalid|date|range|violates/i);

    await expect(
      db.query(
        `insert into public.expenses (expense_date, amount, description)
         values ('2026-12-25', 0, 'Sabun')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.expenses (expense_date, amount, description)
         values ('2026-12-25', -5000, 'Sabun')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.expenses (expense_date, amount, description)
         values ('2026-12-25', 25000, '')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.expenses (expense_date, amount, description)
         values ('2026-12-25', 25000, '   ')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.expenses (expense_date, amount, description)
         values ('2026-12-25', 25000, $1)`,
        ['a'.repeat(501)],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.expenses (expense_date, amount, description)
         values ('2026-12-25', null, 'Sabun')`,
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    const inserted = await db.query<{ amount: number; description: string }>(
      `insert into public.expenses (expense_date, amount, description)
       values ('2026-12-26', 15000, 'Kantong plastik')
       returning amount, description`,
    );
    expect(inserted.rows[0]).toEqual({
      amount: 15000,
      description: 'Kantong plastik',
    });
    await db.query(
      `delete from public.expenses where amount = 15000 and description = 'Kantong plastik'`,
    );
  });

  it('anon ditolak membaca, menambah, mengubah, dan menghapus Pengeluaran', async () => {
    const rows = await asRole('anon', null, `select * from public.expenses`);
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'anon',
      null,
      `insert into public.expenses (expense_date, amount, description)
       values ('2026-12-26', 20000, 'Coba anon')`,
    );

    const updated = await asRole(
      'anon',
      null,
      `update public.expenses set description = 'Diubah anon' where id = $1 returning id`,
      [baselineExpenseId],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'anon',
      null,
      `delete from public.expenses where id = $1 returning id`,
      [baselineExpenseId],
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ description: string; amount: number }>(
      `select description, amount from public.expenses where id = $1`,
      [baselineExpenseId],
    );
    expect(check.rows[0]).toEqual({
      description: 'Sabun pembersih',
      amount: 30000,
    });
  });

  it('staf aktif boleh membaca, menambah, mengubah, dan menghapus Pengeluaran', async () => {
    const rows = await asRole<{
      id: string;
      expense_date: string;
      amount: number;
      description: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select id, expense_date::text as expense_date, amount, description
       from public.expenses order by expense_date`,
    );
    expect(rows).toEqual([
      {
        id: baselineExpenseId,
        expense_date: '2026-12-25',
        amount: 30000,
        description: 'Sabun pembersih',
      },
    ]);

    const inserted = await asRole<{
      id: string;
      expense_date: string;
      amount: number;
      description: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.expenses (expense_date, amount, description)
       values ('2026-12-26', 45000, 'Listrik')
       returning id, expense_date::text as expense_date, amount, description`,
    );
    expect(inserted[0]).toMatchObject({
      expense_date: '2026-12-26',
      amount: 45000,
      description: 'Listrik',
    });

    const updated = await asRole<{ amount: number; description: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.expenses
       set amount = 50000, description = 'Listrik bulanan'
       where id = $1
       returning amount, description`,
      [inserted[0]?.id],
    );
    expect(updated[0]).toEqual({
      amount: 50000,
      description: 'Listrik bulanan',
    });

    const deleted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.expenses where id = $1 returning id`,
      [inserted[0]?.id],
    );
    expect(deleted).toHaveLength(1);

    const remaining = await db.query<{ count: string }>(
      `select count(*)::text as count from public.expenses`,
    );
    expect(remaining.rows[0]?.count).toBe('1');
  });

  it('staf non-aktif dan akun tanpa baris staf ditolak membaca dan menulis Pengeluaran', async () => {
    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const rows = await asRole(
        'authenticated',
        userId,
        `select * from public.expenses`,
      );
      expect(rows).toHaveLength(0);

      await expectRlsRejection(
        'authenticated',
        userId,
        `insert into public.expenses (expense_date, amount, description)
         values ('2026-12-26', 20000, 'Coba non-aktif')`,
      );
    }

    const updated = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `update public.expenses set description = 'Diubah non-aktif'
       where id = $1 returning id`,
      [baselineExpenseId],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `delete from public.expenses where id = $1 returning id`,
      [baselineExpenseId],
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ count: string }>(
      `select count(*)::text as count from public.expenses`,
    );
    expect(check.rows[0]?.count).toBe('1');
  });
});
