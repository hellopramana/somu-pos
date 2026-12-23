export type StaffRole = 'owner' | 'operator';

export interface StaffRecord {
  id: string;
  userId: string;
  name: string;
  role: StaffRole;
  active: boolean;
}

export type StaffAccessDeniedReason = 'no_staff_record' | 'inactive_staff';

export type StaffAccessResult =
  | { allowed: true; staff: StaffRecord }
  | { allowed: false; reason: StaffAccessDeniedReason };

export function evaluateStaffAccess(
  record: StaffRecord | null | undefined,
): StaffAccessResult {
  if (!record) {
    return { allowed: false, reason: 'no_staff_record' };
  }

  if (!record.active) {
    return { allowed: false, reason: 'inactive_staff' };
  }

  return { allowed: true, staff: record };
}

export function hasRole(staff: StaffRecord, role: StaffRole): boolean {
  return staff.role === role;
}

export function roleLabel(role: StaffRole): string {
  return role === 'owner' ? 'Pemilik' : 'Operator';
}

export function staffAccessMessage(reason: StaffAccessDeniedReason): string {
  if (reason === 'inactive_staff') {
    return 'Akun Anda bukan staf aktif. Hubungi pemilik Brand.';
  }

  return 'Akun Anda belum terdaftar sebagai staf aktif. Hubungi pemilik Brand.';
}
