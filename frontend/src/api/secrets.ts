import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';

export type VariableType = 'Normal' | 'Secret';

export interface SecretResponse {
  id: string;
  applicationId: string;
  environment: string;
  key: string;
  value: string; // masked placeholder for Secret type; plaintext for Normal
  type: VariableType;
  isEncrypted: boolean;
  createdAt: string;
}

export interface SecretListResponse {
  variables: SecretResponse[];
  total: number;
}

export interface SecretCreatePayload {
  applicationId: string;
  environment: string;
  key: string;
  value: string;
  type: VariableType;
}

export interface SecretUpdatePayload {
  value?: string;
  type?: VariableType;
}

export interface SecretRevealResponse {
  id: string;
  key: string;
  value: string;
}

const SECRETS_KEY = 'secrets';

export function useSecrets(params: { applicationId?: string; environment?: string }) {
  const { applicationId, environment } = params;
  return useQuery<SecretListResponse>({
    queryKey: [SECRETS_KEY, applicationId, environment],
    queryFn: async () => {
      const { data } = await apiClient.get<SecretListResponse>('/secrets', {
        params: { applicationId, environment },
      });
      return data;
    },
    enabled: Boolean(applicationId && environment),
  });
}

export function useCreateSecret() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: SecretCreatePayload) => {
      const { data } = await apiClient.post<SecretResponse>('/secrets', payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [SECRETS_KEY] });
    },
  });
}

export function useUpdateSecret() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: SecretUpdatePayload }) => {
      const { data } = await apiClient.put<SecretResponse>(`/secrets/${id}`, payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [SECRETS_KEY] });
    },
  });
}

export function useDeleteSecret() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/secrets/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [SECRETS_KEY] });
    },
  });
}

export function useRevealSecret() {
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await apiClient.get<SecretRevealResponse>(`/secrets/${id}/reveal`);
      return data;
    },
  });
}
