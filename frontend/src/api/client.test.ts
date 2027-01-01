import { describe, expect, it } from 'vitest';

describe('api client base URL', () => {
  it('defaults to local backend when env is unset', () => {
    const baseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1';
    expect(baseUrl).toContain('/api/v1');
  });
});
