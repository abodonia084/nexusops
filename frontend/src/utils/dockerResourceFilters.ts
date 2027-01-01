import { Container, DockerImage, DockerNetwork, DockerVolume } from '../types';

export type DockerResourceTab = 'containers' | 'images' | 'volumes' | 'networks';
export type SortDirection = 'asc' | 'desc';

export type ContainerStatusFilter = 'all' | Container['status'];
export type ImageTagFilter = 'all' | 'latest' | 'untagged' | 'tagged';

export interface DockerListControls {
  search: string;
  statusFilter: ContainerStatusFilter;
  driverFilter: string;
  tagFilter: ImageTagFilter;
  sortKey: string;
  sortDir: SortDirection;
}

const STATUS_ORDER: Record<Container['status'], number> = {
  running: 0,
  restarting: 1,
  stopped: 2,
};

export function parseDockerSize(size: string): number {
  const normalized = size.trim().toUpperCase().replace(/\s+/g, '');
  const match = normalized.match(/^([\d.]+)(B|KB|MB|GB|TB|KIB|MIB|GIB|TIB)?$/);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  if (Number.isNaN(num)) return 0;
  const unit = match[2] ?? 'B';
  const multipliers: Record<string, number> = {
    B: 1,
    KB: 1_000,
    MB: 1_000_000,
    GB: 1_000_000_000,
    TB: 1_000_000_000_000,
    KIB: 1024,
    MIB: 1024 ** 2,
    GIB: 1024 ** 3,
    TIB: 1024 ** 4,
  };
  return num * (multipliers[unit] ?? 1);
}

export function parseMemoryUsageBytes(usage: string): number {
  const part = usage.split('/')[0]?.trim() ?? usage;
  return parseDockerSize(part);
}

function matchesSearch(haystack: string, query: string): boolean {
  if (!query.trim()) return true;
  return haystack.toLowerCase().includes(query.trim().toLowerCase());
}

function compareStrings(a: string, b: string, dir: SortDirection): number {
  const cmp = a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
  return dir === 'asc' ? cmp : -cmp;
}

function compareNumbers(a: number, b: number, dir: SortDirection): number {
  const cmp = a - b;
  return dir === 'asc' ? cmp : -cmp;
}

export function defaultDockerListControls(tab: DockerResourceTab): DockerListControls {
  const sortByTab: Record<DockerResourceTab, { sortKey: string; sortDir: SortDirection }> = {
    containers: { sortKey: 'name', sortDir: 'asc' },
    images: { sortKey: 'repository', sortDir: 'asc' },
    volumes: { sortKey: 'name', sortDir: 'asc' },
    networks: { sortKey: 'name', sortDir: 'asc' },
  };
  return {
    search: '',
    statusFilter: 'all',
    driverFilter: 'all',
    tagFilter: 'all',
    ...sortByTab[tab],
  };
}

export function filterAndSortContainers(
  items: Container[],
  controls: DockerListControls
): Container[] {
  const q = controls.search;
  let result = items.filter((c) => {
    if (controls.statusFilter !== 'all' && c.status !== controls.statusFilter) return false;
    const blob = [c.name, c.id, c.image, c.ports, c.serverName, c.status, c.uptime].join(' ');
    return matchesSearch(blob, q);
  });

  result = [...result].sort((a, b) => {
    switch (controls.sortKey) {
      case 'status':
        return compareNumbers(STATUS_ORDER[a.status], STATUS_ORDER[b.status], controls.sortDir);
      case 'cpu':
        return compareNumbers(a.cpuPercent, b.cpuPercent, controls.sortDir);
      case 'memory':
        return compareNumbers(
          parseMemoryUsageBytes(a.memoryUsage),
          parseMemoryUsageBytes(b.memoryUsage),
          controls.sortDir
        );
      case 'image':
        return compareStrings(a.image, b.image, controls.sortDir);
      case 'name':
      default:
        return compareStrings(a.name, b.name, controls.sortDir);
    }
  });

  return result;
}

