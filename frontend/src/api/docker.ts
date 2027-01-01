import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Container, DockerImage, DockerVolume, DockerNetwork } from '../types';
import { apiClient } from './client';

/** Cache Docker inventory; no background polling unless explicitly enabled. */
const DOCKER_STALE_MS = 60_000;
const DOCKER_AUTO_REFRESH_MS = 60_000;

export type DockerResourceTab = 'containers' | 'images' | 'volumes' | 'networks';

// ── Response shapes (camelCase from the backend Docker router) ─────────────
interface ContainerListResponse {
  containers: Container[];
  total: number;
}
interface ImageListResponse {
  images: DockerImage[];
  total: number;
}
interface VolumeListResponse {
  volumes: DockerVolume[];
  total: number;
}
interface NetworkListResponse {
  networks: DockerNetwork[];
  total: number;
}
export interface ContainerActionResponse {
  containerName: string;
  action: string;
  success: boolean;
  message: string;
}
export interface ContainerLogsResponse {
  containerName: string;
  lines: string[];
}
export interface PruneResponse {
  resource: string;
  message: string;
}
export interface ImageRemoveResponse {
  imageRef: string;
  message: string;
}

export type ContainerAction = 'start' | 'stop' | 'restart';
export type PruneResource = 'images' | 'volumes' | 'networks' | 'containers' | 'system';

const dockerKey = (serverId: string | undefined, kind: string) =>
  ['docker', serverId ?? 'none', kind] as const;

/** Live containers on a host. Disabled until a server is selected. */
export function useContainers(
  serverId: string | undefined,
  options?: { enabled?: boolean; autoRefresh?: boolean }
) {
  return useQuery<ContainerListResponse>({
    queryKey: dockerKey(serverId, 'containers'),
    queryFn: async () => {
      const { data } = await apiClient.get<ContainerListResponse>(
        `/servers/${serverId}/docker/containers`
      );
      return data;
    },
    enabled: Boolean(serverId) && (options?.enabled ?? true),
    staleTime: DOCKER_STALE_MS,
    refetchOnWindowFocus: false,
    refetchInterval: options?.autoRefresh ? DOCKER_AUTO_REFRESH_MS : false,
  });
}

export function useImages(
  serverId: string | undefined,
  options?: { enabled?: boolean; autoRefresh?: boolean }
) {
  return useQuery<ImageListResponse>({
    queryKey: dockerKey(serverId, 'images'),
    queryFn: async () => {
      const { data } = await apiClient.get<ImageListResponse>(
        `/servers/${serverId}/docker/images`
      );
      return data;
    },
    enabled: Boolean(serverId) && (options?.enabled ?? true),
    staleTime: DOCKER_STALE_MS,
    refetchOnWindowFocus: false,
    refetchInterval: options?.autoRefresh ? DOCKER_AUTO_REFRESH_MS : false,
  });
}

export function useVolumes(
  serverId: string | undefined,
  options?: { enabled?: boolean; autoRefresh?: boolean }
) {
  return useQuery<VolumeListResponse>({
    queryKey: dockerKey(serverId, 'volumes'),
    queryFn: async () => {
      const { data } = await apiClient.get<VolumeListResponse>(
        `/servers/${serverId}/docker/volumes`
      );
      return data;
    },
    enabled: Boolean(serverId) && (options?.enabled ?? true),
    staleTime: DOCKER_STALE_MS,
    refetchOnWindowFocus: false,
    refetchInterval: options?.autoRefresh ? DOCKER_AUTO_REFRESH_MS : false,
  });
}

export function useNetworks(
  serverId: string | undefined,
  options?: { enabled?: boolean; autoRefresh?: boolean }
) {
  return useQuery<NetworkListResponse>({
    queryKey: dockerKey(serverId, 'networks'),
    queryFn: async () => {
      const { data } = await apiClient.get<NetworkListResponse>(
        `/servers/${serverId}/docker/networks`
      );
      return data;
    },
    enabled: Boolean(serverId) && (options?.enabled ?? true),
    staleTime: DOCKER_STALE_MS,
    refetchOnWindowFocus: false,
    refetchInterval: options?.autoRefresh ? DOCKER_AUTO_REFRESH_MS : false,
  });
}

/** Fetch containers, images, volumes & networks for one host in parallel (Docker page). */
export function useHostDockerInventory(
  serverId: string | undefined,
  options?: { autoRefresh?: boolean }
) {
  const enabled = Boolean(serverId);
  const autoRefresh = options?.autoRefresh ?? false;
  const containersQ = useContainers(serverId, { enabled, autoRefresh });
  const imagesQ = useImages(serverId, { enabled, autoRefresh });
  const volumesQ = useVolumes(serverId, { enabled, autoRefresh });
  const networksQ = useNetworks(serverId, { enabled, autoRefresh });

  const queries = [containersQ, imagesQ, volumesQ, networksQ];

  return {
    containers: containersQ.data?.containers ?? [],
    images: imagesQ.data?.images ?? [],
    volumes: volumesQ.data?.volumes ?? [],
    networks: networksQ.data?.networks ?? [],
    containersQ,
    imagesQ,
    volumesQ,
    networksQ,
    isInventoryReady:
      enabled && queries.every((q) => !q.isLoading && !q.isPending),
    isAnyFetching: enabled && queries.some((q) => q.isFetching),
    isAnyRefetching:
      enabled && queries.some((q) => q.isFetching && !q.isPending && !q.isLoading),
    refetchAll: () =>
      Promise.all(queries.map((q) => q.refetch())),
  };
}

