import type { SupabaseClient } from '@supabase/supabase-js';
import {
  isDiscountType,
  promoFromDraft,
  type DiscountType,
  type Promo,
} from './domain/promo';

interface PromoRow {
  id: string;
  name: string;
  discount_type: string;
  discount_value: number | string;
  valid_from: string | null;
  valid_to: string | null;
  active: boolean;
  created_at?: string;
  updated_at?: string;
}

const PROMO_SELECT =
  'id, name, discount_type, discount_value, valid_from, valid_to, active, created_at, updated_at';

function fromRow(row: PromoRow): Promo {
  const discountType: DiscountType = isDiscountType(row.discount_type)
    ? row.discount_type
    : 'percent';

  return {
    id: row.id,
    name: row.name,
    discountType,
    discountValue: Number(row.discount_value),
    validFrom: row.valid_from ? String(row.valid_from).slice(0, 10) : null,
    validTo: row.valid_to ? String(row.valid_to).slice(0, 10) : null,
    active: row.active === true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toPayload(promo: Promo) {
  return {
    name: promo.name.trim(),
    discount_type: promo.discountType,
    discount_value: promo.discountValue,
    valid_from: promo.validFrom || null,
    valid_to: promo.validTo || null,
    active: promo.active,
    updated_at: new Date().toISOString(),
  };
}

export async function fetchPromos(client: SupabaseClient): Promise<Promo[]> {
  const { data, error } = await client
    .from('promos')
    .select(PROMO_SELECT)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as PromoRow[]).map(fromRow);
}

export async function createPromo(
  client: SupabaseClient,
  input: Promo,
): Promise<Promo> {
  const promo = promoFromDraft(input);

  const { data, error } = await client
    .from('promos')
    .insert(toPayload(promo))
    .select(PROMO_SELECT)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as PromoRow);
}

export async function updatePromo(
  client: SupabaseClient,
  id: string,
  input: Promo,
): Promise<Promo> {
  const promo = promoFromDraft(input);

  const { data, error } = await client
    .from('promos')
    .update(toPayload(promo))
    .eq('id', id)
    .select(PROMO_SELECT)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as PromoRow);
}

export async function deletePromo(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  const { error } = await client.from('promos').delete().eq('id', id);

  if (error) {
    throw new Error(error.message);
  }
}
