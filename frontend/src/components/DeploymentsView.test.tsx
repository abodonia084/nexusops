import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DeploymentsView from './DeploymentsView';

vi.mock('../api/applications', () => ({
  useApplications: () => ({ data: { applications: [] }, isLoading: false }),
}));
vi.mock('../api/servers', () => ({
  useServers: () => ({ data: { servers: [] }, isLoading: false }),
}));
vi.mock('../api/deployments', () => ({
  useDeployments: () => ({ data: { deployments: [] }, isLoading: false }),
  useTriggerDeployment: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeploymentLogs: () => ({ lines: [], status: 'idle', isStreaming: false }),
}));

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('DeploymentsView', () => {
  it('renders deployment engine heading', () => {
    renderWithClient(<DeploymentsView currentUserRole="DevOps" />);
    expect(screen.getByText('Manual & Local Deployment Engine')).toBeTruthy();
  });
});
