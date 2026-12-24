export const PHOTO_STAGES = ['before', 'after'] as const;

export type PhotoStage = (typeof PHOTO_STAGES)[number];

export const PHOTO_LABELS = [
  'depan',
  'belakang',
  'kiri',
  'kanan',
  'atas',
  'bawah',
] as const;

export type PhotoLabel = (typeof PHOTO_LABELS)[number];

export const PHOTO_STAGE_TEXT: Record<PhotoStage, string> = {
  before: 'Sebelum',
  after: 'Sesudah',
};

export const PHOTO_LABEL_TEXT: Record<PhotoLabel, string> = {
  depan: 'Depan',
  belakang: 'Belakang',
  kiri: 'Kiri',
  kanan: 'Kanan',
  atas: 'Atas',
  bawah: 'Bawah',
};

export const ALLOWED_PHOTO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedPhotoMimeType = (typeof ALLOWED_PHOTO_MIME_TYPES)[number];

export const PHOTO_MIME_EXTENSIONS: Record<AllowedPhotoMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024;
export const MIN_PHOTO_SIZE_BYTES = 1;
export const MAX_PHOTO_FILE_NAME_LENGTH = 255;

export interface OrderPhotoSlot {
  stage: PhotoStage;
  label: PhotoLabel;
}

export interface OrderPhoto {
  id?: string;
  orderId: string;
  stage: PhotoStage;
  label: PhotoLabel;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt?: string;
  updatedAt?: string;
}

export const ORDER_PHOTO_SLOTS: OrderPhotoSlot[] = PHOTO_STAGES.flatMap(
  (stage) => PHOTO_LABELS.map((label) => ({ stage, label })),
);

export function isPhotoStage(value: string): value is PhotoStage {
  return (PHOTO_STAGES as readonly string[]).includes(value);
}

export function isPhotoLabel(value: string): value is PhotoLabel {
  return (PHOTO_LABELS as readonly string[]).includes(value);
}

export function isAllowedPhotoMimeType(
  value: string,
): value is AllowedPhotoMimeType {
  return (ALLOWED_PHOTO_MIME_TYPES as readonly string[]).includes(value);
}

export function findOrderPhotoSlot(
  stage: string,
  label: string,
): OrderPhotoSlot | null {
  if (!isPhotoStage(stage) || !isPhotoLabel(label)) {
    return null;
  }

  return { stage, label };
}

export function validatePhotoSlot(
  stage: string,
  label: string,
): {
  valid: boolean;
  errors: Partial<Record<'stage' | 'label', string>>;
} {
  const errors: Partial<Record<'stage' | 'label', string>> = {};

  if (!isPhotoStage(stage)) {
    errors.stage = 'Tahap foto harus sebelum atau sesudah.';
  }

  if (!isPhotoLabel(label)) {
    errors.label = 'Label foto tidak valid.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validatePhotoFile(file: {
  type: string;
  size: number;
}): {
  valid: boolean;
  errors: Partial<Record<'type' | 'size', string>>;
} {
  const errors: Partial<Record<'type' | 'size', string>> = {};

  if (!isAllowedPhotoMimeType(file.type)) {
    errors.type = 'Format foto harus JPG, PNG, atau WebP.';
  }

  if (
    !Number.isFinite(file.size) ||
    !Number.isInteger(file.size) ||
    file.size < MIN_PHOTO_SIZE_BYTES
  ) {
    errors.size = 'Ukuran foto tidak valid.';
  } else if (file.size > MAX_PHOTO_SIZE_BYTES) {
    errors.size = 'Ukuran foto maksimal 10 MB.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function photoFileExtension(mimeType: string): string | null {
  return isAllowedPhotoMimeType(mimeType)
    ? PHOTO_MIME_EXTENSIONS[mimeType]
    : null;
}

export function photoFileName(name: string | undefined, mimeType: string): string {
  const extension = photoFileExtension(mimeType) ?? 'jpg';
  const base = (name ?? '').split(/[\\/]/).pop()?.trim() ?? '';

  if (!base) {
    return `foto.${extension}`;
  }

  return base.slice(0, MAX_PHOTO_FILE_NAME_LENGTH);
}

export function buildOrderPhotoPath(input: {
  orderId: string;
  stage: string;
  label: string;
  mimeType: string;
  uniqueSuffix: string;
}): string {
  const slotValidation = validatePhotoSlot(input.stage, input.label);

  if (!slotValidation.valid) {
    throw new Error(
      slotValidation.errors.stage ??
        slotValidation.errors.label ??
        'Slot foto Order tidak valid.',
    );
  }

  const extension = photoFileExtension(input.mimeType);

  if (!extension) {
    throw new Error('Format foto harus JPG, PNG, atau WebP.');
  }

  const orderPart = input.orderId.trim().replace(/[^A-Za-z0-9._-]/g, '_');
  const suffix = input.uniqueSuffix.trim().replace(/[^A-Za-z0-9._-]/g, '_');

  if (!orderPart) {
    throw new Error('Order tidak ditemukan.');
  }

  if (!suffix) {
    throw new Error('Nama file foto tidak valid.');
  }

  return `${orderPart}/${input.stage}/${input.label}-${suffix}.${extension}`;
}
