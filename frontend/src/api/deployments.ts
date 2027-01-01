import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';
import { useAuthStore } from '../store/useAuthStore';

export type DeploymentStatus = 'Pending' | 'Running' | 'Success' | 'Failed' | 'Rolled Back';
export type GitRefType = 'branch' | 'tag' | 'commit' | 'rollback';

export interface DeploymentResponse {
  id: string;
  applicationId: string;
  applicationName: string;
  serverId: string;
  serverName: string;
  environment: string;
  status: DeploymentStatus;
  gitRefType: GitRefType;
  gitRefValue: string;
  commitHash: string;
  commitMessage?: string | null;
  author?: string | null;
  durationMs: number;
  deployedBy: string;
  timestamp: string;
}

export interface DeploymentListResponse {
  deployments: DeploymentResponse[];
  total: number;
}

export interface DeploymentTriggerPayload {
  applicationId: string;
  serverId: string;
  environment: string;
  gitRefType: GitRefType;
  gitRefValue: string;
}

export interface DeploymentTriggerResponse {
  deploymentId: string;
  status: DeploymentStatus;
  logStreamUrl: string;
}

const DEPLOYMENTS_KEY = 'deployments';

export function useDeployments(params?: { applicationId?: string }) {
  const applicationId = params?.applicationId;
  return useQuery<DeploymentListResponse>({
    queryKey: [DEPLOYMENTS_KEY, applicationId ?? 'all'],
    queryFn: async () => {
      const { data } = await apiClient.get<DeploymentListResponse>('/deployments', {
        params: applicationId ? { applicationId } : undefined,
      });
      return data;
    },
  });
}

export function useTriggerDeployment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: DeploymentTriggerPayload) => {
      const { data } = await apiClient.post<DeploymentTriggerResponse>(
        '/deployments/trigger',
        payload
      );
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [DEPLOYMENTS_KEY] });
    },
  });
}

export function useTriggerRollback() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (targetDeploymentId: string) => {
      const { data } = await apiClient.post<DeploymentTriggerResponse>(
        '/deployments/rollback',
        { targetDeploymentId }
      );
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [DEPLOYMENTS_KEY] });
    },
  });
}

/** Resolve WebSocket base URL from VITE_API_BASE_URL (absolute or same-origin /api/v1). */
export function wsBaseUrl(): string {
  const base = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1';
  if (base.startsWith('/')) {
    const proto = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = typeof window !== 'undefined' ? window.location.host : '127.0.0.1:3000';
    return `${proto}//${host}${base}`;
  }
  return base.replace(/^http/, 'ws');
}

export interface DeploymentLogState {
  lines: string[];
  status: DeploymentStatus | null;
  isStreaming: boolean;
}

/**
 * Live pipeline-log WebSocket hook — the first WS client in the app.
 *
 * Opens `ws://…/deployments/logs/ws/{id}?token=…` when `deploymentId` is set,
 * appends each frame to `lines`, and closes on the terminal `[STATUS] …` frame.
 * Pass `null` to tear the socket down (e.g. when the live panel is dismissed).
 */
export function useDeploymentLogs(deploymentId: string | null): DeploymentLogState {
  const [lines, setLines] = useState<string[]>([]);
  const [status, setStatus] = useState<DeploymentStatus | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!deploymentId) return;

    setLines([]);
    setStatus(null);
    setIsStreaming(true);

    const token = useAuthStore.getState().accessToken ?? '';
    const url = `${wsBaseUrl()}/deployments/logs/ws/${deploymentId}?token=${encodeURIComponent(token)}`;
    const socket = new WebSocket(url);
    socketRef.current = socket;

    socket.onmessage = (event) => {
      const text = String(event.data);
      const terminal = text.match(/^\[STATUS\]\s+(.+)$/);
      if (terminal) {
        setStatus(terminal[1].trim() as DeploymentStatus);
        setIsStreaming(false);
        return;
      }
      setLines((prev) => [...prev, text]);
    };
    socket.onerror = () => {
      setLines((prev) => [...prev, '[CLIENT] WebSocket error — stream interrupted.']);
    };
    socket.onclose = () => {
      setIsStreaming(false);
    };

    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [deploymentId]);

  return { lines, status, isStreaming };
}
