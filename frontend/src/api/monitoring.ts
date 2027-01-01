import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from './client';
import { Server } from '../types';

type ServerMetrics = Server['metrics'];

export interface ServerMetricSnapshot {
  serverId: string;
  serverName: string;
  hostname: string;
  environment: string;
  status: string;
  metrics: ServerMetrics;
  latencyMs: number;
  failureRatePct: number;
  collectedAt: string | null;
}

export interface MonitoringOverview {
  servers: ServerMetricSnapshot[];
  aggregateCpu: number;
  aggregateRam: number;
  aggregateDisk: number;
  openIncidents: number;
}

export interface MetricsCollectResponse {
  serverId: string;
  metrics: ServerMetrics;
  latencyMs: number;
  failureRatePct: number;
  incidentsCreated: number;
  message: string;
}

const MONITORING_KEY = 'monitoring';

export function useMonitoringOverview() {
  return useQuery<MonitoringOverview>({
    queryKey: [MONITORING_KEY, 'overview'],
    queryFn: async () => {
      const { data } = await apiClient.get<MonitoringOverview>('/monitoring/overview');
      return data;
    },
  });
}

export function useMetricsHistory(serverId: string | undefined, hours = 24) {
  return useQuery<MetricHistoryResponse>({
    queryKey: [MONITORING_KEY, 'history', serverId ?? 'none', hours],
    queryFn: async () => {
      const { data } = await apiClient.get<MetricHistoryResponse>(
        `/monitoring/servers/${serverId}/metrics/history`,
        { params: { hours } }
      );
      return data;
    },
    enabled: Boolean(serverId),
  });
}

export interface MetricHistoryPoint {
  id: string;
  serverId: string;
  cpu: number;
  ram: number;
  disk: number;
  latencyMs: number;
  failureRatePct: number;
  collectedAt: string;
}

export interface MetricHistoryResponse {
  serverId: string;
  points: MetricHistoryPoint[];
  total: number;
}

export function useCollectServerMetrics() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (serverId: string) => {
      const { data } = await apiClient.post<MetricsCollectResponse>(
        `/monitoring/servers/${serverId}/collect`
      );
      return data;
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: [MONITORING_KEY] });
      queryClient.invalidateQueries({ queryKey: ['servers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['alert-incidents'] });
    },
  });
}
