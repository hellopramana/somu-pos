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
const ANOTHER_ACTIVE_USER_ID = '44444444-4444-4444-4444-444444444444';

const BASELINE_SETTINGS = {
  brandName: 'Brand Uji',
  logoUrl: 'https://example.com/logo.png',
  accentColor: '#12abcd',
  orderPrefix: 'UJI1',
  timezone: 'Asia/Makassar',
  originAddress: 'Jalan Uji No. 1',
  originLatitude: -8.7205,
  originLongitude: 115.1755,
};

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
      ANOTHER_ACTIVE_USER_ID,
      'aktif2@example.com',
    ],
  );

  await db.query(
    `insert into public.staff (user_id, name, role, active) values
      ($1, 'Pemilik Aktif', 'owner', true),
      ($2, 'Operator Nonaktif', 'operator', false)`,
    [ACTIVE_USER_ID, INACTIVE_USER_ID],
  );
}

async function seedBaselineSettings() {
  await db.query(
    `insert into public.brand_settings (
      id, brand_name, logo_url, accent_color, order_prefix, timezone,
      opening_time, closing_time,
      courier_radius_km, courier_base_km, courier_base_fee,
      courier_per_km_fee, free_shipping_min,
      origin_address, origin_latitude, origin_longitude,
      rain_season_enabled, rejected_materials, no_loose_sole, max_shoe_value
    ) values (
      1, $1, $2, $3, $4, $5,
      '08:00', '20:00',
      5, 3, 10000, 5000, 100000,
      $6, $7, $8,
      false, array['suede'], false, 2000000
    )`,
    [
      BASELINE_SETTINGS.brandName,
      BASELINE_SETTINGS.logoUrl,
      BASELINE_SETTINGS.accentColor,
      BASELINE_SETTINGS.orderPrefix,
      BASELINE_SETTINGS.timezone,
      BASELINE_SETTINGS.originAddress,
      BASELINE_SETTINGS.originLatitude,
      BASELINE_SETTINGS.originLongitude,
    ],
  );
}

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on public.staff to anon, authenticated;
    grant select, insert, update, delete on public.brand_settings to anon, authenticated;
    grant execute on function public.is_active_staff() to anon, authenticated;
    grant execute on function public.get_public_brand_identity() to anon, authenticated;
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
  await seedBaselineSettings();
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration pengaturan Brand + RLS', () => {
  it('menjalankan semua migration asli dan membuat kolom pengaturan lengkap', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining(['0001_staff.sql', '0002_brand_settings.sql']),
    );

    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'brand_settings'`,
    );
    const names = columns.rows.map((row) => row.column_name);

    expect(names).toEqual(
      expect.arrayContaining([
        'brand_name',
        'logo_url',
        'accent_color',
        'order_prefix',
        'timezone',
        'opening_time',
        'closing_time',
        'courier_radius_km',
        'courier_base_km',
        'courier_base_fee',
        'courier_per_km_fee',
        'free_shipping_min',
        'origin_address',
        'origin_latitude',
        'origin_longitude',
        'rain_season_enabled',
        'rejected_materials',
        'no_loose_sole',
        'max_shoe_value',
      ]),
    );
  });

  it('menegakkan constraint satu baris, prefix, warna, dan base km', async () => {
    await expect(
      db.query(
        `insert into public.brand_settings (id, brand_name, order_prefix, origin_address, origin_latitude, origin_longitude) values (2, 'Dua', 'AB', 'Alamat', 0, 0)`,
      ),
    ).rejects.toThrow(/check constraint|duplicate key|violates/i);

    await expect(
      db.query(
        `insert into public.brand_settings (id, brand_name, order_prefix, origin_address, origin_latitude, origin_longitude) values (1, 'Dua', 'AB-1', 'Alamat', 0, 0)`,
      ),
    ).rejects.toThrow(/check constraint|duplicate key|violates/i);

    await expect(
      db.query(
        `update public.brand_settings set accent_color = 'biru' where id = 1`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `update public.brand_settings set courier_radius_km = 2, courier_base_km = 3 where id = 1`,
      ),
    ).rejects.toThrow(/check constraint|violates/i);
  });

  it('anon ditolak membaca dan menulis tabel pengaturan Brand', async () => {
    const rows = await asRole('anon', null, `select * from public.brand_settings`);
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'anon',
      null,
      `insert into public.brand_settings (brand_name, order_prefix, origin_address, origin_latitude, origin_longitude) values ('Anon', 'ANON', 'Alamat', 0, 0)`,
    );

    const updated = await asRole(
      'anon',
      null,
      `update public.brand_settings set brand_name = 'Diubah Anon' where id = 1 returning id`,
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'anon',
      null,
      `delete from public.brand_settings where id = 1 returning id`,
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ brand_name: string }>(
      `select brand_name from public.brand_settings where id = 1`,
    );
    expect(check.rows[0]?.brand_name).toBe(BASELINE_SETTINGS.brandName);
  });

  it('RPC identitas publik bisa dipanggil anon dan hanya mengembalikan identitas', async () => {
    const rows = await asRole<Record<string, unknown>>(
      'anon',
      null,
      `select * from public.get_public_brand_identity()`,
    );

    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      'accent_color',
      'brand_name',
      'logo_url',
    ]);
    expect(rows[0]).toEqual({
      brand_name: BASELINE_SETTINGS.brandName,
      logo_url: BASELINE_SETTINGS.logoUrl,
      accent_color: BASELINE_SETTINGS.accentColor,
    });
  });

  it('staf aktif boleh membaca dan menulis pengaturan Brand', async () => {
    const rows = await asRole<{ brand_name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select brand_name from public.brand_settings`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.brand_name).toBe(BASELINE_SETTINGS.brandName);

    const updated = await asRole<{ accent_color: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.brand_settings set accent_color = '#ff8800' where id = 1 returning accent_color`,
    );
    expect(updated[0]?.accent_color).toBe('#ff8800');

    const deleted = await asRole<{ id: number }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.brand_settings where id = 1 returning id`,
    );
    expect(deleted).toHaveLength(0);

    await db.query(`delete from public.brand_settings where id = 1`);

    const inserted = await asRole<{ brand_name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.brand_settings (
        brand_name, logo_url, accent_color, order_prefix, timezone,
        opening_time, closing_time,
        courier_radius_km, courier_base_km, courier_base_fee,
        courier_per_km_fee, free_shipping_min,
        origin_address, origin_latitude, origin_longitude,
        rain_season_enabled, rejected_materials, no_loose_sole, max_shoe_value
      ) values (
        $1, $2, $3, $4, $5,
        '08:00', '20:00',
        5, 3, 10000, 5000, 100000,
        $6, $7, $8,
        false, array['suede'], false, 2000000
      ) returning brand_name`,
      [
        BASELINE_SETTINGS.brandName,
        BASELINE_SETTINGS.logoUrl,
        BASELINE_SETTINGS.accentColor,
        BASELINE_SETTINGS.orderPrefix,
        BASELINE_SETTINGS.timezone,
        BASELINE_SETTINGS.originAddress,
        BASELINE_SETTINGS.originLatitude,
        BASELINE_SETTINGS.originLongitude,
      ],
    );
    expect(inserted[0]?.brand_name).toBe(BASELINE_SETTINGS.brandName);
  });

  it('staf non-aktif ditolak membaca dan menulis pengaturan Brand', async () => {
    const rows = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `select * from public.brand_settings`,
    );
    expect(rows).toHaveLength(0);

    const updated = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `update public.brand_settings set brand_name = 'Diubah Nonaktif' where id = 1 returning id`,
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'authenticated',
      INACTIVE_USER_ID,
      `delete from public.brand_settings where id = 1 returning id`,
    );
    expect(deleted).toHaveLength(0);

    await expectRlsRejection(
      'authenticated',
      INACTIVE_USER_ID,
      `insert into public.brand_settings (brand_name, order_prefix, origin_address, origin_latitude, origin_longitude) values ('Nonaktif', 'NON', 'Alamat', 0, 0)`,
    );

    const check = await db.query<{ brand_name: string }>(
      `select brand_name from public.brand_settings where id = 1`,
    );
    expect(check.rows[0]?.brand_name).toBe(BASELINE_SETTINGS.brandName);
  });
});
