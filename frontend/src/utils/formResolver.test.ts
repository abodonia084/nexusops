import { zodResolver } from '@hookform/resolvers/zod';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

describe('zodResolver', () => {
  it('returns field errors instead of throwing, so forms can show them', async () => {
    const resolver = zodResolver(z.object({ name: z.string().min(1, 'Name is required') }));
    const result = await resolver({ name: '' }, undefined, {
      fields: {},
      shouldUseNativeValidation: false,
    });
    expect(result.errors.name?.message).toBe('Name is required');
  });
});
