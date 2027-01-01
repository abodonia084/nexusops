import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AuditView from './AuditView';

vi.mock('../api/audit', () => ({
  useAuditLogs: () => ({
    data: {
      logs: [
        {
          id: '1',
          userId: 'u1',
          username: 'admin@nexusops.internal',
          role: 'Admin',
          action: 'LOGIN',
          resource: 'Auth',
          details: 'Signed in',
          ipAddress: '127.0.0.1',
          timestamp: new Date().toISOString(),
        },
      ],
      total: 1,
      actions: ['LOGIN'],
      services: ['Auth', 'Servers'],
    },
    isLoading: false,
    isError: false,
  }),
}));

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('AuditView', () => {
  it('renders audit log rows from API data', () => {
    renderWithClient(<AuditView />);
    expect(screen.getAllByText('LOGIN').length).toBeGreaterThan(0);
    expect(screen.getByText(/matching events/i)).toBeTruthy();
  });
});
