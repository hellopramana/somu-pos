import type { SupabaseClient } from '@supabase/supabase-js';
import {
  PAYMENT_METHODS,
  paymentFromDraft,
  type Payment,
  type PaymentDraft,
  type PaymentMethod,
} from './domain/payment';

interface PaymentRow {
  id: string;
  pickup_group_id: string;
  amount: number | string;
  payment_date: string;
  method: string;
  note: string | null;
  created_at?: string;
}

const PAYMENT_SELECT =
  'id, pickup_group_id, amount, payment_date, method, note, created_at';

function toMethod(value: string): PaymentMethod {
  return (PAYMENT_METHODS as readonly string[]).includes(value)
    ? (value as PaymentMethod)
    : 'Tunai';
}

function fromRow(row: PaymentRow): Payment {
  return {
    id: row.id,
    pickupGroupId: row.pickup_group_id,
    amount: Number(row.amount),
    paymentDate: String(row.payment_date).slice(0, 10),
    method: toMethod(row.method),
    note: row.note ?? '',
    createdAt: row.created_at,
  };
}

export async function fetchPayments(
  client: SupabaseClient,
): Promise<Payment[]> {
  const { data, error } = await client
    .from('payments')
    .select(PAYMENT_SELECT)
    .order('payment_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as PaymentRow[]).map(fromRow);
}

export async function createPayment(
  client: SupabaseClient,
  draft: PaymentDraft,
): Promise<Payment> {
  const payment = paymentFromDraft(draft);

  const { data, error } = await client
    .from('payments')
    .insert({
      pickup_group_id: payment.pickupGroupId,
      amount: payment.amount,
      payment_date: payment.paymentDate,
      method: payment.method,
      note: payment.note,
    })
    .select(PAYMENT_SELECT)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as PaymentRow);
}
