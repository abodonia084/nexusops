import { describe, expect, it } from 'vitest';
import { useCreateUser, useDeactivateUser, useResetUserPassword, useUsers, useUpdateUserRole } from './users';

describe('users API hooks', () => {
  it('exports lifecycle hooks', () => {
    expect(typeof useUsers).toBe('function');
    expect(typeof useUpdateUserRole).toBe('function');
    expect(typeof useCreateUser).toBe('function');
    expect(typeof useDeactivateUser).toBe('function');
    expect(typeof useResetUserPassword).toBe('function');
  });
});
