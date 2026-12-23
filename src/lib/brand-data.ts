import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_ACCENT_COLOR,
  validateBrandSettings,
  type BrandIdentity,
  type BrandSettings,
} from './domain/brand';

export const BRAND_ASSETS_BUCKET = 'brand-assets';
export const BRAND_LOGO_MAX_BYTES = 2 * 1024 * 1024;

interface BrandSettingsRow {
  id: number;
  brand_name: string;
  logo_url: string | null;
  accent_color: string;
  order_prefix: string;
  timezone: string;
  opening_time: string | null;
  closing_time: string | null;
  courier_radius_km: number | string;
  courier_base_km: number | string;
  courier_base_fee: number | string;
  courier_per_km_fee: number | string;
  free_shipping_min: number | string;
  origin_address: string;
  origin_latitude: number | string;
  origin_longitude: number | string;
  rain_season_enabled: boolean;
  rejected_materials: string[] | null;
  no_loose_sole: boolean;
  max_shoe_value: number | string;
  updated_at?: string;
}

interface PublicIdentityRow {
  brand_name: string;
  logo_url: string | null;
  accent_color: string;
}

function toTimeInput(value: string | null): string | null {
  if (!value) {
    return null;
  }

  return value.slice(0, 5);
}

function fromRow(row: BrandSettingsRow): BrandSettings {
  return {
    brandName: row.brand_name,
    logoUrl: row.logo_url,
    accentColor: row.accent_color,
    orderPrefix: row.order_prefix,
    timezone: row.timezone,
    openingTime: toTimeInput(row.opening_time),
    closingTime: toTimeInput(row.closing_time),
    courierRadiusKm: Number(row.courier_radius_km),
    courierBaseKm: Number(row.courier_base_km),
    courierBaseFee: Number(row.courier_base_fee),
    courierPerKmFee: Number(row.courier_per_km_fee),
    freeShippingMin: Number(row.free_shipping_min),
    originAddress: row.origin_address,
    originLatitude: Number(row.origin_latitude),
    originLongitude: Number(row.origin_longitude),
    rainSeasonEnabled: row.rain_season_enabled,
    rejectedMaterials: row.rejected_materials ?? [],
    noLooseSole: row.no_loose_sole,
    maxShoeValue: Number(row.max_shoe_value),
  };
}

function toRowPayload(settings: BrandSettings) {
  return {
    id: 1,
    brand_name: settings.brandName.trim(),
    logo_url: settings.logoUrl?.trim() ? settings.logoUrl.trim() : null,
    accent_color: settings.accentColor.trim().toLowerCase(),
    order_prefix: settings.orderPrefix.trim(),
    timezone: settings.timezone.trim(),
    opening_time: settings.openingTime || null,
    closing_time: settings.closingTime || null,
    courier_radius_km: settings.courierRadiusKm,
    courier_base_km: settings.courierBaseKm,
    courier_base_fee: settings.courierBaseFee,
    courier_per_km_fee: settings.courierPerKmFee,
    free_shipping_min: settings.freeShippingMin,
    origin_address: settings.originAddress.trim(),
    origin_latitude: settings.originLatitude ?? 0,
    origin_longitude: settings.originLongitude ?? 0,
    rain_season_enabled: settings.rainSeasonEnabled,
    rejected_materials: settings.rejectedMaterials
      .map((item) => item.trim())
      .filter(Boolean),
    no_loose_sole: settings.noLooseSole,
    max_shoe_value: settings.maxShoeValue,
    updated_at: new Date().toISOString(),
  };
}

export async function fetchBrandSettings(
  client: SupabaseClient,
): Promise<BrandSettings | null> {
  const { data, error } = await client
    .from('brand_settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    return null;
  }

  return fromRow(data as BrandSettingsRow);
}

export async function saveBrandSettings(
  client: SupabaseClient,
  settings: BrandSettings,
): Promise<BrandSettings> {
  const validation = validateBrandSettings(settings);

  if (!validation.valid) {
    throw new Error(
      Object.values(validation.errors)[0] ?? 'Pengaturan Brand tidak valid.',
    );
  }

  const { data, error } = await client
    .from('brand_settings')
    .upsert(toRowPayload(settings), { onConflict: 'id' })
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as BrandSettingsRow);
}

export async function fetchPublicBrandIdentity(
  client: SupabaseClient,
): Promise<BrandIdentity | null> {
  const { data, error } = await client.rpc('get_public_brand_identity');

  if (error) {
    throw new Error(error.message);
  }

  const rows = (Array.isArray(data) ? data : data ? [data] : []) as PublicIdentityRow[];
  const row = rows[0];

  if (!row || !row.brand_name) {
    return null;
  }

  return {
    brandName: row.brand_name,
    logoUrl: row.logo_url ?? null,
    accentColor: row.accent_color || DEFAULT_ACCENT_COLOR,
  };
}

const LOGO_MIME_EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export async function uploadBrandLogo(
  client: SupabaseClient,
  file: File,
): Promise<string> {
  const extension = LOGO_MIME_EXTENSIONS[file.type];

  if (!extension) {
    throw new Error('Logo harus berupa gambar PNG, JPG, atau WebP.');
  }

  if (file.size > BRAND_LOGO_MAX_BYTES) {
    throw new Error('Ukuran logo maksimal 2 MB.');
  }

  const unique =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const path = `logo/${unique}.${extension}`;
  const bucket = client.storage.from(BRAND_ASSETS_BUCKET);

  const { error } = await bucket.upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type,
  });

  if (error) {
    throw new Error(error.message);
  }

  const { data } = bucket.getPublicUrl(path);
  return data.publicUrl;
}
