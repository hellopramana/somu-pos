import type { SupabaseClient } from '@supabase/supabase-js';
import {
  normalizeWaNumber,
  validateCustomer,
  type Customer,
} from './domain/customer';

interface CustomerRow {
  id: string;
  name: string;
  wa_number: string;
  default_address: string | null;
  created_at?: string;
  updated_at?: string;
}

function fromRow(row: CustomerRow): Customer {
  return {
    id: row.id,
    name: row.name,
    waNumber: row.wa_number,
    defaultAddress: row.default_address ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toPayload(customer: Customer) {
  return {
    name: customer.name.trim(),
    wa_number: normalizeWaNumber(customer.waNumber),
    default_address: customer.defaultAddress.trim(),
    updated_at: new Date().toISOString(),
  };
}

function assertValid(customer: Customer) {
  const validation = validateCustomer(customer);

  if (!validation.valid) {
    throw new Error(
      Object.values(validation.errors)[0] ?? 'Data Pelanggan tidak valid.',
    );
  }
}

export async function fetchCustomers(client: SupabaseClient): Promise<Customer[]> {
  const { data, error } = await client
    .from('customers')
    .select('*')
    .order('name', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as CustomerRow[]).map(fromRow);
}

export async function createCustomer(
  client: SupabaseClient,
  customer: Customer,
): Promise<Customer> {
  assertValid(customer);

  const { data, error } = await client
    .from('customers')
    .insert(toPayload(customer))
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as CustomerRow);
}

export async function updateCustomer(
  client: SupabaseClient,
  id: string,
  customer: Customer,
): Promise<Customer> {
  assertValid(customer);

  const { data, error } = await client
    .from('customers')
    .update(toPayload(customer))
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as CustomerRow);
}
