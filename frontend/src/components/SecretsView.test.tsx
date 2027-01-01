import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import SecretsView from './SecretsView';

vi.mock('../api/applications', () => ({
  useApplications: () => ({ data: { applications: [] }, isLoading: false }),
}));
vi.mock('../api/secrets', () => ({
  useSecrets: () => ({ data: { variables: [] }, isLoading: false }),
  useCreateSecret: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateSecret: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteSecret: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRevealSecret: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('SecretsView', () => {
  it('renders secrets manager heading', () => {
    renderWithClient(<SecretsView currentUserRole="Admin" confirmAction={() => {}} />);
    expect(screen.getByText('Environments Keys & Secrets Manager')).toBeTruthy();
  });
});
