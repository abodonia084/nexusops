import { describe, expect, it } from 'vitest';
import {
  buildAppDockerMatchTokens,
  buildAppNamePrefix,
  buildContainerNamePrefixes,
  filterAppDockerResources,
  filterStackDockerResources,
  inferResourceDeploymentEnvironment,
} from './appDockerFilter';
import { Container, DockerImage, DockerNetwork, DockerVolume } from '../types';

const ORDERS_CONTEXT = {
  name: 'Order Tracking Service',
  tags: ['orders', 'compose'],
  composeConfig: {
    SIT: {
      composeProject: 'order-tracking-staging',
      remotePath: '/home/deploy/order-tracking-staging',
    },
    PROD: {
      composeProject: 'order-tracking-prod',
      remotePath: '/home/deploy/order-tracking-service',
    },
  },
  artifactConfig: {
    archiveName: 'order-tracking-images.tar.gz',
    images: [
      { image: 'order-tracking-service-backend' },
      { image: 'order-tracking-service-frontend' },
    ],
  },
};

describe('buildAppNamePrefix', () => {
  it('strips generic -service suffix', () => {
    expect(buildAppNamePrefix(ORDERS_CONTEXT)).toBe('order-tracking');
  });
});

describe('buildContainerNamePrefixes', () => {
  it('includes base prefix and compose projects', () => {
    const prefixes = buildContainerNamePrefixes(ORDERS_CONTEXT);
    expect(prefixes).toContain('order-tracking');
    expect(prefixes).toContain('order-tracking-staging');
    expect(prefixes).toContain('order-tracking-prod');
  });
});

describe('buildAppDockerMatchTokens', () => {
  it('includes slug, compose projects, and artifact image names', () => {
    const tokens = buildAppDockerMatchTokens(ORDERS_CONTEXT);
    expect(tokens).toContain('order-tracking');
    expect(tokens).toContain('order-tracking-staging');
    expect(tokens).toContain('order-tracking-service-backend');
  });
});

describe('inferResourceDeploymentEnvironment', () => {
  it('maps staging containers to SIT and prod containers to PROD', () => {
    expect(
      inferResourceDeploymentEnvironment('order-tracking-backend-staging', ORDERS_CONTEXT.composeConfig)
    ).toBe('SIT');
    expect(
      inferResourceDeploymentEnvironment(
        'order-tracking-backend',
        ORDERS_CONTEXT.composeConfig,
        ORDERS_CONTEXT.name
      )
    ).toBe('PROD');
  });

  it('maps -dev suffix to DEV even on hosts registered as PROD', () => {
    expect(
      inferResourceDeploymentEnvironment(
        'order-tracking-backend-dev',
        ORDERS_CONTEXT.composeConfig,
        ORDERS_CONTEXT.name
      )
    ).toBe('DEV');
    expect(
      inferResourceDeploymentEnvironment('order-tracking-db-init-dev', ORDERS_CONTEXT.composeConfig)
    ).toBe('DEV');
  });
});

