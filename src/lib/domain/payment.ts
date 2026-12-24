export const PAYMENT_METHODS = ['Tunai', 'Transfer', 'QRIS'] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_KINDS = ['payment', 'refund'] as const;

export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export const PAYMENT_STATUSES = [
  'Belum Dibayar',
  'DP',
  'Lunas',
  'Refund',
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const MAX_PAYMENT_NOTE_LENGTH = 500;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface Payment {
  id?: string;
  pickupGroupId: string;
  amount: number;
  paymentDate: string;
  method: PaymentMethod;
  note: string;
  createdAt?: string;
}

export interface PaymentDraft {
  pickupGroupId: string;
  kind: PaymentKind;
  nominal: number;
  paymentDate: string;
  method: string;
  note: string;
}

export type PaymentField =
  | 'pickupGroupId'
  | 'kind'
  | 'nominal'
  | 'paymentDate'
  | 'method'
  | 'note';

export interface PaymentValidation {
  valid: boolean;
  errors: Partial<Record<PaymentField, string>>;
}

export interface PaymentSummary {
  totalTagihan: number;
  totalBersih: number;
  totalDibayar: number;
  totalRefund: number;
  sisaTagihan: number;
  hasRefund: boolean;
  status: PaymentStatus;
}

export function isValidPaymentDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function formatPaymentDate(dateString: string): string {
  if (!isValidPaymentDate(dateString)) {
    return dateString;
  }

  const [year, month, day] = dateString.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(
    new Date(year, month - 1, day),
  );
}

export function paymentKindLabel(kind: PaymentKind): string {
  return kind === 'refund' ? 'Refund' : 'Pembayaran';
}

export function signedPaymentAmount(
  kind: PaymentKind,
  nominal: number,
): number {
  return kind === 'refund' ? -nominal : nominal;
}

export function validatePayment(draft: PaymentDraft): PaymentValidation {
  const errors: Partial<Record<PaymentField, string>> = {};

  if (!draft.pickupGroupId.trim()) {
    errors.pickupGroupId = 'Grup pickup wajib dipilih.';
  }

  if (!(PAYMENT_KINDS as readonly string[]).includes(draft.kind)) {
    errors.kind = 'Jenis transaksi tidak valid.';
  }

  if (
    typeof draft.nominal !== 'number' ||
    !Number.isFinite(draft.nominal) ||
    !Number.isInteger(draft.nominal) ||
    draft.nominal <= 0
  ) {
    errors.nominal = 'Nominal harus berupa angka bulat lebih dari 0.';
  }

  if (!isValidPaymentDate(draft.paymentDate)) {
    errors.paymentDate =
      'Tanggal Pembayaran wajib diisi dengan format yang benar.';
  }

  if (!(PAYMENT_METHODS as readonly string[]).includes(draft.method)) {
    errors.method =
      'Metode Pembayaran harus salah satu dari Tunai, Transfer, atau QRIS.';
  }

  const note = (draft.note ?? '').trim();
  if (note.length > MAX_PAYMENT_NOTE_LENGTH) {
    errors.note = `Catatan maksimal ${MAX_PAYMENT_NOTE_LENGTH} karakter.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function paymentFromDraft(draft: PaymentDraft): Payment {
  const validation = validatePayment(draft);

  if (!validation.valid) {
    throw new Error(
      Object.values(validation.errors)[0] ?? 'Pembayaran tidak valid.',
    );
  }

  return {
    pickupGroupId: draft.pickupGroupId.trim(),
    amount: signedPaymentAmount(draft.kind, draft.nominal),
    paymentDate: draft.paymentDate,
    method: draft.method as PaymentMethod,
    note: (draft.note ?? '').trim(),
  };
}

export function calculateTotalTagihan(
  servicePrices: number[],
  ongkir: number,
): number {
  const totalServicePrice = servicePrices.reduce(
    (sum, price) =>
      Number.isFinite(price) && price > 0 ? sum + price : sum,
    0,
  );
  const safeOngkir = Number.isFinite(ongkir) && ongkir > 0 ? ongkir : 0;

  return totalServicePrice + safeOngkir;
}

export function derivePaymentStatus(input: {
  totalTagihan: number;
  totalBersih: number;
  hasRefund: boolean;
}): PaymentStatus {
  if (input.hasRefund && input.totalBersih <= 0) {
    return 'Refund';
  }

  if (input.totalBersih === 0) {
    return 'Belum Dibayar';
  }

  if (input.totalBersih < input.totalTagihan) {
    return 'DP';
  }

  return 'Lunas';
}

export function summarizePayments(input: {
  totalTagihan: number;
  payments: Pick<Payment, 'amount'>[];
}): PaymentSummary {
  const totalTagihan =
    Number.isFinite(input.totalTagihan) && input.totalTagihan > 0
      ? input.totalTagihan
      : 0;

  let totalBersih = 0;
  let totalDibayar = 0;
  let totalRefund = 0;
  let hasRefund = false;

  for (const payment of input.payments) {
    const amount = payment.amount;

    if (!Number.isFinite(amount)) {
      continue;
    }

    totalBersih += amount;

    if (amount < 0) {
      hasRefund = true;
      totalRefund += Math.abs(amount);
    } else if (amount > 0) {
      totalDibayar += amount;
    }
  }

  const sisaTagihan = Math.max(0, totalTagihan - totalBersih);
  const status = derivePaymentStatus({
    totalTagihan,
    totalBersih,
    hasRefund,
  });

  return {
    totalTagihan,
    totalBersih,
    totalDibayar,
    totalRefund,
    sisaTagihan,
    hasRefund,
    status,
  };
}

export function sortPaymentsNewestFirst<
  T extends Pick<Payment, 'paymentDate' | 'createdAt'>,
>(payments: T[]): T[] {
  return [...payments].sort((a, b) => {
    const dateCompare = b.paymentDate.localeCompare(a.paymentDate);

    if (dateCompare !== 0) {
      return dateCompare;
    }

    return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
  });
}
