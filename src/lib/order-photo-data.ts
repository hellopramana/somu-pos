import type { SupabaseClient } from '@supabase/supabase-js';
import {
  buildOrderPhotoPath,
  isPhotoLabel,
  isPhotoStage,
  photoFileName,
  validatePhotoFile,
  validatePhotoSlot,
  type OrderPhoto,
  type PhotoLabel,
  type PhotoStage,
} from './domain/order-photo';

export const ORDER_PHOTOS_BUCKET = 'order-photos';
export const ORDER_PHOTO_SIGNED_URL_SECONDS = 60 * 60;

interface OrderPhotoRow {
  id: string;
  order_id: string;
  stage: string;
  label: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number | string;
  created_at?: string;
  updated_at?: string;
}

export interface OrderPhotoWithUrl extends OrderPhoto {
  signedUrl: string;
}

function fromRow(row: OrderPhotoRow): OrderPhoto {
  if (!isPhotoStage(row.stage) || !isPhotoLabel(row.label)) {
    throw new Error('Data foto Order tidak valid.');
  }

  return {
    id: row.id,
    orderId: row.order_id,
    stage: row.stage,
    label: row.label,
    storagePath: row.storage_path,
    fileName: row.file_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function createUniqueSuffix(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export async function fetchOrderPhotos(
  client: SupabaseClient,
  orderId: string,
): Promise<OrderPhotoWithUrl[]> {
  const { data, error } = await client
    .from('order_photos')
    .select('*')
    .eq('order_id', orderId)
    .order('stage', { ascending: true })
    .order('label', { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  const photos = ((data ?? []) as OrderPhotoRow[]).map(fromRow);

  if (photos.length === 0) {
    return [];
  }

  const bucket = client.storage.from(ORDER_PHOTOS_BUCKET);
  const { data: signedRows, error: signedError } = await bucket.createSignedUrls(
    photos.map((photo) => photo.storagePath),
    ORDER_PHOTO_SIGNED_URL_SECONDS,
  );

  if (signedError) {
    throw new Error(signedError.message);
  }

  const urlsByPath = new Map(
    (signedRows ?? []).map((row) => [row.path, row.signedUrl]),
  );

  return photos.map((photo, index) => {
    const signedUrl =
      urlsByPath.get(photo.storagePath) ?? signedRows?.[index]?.signedUrl;

    if (!signedUrl) {
      throw new Error('Tautan foto Order gagal dibuat.');
    }

    return { ...photo, signedUrl };
  });
}

export interface UploadOrderPhotoInput {
  orderId: string;
  stage: PhotoStage;
  label: PhotoLabel;
  file: File;
  uniqueSuffix?: string;
}

export async function uploadOrderPhoto(
  client: SupabaseClient,
  input: UploadOrderPhotoInput,
): Promise<OrderPhotoWithUrl> {
  const slotValidation = validatePhotoSlot(input.stage, input.label);

  if (!slotValidation.valid) {
    throw new Error(
      slotValidation.errors.stage ??
        slotValidation.errors.label ??
        'Slot foto Order tidak valid.',
    );
  }

  if (!input.orderId.trim()) {
    throw new Error('Order tidak ditemukan.');
  }

  const fileValidation = validatePhotoFile(input.file);

  if (!fileValidation.valid) {
    throw new Error(
      fileValidation.errors.type ??
        fileValidation.errors.size ??
        'Foto tidak valid.',
    );
  }

  const existingResult = await client
    .from('order_photos')
    .select('*')
    .eq('order_id', input.orderId)
    .eq('stage', input.stage)
    .eq('label', input.label)
    .maybeSingle();

  if (existingResult.error) {
    throw new Error(existingResult.error.message);
  }

  const existing = existingResult.data
    ? fromRow(existingResult.data as OrderPhotoRow)
    : null;
  const path = buildOrderPhotoPath({
    orderId: input.orderId,
    stage: input.stage,
    label: input.label,
    mimeType: input.file.type,
    uniqueSuffix: input.uniqueSuffix?.trim() || createUniqueSuffix(),
  });
  const bucket = client.storage.from(ORDER_PHOTOS_BUCKET);
  const { error: uploadError } = await bucket.upload(path, input.file, {
    cacheControl: '3600',
    upsert: false,
    contentType: input.file.type,
  });

  if (uploadError) {
    throw new Error(uploadError.message);
  }

  const { data, error } = await client
    .from('order_photos')
    .upsert(
      {
        order_id: input.orderId,
        stage: input.stage,
        label: input.label,
        storage_path: path,
        file_name: photoFileName(input.file.name, input.file.type),
        mime_type: input.file.type,
        size_bytes: input.file.size,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'order_id,stage,label' },
    )
    .select('*')
    .single();

  if (error) {
    await bucket.remove([path]).catch(() => undefined);
    throw new Error(error.message);
  }

  if (existing && existing.storagePath !== path) {
    await bucket.remove([existing.storagePath]).catch(() => undefined);
  }

  const { data: signed, error: signedError } = await bucket.createSignedUrl(
    path,
    ORDER_PHOTO_SIGNED_URL_SECONDS,
  );

  if (signedError) {
    throw new Error(signedError.message);
  }

  return {
    ...fromRow(data as OrderPhotoRow),
    signedUrl: signed.signedUrl,
  };
}

export async function deleteOrderPhoto(
  client: SupabaseClient,
  photo: Pick<OrderPhoto, 'id' | 'storagePath'>,
): Promise<void> {
  if (!photo.id) {
    throw new Error('Foto Order tidak ditemukan.');
  }

  const { error: removeError } = await client.storage
    .from(ORDER_PHOTOS_BUCKET)
    .remove([photo.storagePath]);

  if (removeError) {
    throw new Error(removeError.message);
  }

  const { error } = await client
    .from('order_photos')
    .delete()
    .eq('id', photo.id);

  if (error) {
    throw new Error(error.message);
  }
}