describe('filterAppDockerResources', () => {
  const containers: Container[] = [
    {
      id: '1',
      serverId: 'srv',
      serverName: 'docker-host-01',
      name: 'order-tracking-backend-staging',
      image: 'order-tracking-service-backend',
      status: 'running',
      uptime: 'Up 2 days',
      ports: '5006:3000',
      cpuPercent: 1.2,
      memoryUsage: '120 MiB',
    },
    {
      id: '2',
      serverId: 'srv',
      serverName: 'docker-host-01',
      name: 'storefront-frontend',
      image: 'order-tracking-service-frontend',
      status: 'running',
      uptime: 'Up 1 hour',
      ports: '3000:80',
      cpuPercent: 0.5,
      memoryUsage: '90 MiB',
    },
    {
      id: '3',
      serverId: 'srv',
      serverName: 'docker-host-01',
      name: 'nexusops-backend',
      image: 'nexusops-backend',
      status: 'running',
      uptime: 'Up 1 hour',
      ports: '8000:8000',
      cpuPercent: 0.5,
      memoryUsage: '90 MiB',
    },
  ];

  const images: DockerImage[] = [
    {
      id: 'sha256:abc',
      repository: 'order-tracking-service-backend',
      tag: 'latest',
      size: '200 MB',
      created: '2 days ago',
    },
    {
      id: 'sha256:def',
      repository: 'postgres',
      tag: '17-alpine',
      size: '80 MB',
      created: '1 week ago',
    },
    {
      id: 'sha256:ghi',
      repository: 'storefront-frontend',
      tag: 'latest',
      size: '50 MB',
      created: '1 week ago',
    },
  ];

  const volumes: DockerVolume[] = [
    { name: 'order-tracking-staging_postgres_data_staging', driver: 'local', scope: 'local', size: '1 GB' },
    { name: 'pgdata', driver: 'local', scope: 'local', size: '500 MB' },
  ];

  const networks: DockerNetwork[] = [
    { name: 'bridge', driver: 'bridge', scope: 'local', subnet: '172.17.0.0/16' },
    { name: 'order-tracking-staging_app-network-staging', driver: 'bridge', scope: 'local', subnet: '172.18.0.0/16' },
  ];

  it('returns only ORDERS-related resources and excludes storefront-frontend even when image matches', () => {
    const result = filterAppDockerResources(ORDERS_CONTEXT, {
      containers,
      images,
      volumes,
      networks,
    });

    expect(result.containers).toHaveLength(1);
    expect(result.containers[0].name).toBe('order-tracking-backend-staging');
    expect(result.images).toHaveLength(1);
    expect(result.images[0].repository).toBe('order-tracking-service-backend');
    expect(result.volumes).toHaveLength(1);
    expect(result.volumes[0].name).toBe('order-tracking-staging_postgres_data_staging');
    expect(result.networks).toHaveLength(1);
    expect(result.networks[0].name).toContain('order-tracking-staging');
  });

  it('returns empty lists when nothing matches', () => {
    const result = filterAppDockerResources(
      { name: 'Totally Unrelated App' },
      { containers, images, volumes, networks }
    );
    expect(result.containers).toHaveLength(0);
    expect(result.images).toHaveLength(0);
  });
});

describe('filterStackDockerResources', () => {
  const mixedContainers: Container[] = [
    {
      id: 'sit-be',
      serverId: 'srv',
      serverName: 'docker-host-01',
      name: 'order-tracking-backend-staging',
      image: 'order-tracking-service-backend',
      status: 'running',
      uptime: 'Up 2 days',
      ports: '5006:3000',
      cpuPercent: 1,
      memoryUsage: '100 MiB',
    },
    {
      id: 'sit-db',
      serverId: 'srv',
      serverName: 'docker-host-01',
      name: 'order-tracking-db-staging',
      image: 'postgres:17-alpine',
      status: 'running',
      uptime: 'Up 2 days',
      ports: '',
      cpuPercent: 0.5,
      memoryUsage: '200 MiB',
    },
    {
      id: 'prod-be',
      serverId: 'srv',
      serverName: 'docker-host-01',
      name: 'order-tracking-backend',
      image: 'order-tracking-service-backend',
      status: 'running',
      uptime: 'Up 5 days',
      ports: '5005:3000',
      cpuPercent: 1,
      memoryUsage: '100 MiB',
    },
    {
      id: 'prod-db',
      serverId: 'srv',
      serverName: 'docker-host-01',
      name: 'order-tracking-db',
      image: 'postgres:17-alpine',
      status: 'running',
      uptime: 'Up 5 days',
      ports: '',
      cpuPercent: 0.5,
      memoryUsage: '200 MiB',
    },
  ];

  const sitContext = {
    stackEnv: 'SIT' as const,
    composeProject: 'order-tracking-staging',
    appName: ORDERS_CONTEXT.name,
    matchContext: {
      name: ORDERS_CONTEXT.name,
      composeConfig: { SIT: ORDERS_CONTEXT.composeConfig.SIT },
      artifactConfig: ORDERS_CONTEXT.artifactConfig,
    },
  };

  const prodContext = {
    stackEnv: 'PROD' as const,
    composeProject: 'order-tracking-prod',
    appName: ORDERS_CONTEXT.name,
    matchContext: {
      name: ORDERS_CONTEXT.name,
      composeConfig: { PROD: ORDERS_CONTEXT.composeConfig.PROD },
      artifactConfig: ORDERS_CONTEXT.artifactConfig,
    },
  };

  it('SIT stack excludes PROD containers and vice versa', () => {
    const all = { containers: mixedContainers, images: [], volumes: [], networks: [] };

    const sit = filterStackDockerResources(sitContext, all);
    expect(sit.containers.map((c) => c.name).sort()).toEqual([
      'order-tracking-backend-staging',
      'order-tracking-db-staging',
    ]);

    const prod = filterStackDockerResources(prodContext, all);
    expect(prod.containers.map((c) => c.name).sort()).toEqual([
      'order-tracking-backend',
      'order-tracking-db',
    ]);
  });

  it('single-env filterAppDockerResources delegates to strict stack filter', () => {
    const sitOnly = filterAppDockerResources(
      {
        name: ORDERS_CONTEXT.name,
        composeConfig: { SIT: ORDERS_CONTEXT.composeConfig.SIT },
        artifactConfig: ORDERS_CONTEXT.artifactConfig,
      },
      { containers: mixedContainers, images: [], volumes: [], networks: [] }
    );
    expect(sitOnly.containers).toHaveLength(2);
    expect(sitOnly.containers.every((c) => c.name.includes('staging'))).toBe(true);
  });
});

