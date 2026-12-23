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

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on public.services to anon, authenticated;
    grant select, insert, update, delete on public.wa_templates to anon, authenticated;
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

  await db.query(
    `insert into public.services (name, price, min_days, max_days, description)
     values ('Standard Clean', 50000, 3, 4, 'Cuci menyeluruh')`,
  );
  await db.query(
    `insert into public.wa_templates (name, content)
     values ('Update proses', 'Halo {nama_pelanggan}, Order {id_order} diproses.')`,
  );
});

afterAll(async () => {
  await db.close();
});

describe('migration Layanan & template pesan WA + RLS', () => {
  it('menjalankan semua migration asli dan membuat kolom lengkap', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([
        '0001_staff.sql',
        '0002_brand_settings.sql',
        '0003_services_wa_templates.sql',
      ]),
    );

    const serviceColumns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'services'`,
    );
    expect(serviceColumns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'name',
        'price',
        'min_days',
        'max_days',
        'description',
      ]),
    );

    const templateColumns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'wa_templates'`,
    );
    expect(templateColumns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining(['name', 'content']),
    );
  });

  it('menegakkan constraint harga, estimasi hari, nama, dan deskripsi Layanan', async () => {
    await expect(
      db.query(
        `insert into public.services (name, price, min_days, max_days) values ('Harga Negatif', -1, 1, 1)`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.services (name, price, min_days, max_days) values ('Min Nol', 10000, 0, 1)`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.services (name, price, min_days, max_days) values ('Max Lebih Kecil', 10000, 4, 3)`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.services (name, price, min_days, max_days) values ('   ', 10000, 1, 1)`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.services (name, price, min_days, max_days, description) values ('Deskripsi Panjang', 10000, 1, 1, $1)`,
        ['a'.repeat(501)],
      ),
    ).rejects.toThrow(/check constraint|violates/i);
  });

  it('menegakkan constraint nama dan isi template WA', async () => {
    await expect(
      db.query(
        `insert into public.wa_templates (name, content) values ('   ', 'Isi')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.wa_templates (name, content) values ('Nama', '   ')`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);
  });

  it('anon ditolak membaca dan menulis Layanan maupun template WA', async () => {
    const services = await asRole('anon', null, `select * from public.services`);
    expect(services).toHaveLength(0);

    await expectRlsRejection(
      'anon',
      null,
      `insert into public.services (name, price, min_days, max_days) values ('Anon', 10000, 1, 1)`,
    );

    const updatedService = await asRole(
      'anon',
      null,
      `update public.services set name = 'Diubah Anon' returning id`,
    );
    expect(updatedService).toHaveLength(0);

    const deletedService = await asRole(
      'anon',
      null,
      `delete from public.services returning id`,
    );
    expect(deletedService).toHaveLength(0);

    const templates = await asRole('anon', null, `select * from public.wa_templates`);
    expect(templates).toHaveLength(0);

    await expectRlsRejection(
      'anon',
      null,
      `insert into public.wa_templates (name, content) values ('Anon', 'Isi')`,
    );

    const updatedTemplate = await asRole(
      'anon',
      null,
      `update public.wa_templates set name = 'Diubah Anon' returning id`,
    );
    expect(updatedTemplate).toHaveLength(0);

    const deletedTemplate = await asRole(
      'anon',
      null,
      `delete from public.wa_templates returning id`,
    );
    expect(deletedTemplate).toHaveLength(0);

    const serviceCheck = await db.query<{ name: string }>(
      `select name from public.services order by created_at`,
    );
    expect(serviceCheck.rows.map((row) => row.name)).toEqual(['Standard Clean']);

    const templateCheck = await db.query<{ name: string }>(
      `select name from public.wa_templates`,
    );
    expect(templateCheck.rows.map((row) => row.name)).toEqual(['Update proses']);
  });

  it('staf aktif boleh CRUD Layanan dan template WA', async () => {
    const services = await asRole<{ name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select name from public.services`,
    );
    expect(services).toHaveLength(1);

    const insertedService = await asRole<{ id: string; name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.services (name, price, min_days, max_days, description)
       values ('Deep Clean', 70000, 3, 4, 'Pembersihan mendalam')
       returning id, name`,
    );
    expect(insertedService[0]?.name).toBe('Deep Clean');
    const serviceId = insertedService[0]?.id;

    const updatedService = await asRole<{ name: string; price: number }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.services set name = 'Deep Clean Plus', price = 80000 where id = $1 returning name, price`,
      [serviceId],
    );
    expect(updatedService[0]).toEqual({ name: 'Deep Clean Plus', price: 80000 });

    const deletedService = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.services where id = $1 returning id`,
      [serviceId],
    );
    expect(deletedService).toHaveLength(1);

    const templates = await asRole<{ name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select name from public.wa_templates`,
    );
    expect(templates).toHaveLength(1);

    const insertedTemplate = await asRole<{ id: string; name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.wa_templates (name, content)
       values ('Siap diambil', 'Order {id_order} sudah siap diambil.')
       returning id, name`,
    );
    expect(insertedTemplate[0]?.name).toBe('Siap diambil');
    const templateId = insertedTemplate[0]?.id;

    const updatedTemplate = await asRole<{ name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.wa_templates set name = 'Siap diambil pelanggan' where id = $1 returning name`,
      [templateId],
    );
    expect(updatedTemplate[0]?.name).toBe('Siap diambil pelanggan');

    const deletedTemplate = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.wa_templates where id = $1 returning id`,
      [templateId],
    );
    expect(deletedTemplate).toHaveLength(1);
  });

  it('staf non-aktif ditolak membaca dan menulis Layanan maupun template WA', async () => {
    const services = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `select * from public.services`,
    );
    expect(services).toHaveLength(0);

    await expectRlsRejection(
      'authenticated',
      INACTIVE_USER_ID,
      `insert into public.services (name, price, min_days, max_days) values ('Nonaktif', 10000, 1, 1)`,
    );

    const updatedService = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `update public.services set name = 'Diubah Nonaktif' returning id`,
    );
    expect(updatedService).toHaveLength(0);

    const deletedService = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `delete from public.services returning id`,
    );
    expect(deletedService).toHaveLength(0);

    const templates = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `select * from public.wa_templates`,
    );
    expect(templates).toHaveLength(0);

    await expectRlsRejection(
      'authenticated',
      INACTIVE_USER_ID,
      `insert into public.wa_templates (name, content) values ('Nonaktif', 'Isi')`,
    );

    const updatedTemplate = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `update public.wa_templates set name = 'Diubah Nonaktif' returning id`,
    );
    expect(updatedTemplate).toHaveLength(0);

    const deletedTemplate = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `delete from public.wa_templates returning id`,
    );
    expect(deletedTemplate).toHaveLength(0);
  });

  it('akun tanpa baris staf ditolak membaca Layanan dan template WA', async () => {
    const services = await asRole(
      'authenticated',
      NO_STAFF_USER_ID,
      `select * from public.services`,
    );
    expect(services).toHaveLength(0);

    const templates = await asRole(
      'authenticated',
      NO_STAFF_USER_ID,
      `select * from public.wa_templates`,
    );
    expect(templates).toHaveLength(0);
  });
});
