import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/react-query';

describe('QueryClient defaults (R3-09)', () => {
  it('uses conservative refetch defaults', () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 30_000,
          refetchOnWindowFocus: false,
          retry: 1,
        },
      },
    });
    const defaults = client.getDefaultOptions().queries;
    expect(defaults?.staleTime).toBe(30_000);
    expect(defaults?.refetchOnWindowFocus).toBe(false);
    expect(defaults?.retry).toBe(1);
  });
});
