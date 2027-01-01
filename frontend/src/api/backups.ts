import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BackupItem } from '../types';
import { apiClient } from './client';

export interface BackupListResponse {
  backups: BackupItem[];
  total: number;
}

export interface BackupTriggerPayload {
  applicationId: string;
  serverId?: string;
  type: 'Application' | 'Database';
  databaseName?: string;
}

const BACKUPS_KEY = ['backups'] as const;

export function useBackups(params?: { applicationId?: string }) {
  const applicationId = params?.applicationId;
  return useQuery<BackupListResponse>({
    queryKey: [...BACKUPS_KEY, applicationId ?? 'all'],
    queryFn: async () => {
      const { data } = await apiClient.get<BackupListResponse>('/backups', {
        params: applicationId ? { applicationId } : undefined,
      });
      return data;
    },
  });
}

export function useTriggerBackup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: BackupTriggerPayload) => {
      const { data } = await apiClient.post<BackupItem>('/backups/trigger', payload);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: BACKUPS_KEY });
    },
  });
}

/** Download backup artifact bytes (Admin/DevOps). */
export async function downloadBackup(backupId: string): Promise<void> {
  const response = await apiClient.get(`/backups/${backupId}/download`, {
    responseType: 'blob',
  });
  const disposition = response.headers['content-disposition'] as string | undefined;
  const match = disposition?.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? `backup-${backupId.slice(0, 8)}.bin`;
  const url = URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
