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

async function seedCustomers() {
  await db.query(
    `insert into public.customers (name, wa_number, default_address) values
      ('Budi Santoso', '081234567890', 'Jalan Contoh No. 1'),
      ('Sari Dewi', '085712345678', '')`,
  );
}

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on public.customers to anon, authenticated;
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
  await grantAsSupabaseDefaults();
  await seedCustomers();
});

afterAll(async () => {
  await db.close();
});

describe('migration Pelanggan + RLS', () => {
  it('menjalankan semua migration asli dan membuat kolom Pelanggan lengkap', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([
        '0001_staff.sql',
        '0002_brand_settings.sql',
        '0003_services_wa_templates.sql',
        '0004_customers.sql',
      ]),
    );

    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'customers'`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'id',
        'name',
        'wa_number',
        'default_address',
        'created_at',
        'updated_at',
      ]),
    );
  });

  it('menegakkan constraint nama, nomor WA, dan alamat default Pelanggan', async () => {
    await expect(
      db.query(
        `insert into public.customers (name, wa_number) values ('   ', '081234567890')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.customers (name, wa_number) values ('Tanpa Nomor', '')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.customers (name, wa_number) values ('Nomor Pendek', '0812')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.customers (name, wa_number) values ('Nomor Salah', 'bukan-nomor')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.customers (name, wa_number, default_address) values ('Alamat Panjang', '081299998888', $1)`,
        ['a'.repeat(501)],
      ),
    ).rejects.toThrow(/check constraint|violates/i);
  });

  it('anon ditolak membaca dan menulis Pelanggan', async () => {
    const rows = await asRole('anon', null, `select * from public.customers`);
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'anon',
      null,
      `insert into public.customers (name, wa_number) values ('Anon', '081211112222')`,
    );

    const updated = await asRole(
      'anon',
      null,
      `update public.customers set name = 'Diubah Anon' returning id`,
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'anon',
      null,
      `delete from public.customers returning id`,
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ name: string }>(
      `select name from public.customers order by name`,
    );
    expect(check.rows.map((row) => row.name)).toEqual([
      'Budi Santoso',
      'Sari Dewi',
    ]);
  });

  it('staf aktif boleh membaca, menambah, dan mengubah Pelanggan', async () => {
    const rows = await asRole<{ name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select name from public.customers order by name`,
    );
    expect(rows.map((row) => row.name)).toEqual(['Budi Santoso', 'Sari Dewi']);

    const inserted = await asRole<{ id: string; name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.customers (name, wa_number, default_address)
       values ('Andi Wijaya', '081399998888', 'Jalan Baru No. 2')
       returning id, name`,
    );
    expect(inserted[0]?.name).toBe('Andi Wijaya');
    const customerId = inserted[0]?.id;

    const updated = await asRole<{
      name: string;
      wa_number: string;
      default_address: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.customers
       set name = 'Andi Wijaya Putra', wa_number = '081399997777', default_address = ''
       where id = $1
       returning name, wa_number, default_address`,
      [customerId],
    );
    expect(updated[0]).toEqual({
      name: 'Andi Wijaya Putra',
      wa_number: '081399997777',
      default_address: '',
    });

    const deleted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.customers where id = $1 returning id`,
      [customerId],
    );
    expect(deleted).toHaveLength(0);

    await db.query(`delete from public.customers where id = $1`, [customerId]);
  });

  it('staf non-aktif ditolak membaca dan menulis Pelanggan', async () => {
    const rows = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `select * from public.customers`,
    );
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'authenticated',
      INACTIVE_USER_ID,
      `insert into public.customers (name, wa_number) values ('Nonaktif', '081211112222')`,
    );

    const updated = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `update public.customers set name = 'Diubah Nonaktif' returning id`,
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `delete from public.customers returning id`,
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ name: string }>(
      `select name from public.customers order by name`,
    );
    expect(check.rows.map((row) => row.name)).toEqual([
      'Budi Santoso',
      'Sari Dewi',
    ]);
  });

  it('akun tanpa baris staf ditolak membaca dan menulis Pelanggan', async () => {
    const rows = await asRole(
      'authenticated',
      NO_STAFF_USER_ID,
      `select * from public.customers`,
    );
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'authenticated',
      NO_STAFF_USER_ID,
      `insert into public.customers (name, wa_number) values ('Tanpa Staf', '081211112222')`,
    );
  });
});
