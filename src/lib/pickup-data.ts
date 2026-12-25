import type { SupabaseClient } from '@supabase/supabase-js';
import {
  isAntarJemputMode,
  validatePickupGroup,
  type PickupGroup,
  type PickupMode,
} from './domain/pickup';

interface EmbeddedCustomer {
  name: string;
  wa_number?: string;
}

interface PickupGroupRow {
  id: string;
  customer_id: string;
  pickup_mode: string | null;
  address: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  distance_km: number | string;
  ongkir: number | string;
  normal_ongkir: number | string | null;
  pickup_date: string | null;
  pickup_time: string | null;
  radius_override: boolean;
  override_note: string | null;
  created_at?: string;
  updated_at?: string;
  customers?: EmbeddedCustomer | EmbeddedCustomer[] | null;
}

function toPickupMode(value: string | null): PickupMode {
  return value === 'tanpa_antar_jemput' ? 'tanpa_antar_jemput' : 'antar_jemput';
}

function embeddedCustomerFromRow(
  row: PickupGroupRow,
): EmbeddedCustomer | null {
  const embedded = row.customers;

  if (!embedded) {
    return null;
  }

  if (Array.isArray(embedded)) {
    return embedded[0] ?? null;
  }

  return embedded;
}

function customerNameFromRow(row: PickupGroupRow): string | undefined {
  return embeddedCustomerFromRow(row)?.name;
}

function customerWaNumberFromRow(row: PickupGroupRow): string | undefined {
  return embeddedCustomerFromRow(row)?.wa_number;
}

function fromRow(row: PickupGroupRow): PickupGroup {
  return {
    id: row.id,
    customerId: row.customer_id,
    pickupMode: toPickupMode(row.pickup_mode),
    customerName: customerNameFromRow(row),
    customerWaNumber: customerWaNumberFromRow(row),
    address: row.address ?? '',
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    distanceKm: Number(row.distance_km),
    ongkir: Number(row.ongkir),
    normalOngkir: Number(row.normal_ongkir ?? row.ongkir),
    pickupDate: row.pickup_date ? String(row.pickup_date).slice(0, 10) : '',
    pickupTime: row.pickup_time
      ? String(row.pickup_time).slice(0, 5)
      : null,
    radiusOverride: row.radius_override,
    overrideNote: row.override_note ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toPayload(group: PickupGroup) {
  const antarJemput = isAntarJemputMode(group.pickupMode);

  return {
    customer_id: group.customerId,
    pickup_mode: group.pickupMode,
    address: antarJemput ? group.address.trim() : null,
    latitude: antarJemput ? group.latitude : null,
    longitude: antarJemput ? group.longitude : null,
    distance_km: antarJemput ? group.distanceKm : 0,
    ongkir: antarJemput ? group.ongkir : 0,
    normal_ongkir: antarJemput ? group.normalOngkir : 0,
    pickup_date: antarJemput ? group.pickupDate : null,
    pickup_time: antarJemput ? group.pickupTime || null : null,
    radius_override: antarJemput ? group.radiusOverride : false,
    override_note: antarJemput ? group.overrideNote.trim() : '',
    updated_at: new Date().toISOString(),
  };
}

export function assertValidPickupGroup(group: PickupGroup): void {
  const validation = validatePickupGroup({
    customerId: group.customerId,
    pickupMode: group.pickupMode,
    address: group.address,
    latitude: group.latitude,
    longitude: group.longitude,
    pickupDate: group.pickupDate,
    pickupTime: group.pickupTime,
    radiusOverride: group.radiusOverride,
    overrideNote: group.overrideNote,
  });

  if (!validation.valid) {
    throw new Error(
      Object.values(validation.errors)[0] ?? 'Grup pickup tidak valid.',
    );
  }

  if (!Number.isInteger(group.distanceKm) || group.distanceKm < 0) {
    throw new Error('Jarak Grup pickup harus berupa angka bulat km.');
  }

  if (!Number.isInteger(group.ongkir) || group.ongkir < 0) {
    throw new Error('Ongkir harus berupa angka bulat rupiah.');
  }

  if (!Number.isInteger(group.normalOngkir) || group.normalOngkir < 0) {
    throw new Error('Ongkir normal harus berupa angka bulat rupiah.');
  }

  if (
    !isAntarJemputMode(group.pickupMode) &&
    (group.distanceKm !== 0 || group.ongkir !== 0 || group.normalOngkir !== 0)
  ) {
    throw new Error(
      'Grup pickup tanpa antar jemput harus memiliki jarak dan Ongkir 0.',
    );
  }
}

export async function fetchPickupGroups(
  client: SupabaseClient,
): Promise<PickupGroup[]> {
  const { data, error } = await client
    .from('pickup_groups')
    .select('*, customers (name, wa_number)')
    .order('pickup_date', { ascending: true })
    .order('pickup_time', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as PickupGroupRow[]).map(fromRow);
}

export async function createPickupGroup(
  client: SupabaseClient,
  group: PickupGroup,
): Promise<PickupGroup> {
  assertValidPickupGroup(group);

  const { data, error } = await client
    .from('pickup_groups')
    .insert(toPayload(group))
    .select('*, customers (name, wa_number)')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as PickupGroupRow);
}

export async function updatePickupGroup(
  client: SupabaseClient,
  id: string,
  group: PickupGroup,
): Promise<PickupGroup> {
  assertValidPickupGroup(group);

  const { data, error } = await client
    .from('pickup_groups')
    .update(toPayload(group))
    .eq('id', id)
    .select('*, customers (name, wa_number)')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as PickupGroupRow);
}
