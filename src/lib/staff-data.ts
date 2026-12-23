import type { SupabaseClient } from '@supabase/supabase-js';
import type { StaffRecord, StaffRole } from './domain/staff';

interface StaffRow {
  id: string;
  user_id: string;
  name: string;
  role: StaffRole;
  active: boolean;
}

export async function fetchStaffRecord(
  client: SupabaseClient,
  userId: string,
): Promise<StaffRecord | null> {
  const { data, error } = await client
    .from('staff')
    .select('id, user_id, name, role, active')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    return null;
  }

  const row = data as StaffRow;

  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    role: row.role,
    active: row.active,
  };
}
