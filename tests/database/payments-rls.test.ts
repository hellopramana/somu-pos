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

let db: PGlite;
let customerId = '';
let groupId = '';
let baselinePaymentId = '';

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

async function seedBaselinePayment() {
  const inserted = await db.query<{ id: string }>(
    `insert into public.payments (
      pickup_group_id, amount, payment_date, method, note
    ) values ($1, 50000, '2026-12-25', 'Tunai', 'DP awal')
    returning id`,
    [groupId],
  );
  baselinePaymentId = inserted.rows[0]?.id ?? '';
}

async function grantAsSupabaseDefaults() {
  await db.exec(`
    grant usage on schema public to anon, authenticated;
    grant select, insert, update, delete on public.payments to anon, authenticated;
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

const VALID_PAYMENT_COLUMNS = `
  pickup_group_id, amount, payment_date, method, note
`;

const VALID_PAYMENT_VALUES = `
  $1, 75000, '2026-12-26', 'QRIS', 'Pelunasan'
`;

beforeAll(async () => {
  db = new PGlite();
  await setupSupabaseShim();
  for (const sql of migrationSqls) {
    await db.exec(sql);
  }
  await seedUsersAndStaff();
  await seedCustomerAndGroup();
  await seedBaselinePayment();
  await grantAsSupabaseDefaults();
});

afterAll(async () => {
  await db.close();
});

describe('migration Pembayaran (ledger) + RLS', () => {
  it('menjalankan semua migration asli dan membuat tabel payments lengkap', async () => {
    expect(migrationFiles).toEqual(
      expect.arrayContaining([
        '0001_staff.sql',
        '0002_brand_settings.sql',
        '0003_services_wa_templates.sql',
        '0004_customers.sql',
        '0005_pickup_groups.sql',
        '0006_orders.sql',
        '0009_payments.sql',
      ]),
    );

    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_schema = 'public' and table_name = 'payments'`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'id',
        'pickup_group_id',
        'amount',
        'payment_date',
        'method',
        'note',
        'created_at',
      ]),
    );
  });

  it('mewajibkan pickup_group_id dan menunjuk Grup pickup yang ada', async () => {
    await expect(
      db.query(
        `insert into public.payments (${VALID_PAYMENT_COLUMNS})
         values (null, 75000, '2026-12-26', 'Tunai', '')`,
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    await expect(
      db.query(
        `insert into public.payments (${VALID_PAYMENT_COLUMNS})
         values ($1, 75000, '2026-12-26', 'Tunai', '')`,
        [MISSING_GROUP_ID],
      ),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  it('menegakkan constraint nominal, metode, tanggal, dan catatan', async () => {
    await expect(
      db.query(
        `insert into public.payments (${VALID_PAYMENT_COLUMNS})
         values ($1, 0, '2026-12-26', 'Tunai', '')`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.payments (${VALID_PAYMENT_COLUMNS})
         values ($1, null, '2026-12-26', 'Tunai', '')`,
        [groupId],
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    await expect(
      db.query(
        `insert into public.payments (${VALID_PAYMENT_COLUMNS})
         values ($1, 50000, '2026-12-26', 'Cash', '')`,
        [groupId],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    await expect(
      db.query(
        `insert into public.payments (pickup_group_id, amount, method)
         values ($1, 50000, 'Tunai')`,
        [groupId],
      ),
    ).rejects.toThrow(/not-null|null value|violates/i);

    await expect(
      db.query(
        `insert into public.payments (${VALID_PAYMENT_COLUMNS})
         values ($1, 50000, '2026-02-30', 'Tunai', '')`,
        [groupId],
      ),
    ).rejects.toThrow(/invalid|date|range|violates/i);

    await expect(
      db.query(
        `insert into public.payments (${VALID_PAYMENT_COLUMNS})
         values ($1, 50000, '2026-12-26', 'Tunai', $2)`,
        [groupId, 'a'.repeat(501)],
      ),
    ).rejects.toThrow(/check constraint|violates/i);

    const inserted = await db.query<{ amount: number; note: string }>(
      `insert into public.payments (
        pickup_group_id, amount, payment_date, method
      ) values ($1, -25000, '2026-12-27', 'Transfer')
      returning amount, note`,
      [groupId],
    );
    expect(inserted.rows[0]).toEqual({ amount: -25000, note: '' });
    await db.query(
      `delete from public.payments where pickup_group_id = $1 and amount = -25000`,
      [groupId],
    );
  });

  it('anon ditolak membaca, menambah, mengubah, dan menghapus Pembayaran', async () => {
    const rows = await asRole('anon', null, `select * from public.payments`);
    expect(rows).toHaveLength(0);

    await expectRlsRejection(
      'anon',
      null,
      `insert into public.payments (${VALID_PAYMENT_COLUMNS}) values (${VALID_PAYMENT_VALUES})`,
      [groupId],
    );

    const updated = await asRole(
      'anon',
      null,
      `update public.payments set note = 'Diubah anon' where id = $1 returning id`,
      [baselinePaymentId],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'anon',
      null,
      `delete from public.payments where id = $1 returning id`,
      [baselinePaymentId],
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ note: string }>(
      `select note from public.payments where id = $1`,
      [baselinePaymentId],
    );
    expect(check.rows[0]?.note).toBe('DP awal');
  });

  it('staf aktif boleh membaca dan menambah Pembayaran positif maupun Refund, tetapi tidak bisa mengubah/menghapus', async () => {
    const rows = await asRole<{
      id: string;
      pickup_group_id: string;
      amount: number;
      method: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `select id, pickup_group_id, amount, method from public.payments order by payment_date`,
    );
    expect(rows).toEqual([
      {
        id: baselinePaymentId,
        pickup_group_id: groupId,
        amount: 50000,
        method: 'Tunai',
      },
    ]);

    const inserted = await asRole<{
      id: string;
      pickup_group_id: string;
      amount: number;
      method: string;
      payment_date: string;
      note: string;
    }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.payments (
        pickup_group_id, amount, payment_date, method, note
      ) values ($1, 75000, '2026-12-26', 'QRIS', 'Pelunasan')
      returning id, pickup_group_id, amount, method,
        payment_date::text as payment_date, note`,
      [groupId],
    );
    expect(inserted[0]).toMatchObject({
      pickup_group_id: groupId,
      amount: 75000,
      method: 'QRIS',
      payment_date: '2026-12-26',
      note: 'Pelunasan',
    });

    const refund = await asRole<{ amount: number; note: string }>(
      'authenticated',
      ACTIVE_USER_ID,
      `insert into public.payments (
        pickup_group_id, amount, payment_date, method, note
      ) values ($1, -20000, '2026-12-27', 'Transfer', 'Refund sebagian')
      returning amount, note`,
      [groupId],
    );
    expect(refund[0]).toEqual({
      amount: -20000,
      note: 'Refund sebagian',
    });

    const updated = await asRole(
      'authenticated',
      ACTIVE_USER_ID,
      `update public.payments set note = 'Diubah staf' where id = $1 returning id`,
      [baselinePaymentId],
    );
    expect(updated).toHaveLength(0);

    const deleted = await asRole(
      'authenticated',
      ACTIVE_USER_ID,
      `delete from public.payments where id = $1 returning id`,
      [baselinePaymentId],
    );
    expect(deleted).toHaveLength(0);

    const check = await db.query<{ note: string }>(
      `select note from public.payments where id = $1`,
      [baselinePaymentId],
    );
    expect(check.rows[0]?.note).toBe('DP awal');

    await db.query(
      `delete from public.payments where pickup_group_id = $1 and id <> $2`,
      [groupId, baselinePaymentId],
    );
  });

  it('staf non-aktif dan akun tanpa baris staf ditolak membaca dan menambah Pembayaran', async () => {
    for (const userId of [INACTIVE_USER_ID, NO_STAFF_USER_ID]) {
      const rows = await asRole(
        'authenticated',
        userId,
        `select * from public.payments`,
      );
      expect(rows).toHaveLength(0);

      await expectRlsRejection(
        'authenticated',
        userId,
        `insert into public.payments (${VALID_PAYMENT_COLUMNS}) values (${VALID_PAYMENT_VALUES})`,
        [groupId],
      );
    }

    const check = await db.query<{ count: string }>(
      `select count(*)::text as count from public.payments`,
    );
    expect(check.rows[0]?.count).toBe('1');
  });
});
