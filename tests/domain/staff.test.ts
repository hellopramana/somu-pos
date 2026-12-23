import { describe, expect, it } from 'vitest';
import {
  evaluateStaffAccess,
  hasRole,
  roleLabel,
  staffAccessMessage,
  type StaffRecord,
} from '../../src/lib/domain/staff';

const activeOwner: StaffRecord = {
  id: 'staff-1',
  userId: 'user-1',
  name: 'Pemilik',
  role: 'owner',
  active: true,
};

const activeOperator: StaffRecord = {
  id: 'staff-2',
  userId: 'user-2',
  name: 'Operator',
  role: 'operator',
  active: true,
};

describe('evaluateStaffAccess', () => {
  it('menolak akun tanpa baris staf', () => {
    expect(evaluateStaffAccess(null)).toEqual({
      allowed: false,
      reason: 'no_staff_record',
    });
  });

  it('menolak baris staf yang tidak aktif', () => {
    expect(evaluateStaffAccess({ ...activeOwner, active: false })).toEqual({
      allowed: false,
      reason: 'inactive_staff',
    });
  });

  it('mengizinkan staf aktif dan mengembalikan datanya', () => {
    expect(evaluateStaffAccess(activeOwner)).toEqual({
      allowed: true,
      staff: activeOwner,
    });
  });

  it('mengizinkan semua peran selama staf aktif', () => {
    expect(evaluateStaffAccess(activeOperator).allowed).toBe(true);
  });
});

describe('hasRole', () => {
  it('memeriksa peran staf', () => {
    expect(hasRole(activeOwner, 'owner')).toBe(true);
    expect(hasRole(activeOwner, 'operator')).toBe(false);
    expect(hasRole(activeOperator, 'operator')).toBe(true);
  });
});

describe('roleLabel', () => {
  it('memberi label peran dalam bahasa Indonesia', () => {
    expect(roleLabel('owner')).toBe('Pemilik');
    expect(roleLabel('operator')).toBe('Operator');
  });
});

describe('staffAccessMessage', () => {
  it('memberi pesan penolakan yang jelas dalam bahasa Indonesia', () => {
    expect(staffAccessMessage('no_staff_record')).toContain('staf aktif');
    expect(staffAccessMessage('inactive_staff')).toContain('staf aktif');
  });
});
