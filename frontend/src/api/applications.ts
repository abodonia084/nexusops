import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';
import { useServers } from './servers';

export interface ApplicationCreatePayload {
  name: string;
  description?: string;
  repositoryUrl: string;
  applicationType: string;
  defaultBranch?: string;
  dockerfileLocation?: string;
  buildCommand?: string;
  startCommand?: string;
  healthCheckUrl?: string;
  publishedPort?: number;
  containerPort?: number;
  deployStrategy?: string;
  composeConfig?: Record<string, unknown>;
  artifactConfig?: Record<string, unknown>;
  tags?: string[];
  environments: string[];
  serverIds: string[];
}

export interface ApplicationUpdatePayload {
  name?: string;
  description?: string;
  repositoryUrl?: string;
  applicationType?: string;
  defaultBranch?: string;
  dockerfileLocation?: string;
  buildCommand?: string;
  startCommand?: string;
  healthCheckUrl?: string;
  publishedPort?: number;
  containerPort?: number;
  deployStrategy?: string;
  composeConfig?: Record<string, unknown>;
  artifactConfig?: Record<string, unknown>;
  tags?: string[];
  environments?: string[];
  serverIds?: string[];
}

export interface ApplicationResponse {
  id: string;
  name: string;
  description?: string | null;
  repositoryUrl: string;
  applicationType: string;
  defaultBranch: string;
  dockerfileLocation?: string | null;
  buildCommand?: string | null;
  startCommand?: string | null;
  healthCheckUrl?: string | null;
  publishedPort?: number | null;
  containerPort?: number | null;
  deployStrategy?: string;
  composeConfig?: Record<string, unknown> | null;
  artifactConfig?: Record<string, unknown> | null;
  tags: string[];
  environments: string[];
  serverIds: string[];
  createdAt: string;
}

export interface ApplicationListResponse {
  applications: ApplicationResponse[];
  total: number;
}

const APPLICATIONS_KEY = ['applications'] as const;

export function useApplications() {
  return useQuery<ApplicationListResponse>({
    queryKey: APPLICATIONS_KEY,
    queryFn: async () => {
      const { data } = await apiClient.get<ApplicationListResponse>('/applications');
      return data;
    },
  });
}

/**
 * The application form needs the live server list to populate its server-picker
 * grid. Re-exported here so views can pull both from one module if preferred.
 */
export function useApplicationServers() {
  return useServers();
}

export function useCreateApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: ApplicationCreatePayload) => {
      const { data } = await apiClient.post<ApplicationResponse>('/applications', payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_KEY });
    },
  });
}

export function useUpdateApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: ApplicationUpdatePayload }) => {
      const { data } = await apiClient.put<ApplicationResponse>(`/applications/${id}`, payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_KEY });
    },
  });
}

export function useDeleteApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (applicationId: string) => {
      await apiClient.delete(`/applications/${applicationId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_KEY });
    },
  });
}
