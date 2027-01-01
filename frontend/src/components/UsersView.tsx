import { FormEvent, useState } from 'react';
import { UserRole } from '../types';
import { useAuthStore } from '../store/useAuthStore';
import {
  useCreateUser,
  useDeactivateUser,
  useResetUserPassword,
  useUpdateUserRole,
  useUsers,
} from '../api/users';
import { KeyRound, ShieldCheck, UserPlus, UserX } from 'lucide-react';

interface UsersViewProps {
  currentUserRole: UserRole;
}

const ROLES: UserRole[] = ['Admin', 'DevOps', 'Developer', 'Viewer'];

function extractErrorDetail(err: unknown, fallback: string): string {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const response = (err as { response?: { data?: { detail?: string } } }).response;
    if (typeof response?.data?.detail === 'string') {
      return response.data.detail;
    }
  }
  return fallback;
}

export default function UsersView({ currentUserRole }: UsersViewProps) {
  const currentUser = useAuthStore((state) => state.user);
  const { data, isLoading, isError } = useUsers();
  const createUser = useCreateUser();
  const updateRole = useUpdateUserRole();
  const resetPassword = useResetUserPassword();
  const deactivateUser = useDeactivateUser();

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [resetTarget, setResetTarget] = useState<{ id: string; username: string } | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [createForm, setCreateForm] = useState({
    username: '',
    email: '',
    password: '',
    role: 'Viewer' as UserRole,
  });

  const users = data?.users ?? [];
  const canManage = currentUserRole === 'Admin';
  const busy = createUser.isPending || updateRole.isPending || resetPassword.isPending || deactivateUser.isPending;

  const roleLabels: Record<UserRole, string> = {
    Admin: 'Root Administrator',
    DevOps: 'DevOps Specialist',
    Developer: 'Software Engineer',
    Viewer: 'Guest Auditor',
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    try {
      await updateRole.mutateAsync({ userId, role });
      alert(`Role updated to ${role}.`);
    } catch (err) {
      alert(extractErrorDetail(err, 'Failed to update user role.'));
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await createUser.mutateAsync(createForm);
      setShowCreateModal(false);
      setCreateForm({ username: '', email: '', password: '', role: 'Viewer' });
      alert('User created successfully.');
    } catch (err) {
      alert(extractErrorDetail(err, 'Failed to create user.'));
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await resetPassword.mutateAsync({ userId: resetTarget.id, password: newPassword });
      setResetTarget(null);
      setNewPassword('');
      alert(`Password reset for ${resetTarget.username}.`);
    } catch (err) {
      alert(extractErrorDetail(err, 'Failed to reset password.'));
    }
  };

  const handleDeactivate = async (userId: string, username: string) => {
    if (!window.confirm(`Deactivate user "${username}"? Their sessions will be invalidated.`)) return;
    try {
      await deactivateUser.mutateAsync(userId);
      alert(`User "${username}" deactivated.`);
    } catch (err) {
      alert(extractErrorDetail(err, 'Failed to deactivate user.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight">Team & Access Control</h2>
          <p className="text-xs text-slate-400 mt-1">
            Manage workspace users, roles, and credentials. Changes are audited server-side.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            disabled={busy}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            Add user
          </button>
        )}
      </div>

      <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl">
        <div className="flex items-center gap-2 text-indigo-400 font-semibold text-xs uppercase tracking-wider mb-2">
          <ShieldCheck className="h-4 w-4" />
          <span>RBAC overview</span>
        </div>
        <p className="text-xs text-slate-400">
          Administrators can create users, reset passwords, change roles, and deactivate accounts.
        </p>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-200">
          User directory ({isLoading ? '…' : users.length})
        </h3>

        {isLoading && (
          <p className="text-xs font-mono text-slate-500 py-4 text-center">Loading user directory…</p>
        )}

        {isError && (
          <p className="text-xs font-mono text-rose-400 py-4 text-center">Failed to load user directory.</p>
        )}

        {!isLoading && !isError && (
          <div className="overflow-x-auto rounded-xl border border-slate-800/80">
            <table className="w-full border-collapse text-left text-xs bg-slate-950/20">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/50 text-slate-400 font-mono text-[9px] uppercase font-bold tracking-wider">
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  {canManage && <th className="py-3 px-4">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-300">
                {users.map((usr) => {
                  const isCurrentUser = currentUser?.id === usr.id;

                  return (
                    <tr key={usr.id} className="hover:bg-slate-950/20 transition">
                      <td className="py-3 px-4 font-semibold text-slate-200">
                        <span className="inline-flex items-center gap-2">
                          {usr.username}
                          {isCurrentUser && (
                            <span className="px-1.5 py-0.5 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-[8px] font-mono rounded uppercase">
                              you
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-indigo-400">{usr.email}</td>
                      <td className="py-3 px-4">
                        {canManage ? (
                          <select
                            value={usr.role}
                            disabled={busy || (isCurrentUser && usr.role === 'Admin')}
                            onChange={(e) => handleRoleChange(usr.id, e.target.value as UserRole)}
                            className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-[11px] font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
                          >
                            {ROLES.map((role) => (
                              <option key={role} value={role}>
                                {roleLabels[role]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-mono text-slate-300">{roleLabels[usr.role]}</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                            usr.isActive
                              ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/15'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {usr.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      {canManage && (
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={busy || !usr.isActive}
                              onClick={() => {
                                setResetTarget({ id: usr.id, username: usr.username });
                                setNewPassword('');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-40 text-[10px] font-mono"
                            >
                              <KeyRound className="h-3 w-3" />
                              Reset password
                            </button>
                            {!isCurrentUser && usr.isActive && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeactivate(usr.id, usr.username)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 text-[10px] font-mono"
                              >
                                <UserX className="h-3 w-3" />
                                Deactivate
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!canManage && (
          <p className="text-[11px] font-mono text-slate-500">
            User management is restricted to Administrators.
          </p>
        )}
      </div>

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-950/80" onClick={() => setShowCreateModal(false)} />
          <form
            onSubmit={handleCreateUser}
            className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-sm font-semibold text-slate-100">Create user</h3>
            <label className="block text-[10px] font-mono uppercase text-slate-400">
              Username
              <input
                required
                minLength={3}
                value={createForm.username}
                onChange={(e) => setCreateForm((f) => ({ ...f, username: e.target.value }))}
                className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200"
              />
            </label>
            <label className="block text-[10px] font-mono uppercase text-slate-400">
              Email
              <input
                required
                type="email"
                value={createForm.email}
                onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200"
              />
            </label>
            <label className="block text-[10px] font-mono uppercase text-slate-400">
              Password
              <input
                required
                minLength={8}
                type="password"
                value={createForm.password}
                onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200"
              />
            </label>
            <label className="block text-[10px] font-mono uppercase text-slate-400">
              Role
              <select
                value={createForm.role}
                onChange={(e) => setCreateForm((f) => ({ ...f, role: e.target.value as UserRole }))}
                className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200"
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {roleLabels[role]}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-3 py-2 text-xs text-slate-400 hover:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createUser.isPending}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
              >
                Create user
              </button>
            </div>
          </form>
        </div>
      )}

      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-950/80"
            onClick={() => {
              setResetTarget(null);
              setNewPassword('');
            }}
          />
          <form
            onSubmit={handleResetPassword}
            className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-sm font-semibold text-slate-100">Reset password</h3>
            <p className="text-xs text-slate-400">
              Set a new password for <strong className="text-slate-200">{resetTarget.username}</strong>.
              Active sessions will be invalidated.
            </p>
            <label className="block text-[10px] font-mono uppercase text-slate-400">
              New password
              <input
                required
                minLength={8}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1 w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setResetTarget(null);
                  setNewPassword('');
                }}
                className="px-3 py-2 text-xs text-slate-400 hover:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetPassword.isPending}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
              >
                Reset password
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
