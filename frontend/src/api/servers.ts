import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Server } from '../types';
import { apiClient } from './client';

interface ServerCreatePayload {
  name: string;
  description?: string;
  hostname: string;
  ipAddress: string;
  sshPort: number;
  sshUsername: string;
  sshPrivateKey: string;
  environment: string;
  tags?: string[];
}

export interface ServerUpdatePayload {
  name?: string;
  description?: string;
  hostname?: string;
  ipAddress?: string;
  sshPort?: number;
  sshUsername?: string;
  sshPrivateKey?: string;
  environment?: string;
  tags?: string[];
}

interface ServerListResponse {
  servers: Server[];
  total: number;
}

interface SshTestResponse {
  serverId: string;
  sshConnected: boolean;
  latencyMs: number;
  dockerInstalled: boolean;
  status: string;
}

const SERVERS_KEY = ['servers'] as const;

export function useServers() {
  return useQuery<ServerListResponse>({
    queryKey: SERVERS_KEY,
    queryFn: async () => {
      const { data } = await apiClient.get<ServerListResponse>('/servers');
      return data;
    },
  });
}

export function useCreateServer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: ServerCreatePayload) => {
      const { data } = await apiClient.post<Server>('/servers', payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SERVERS_KEY });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
  });
}

export function useDeleteServer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (serverId: string) => {
      await apiClient.delete(`/servers/${serverId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SERVERS_KEY });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
  });
}

export function useUpdateServer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: ServerUpdatePayload }) => {
      const { data } = await apiClient.put<Server>(`/servers/${id}`, payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SERVERS_KEY });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
  });
}

export function useTestSsh() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (serverId: string) => {
      const { data } = await apiClient.post<SshTestResponse>(
        `/servers/${serverId}/test-ssh`
      );
      return data;
    },
    // A failed test also changes the stored status, so refresh either way.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: SERVERS_KEY });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
  });
}
