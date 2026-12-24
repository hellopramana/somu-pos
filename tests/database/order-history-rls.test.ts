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
const BASELINE_ORDER_ID = 'HISTORY-ORDER-1';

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
    [BASELINE_ORDER_ID, groupId],
  );
}

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on public.orders to anon, authenticated;
    grant select, insert, update, delete on public.order_history to anon, authenticated;
    grant execute on function public.is_active_staff() to anon, authenticated;
    grant execute on function public.next_order_id(timestamptz) to anon, authenticated;
    grant execute on function public.change_order_status(text, text, text) to anon, authenticated;
    grant execute on function public.set_order_rewash(text, boolean, text) to anon, authenticated;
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
    /row-level security|permission denied|harus melalui fungsi|staf aktif|catatan|tidak valid|tidak ditemukan/i,
  );
}

async function currentOrder() {
  const result = await db.query<{ status: string; rewash: boolean }>(
    `select status, rewash from public.orders where id = $1`,
    [BASELINE_ORDER_ID],
  );

  return result.rows[0];
}

async function historyRows() {
  const result = await db.query<{
    change_type: string;
    from_status: string | null;
    to_status: string | null;
    from_rewash: boolean | null;
    to_rewash: boolean | null;
    note: string;
    actor_id: string;
    actor_name: string;
    created_at: string;
  }>(
    `select change_type, from_status, to_status, from_rewash, to_rewash,
            note, actor_id, actor_name, created_at
     from public.order_history
     where order_id = $1
     order by created_at asc, id asc`,
    [BASELINE_ORDER_ID],
  );

  return result.rows;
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

describe('migration riwayat Order, Cuci ulang, dan Garansi', () => {
  it('menjalankan semua migration asli dan menambah kolom penanda serta riwayat', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([
        '0001_staff.sql',
        '0002_brand_settings.sql',
        '0003_services_wa_templates.sql',
        '0004_customers.sql',
        '0005_pickup_groups.sql',
        '0006_orders.sql',
        '0007_order_history_rewash.sql',
      ]),
    );

    const orderColumns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'orders'`,
    );
    expect(orderColumns.rows.map((row) => row.column_name)).toContain('rewash');

    const historyColumns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'order_history'`,
    );
    expect(historyColumns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'order_id',
        'change_type',
        'from_status',
        'to_status',
        'from_rewash',
        'to_rewash',
        'note',
        'actor_id',
        'actor_name',
        'created_at',
      ]),
    );
  });

  it('anon ditolak membaca dan menulis riwayat serta tidak bisa mengubah Order', async () => {
    const rows = await asRole('anon', null, `select * from public.order_history`);
    expect(rows).toHaveLength(0);

    await expectRejection(
      'anon',
      null,
      `insert into public.order_history (order_id, change_type, from_status, to_status, note)
       values ($1, 'status', 'Baru', 'Diproses', 'anon')`,
      [BASELINE_ORDER_ID],
    );

    await expectRejection(
      'anon',
      null,
      `select public.change_order_status($1, 'Diproses', '')`,
      [BASELINE_ORDER_ID],
    );

    await expectRejection(
      'anon',
      null,
      `select public.set_order_rewash($1, true, '')`,
      [BASELINE_ORDER_ID],
    );

    const directUpdate = await asRole(
      'anon',
      null,
      `update public.orders set status = 'Selesai' where id = $1 returning id`,
      [BASELINE_ORDER_ID],
    );
    expect(directUpdate).toHaveLength(0);

    expect(await currentOrder()).toEqual({ status: 'Baru', rewash: false });
  });

  it('riwayat hanya bisa dibaca staf aktif dan ditulis lewat fungsi perubahan; staf non-aktif ditolak', async () => {
    await expectRejection(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.order_history (order_id, change_type, from_status, to_status, note)
       values ($1, 'status', 'Baru', 'Diproses', 'Ditulis langsung')`,
      [BASELINE_ORDER_ID],
    );

    const seeded = await db.query<{ id: string }>(
      `insert into public.order_history (
        order_id, change_type, from_status, to_status, note, actor_id, actor_name
      ) values ($1, 'status', 'Baru', 'Diproses', 'Ditulis sistem', $2, 'Pemilik Aktif')
      returning id`,
      [BASELINE_ORDER_ID, ACTIVE_USER_ID],
    );
    const historyId = seeded.rows[0]?.id ?? '';

    const readBack = await asRole<{ note: string; actor_id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select note, actor_id from public.order_history where id = $1`,
      [historyId],
    );
    expect(readBack[0]?.note).toBe('Ditulis sistem');
    expect(readBack[0]?.actor_id).toBe(ACTIVE_USER_ID);

    const updated = await asRole(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.order_history set note = 'Diubah' where id = $1 returning id`,
      [historyId],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.order_history where id = $1 returning id`,
      [historyId],
    );
    expect(deleted).toHaveLength(0);

    const stillThere = await db.query<{ note: string }>(
      `select note from public.order_history where id = $1`,
      [historyId],
    );
    expect(stillThere.rows[0]?.note).toBe('Ditulis sistem');

    await db.query(`delete from public.order_history where id = $1`, [
      historyId,
    ]);

    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const rows = await asRole(
        'authenticated',
        userId,
        `select * from public.order_history`,
      );
      expect(rows).toHaveLength(0);

      await expectRejection(
        'authenticated',
        userId,
        `insert into public.order_history (order_id, change_type, from_status, to_status, note)
         values ($1, 'status', 'Baru', 'Diproses', 'nonaktif')`,
        [BASELINE_ORDER_ID],
      );

      await expectRejection(
        'authenticated',
        userId,
        `select public.change_order_status($1, 'Diproses', '')`,
        [BASELINE_ORDER_ID],
      );

      await expectRejection(
        'authenticated',
        userId,
        `select public.set_order_rewash($1, true, '')`,
        [BASELINE_ORDER_ID],
      );
    }
  });

  it('perubahan status bebas dicatat ke riwayat dengan aktor, waktu, dan catatan', async () => {
    const transitions: Array<[string, string]> = [
      ['Selesai', 'Langsung selesai'],
      ['Baru', ''],
      ['Siap Diambil / Diantar', 'Siap diambil'],
      ['Diproses', ''],
    ];

    for (const [status, note] of transitions) {
      const rows = await asRole<{ status: string }>(
        'authenticated',
        ACTIVE_USER_ID,
        `select status from public.change_order_status($1, $2, $3)`,
        [BASELINE_ORDER_ID, status, note],
      );
      expect(rows[0]?.status).toBe(status);
    }

    const rows = await historyRows();
    const statusRows = rows.filter((row) => row.change_type === 'status');

    expect(statusRows).toHaveLength(transitions.length);

    for (const row of statusRows) {
      expect(row.actor_id).toBe(ACTIVE_USER_ID);
      expect(row.actor_name).toBe('Pemilik Aktif');
      expect(row.created_at).toBeTruthy();
    }

    expect(
      statusRows.map((row) => [row.from_status, row.to_status, row.note]),
    ).toEqual([
      ['Baru', 'Selesai', 'Langsung selesai'],
      ['Selesai', 'Baru', ''],
      ['Baru', 'Siap Diambil / Diantar', 'Siap diambil'],
      ['Siap Diambil / Diantar', 'Diproses', ''],
    ]);

    expect(await currentOrder()).toEqual({ status: 'Diproses', rewash: false });
  });

  it('menolak Dibatalkan tanpa catatan di database dan status tidak berubah', async () => {
    await expectRejection(
      'authenticated',
      ACTIVE_USER_ID,
      `select public.change_order_status($1, 'Dibatalkan', '')`,
      [BASELINE_ORDER_ID],
    );

    await expectRejection(
      'authenticated',
      ACTIVE_USER_ID,
      `select public.change_order_status($1, 'Dibatalkan', '   ')`,
      [BASELINE_ORDER_ID],
    );

    expect((await currentOrder())?.status).toBe('Diproses');

    const rows = await asRole<{ status: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select status from public.change_order_status($1, 'Dibatalkan', 'Pelanggan batal ambil')`,
      [BASELINE_ORDER_ID],
    );
    expect(rows[0]?.status).toBe('Dibatalkan');

    const latest = await db.query<{ note: string; to_status: string }>(
      `select note, to_status from public.order_history
       where order_id = $1 order by created_at desc, id desc limit 1`,
      [BASELINE_ORDER_ID],
    );
    expect(latest.rows[0]).toEqual({
      note: 'Pelanggan batal ambil',
      to_status: 'Dibatalkan',
    });
  });

  it('toggle Cuci ulang tercatat di riwayat saat dicentang dan dilepas', async () => {
    const checked = await asRole<{ rewash: boolean }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select rewash from public.set_order_rewash($1, true, 'Cuci ulang gratis')`,
      [BASELINE_ORDER_ID],
    );
    expect(checked[0]?.rewash).toBe(true);

    const unchecked = await asRole<{ rewash: boolean }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select rewash from public.set_order_rewash($1, false, '')`,
      [BASELINE_ORDER_ID],
    );
    expect(unchecked[0]?.rewash).toBe(false);

    const rewashRows = await db.query<{
      from_rewash: boolean;
      to_rewash: boolean;
      note: string;
      actor_id: string;
      actor_name: string;
      from_status: string | null;
      to_status: string | null;
    }>(
      `select from_rewash, to_rewash, note, actor_id, actor_name, from_status, to_status
       from public.order_history
       where order_id = $1 and change_type = 'rewash'
       order by created_at asc, id asc`,
      [BASELINE_ORDER_ID],
    );

    expect(rewashRows.rows).toEqual([
      {
        from_rewash: false,
        to_rewash: true,
        note: 'Cuci ulang gratis',
        actor_id: ACTIVE_USER_ID,
        actor_name: 'Pemilik Aktif',
        from_status: null,
        to_status: null,
      },
      {
        from_rewash: true,
        to_rewash: false,
        note: '',
        actor_id: ACTIVE_USER_ID,
        actor_name: 'Pemilik Aktif',
        from_status: null,
        to_status: null,
      },
    ]);
  });

  it('update langsung yang melewati aturan RPC tidak bisa dilakukan', async () => {
    const before = await currentOrder();
    const historyCountBefore = (await historyRows()).length;

    await expectRejection(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.orders set status = 'Selesai' where id = $1 returning id`,
      [BASELINE_ORDER_ID],
    );

    await expectRejection(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.orders set rewash = true where id = $1 returning id`,
      [BASELINE_ORDER_ID],
    );

    await expectRejection(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.orders set status = 'Dibatalkan', rewash = true where id = $1 returning id`,
      [BASELINE_ORDER_ID],
    );

    expect(await currentOrder()).toEqual(before);
    expect((await historyRows()).length).toBe(historyCountBefore);

    await expectRejection(
      'authenticated',
      ACTIVE_USER_ID,
      `select public.change_order_status($1, 'Status Aneh', '')`,
      [BASELINE_ORDER_ID],
    );

    await expectRejection(
      'authenticated',
      ACTIVE_USER_ID,
      `select public.change_order_status('ORDER-TIDAK-ADA', 'Selesai', '')`,
    );
  });
});