/** Start/stop/restart a container, then refresh that host's container list. */
export function useContainerAction(serverId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, action }: { name: string; action: ContainerAction }) => {
      const { data } = await apiClient.post<ContainerActionResponse>(
        `/servers/${serverId}/docker/containers/${encodeURIComponent(name)}/action`,
        { action }
      );
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dockerKey(serverId, 'containers') });
    },
  });
}

/** Purge (docker rm -f) a container — Admin only on the server. */
export function useRemoveContainer(serverId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (name: string) => {
      const { data } = await apiClient.delete<ContainerActionResponse>(
        `/servers/${serverId}/docker/containers/${encodeURIComponent(name)}`
      );
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dockerKey(serverId, 'containers') });
    },
  });
}

/** Remove a single image by id or repository:tag — Admin only. */
export function useRemoveImage(serverId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (imageRef: string) => {
      const { data } = await apiClient.delete<ImageRemoveResponse>(
        `/servers/${serverId}/docker/images/${encodeURIComponent(imageRef)}`
      );
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: dockerKey(serverId, 'images') });
    },
  });
}

/** Prune a Docker resource class — Admin only on the server. */
export function usePrune(serverId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (resource: PruneResource) => {
      const { data } = await apiClient.post<PruneResponse>(
        `/servers/${serverId}/docker/prune`,
        { resource }
      );
      return data;
    },
    onSuccess: (_data, resource) => {
      queryClient.invalidateQueries({ queryKey: dockerKey(serverId, resource) });
      queryClient.invalidateQueries({ queryKey: dockerKey(serverId, 'containers') });
    },
  });
}

/** Fetch a tail of container logs on demand (imperative). */
export async function fetchContainerLogs(
  serverId: string,
  containerName: string,
  tail = 200
): Promise<ContainerLogsResponse> {
  const { data } = await apiClient.get<ContainerLogsResponse>(
    `/servers/${serverId}/docker/containers/${encodeURIComponent(containerName)}/logs`,
    { params: { tail } }
  );
  return data;
}

type DockerResourceKind = 'containers' | 'images' | 'volumes' | 'networks';

const DOCKER_KINDS: DockerResourceKind[] = ['containers', 'images', 'volumes', 'networks'];

/** Live Docker inventory aggregated across multiple linked servers (DevOps console). */
export function useMultiServerDockerResources(
  serverIds: string[],
  options?: { enabled?: boolean; autoRefresh?: boolean }
) {
  const ids = [...new Set(serverIds.filter(Boolean))];
  const enabled = (options?.enabled ?? true) && ids.length > 0;
  const autoRefresh = options?.autoRefresh ?? false;

  const queries = useQueries({
    queries: ids.flatMap((serverId) =>
      DOCKER_KINDS.map((kind) => ({
        queryKey: dockerKey(serverId, kind),
        queryFn: async () => {
          if (kind === 'containers') {
            const { data } = await apiClient.get<ContainerListResponse>(
              `/servers/${serverId}/docker/containers`
            );
            return { serverId, kind, items: data.containers };
          }
          if (kind === 'images') {
            const { data } = await apiClient.get<ImageListResponse>(
              `/servers/${serverId}/docker/images`
            );
            return { serverId, kind, items: data.images };
          }
          if (kind === 'volumes') {
            const { data } = await apiClient.get<VolumeListResponse>(
              `/servers/${serverId}/docker/volumes`
            );
            return { serverId, kind, items: data.volumes };
          }
          const { data } = await apiClient.get<NetworkListResponse>(
            `/servers/${serverId}/docker/networks`
          );
          return { serverId, kind, items: data.networks };
        },
        enabled,
        staleTime: DOCKER_STALE_MS,
        refetchOnWindowFocus: false,
        refetchInterval: autoRefresh ? DOCKER_AUTO_REFRESH_MS : (false as const),
      }))
    ),
  });

  const containers: Container[] = [];
  const images: DockerImage[] = [];
  const volumes: DockerVolume[] = [];
  const networks: DockerNetwork[] = [];

  for (const query of queries) {
    if (!query.data) continue;
    const items = query.data.items as unknown[];
    if (query.data.kind === 'containers') containers.push(...(items as Container[]));
    if (query.data.kind === 'images') images.push(...(items as DockerImage[]));
    if (query.data.kind === 'volumes') volumes.push(...(items as DockerVolume[]));
    if (query.data.kind === 'networks') networks.push(...(items as DockerNetwork[]));
  }

  const isPending = enabled && queries.some((q) => q.isPending);
  const isLoading = enabled && queries.some((q) => q.isLoading);
  const isFetching = enabled && queries.some((q) => q.isFetching);
  const isRefetching = enabled && isFetching && !isPending;
  const isError = queries.some((q) => q.isError);
  const error = queries.find((q) => q.isError)?.error;

  return {
    containers,
    images,
    volumes,
    networks,
    isPending,
    isLoading,
    isFetching,
    isRefetching,
    isError,
    error,
  };
}
