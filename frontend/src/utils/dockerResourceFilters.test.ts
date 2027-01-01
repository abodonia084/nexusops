import { describe, expect, it } from 'vitest';
import {
  filterAndSortContainers,
  filterAndSortImages,
  defaultDockerListControls,
  parseDockerSize,
  parseMemoryUsageBytes,
} from './dockerResourceFilters';
import { Container } from '../types';

const sampleContainer = (overrides: Partial<Container> = {}): Container => ({
  id: 'abc123',
  serverId: 'srv-1',
  serverName: 'host-a',
  name: 'web-app',
  image: 'nginx:latest',
  status: 'running',
  uptime: '2h',
  ports: '8080:80',
  cpuPercent: 12.5,
  memoryUsage: '128MiB / 512MiB',
  ...overrides,
});

describe('dockerResourceFilters', () => {
  it('parseDockerSize handles common units', () => {
    expect(parseDockerSize('1.5GB')).toBe(1_500_000_000);
    expect(parseDockerSize('512 MiB')).toBe(512 * 1024 ** 2);
  });

  it('parseMemoryUsageBytes reads the used portion', () => {
    expect(parseMemoryUsageBytes('128MiB / 512MiB')).toBe(parseDockerSize('128MiB'));
  });

  it('filters containers by status and search', () => {
    const items = [
      sampleContainer({ name: 'api', status: 'running' }),
      sampleContainer({ name: 'worker', status: 'stopped', id: 'def456' }),
    ];
    const controls = {
      ...defaultDockerListControls('containers'),
      statusFilter: 'running' as const,
      search: 'api',
    };
    expect(filterAndSortContainers(items, controls)).toHaveLength(1);
    expect(filterAndSortContainers(items, controls)[0].name).toBe('api');
  });

  it('sorts images by repository descending', () => {
    const items = [
      { id: '1', repository: 'zebra/app', tag: 'v1', size: '100MB', created: 'today' },
      { id: '2', repository: 'alpha/app', tag: 'v1', size: '100MB', created: 'today' },
    ];
    const controls = {
      ...defaultDockerListControls('images'),
      sortKey: 'repository',
      sortDir: 'desc' as const,
    };
    const sorted = filterAndSortImages(items, controls);
    expect(sorted[0].repository).toBe('zebra/app');
    expect(sorted[1].repository).toBe('alpha/app');
  });
});
