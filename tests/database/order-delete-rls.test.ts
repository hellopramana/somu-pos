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
const ORDER_STATUSES = [
  'Baru',
  'Diproses',
  'Siap Diambil / Diantar',
  'Selesai',
  'Dibatalkan',
] as const;

let db: PGlite;
let customerId = '';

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

async function seedCustomer() {
  const customers = await db.query<{ id: string }>(
    `insert into public.customers (name, wa_number, default_address)
     values ('Budi Santoso', '081234567890', 'Jalan Contoh No. 1')
     returning id`,
  );
  customerId = customers.rows[0]?.id ?? '';
}

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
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

async function createGroup(label: string): Promise<string> {
  const before = await db.query<{ id: string }>(
    `insert into public.pickup_groups (
      customer_id, address, latitude, longitude, distance_km, ongkir, normal_ongkir,
      pickup_date, pickup_time, radius_override, override_note
    ) values ($1, $2, -8.7205, 115.1755, 4, 15000, 15000, '2026-12-25', '09:30', false, '')
    returning id`,
    [customerId, label],
  );

  return before.rows[0]?.id ?? '';
}

async function createOrder(
  id: string,
  pickupGroupId: string,
  status = 'Baru',
): Promise<void> {
  await db.query(
    `insert into public.orders (
      id, pickup_group_id, service_name, service_price, material, brand_model,
      loose_sole, initial_condition, shoe_value, risk_approved, notes,
      estimated_completion_date, status
    ) values (
      $1, $2, 'Standard Clean', 50000, 'kanvas', '', false,
      'Noda ringan di upper', 300000, true, '',
      '2026-12-27', $3
    )`,
    [id, pickupGroupId, status],
  );
}

async function insertPayment(pickupGroupId: string, amount: number) {
  await db.query(
    `insert into public.payments (
      pickup_group_id, amount, payment_date, method, note
    ) values ($1, $2, '2026-12-25', 'Tunai', 'Uji')`,
    [pickupGroupId, amount],
  );
}

async function groupExists(groupId: string): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    `select id from public.pickup_groups where id = $1`,
    [groupId],
  );
  return result.rows.length > 0;
}

async function orderExists(orderId: string): Promise<boolean> {
  const result = await db.query<{ id: string }>(
    `select id from public.orders where id = $1`,
    [orderId],
  );
  return result.rows.length > 0;
}

async function countRows(
  table: 'orders' | 'order_history' | 'order_photos' | 'payments',
  where: string,
  params: unknown[],
): Promise<number> {
  const result = await db.query<{ count: string }>(
    `select count(*)::text as count from public.${table} where ${where}`,
    params,
  );

  return Number(result.rows[0]?.count ?? 0);
}

