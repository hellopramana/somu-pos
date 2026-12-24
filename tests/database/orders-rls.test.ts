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
const MISSING_GROUP_ID = '99999999-9999-9999-9999-999999999999';
const BASELINE_ORDER_ID = 'BASELINE-ORDER-1';

let db: PGlite;
let customerId = '';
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

async function seedCustomerAndGroup() {
  const customers = await db.query<{ id: string }>(
    `insert into public.customers (name, wa_number, default_address)
     values ('Budi Santoso', '081234567890', 'Jalan Contoh No. 1')
     returning id`,
  );
  customerId = customers.rows[0]?.id ?? '';

  const groups = await db.query<{ id: string }>(
    `insert into public.pickup_groups (
      customer_id, address, latitude, longitude, distance_km, ongkir, normal_ongkir,
      pickup_date, pickup_time, radius_override, override_note
    ) values ($1, 'Jalan Contoh No. 1', -8.7205, 115.1755, 4, 15000, 15000, '2026-12-25', '09:30', false, '')
    returning id`,
    [customerId],
  );
  groupId = groups.rows[0]?.id ?? '';
}

async function seedBaselineOrder() {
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

const VALID_ORDER_COLUMNS = `
  id, pickup_group_id, service_name, service_price, material, brand_model,
  loose_sole, initial_condition, shoe_value, risk_approved, notes,
  estimated_completion_date, status
`;

const VALID_ORDER_VALUES = `
  'uji-1', $1, 'Deep Clean', 70000, 'kanvas', 'Nike', false,
  'Tidak ada kerusakan', 500000, true, '', '2026-12-28', 'Baru'
`;

beforeAll(async () => {
  db = new PGlite();
  await setupSupabaseShim();
  for (const sql of migrationSqls) {
    await db.exec(sql);
  }
  await seedUsersAndStaff();
  await seedBrandSettings();
  await seedCustomerAndGroup();
  await seedBaselineOrder();
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration Order + RLS + pembuat ID Order', () => {
  it('menjalankan semua migration asli dan membuat kolom Order lengkap', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([
        '0001_staff.sql',
        '0002_brand_settings.sql',
        '0003_services_wa_templates.sql',
        '0004_customers.sql',
        '0005_pickup_groups.sql',
        '0006_orders.sql',
      ]),
    );

    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'orders'`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'id',
        'pickup_group_id',
        'service_name',
        'service_price',
        'material',
        'brand_model',
        'loose_sole',
        'initial_condition',
        'shoe_value',
        'risk_approved',
        'notes',
        'estimated_completion_date',
        'status',
        'created_at',
        'updated_at',
      ]),
    );

    const groupColumns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'pickup_groups'`,
    );
    expect(groupColumns.rows.map((row) => row.column_name)).toContain(
      'normal_ongkir',
    );
  });

  it('mewajibkan pickup_group_id dan menunjuk Grup pickup yang ada', async () => {
    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('tanpa-grup', null, 'Deep Clean', 70000, 'kanvas', '', false,
           'Kondisi', 500000, true, '', '2026-12-28', 'Baru')`,
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('grup-hilang', $1, 'Deep Clean', 70000, 'kanvas', '', false,
           'Kondisi', 500000, true, '', '2026-12-28', 'Baru')`,
        [MISSING_GROUP_ID],
      ),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  it('menegakkan constraint intake, snapshot Layanan, status, dan persetujuan risiko', async () => {
    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('   ', $1, 'Deep Clean', 70000, 'kanvas', '', false,
           'Kondisi', 500000, true, '', '2026-12-28', 'Baru')`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('harga-negatif', $1, 'Deep Clean', -1, 'kanvas', '', false,
           'Kondisi', 500000, true, '', '2026-12-28', 'Baru')`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('nama-layanan-kosong', $1, '   ', 70000, 'kanvas', '', false,
           'Kondisi', 500000, true, '', '2026-12-28', 'Baru')`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('bahan-kosong', $1, 'Deep Clean', 70000, '   ', '', false,
           'Kondisi', 500000, true, '', '2026-12-28', 'Baru')`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('kondisi-kosong', $1, 'Deep Clean', 70000, 'kanvas', '', false,
           '   ', 500000, true, '', '2026-12-28', 'Baru')`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('nilai-negatif', $1, 'Deep Clean', 70000, 'kanvas', '', false,
           'Kondisi', -1, true, '', '2026-12-28', 'Baru')`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('risiko-ditolak', $1, 'Deep Clean', 70000, 'kanvas', '', false,
           'Kondisi', 500000, false, '', '2026-12-28', 'Baru')`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('risiko-tanpa-nilai', $1, 'Deep Clean', 70000, 'kanvas', '', false,
           'Kondisi', 500000, null, '', '2026-12-28', 'Baru')`,
        [groupId],
      ),
    ).rejects.toThrow(/not-null|null value|check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('status-salah', $1, 'Deep Clean', 70000, 'kanvas', '', false,
           'Kondisi', 500000, true, '', '2026-12-28', 'Dikerjakan')`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('tanpa-tanggal', $1, 'Deep Clean', 70000, 'kanvas', '', false,
           'Kondisi', 500000, true, '', null, 'Baru')`,
        [groupId],
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    await expect(
      db.query(
        `insert into public.orders (${VALID_ORDER_COLUMNS})
         values ('catatan-panjang', $1, 'Deep Clean', 70000, 'kanvas', '', false,
           'Kondisi', 500000, true, $2, '2026-12-28', 'Baru')`,
        [groupId, 'a'.repeat(501)],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    const inserted = await db.query<{ id: string; status: string }>(
      `insert into public.orders (
        id, pickup_group_id, service_name, service_price, material,
        initial_condition, shoe_value, risk_approved, estimated_completion_date
      ) values ('default-status', $1, 'Standard Clean', 50000, 'kanvas',
        'Kondisi', 300000, true, '2026-12-27')
      returning id, status`,
      [groupId],
    );
    expect(inserted.rows[0]).toEqual({
      id: 'default-status',
      status: 'Baru',
    });
    await db.query(`delete from public.orders where id = 'default-status'`);

    const allStatuses = await db.query<{ id: string; status: string }>(
      `insert into public.orders (
        id, pickup_group_id, service_name, service_price, material,
        initial_condition, shoe_value, risk_approved, estimated_completion_date, status
      ) values
        ('status-1', $1, 'Standard Clean', 50000, 'kanvas', 'Kondisi', 300000, true, '2026-12-27', 'Baru'),
        ('status-2', $1, 'Standard Clean', 50000, 'kanvas', 'Kondisi', 300000, true, '2026-12-27', 'Diproses'),
        ('status-3', $1, 'Standard Clean', 50000, 'kanvas', 'Kondisi', 300000, true, '2026-12-27', 'Siap Diambil / Diantar'),
        ('status-4', $1, 'Standard Clean', 50000, 'kanvas', 'Kondisi', 300000, true, '2026-12-27', 'Selesai'),
        ('status-5', $1, 'Standard Clean', 50000, 'kanvas', 'Kondisi', 300000, true, '2026-12-27', 'Dibatalkan')
      returning id, status`,
      [groupId],
    );
    expect(allStatuses.rows.map((row) => row.status)).toEqual([
      'Baru',
      'Diproses',
      'Siap Diambil / Diantar',
      'Selesai',
      'Dibatalkan',
    ]);
    await db.query(
      `delete from public.orders where id like 'status-%'`,
    );
  });

  it('anon ditolak membaca, menambah, mengubah, dan menghapus Order', async () => {
    const rows = await asRole('anon', null, `select * from public.orders`);
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'anon',
      null,
      `insert into public.orders (${VALID_ORDER_COLUMNS}) values (${VALID_ORDER_VALUES})`,
      [groupId],
    );

    const updated = await asRole(
      'anon',
      null,
      `update public.orders set notes = 'Diubah anon' where id = $1 returning id`,
      [BASELINE_ORDER_ID],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'anon',
      null,
      `delete from public.orders where id = $1 returning id`,
      [BASELINE_ORDER_ID],
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ notes: string }>(
      `select notes from public.orders where id = $1`,
      [BASELINE_ORDER_ID],
    );
    expect(check.rows[0]?.notes).toBe('');
  });

  it('staf aktif boleh membaca, menambah, dan mengubah Order, tetapi tidak bisa menghapus', async () => {
    const rows = await asRole<{ id: string; pickup_group_id: string; status: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select id, pickup_group_id, status from public.orders order by id`,
    );
    expect(rows).toEqual([
      {
        id: BASELINE_ORDER_ID,
        pickup_group_id: groupId,
        status: 'Baru',
      },
    ]);

    const inserted = await asRole<{
      id: string;
      status: string;
      pickup_group_id: string;
      service_name: string;
      service_price: number;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.orders (
        id, pickup_group_id, service_name, service_price, material, brand_model,
        loose_sole, initial_condition, shoe_value, risk_approved, notes,
        estimated_completion_date
      ) values ('ACTIVE-ORDER-2', $1, 'Deep Clean', 70000, 'mesh', 'Adidas',
        false, 'Noda berat', 500000, true, 'Catatan awal', '2026-12-29')
      returning id, status, pickup_group_id, service_name, service_price`,
      [groupId],
    );
    expect(inserted[0]).toEqual({
      id: 'ACTIVE-ORDER-2',
      status: 'Baru',
      pickup_group_id: groupId,
      service_name: 'Deep Clean',
      service_price: 70000,
    });

    const updated = await asRole<{
      notes: string;
      status: string;
      estimated_completion_date: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.orders
       set notes = 'Catatan diperbarui',
           estimated_completion_date = '2027-01-02'
       where id = 'ACTIVE-ORDER-2'
       returning notes, status, estimated_completion_date::text as estimated_completion_date`,
      [],
    );
    expect(updated[0]).toEqual({
      notes: 'Catatan diperbarui',
      status: 'Baru',
      estimated_completion_date: '2027-01-02',
    });

    const statusChanged = await asRole<{ status: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select status from public.change_order_status('ACTIVE-ORDER-2', 'Diproses', '')`,
    );
    expect(statusChanged[0]?.status).toBe('Diproses');

    const deleted = await asRole(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.orders where id = 'ACTIVE-ORDER-2' returning id`,
    );
    expect(deleted).toHaveLength(0);

    await db.query(`delete from public.orders where id = 'ACTIVE-ORDER-2'`);
  });

  it('staf non-aktif dan akun tanpa staf ditolak membaca dan menulis Order', async () => {
    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const rows = await asRole(
        'authenticated',
        userId,
        `select * from public.orders`,
      );
      expect(rows).toHaveLength(0);

      await expectRlsRejection(
        'authenticated',
        userId,
        `insert into public.orders (${VALID_ORDER_COLUMNS}) values (${VALID_ORDER_VALUES})`,
        [groupId],
      );

      const updated = await asRole(
        'authenticated',
        userId,
        `update public.orders set notes = 'Diubah nonaktif' where id = $1 returning id`,
        [BASELINE_ORDER_ID],
      );
      expect(updated).toHaveLength(0);
    }

    const check = await db.query<{ notes: string }>(
      `select notes from public.orders where id = $1`,
      [BASELINE_ORDER_ID],
    );
    expect(check.rows[0]?.notes).toBe('');
  });

  it('fungsi ID Order membuat urutan harian dari tanggal lokal Brand dan reset hari berikutnya', async () => {
    const sameDayMorning = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select public.next_order_id('2026-12-24T01:00:00Z'::timestamptz) as id`,
    );
    expect(sameDayMorning[0]?.id).toBe('UJI1-261224-001');

    const sameDayLater = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select public.next_order_id('2026-12-24T10:30:00Z'::timestamptz) as id`,
    );
    expect(sameDayLater[0]?.id).toBe('UJI1-261224-002');

    const nextDay = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select public.next_order_id('2026-12-24T17:00:00Z'::timestamptz) as id`,
    );
    expect(nextDay[0]?.id).toBe('UJI1-261225-001');

    const nextDaySecond = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select public.next_order_id('2026-12-24T18:00:00Z'::timestamptz) as id`,
    );
    expect(nextDaySecond[0]?.id).toBe('UJI1-261225-002');
  });

  it('fungsi ID Order aman untuk pemanggilan berurutan dan hanya untuk staf aktif', async () => {
    const rows = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select public.next_order_id('2026-12-25T01:00:00Z'::timestamptz) as id
       from generate_series(1, 5)`,
    );
    const ids = rows.map((row) => row.id);
    expect(new Set(ids).size).toBe(5);
    expect(ids).toEqual([
      'UJI1-261225-003',
      'UJI1-261225-004',
      'UJI1-261225-005',
      'UJI1-261225-006',
      'UJI1-261225-007',
    ]);

    for (const [role, userId] of [
      ['anon', null],
      ['authenticated', INACTIVE_USER_ID],
      ['authenticated', NO_STAFF_USER_ID],
    ] as const) {
      await expect(
        asRole(
          role,
          userId,
          `select public.next_order_id('2026-12-25T02:00:00Z'::timestamptz) as id`,
        ),
      ).rejects.toThrow(/staf aktif|permission denied/i);
    }

    const inserted = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.orders (
        id, pickup_group_id, service_name, service_price, material,
        initial_condition, shoe_value, risk_approved, estimated_completion_date
      )
      select public.next_order_id('2026-12-26T01:00:00Z'::timestamptz), $1,
        'Standard Clean', 50000, 'kanvas', 'Kondisi', 300000, true, '2026-12-29'
      returning id`,
      [groupId],
    );
    expect(inserted[0]?.id).toBe('UJI1-261226-001');
    await db.query(`delete from public.orders where id = 'UJI1-261226-001'`);

    const withoutArgument = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select public.next_order_id() as id`,
    );
    expect(withoutArgument[0]?.id).toMatch(/^UJI1-\d{6}-\d{3,}$/);
  });
});
