export interface WaTemplate {
  id?: string;
  name: string;
  content: string;
}

export type WaTemplateField = 'name' | 'content';

export interface WaTemplateValidation {
  valid: boolean;
  errors: Partial<Record<WaTemplateField, string>>;
}

export interface WaTemplateData {
  customerName?: string | null;
  orderId?: string | null;
  serviceName?: string | null;
  totalAmount?: number | null;
  estimatedDone?: string | null;
}

export const WA_TEMPLATE_PLACEHOLDERS = [
  { token: '{nama_pelanggan}', label: 'Nama Pelanggan' },
  { token: '{id_order}', label: 'ID Order' },
  { token: '{layanan}', label: 'Layanan' },
  { token: '{total_tagihan}', label: 'Total tagihan' },
  { token: '{estimasi_selesai}', label: 'Estimasi selesai' },
] as const;

export const EMPTY_WA_TEMPLATE: WaTemplate = {
  name: '',
  content: '',
};

export function validateWaTemplate(input: WaTemplate): WaTemplateValidation {
  const errors: Partial<Record<WaTemplateField, string>> = {};

  if (!input.name.trim()) {
    errors.name = 'Nama template wajib diisi.';
  }

  if (!input.content.trim()) {
    errors.content = 'Isi pesan wajib diisi.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

function safeText(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : '-';
}

function safeAmount(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return '-';
  }

  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}

export function renderWaTemplate(
  template: string,
  data: WaTemplateData = {},
): string {
  const source = data ?? {};
  const replacements: Record<string, string> = {
    nama_pelanggan: safeText(source.customerName),
    id_order: safeText(source.orderId),
    layanan: safeText(source.serviceName),
    total_tagihan: safeAmount(source.totalAmount),
    estimasi_selesai: safeText(source.estimatedDone),
  };

  return template.replace(
    /\{\s*([a-zA-Z0-9_]+)\s*\}/g,
    (match, key: string) => replacements[key] ?? match,
  );
}
