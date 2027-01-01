import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertRule, AlertIncident } from '../types';
import { apiClient } from './client';

interface AlertRuleListResponse {
  rules: AlertRule[];
  total: number;
}

interface AlertIncidentListResponse {
  incidents: ApiAlertIncident[];
  total: number;
}

/** Raw incident shape from API (uses createdAt). */
interface ApiAlertIncident {
  id: string;
  ruleId?: string;
  ruleName: string;
  severity: 'Warning' | 'Critical';
  resource: string;
  message: string;
  isResolved: boolean;
  resolvedAt?: string;
  createdAt: string;
}

export interface NotificationChannelsStatus {
  slack: boolean;
  teams: boolean;
  email: boolean;
}

export interface AlertRuleCreatePayload {
  name: string;
  metric: AlertRule['metric'];
  threshold: number;
  comparison: AlertRule['comparison'];
  durationMinutes?: number;
  channels: AlertRule['channels'];
  isEnabled?: boolean;
}

export interface AlertRuleUpdatePayload {
  name?: string;
  metric?: AlertRule['metric'];
  threshold?: number;
  comparison?: AlertRule['comparison'];
  durationMinutes?: number;
  channels?: AlertRule['channels'];
  isEnabled?: boolean;
}

const RULES_KEY = 'alert-rules';
const INCIDENTS_KEY = 'alert-incidents';
const CHANNELS_KEY = 'notification-channels';

function mapIncident(i: ApiAlertIncident): AlertIncident {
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

export function useAlertRules() {
  return useQuery<AlertRuleListResponse>({
    queryKey: [RULES_KEY],
    queryFn: async () => {
      const { data } = await apiClient.get<AlertRuleListResponse>('/alerts/rules');
      return data;
    },
  });
}

export function useIncidents(resolved?: boolean, options?: { enabled?: boolean }) {
  return useQuery<{ incidents: AlertIncident[]; total: number }>({
    queryKey: [INCIDENTS_KEY, resolved],
    enabled: options?.enabled ?? true,
    queryFn: async () => {
      const { data } = await apiClient.get<AlertIncidentListResponse>('/alerts/incidents', {
        params: resolved === undefined ? {} : { resolved },
      });
      return {
        incidents: data.incidents.map(mapIncident),
        total: data.total,
      };
    },
  });
}

export function useOpenIncidentCount() {
  const { data } = useIncidents(false);
  return data?.incidents.filter((i) => !i.isResolved).length ?? 0;
}

export function useNotificationChannels() {
  return useQuery<NotificationChannelsStatus>({
    queryKey: [CHANNELS_KEY],
    queryFn: async () => {
      const { data } = await apiClient.get<NotificationChannelsStatus>(
        '/alerts/notification-channels'
      );
      return data;
    },
  });
}

export function useCreateAlertRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: AlertRuleCreatePayload) => {
      const { data } = await apiClient.post<AlertRule>('/alerts/rules', payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RULES_KEY] });
    },
  });
}

export function useUpdateAlertRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: AlertRuleUpdatePayload }) => {
      const { data } = await apiClient.put<AlertRule>(`/alerts/rules/${id}`, payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RULES_KEY] });
    },
  });
}

export function useDeleteAlertRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/alerts/rules/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RULES_KEY] });
    },
  });
}

export function useToggleAlertRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await apiClient.patch<AlertRule>(`/alerts/rules/${id}/toggle`);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [RULES_KEY] });
    },
  });
}

export function useResolveIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data } = await apiClient.patch<ApiAlertIncident>(`/alerts/incidents/${id}/resolve`);
      return mapIncident(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [INCIDENTS_KEY] });
    },
  });
}
