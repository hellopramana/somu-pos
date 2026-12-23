import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const migrationPath = fileURLToPath(
  new URL('../../supabase/migrations/0001_staff.sql', import.meta.url),
);
const migrationSql = readFileSync(migrationPath, 'utf8');

const ACTIVE_USER_ID = '11111111-1111-1111-1111-111111111111';
const INACTIVE_USER_ID = '22222222-2222-2222-2222-222222222222';
const NO_STAFF_USER_ID = '33333333-3333-3333-3333-333333333333';
const NEW_STAFF_USER_ID = '44444444-4444-4444-4444-444444444444';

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

async function seedUsers() {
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
    grant select, insert, update, delete on public.staff to anon, authenticated;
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
  await db.exec(migrationSql);
  await seedUsers();
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration staff + RLS', () => {
  it('membuat tabel staff dengan constraint peran dan nama', async () => {
    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'staff'`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining(['user_id', 'name', 'role', 'active']),
    );

    await expect(
      db.query(
        `insert into public.staff (user_id, name, role) values ($1, 'Nama', 'admin')`,
        [NO_STAFF_USER_ID],
      ),
    ).rejects.toThrow(/check constraint|violates/i);
  });

  it('anon ditolak membaca data staf', async () => {
    const rows = await asRole('anon', null, `select * from public.staff`);
    expect(rows).toHaveLength(0);
  });

  it('anon ditolak menulis data staf', async () => {
    await expectRlsRejection(
      'anon',
      null,
      `insert into public.staff (user_id, name, role) values ($1, 'Anon', 'operator')`,
      [NO_STAFF_USER_ID],
    );

    const updated = await asRole(
      'anon',
      null,
      `update public.staff set name = 'Diubah Anon' where user_id = $1 returning id`,
      [ACTIVE_USER_ID],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'anon',
      null,
      `delete from public.staff where user_id = $1 returning id`,
      [ACTIVE_USER_ID],
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ name: string }>(
      `select name from public.staff where user_id = $1`,
      [ACTIVE_USER_ID],
    );
    expect(check.rows[0]?.name).toBe('Pemilik Aktif');
  });

  it('staf aktif boleh membaca dan menulis data staf', async () => {
    const rows = await asRole<{ name: string; role: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select name, role from public.staff order by name`,
    );
    expect(rows).toHaveLength(2);

    const updated = await asRole<{ name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.staff set name = 'Pemilik Diperbarui' where user_id = $1 returning name`,
      [ACTIVE_USER_ID],
    );
    expect(updated[0]?.name).toBe('Pemilik Diperbarui');

    await db.query(
      `insert into auth.users (id, email) values ($1, 'baru@example.com')`,
      [NEW_STAFF_USER_ID],
    );

    const inserted = await asRole<{ name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.staff (user_id, name, role) values ($1, 'Staf Baru', 'operator') returning name`,
      [NEW_STAFF_USER_ID],
    );
    expect(inserted[0]?.name).toBe('Staf Baru');

    const deleted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.staff where user_id = $1 returning id`,
      [NEW_STAFF_USER_ID],
    );
    expect(deleted).toHaveLength(1);
  });

  it('staf non-aktif hanya bisa membaca barisnya sendiri dan ditolak menulis', async () => {
    const rows = await asRole<{ user_id: string; active: boolean }>(
      'authenticated',
      INACTIVE_USER_ID,
      `select user_id, active from public.staff`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.user_id).toBe(INACTIVE_USER_ID);
    expect(rows[0]?.active).toBe(false);

    await expectRlsRejection(
      'authenticated',
      INACTIVE_USER_ID,
      `insert into public.staff (user_id, name, role) values ($1, 'Tidak Boleh', 'operator')`,
      [NO_STAFF_USER_ID],
    );

    const updated = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `update public.staff set name = 'Diubah Nonaktif' where user_id = $1 returning id`,
      [ACTIVE_USER_ID],
    );
    expect(updated).toHaveLength(0);
  });

  it('akun tanpa baris staf ditolak membaca data staf', async () => {
    const rows = await asRole(
      'authenticated',
      NO_STAFF_USER_ID,
      `select * from public.staff`,
    );
    expect(rows).toHaveLength(0);
  });
});
