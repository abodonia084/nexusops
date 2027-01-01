import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { User, UserRole } from '../types';
import { apiClient } from './client';
import { useAuthStore } from '../store/useAuthStore';

export interface UserListResponse {
  users: User[];
  total: number;
}

export interface UserCreatePayload {
  username: string;
  email: string;
  password: string;
  role: UserRole;
}

const USERS_KEY = ['users'] as const;

export function useUsers() {
  return useQuery<UserListResponse>({
    queryKey: USERS_KEY,
    queryFn: async () => {
      const { data } = await apiClient.get<UserListResponse>('/users');
      return data;
    },
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: UserCreatePayload) => {
      const { data } = await apiClient.post<User>('/users', payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: USERS_KEY });
    },
  });
}

export function useDeactivateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      const { data } = await apiClient.patch<User>(`/users/${userId}/deactivate`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: USERS_KEY });
    },
  });
}

export function useUpdateUserRole() {
  const queryClient = useQueryClient();
  const refreshSession = useAuthStore((state) => state.refreshSession);
  const currentUser = useAuthStore((state) => state.user);

  return useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: UserRole }) => {
      const { data } = await apiClient.patch<User>(`/users/${userId}/role`, { role });
      return data;
    },
    onSuccess: async (updated) => {
      queryClient.invalidateQueries({ queryKey: USERS_KEY });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
      if (currentUser && updated.id === currentUser.id) {
        await refreshSession();
      }
    },
  });
}

export function useResetUserPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, password }: { userId: string; password: string }) => {
      const { data } = await apiClient.patch<User>(`/users/${userId}/password`, { password });
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: USERS_KEY });
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
  });
}
