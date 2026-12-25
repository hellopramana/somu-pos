import type { SupabaseClient } from '@supabase/supabase-js';
import {
  normalizeServiceKind,
  validateService,
  type Service,
} from './domain/service';

interface ServiceRow {
  id: string;
  kind?: string;
  name: string;
  price: number;
  min_days: number;
  max_days: number;
  description: string;
  created_at?: string;
  updated_at?: string;
}

function fromRow(row: ServiceRow): Service {
  return {
    id: row.id,
    kind: normalizeServiceKind(row.kind),
    name: row.name,
    price: Number(row.price),
    minDays: Number(row.min_days),
    maxDays: Number(row.max_days),
    description: row.description ?? '',
  };
}

function toPayload(service: Service) {
  return {
    kind: normalizeServiceKind(service.kind),
    name: service.name.trim(),
    price: service.price,
    min_days: service.minDays,
    max_days: service.maxDays,
    description: service.description.trim(),
    updated_at: new Date().toISOString(),
  };
}

function assertValid(service: Service) {
  const validation = validateService(service);

  if (!validation.valid) {
    throw new Error(Object.values(validation.errors)[0] ?? 'Layanan tidak valid.');
  }
}

export async function fetchServices(client: SupabaseClient): Promise<Service[]> {
  const { data, error } = await client
    .from('services')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as ServiceRow[]).map(fromRow);
}

export async function createService(
  client: SupabaseClient,
  service: Service,
): Promise<Service> {
  assertValid(service);

  const { data, error } = await client
    .from('services')
    .insert(toPayload(service))
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as ServiceRow);
}

export async function updateService(
  client: SupabaseClient,
  id: string,
  service: Service,
): Promise<Service> {
  assertValid(service);

  const { data, error } = await client
    .from('services')
    .update(toPayload(service))
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as ServiceRow);
}

export async function deleteService(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  const { error } = await client.from('services').delete().eq('id', id);

  if (error) {
    throw new Error(error.message);
  }
}