export function filterAndSortImages(items: DockerImage[], controls: DockerListControls): DockerImage[] {
  const q = controls.search;
  let result = items.filter((img) => {
    if (controls.tagFilter === 'latest' && img.tag !== 'latest') return false;
    if (controls.tagFilter === 'untagged' && img.tag !== '<none>' && img.repository !== '<none>') {
      return false;
    }
    if (controls.tagFilter === 'tagged' && (img.tag === '<none>' || img.repository === '<none>')) {
      return false;
    }
    const blob = [img.repository, img.tag, img.id, img.size, img.created].join(' ');
    return matchesSearch(blob, q);
  });

  result = [...result].sort((a, b) => {
    switch (controls.sortKey) {
      case 'tag':
        return compareStrings(a.tag, b.tag, controls.sortDir);
      case 'size':
        return compareNumbers(parseDockerSize(a.size), parseDockerSize(b.size), controls.sortDir);
      case 'created':
        return compareStrings(a.created, b.created, controls.sortDir);
      case 'repository':
      default:
        return compareStrings(a.repository, b.repository, controls.sortDir);
    }
  });

  return result;
}

export function filterAndSortVolumes(items: DockerVolume[], controls: DockerListControls): DockerVolume[] {
  const q = controls.search;
  let result = items.filter((vol) => {
    if (controls.driverFilter !== 'all' && vol.driver !== controls.driverFilter) return false;
    const blob = [vol.name, vol.driver, vol.scope, vol.size].join(' ');
    return matchesSearch(blob, q);
  });

  result = [...result].sort((a, b) => {
    switch (controls.sortKey) {
      case 'driver':
        return compareStrings(a.driver, b.driver, controls.sortDir);
      case 'scope':
        return compareStrings(a.scope, b.scope, controls.sortDir);
      case 'size':
        return compareNumbers(parseDockerSize(a.size), parseDockerSize(b.size), controls.sortDir);
      case 'name':
      default:
        return compareStrings(a.name, b.name, controls.sortDir);
    }
  });

  return result;
}

export function filterAndSortNetworks(
  items: DockerNetwork[],
  controls: DockerListControls
): DockerNetwork[] {
  const q = controls.search;
  let result = items.filter((net) => {
    if (controls.driverFilter !== 'all' && net.driver !== controls.driverFilter) return false;
    const blob = [net.name, net.driver, net.scope, net.subnet].join(' ');
    return matchesSearch(blob, q);
  });

  result = [...result].sort((a, b) => {
    switch (controls.sortKey) {
      case 'driver':
        return compareStrings(a.driver, b.driver, controls.sortDir);
      case 'scope':
        return compareStrings(a.scope, b.scope, controls.sortDir);
      case 'subnet':
        return compareStrings(a.subnet, b.subnet, controls.sortDir);
      case 'name':
      default:
        return compareStrings(a.name, b.name, controls.sortDir);
    }
  });

  return result;
}

export function uniqueDrivers(items: Array<{ driver: string }>): string[] {
  return [...new Set(items.map((i) => i.driver).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
}

export const CONTAINER_SORT_OPTIONS = [
  { key: 'name', label: 'Name' },
  { key: 'status', label: 'Status' },
  { key: 'cpu', label: 'CPU usage' },
  { key: 'memory', label: 'Memory' },
  { key: 'image', label: 'Image' },
] as const;

export const IMAGE_SORT_OPTIONS = [
  { key: 'repository', label: 'Repository' },
  { key: 'tag', label: 'Tag' },
  { key: 'size', label: 'Size' },
  { key: 'created', label: 'Created' },
] as const;

export const VOLUME_SORT_OPTIONS = [
  { key: 'name', label: 'Name' },
  { key: 'driver', label: 'Driver' },
  { key: 'scope', label: 'Scope' },
  { key: 'size', label: 'Size' },
] as const;

export const NETWORK_SORT_OPTIONS = [
  { key: 'name', label: 'Name' },
  { key: 'driver', label: 'Driver' },
  { key: 'scope', label: 'Scope' },
  { key: 'subnet', label: 'Subnet' },
] as const;
