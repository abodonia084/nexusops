import { useQuery } from '@tanstack/react-query';
import { AuditLog } from '../types';
import { apiClient } from './client';

export interface AuditLogListResponse {
  logs: AuditLog[];
  total: number;
  actions: string[];
  services: string[];
}

export type AuditSortBy = 'timestamp' | 'action' | 'username' | 'resource';
export type AuditSortDir = 'asc' | 'desc';

export interface AuditLogQueryParams {
  query?: string;
  action?: string;
  service?: string;
  fromDate?: string;
  toDate?: string;
  sortBy?: AuditSortBy;
  sortDir?: AuditSortDir;
  limit?: number;
  offset?: number;
}

const AUDIT_KEY = ['audit-logs'] as const;

export function useAuditLogs(params?: AuditLogQueryParams) {
  return useQuery<AuditLogListResponse>({
    queryKey: [...AUDIT_KEY, params ?? {}],
    queryFn: async () => {
      const { data } = await apiClient.get<AuditLogListResponse>('/audit-logs', {
        params: {
          query: params?.query || undefined,
          action: params?.action || undefined,
          service: params?.service || undefined,
          fromDate: params?.fromDate || undefined,
          toDate: params?.toDate || undefined,
          sortBy: params?.sortBy ?? 'timestamp',
          sortDir: params?.sortDir ?? 'desc',
          limit: params?.limit ?? 50,
          offset: params?.offset ?? 0,
        },
      });
      return data;
    },
  });
}