beforeAll(async () => {
  db = new PGlite();
  await setupSupabaseShim();
  for (const sql of migrationSqls) {
    await db.exec(sql);
  }
  await seedUsersAndStaff();
  await seedCustomer();
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration hapus Order + aturan hapus Grup pickup', () => {
  it('menjalankan semua migration asli dan hanya mengizinkan staf aktif menghapus', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining(['0012_delete_order.sql']),
    );

    const orderPolicies = await db.query<{
      policyname: string;
      cmd: string;
      roles: string[];
    }>(
      `select policyname, cmd, roles::text[] as roles
       from pg_policies
       where schemaname = 'public' and tablename = 'orders' and cmd = 'DELETE'`,
    );

    expect(orderPolicies.rows).toEqual([
      {
        policyname: 'Staf aktif boleh menghapus Order',
        cmd: 'DELETE',
        roles: ['authenticated'],
      },
    ]);

    const groupPolicies = await db.query<{
      policyname: string;
      cmd: string;
      roles: string[];
      qual: string | null;
    }>(
      `select policyname, cmd, roles::text[] as roles, qual
       from pg_policies
       where schemaname = 'public' and tablename = 'pickup_groups' and cmd = 'DELETE'`,
    );

    expect(groupPolicies.rows).toHaveLength(1);
    expect(groupPolicies.rows[0]).toMatchObject({
      cmd: 'DELETE',
      roles: ['authenticated'],
    });
    expect(groupPolicies.rows[0]?.qual).toContain('is_active_staff');
    expect(groupPolicies.rows[0]?.qual).toContain('orders');
    expect(groupPolicies.rows[0]?.qual).toContain('payments');
  });

  it('anon ditolak menghapus Order dan Grup pickup', async () => {
    const groupId = await createGroup('Anon');
    const orderId = 'DEL-ANON-1';
    await createOrder(orderId, groupId);

    await expect(
      asRole(
        'anon',
        null,
        `delete from public.orders where id = $1 returning id`,
        [orderId],
      ),
    ).rejects.toThrow(/permission denied|row-level security/i);

    await expect(
      asRole(
        'anon',
        null,
        `delete from public.pickup_groups where id = $1 returning id`,
        [groupId],
      ),
    ).rejects.toThrow(/permission denied|row-level security/i);

    expect(await orderExists(orderId)).toBe(true);
    expect(await groupExists(groupId)).toBe(true);
  });

  it('staf aktif boleh menghapus Order dengan Status order apa pun beserta riwayat dan metadata foto', async () => {
    for (const [index, status] of ORDER_STATUSES.entries()) {
      const groupId = await createGroup(`Status ${status}`);
      const orderId = `DEL-STATUS-${index}`;
      await createOrder(orderId, groupId, status);

      await db.query(
        `insert into public.order_history (
          order_id, change_type, from_status, to_status, note, actor_id, actor_name
        ) values ($1, 'status', 'Baru', $2, 'Riwayat uji', $3, 'Pemilik Aktif')`,
        [orderId, status, ACTIVE_USER_ID],
      );

      await db.query(
        `insert into public.order_photos (
          order_id, stage, label, storage_path, file_name, mime_type, size_bytes
        ) values (
          $1, 'before', 'depan', $2, 'depan.jpg', 'image/jpeg', 1024
        )`,
        [orderId, `${orderId}/before/depan-1.jpg`],
      );

      const deleted = await asRole<{ id: string }>(
        'authenticated',
        ACTIVE_USER_ID,
        `delete from public.orders where id = $1 returning id`,
        [orderId],
      );

      expect(deleted[0]?.id).toBe(orderId);
      expect(await orderExists(orderId)).toBe(false);
      expect(
        await countRows('order_history', 'order_id = $1', [orderId]),
      ).toBe(0);
      expect(
        await countRows('order_photos', 'order_id = $1', [orderId]),
      ).toBe(0);

      await db.query(`delete from public.pickup_groups where id = $1`, [
        groupId,
      ]);
    }
  });

  it('staf non-aktif dan akun tanpa baris staf ditolak menghapus Order dan Grup pickup', async () => {
    const groupId = await createGroup('Nonaktif');
    const orderId = 'DEL-NONAKTIF-1';
    const emptyGroupId = await createGroup('Nonaktif kosong');
    await createOrder(orderId, groupId);

    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const deletedOrders = await asRole<{ id: string }>(
        'authenticated',
        userId,
        `delete from public.orders where id = $1 returning id`,
        [orderId],
      );
      expect(deletedOrders).toHaveLength(0);

      const deletedGroups = await asRole<{ id: string }>(
        'authenticated',
        userId,
        `delete from public.pickup_groups where id = $1 returning id`,
        [emptyGroupId],
      );
      expect(deletedGroups).toHaveLength(0);
    }

    expect(await orderExists(orderId)).toBe(true);
    expect(await groupExists(groupId)).toBe(true);
    expect(await groupExists(emptyGroupId)).toBe(true);
  });

  it('Grup pickup dipertahankan selama masih punya Order, lalu terhapus saat Order terakhir dihapus', async () => {
    const groupId = await createGroup('Dua Order');
    const otherOrderId = 'DEL-GROUP-LAIN';
    const otherGroupId = await createGroup('Grup lain');
    await createOrder('DEL-GROUP-1', groupId);
    await createOrder('DEL-GROUP-2', groupId);
    await createOrder(otherOrderId, otherGroupId);

    const deletedFirst = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.orders where id = $1 returning id`,
      ['DEL-GROUP-1'],
    );
    expect(deletedFirst[0]?.id).toBe('DEL-GROUP-1');
    expect(await orderExists('DEL-GROUP-2')).toBe(true);

    const attemptGroupWithOrder = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.pickup_groups where id = $1 returning id`,
      [groupId],
    );
    expect(attemptGroupWithOrder).toHaveLength(0);
    expect(await groupExists(groupId)).toBe(true);

    const deletedSecond = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.orders where id = $1 returning id`,
      ['DEL-GROUP-2'],
    );
    expect(deletedSecond[0]?.id).toBe('DEL-GROUP-2');

    const deletedEmptyGroup = await asRole<{ id: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.pickup_groups where id = $1 returning id`,
      [groupId],
    );
    expect(deletedEmptyGroup[0]?.id).toBe(groupId);
    expect(await groupExists(groupId)).toBe(false);
    expect(await orderExists(otherOrderId)).toBe(true);
    expect(await groupExists(otherGroupId)).toBe(true);
  });

  it('Grup pickup kosong dengan Pembayaran atau Refund dipertahankan', async () => {
    for (const [index, amount] of [50000, -25000].entries()) {
      const groupId = await createGroup(`Dengan pembayaran ${index}`);
      const orderId = `DEL-PAY-${index}`;
      await createOrder(orderId, groupId);
      await insertPayment(groupId, amount);

      const deletedOrder = await asRole<{ id: string }>(
        'authenticated',
        ACTIVE_USER_ID,
        `delete from public.orders where id = $1 returning id`,
        [orderId],
      );
      expect(deletedOrder[0]?.id).toBe(orderId);

      const deletedGroup = await asRole<{ id: string }>(
        'authenticated',
        ACTIVE_USER_ID,
        `delete from public.pickup_groups where id = $1 returning id`,
        [groupId],
      );
      expect(deletedGroup).toHaveLength(0);
      expect(await groupExists(groupId)).toBe(true);
      expect(
        await countRows('payments', 'pickup_group_id = $1', [groupId]),
      ).toBe(1);
    }
  });
});
