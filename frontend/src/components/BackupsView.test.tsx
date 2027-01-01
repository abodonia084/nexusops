import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BackupsView from './BackupsView';

vi.mock('../api/applications', () => ({
  useApplications: () => ({ data: { applications: [] }, isLoading: false }),
}));
vi.mock('../api/servers', () => ({
  useServers: () => ({ data: { servers: [] }, isLoading: false }),
}));
vi.mock('../api/backups', () => ({
  useBackups: () => ({ data: { backups: [], total: 0 }, isLoading: false }),
  useTriggerBackup: () => ({ mutateAsync: vi.fn(), isPending: false }),
  downloadBackup: vi.fn(),
}));

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('BackupsView', () => {
  it('renders backups controller heading', () => {
    renderWithClient(<BackupsView currentUserRole="Admin" />);
    expect(screen.getByText('Database & App Backups Controller')).toBeTruthy();
  });
});
