import { useQuery } from '@tanstack/react-query';
import { AlertIncident, AuditLog, Deployment, Server } from '../types';
import { apiClient } from './client';

export interface DashboardCounts {
  totalServers: number;
  healthyServers: number;
  criticalServers: number;
  totalApplications: number;
  runningDeployments: number;
  successfulDeployments: number;
  totalDeployments: number;
  openIncidents: number;
}

export interface DashboardSummaryResponse {
  counts: DashboardCounts;
  aggregateCpu: number;
  aggregateRam: number;
  aggregateDisk: number;
  servers: Server[];
  recentDeployments: Deployment[];
  activeIncidents: ApiDashboardIncident[];
  recentAuditLogs: AuditLog[];
}

interface ApiDashboardIncident {
  id: string;
  ruleName: string;
  severity: 'Warning' | 'Critical';
  resource: string;
  message: string;
  isResolved: boolean;
  resolvedAt?: string;
  createdAt: string;
}

const DASHBOARD_KEY = ['dashboard-summary'] as const;

function mapIncident(i: ApiDashboardIncident): AlertIncident {
  return {
    id: i.id,
    ruleName: i.ruleName,
    severity: i.severity,
    resource: i.resource,
    message: i.message,
    isResolved: i.isResolved,
    resolvedAt: i.resolvedAt,
    createdAt: i.createdAt,
  };
}

export function useDashboardSummary() {
  return useQuery({
    queryKey: DASHBOARD_KEY,
    queryFn: async () => {
      const { data } = await apiClient.get<DashboardSummaryResponse>('/dashboard/summary');
      return {
        ...data,
        activeIncidents: data.activeIncidents.map(mapIncident),
      };
    },
  });
}
