import type { SupabaseClient } from '@supabase/supabase-js';
import {
  expenseFromDraft,
  type Expense,
} from './domain/finance';

interface ExpenseRow {
  id: string;
  expense_date: string;
  amount: number | string;
  description: string;
  created_at?: string;
  updated_at?: string;
}

const EXPENSE_SELECT =
  'id, expense_date, amount, description, created_at, updated_at';

function fromRow(row: ExpenseRow): Expense {
  return {
    id: row.id,
    expenseDate: String(row.expense_date).slice(0, 10),
    amount: Number(row.amount),
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toPayload(expense: Expense) {
  return {
    expense_date: expense.expenseDate,
    amount: expense.amount,
    description: expense.description.trim(),
    updated_at: new Date().toISOString(),
  };
}

export async function fetchExpenses(
  client: SupabaseClient,
): Promise<Expense[]> {
  const { data, error } = await client
    .from('expenses')
    .select(EXPENSE_SELECT)
    .order('expense_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return ((data ?? []) as ExpenseRow[]).map(fromRow);
}

export async function createExpense(
  client: SupabaseClient,
  input: Expense,
): Promise<Expense> {
  const expense = expenseFromDraft(input);

  const { data, error } = await client
    .from('expenses')
    .insert(toPayload(expense))
    .select(EXPENSE_SELECT)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as ExpenseRow);
}

export async function updateExpense(
  client: SupabaseClient,
  id: string,
  input: Expense,
): Promise<Expense> {
  const expense = expenseFromDraft(input);

  const { data, error } = await client
    .from('expenses')
    .update(toPayload(expense))
    .eq('id', id)
    .select(EXPENSE_SELECT)
    .single();

  if (error) {
    throw new Error(error.message);
  }

  return fromRow(data as ExpenseRow);
}

export async function deleteExpense(
  client: SupabaseClient,
  id: string,
): Promise<void> {
  const { error } = await client.from('expenses').delete().eq('id', id);

  if (error) {
    throw new Error(error.message);
  }
}
