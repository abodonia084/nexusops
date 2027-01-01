import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import UsersView from './UsersView';

vi.mock('../store/useAuthStore', () => ({
  useAuthStore: (selector: (state: { user: { id: string; email: string } }) => unknown) =>
    selector({ user: { id: 'viewer-id', email: 'viewer@nexusops.internal' } }),
}));

vi.mock('../api/users', () => ({
  useUsers: () => ({
    data: {
      users: [
        {
          id: 'viewer-id',
          username: 'viewer',
          email: 'viewer@nexusops.internal',
          role: 'Viewer',
          isActive: true,
        },
      ],
      total: 1,
    },
    isLoading: false,
    isError: false,
  }),
  useUpdateUserRole: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreateUser: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeactivateUser: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useResetUserPassword: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('UsersView', () => {
  it('renders user directory table', () => {
    renderWithClient(<UsersView currentUserRole="Viewer" />);
    expect(screen.getByText('viewer@nexusops.internal')).toBeTruthy();
    expect(screen.getByText(/User directory/i)).toBeTruthy();
  });
});
