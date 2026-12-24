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
const BASELINE_ORDER_ID = 'FOTO-ORDER-1';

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

    create schema storage;

    create table storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );

    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text not null references storage.buckets (id),
      name text not null,
      owner uuid,
      created_at timestamptz not null default now(),
      unique (bucket_id, name)
    );

    alter table storage.objects enable row level security;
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

async function seedBrandSettings() {
  await db.query(
    `insert into public.brand_settings (
      id, brand_name, accent_color, order_prefix, timezone,
      courier_radius_km, courier_base_km, courier_base_fee, courier_per_km_fee,
      free_shipping_min, origin_address, origin_latitude, origin_longitude
    ) values (
      1, 'Brand Uji', '#1f4fd8', 'UJI1', 'Asia/Makassar',
      5, 3, 10000, 5000, 100000, 'Jalan Uji No. 1', -8.7205, 115.1755
    )`,
  );
}

async function seedCustomerGroupAndOrder() {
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
  const groupId = groups.rows[0]?.id ?? '';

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
    [BASELINE_ORDER_ID, groupId],
  );
}

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant usage on schema storage to anon, authenticated;
    grant select, insert, update, delete on public.orders to anon, authenticated;
    grant select, insert, update, delete on public.order_photos to anon, authenticated;
    grant select on storage.buckets to anon, authenticated;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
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

async function expectRejection(
  role: 'anon' | 'authenticated',
  userId: string | null,
  sql: string,
  params: unknown[] = [],
) {
  await expect(asRole(role, userId, sql, params)).rejects.toThrow(
    /row-level security|permission denied|foreign key|check constraint|unique|violates/i,
  );
}

async function resetOrderPhotos() {
  await db.query(`delete from storage.objects where bucket_id = 'order-photos'`);
  await db.query(`delete from public.order_photos`);
}

