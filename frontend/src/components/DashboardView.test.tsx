import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardView from './DashboardView';

vi.mock('../api/dashboard', () => ({
  useDashboardSummary: () => ({
    data: {
      counts: {
        totalServers: 2,
        healthyServers: 2,
        criticalServers: 0,
        totalApplications: 3,
        runningDeployments: 1,
        successfulDeployments: 4,
        totalDeployments: 5,
        openIncidents: 0,
      },
      aggregateCpu: 42,
      aggregateRam: 55,
      aggregateDisk: 60,
      servers: [],
      recentDeployments: [],
      activeIncidents: [],
      recentAuditLogs: [],
    },
    isLoading: false,
    isError: false,
  }),
}));

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('DashboardView', () => {
  it('renders summary counts from API', () => {
    renderWithClient(<DashboardView onViewChange={() => {}} />);
    expect(screen.getByText('Dashboard')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
  });
});