const STOREFRONT_CONTEXT = {
  name: 'Storefront Suite',
  tags: ['compose', 'storefront'],
  composeConfig: {
    PROD: {
      composeProject: 'storefront-build',
      runtimeComposeProject: 'storefront',
      containerNamePrefixes: ['storefront'],
      remotePath: '/home/deploy/storefront-tools',
    },
  },
  artifactConfig: {
    archiveName: 'storefront-tools-images.tar.gz',
    images: [
      { image: 'storefront-suite-catalog:latest' },
      { image: 'storefront-suite-reviews:latest' },
      { image: 'storefront-suite-frontend:latest' },
    ],
  },
};

describe('Storefront Suite docker matching', () => {
  it('matches production containers storefront-* with storefront-suite-* images', () => {
    const containers: Container[] = [
      {
        id: '1',
        serverId: 'srv',
        serverName: 'docker-host-01',
        name: 'storefront-frontend',
        image: 'storefront-suite-frontend:latest',
        status: 'running',
        uptime: 'Up 1 day',
        ports: '',
        cpuPercent: 0.1,
        memoryUsage: '50 MiB',
      },
      {
        id: '2',
        serverId: 'srv',
        serverName: 'docker-host-01',
        name: 'storefront-catalog',
        image: 'storefront-suite-catalog:latest',
        status: 'running',
        uptime: 'Up 1 day',
        ports: '',
        cpuPercent: 0.2,
        memoryUsage: '120 MiB',
      },
      {
        id: '3',
        serverId: 'srv',
        serverName: 'docker-host-01',
        name: 'storefront-nginx',
        image: 'nginx:alpine',
        status: 'running',
        uptime: 'Up 1 day',
        ports: '8080:80',
        cpuPercent: 0.1,
        memoryUsage: '10 MiB',
      },
      {
        id: '4',
        serverId: 'srv',
        serverName: 'docker-host-01',
        name: 'order-tracking-backend',
        image: 'order-tracking-service-backend',
        status: 'running',
        uptime: 'Up 5 days',
        ports: '5005:3000',
        cpuPercent: 1,
        memoryUsage: '100 MiB',
      },
    ];

    const images: DockerImage[] = [
      {
        id: 'sha256:shop-fe',
        repository: 'storefront-suite-frontend',
        tag: 'latest',
        size: '80 MB',
        created: '1 day ago',
      },
      {
        id: 'sha256:shop-ac',
        repository: 'storefront-suite-catalog',
        tag: 'latest',
        size: '200 MB',
        created: '1 day ago',
      },
    ];

    const result = filterAppDockerResources(STOREFRONT_CONTEXT, {
      containers,
      images,
      volumes: [],
      networks: [],
    });

    expect(result.containers.map((c) => c.name).sort()).toEqual([
      'storefront-catalog',
      'storefront-frontend',
      'storefront-nginx',
    ]);
    expect(result.images.map((i) => i.repository).sort()).toEqual([
      'storefront-suite-catalog',
      'storefront-suite-frontend',
    ]);
    expect(result.containers.some((c) => c.name === 'order-tracking-backend')).toBe(false);
  });
});