beforeAll(async () => {
  db = new PGlite();
  await setupSupabaseShim();
  for (const sql of migrationSqls) {
    await db.exec(sql);
  }
  await seedUsersAndStaff();
  await seedBrandSettings();
  await seedCustomerGroupAndOrder();
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration foto Order before/after, RLS, dan Storage', () => {
  it('menjalankan semua migration asli dan menyiapkan tabel metadata serta bucket privat', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([
        '0001_staff.sql',
        '0002_brand_settings.sql',
        '0003_services_wa_templates.sql',
        '0004_customers.sql',
        '0005_pickup_groups.sql',
        '0006_orders.sql',
        '0007_order_history_rewash.sql',
        '0008_order_photos.sql',
      ]),
    );

    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'order_photos'`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'id',
        'order_id',
        'stage',
        'label',
        'storage_path',
        'file_name',
        'mime_type',
        'size_bytes',
        'created_at',
        'updated_at',
      ]),
    );

    const buckets = await db.query<{
      id: string;
      public: boolean;
      file_size_limit: number;
      allowed_mime_types: string[];
    }>(
      `select id, public, file_size_limit, allowed_mime_types
       from storage.buckets where id = 'order-photos'`,
    );

    expect(buckets.rows).toEqual([
      {
        id: 'order-photos',
        public: false,
        file_size_limit: 10485760,
        allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'],
      },
    ]);
  });

  it('menegakkan constraint slot, tahap, label, MIME, ukuran, dan FK Order', async () => {
    const base = {
      orderId: BASELINE_ORDER_ID,
      stage: 'before',
      label: 'depan',
      storagePath: 'FOTO-ORDER-1/before/depan-1.jpg',
      fileName: 'depan.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 1024,
    };

    const insertSql = `insert into public.order_photos (
      order_id, stage, label, storage_path, file_name, mime_type, size_bytes
    ) values ($1, $2, $3, $4, $5, $6, $7) returning id`;

    await db.query(`delete from public.order_photos`);

    const valid = await db.query<{ id: string }>(insertSql, [
      base.orderId,
      base.stage,
      base.label,
      base.storagePath,
      base.fileName,
      base.mimeType,
      base.sizeBytes,
    ]);
    expect(valid.rows[0]?.id).toBeTruthy();

    await expect(
      db.query(insertSql, [
        base.orderId,
        base.stage,
        base.label,
        'FOTO-ORDER-1/before/depan-2.jpg',
        'depan.jpg',
        base.mimeType,
        base.sizeBytes,
      ]),
    ).rejects.toThrow(/unique|duplicate key|violates/i);

    await expect(
      db.query(insertSql, [
        base.orderId,
        'during',
        base.label,
        'FOTO-ORDER-1/during/depan.jpg',
        base.fileName,
        base.mimeType,
        base.sizeBytes,
      ]),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(insertSql, [
        base.orderId,
        base.stage,
        'samping',
        'FOTO-ORDER-1/before/samping.jpg',
        base.fileName,
        base.mimeType,
        base.sizeBytes,
      ]),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(insertSql, [
        base.orderId,
        'after',
        'depan',
        'FOTO-ORDER-1/after/depan.gif',
        'depan.gif',
        'image/gif',
        base.sizeBytes,
      ]),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(insertSql, [
        base.orderId,
        'after',
        'depan',
        'FOTO-ORDER-1/after/depan.jpg',
        base.fileName,
        base.mimeType,
        0,
      ]),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(insertSql, [
        base.orderId,
        'after',
        'depan',
        'FOTO-ORDER-1/after/depan.jpg',
        base.fileName,
        base.mimeType,
        10485761,
      ]),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(insertSql, [
        'ORDER-TIDAK-ADA',
        'after',
        'depan',
        'ORDER-TIDAK-ADA/after/depan.jpg',
        base.fileName,
        base.mimeType,
        base.sizeBytes,
      ]),
    ).rejects.toThrow(/foreign key|violates/i);

    await db.query(`delete from public.order_photos`);
  });

  it('anon ditolak membaca dan menulis metadata foto maupun objek Storage', async () => {
    await resetOrderPhotos();

    const seeded = await db.query<{ id: string }>(
      `insert into public.order_photos (
        order_id, stage, label, storage_path, file_name, mime_type, size_bytes
      ) values (
        $1, 'before', 'depan', 'FOTO-ORDER-1/before/depan.jpg',
        'depan.jpg', 'image/jpeg', 1024
      ) returning id`,
      [BASELINE_ORDER_ID],
    );
    const photoId = seeded.rows[0]?.id ?? '';

    await db.query(
      `insert into storage.objects (bucket_id, name)
       values ('order-photos', 'FOTO-ORDER-1/before/depan.jpg')`,
    );

    const rows = await asRole(
      'anon',
      null,
      `select * from public.order_photos`,
    );
    expect(rows).toHaveLength(0);

    await expectRejection(
      'anon',
      null,
      `insert into public.order_photos (
        order_id, stage, label, storage_path, file_name, mime_type, size_bytes
      ) values ($1, 'before', 'belakang', 'FOTO-ORDER-1/before/belakang.jpg', 'belakang.jpg', 'image/jpeg', 1024)`,
      [BASELINE_ORDER_ID],
    );

    const updated = await asRole(
      'anon',
      null,
      `update public.order_photos set file_name = 'diubah.jpg' where id = $1 returning id`,
      [photoId],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'anon',
      null,
      `delete from public.order_photos where id = $1 returning id`,
      [photoId],
    );
    expect(deleted).toHaveLength(0);

    const storageRows = await asRole(
      'anon',
      null,
      `select * from storage.objects where bucket_id = 'order-photos'`,
    );
    expect(storageRows).toHaveLength(0);

    await expectRejection(
      'anon',
      null,
      `insert into storage.objects (bucket_id, name)
       values ('order-photos', 'FOTO-ORDER-1/after/depan.jpg')`,
    );

    const storageUpdated = await asRole(
      'anon',
      null,
      `update storage.objects set name = 'anon.jpg' where bucket_id = 'order-photos' returning id`,
    );
    expect(storageUpdated).toHaveLength(0);

    const storageDeleted = await asRole(
      'anon',
      null,
      `delete from storage.objects where bucket_id = 'order-photos' returning id`,
    );
    expect(storageDeleted).toHaveLength(0);

    const check = await db.query<{ file_name: string }>(
      `select file_name from public.order_photos where id = $1`,
      [photoId],
    );
    expect(check.rows[0]?.file_name).toBe('depan.jpg');
  });

  it('staf aktif boleh membaca, menambah, mengubah, dan menghapus metadata serta objek foto', async () => {
    await resetOrderPhotos();

    const inserted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.order_photos (
        order_id, stage, label, storage_path, file_name, mime_type, size_bytes
      ) values (
        $1, 'before', 'depan', 'FOTO-ORDER-1/before/depan.jpg',
        'depan.jpg', 'image/jpeg', 1024
      ) returning id`,
      [BASELINE_ORDER_ID],
    );
    const photoId = inserted[0]?.id ?? '';
    expect(photoId).toBeTruthy();

    const readBack = await asRole<{ file_name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select file_name from public.order_photos where id = $1`,
      [photoId],
    );
    expect(readBack[0]?.file_name).toBe('depan.jpg');

    const updated = await asRole<{ label: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.order_photos set label = 'belakang', storage_path = 'FOTO-ORDER-1/before/belakang.jpg', file_name = 'belakang.jpg' where id = $1 returning label`,
      [photoId],
    );
    expect(updated[0]?.label).toBe('belakang');

    const storageInserted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into storage.objects (bucket_id, name)
       values ('order-photos', 'FOTO-ORDER-1/before/belakang.jpg') returning id`,
    );
    const objectId = storageInserted[0]?.id ?? '';
    expect(objectId).toBeTruthy();

    const storageRead = await asRole<{ name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select name from storage.objects where id = $1`,
      [objectId],
    );
    expect(storageRead[0]?.name).toBe('FOTO-ORDER-1/before/belakang.jpg');

    const storageUpdated = await asRole<{ name: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update storage.objects set name = 'FOTO-ORDER-1/before/belakang-baru.jpg' where id = $1 returning name`,
      [objectId],
    );
    expect(storageUpdated[0]?.name).toBe('FOTO-ORDER-1/before/belakang-baru.jpg');

    const statusBefore = await db.query<{ status: string }>(
      `select status from public.orders where id = $1`,
      [BASELINE_ORDER_ID],
    );
    expect(statusBefore.rows[0]?.status).toBe('Baru');

    const storageDeleted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from storage.objects where id = $1 returning id`,
      [objectId],
    );
    expect(storageDeleted[0]?.id).toBe(objectId);

    const deleted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.order_photos where id = $1 returning id`,
      [photoId],
    );
    expect(deleted[0]?.id).toBe(photoId);

    const statusAfter = await db.query<{ status: string }>(
      `select status from public.orders where id = $1`,
      [BASELINE_ORDER_ID],
    );
    expect(statusAfter.rows[0]?.status).toBe('Baru');
  });

  it('staf non-aktif dan pengguna tanpa baris staf ditolak membaca serta menulis metadata dan Storage', async () => {
    await resetOrderPhotos();

    const seeded = await db.query<{ id: string }>(
      `insert into public.order_photos (
        order_id, stage, label, storage_path, file_name, mime_type, size_bytes
      ) values (
        $1, 'after', 'bawah', 'FOTO-ORDER-1/after/bawah.jpg',
        'bawah.jpg', 'image/jpeg', 1024
      ) returning id`,
      [BASELINE_ORDER_ID],
    );
    const photoId = seeded.rows[0]?.id ?? '';

    await db.query(
      `insert into storage.objects (bucket_id, name)
       values ('order-photos', 'FOTO-ORDER-1/after/bawah.jpg')`,
    );

    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const rows = await asRole(
        'authenticated',
        userId,
        `select * from public.order_photos`,
      );
      expect(rows).toHaveLength(0);

      await expectRejection(
        'authenticated',
        userId,
        `insert into public.order_photos (
          order_id, stage, label, storage_path, file_name, mime_type, size_bytes
        ) values ($1, 'after', 'atas', 'FOTO-ORDER-1/after/atas.jpg', 'atas.jpg', 'image/png', 2048)`,
        [BASELINE_ORDER_ID],
      );

      const updated = await asRole(
        'authenticated',
        userId,
        `update public.order_photos set file_name = 'diubah.jpg' where id = $1 returning id`,
        [photoId],
      );
      expect(updated).toHaveLength(0);

      const deleted = await asRole(
        'authenticated',
        userId,
        `delete from public.order_photos where id = $1 returning id`,
        [photoId],
      );
      expect(deleted).toHaveLength(0);

      const storageRows = await asRole(
        'authenticated',
        userId,
        `select * from storage.objects where bucket_id = 'order-photos'`,
      );
      expect(storageRows).toHaveLength(0);

      await expectRejection(
        'authenticated',
        userId,
        `insert into storage.objects (bucket_id, name)
         values ('order-photos', 'FOTO-ORDER-1/after/atas.jpg')`,
      );

      const storageUpdated = await asRole(
        'authenticated',
        userId,
        `update storage.objects set name = 'nonaktif.jpg' where bucket_id = 'order-photos' returning id`,
      );
      expect(storageUpdated).toHaveLength(0);

      const storageDeleted = await asRole(
        'authenticated',
        userId,
        `delete from storage.objects where bucket_id = 'order-photos' returning id`,
      );
      expect(storageDeleted).toHaveLength(0);
    }

    const check = await db.query<{ file_name: string }>(
      `select file_name from public.order_photos where id = $1`,
      [photoId],
    );
    expect(check.rows[0]?.file_name).toBe('bawah.jpg');
  });

  it('kebijakan Storage bucket order-photos hanya dibuat untuk staf aktif, bukan anon', async () => {
    const policies = await db.query<{
      cmd: string;
      roles: string[];
      qual: string | null;
      with_check: string | null;
    }>(
      `select cmd, roles::text[] as roles, qual, with_check
       from pg_policies
       where schemaname = 'storage'
         and tablename = 'objects'
         and policyname like '%foto Order%'`,
    );

    expect(policies.rows).toHaveLength(4);

    for (const policy of policies.rows) {
      expect(policy.roles).toEqual(['authenticated']);
      expect(policy.qual ?? policy.with_check).toContain('order-photos');
      expect(policy.qual ?? policy.with_check).toContain('is_active_staff');
    }

    expect(policies.rows.map((policy) => policy.cmd).sort()).toEqual([
      'DELETE',
      'INSERT',
      'SELECT',
      'UPDATE',
    ]);
  });
});
