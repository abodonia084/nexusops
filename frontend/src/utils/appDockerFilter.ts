import {
  Container,
  DockerImage,
  DockerNetwork,
  DockerVolume,
  Environment,
} from '../types';

export interface AppDockerMatchContext {
  name: string;
  tags?: string[];
  composeConfig?: Record<string, unknown> | null;
  artifactConfig?: Record<string, unknown> | null;
}

export interface AppDockerResources {
  containers: Container[];
  images: DockerImage[];
  volumes: DockerVolume[];
  networks: DockerNetwork[];
}

const SYSTEM_NETWORKS = new Set(['bridge', 'host', 'none']);

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Primary name prefix derived from the application slug (e.g. order-tracking-service → order-tracking). */
export function buildAppNamePrefix(ctx: AppDockerMatchContext): string {
  const slug = slugify(ctx.name);
  return slug.replace(/-(service|app|api|web)$/i, '') || slug;
}

/** Strict container-name prefixes — compose projects + app name base (no tags, no image tokens). */
export function buildContainerNamePrefixes(ctx: AppDockerMatchContext): string[] {
  const prefixes = new Set<string>();
  const base = buildAppNamePrefix(ctx);
  if (base.length >= 4) prefixes.add(base);

  const slug = slugify(ctx.name);
  if (slug.length >= 4 && slug !== base) prefixes.add(slug);

  if (ctx.composeConfig) {
    for (const envCfg of Object.values(ctx.composeConfig)) {
      if (!envCfg || typeof envCfg !== 'object' || Array.isArray(envCfg)) continue;
      const project = (envCfg as Record<string, unknown>).composeProject;
      if (typeof project === 'string' && project.length >= 4) {
        prefixes.add(project.toLowerCase());
      }
    }
  }

  return [...prefixes];
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string' && v.length >= 2);
}

function readComposeEnvField(
  composeConfig: Record<string, unknown> | null | undefined,
  stackEnv: Environment,
  field: string
): unknown {
  if (!composeConfig) return undefined;
  const cfg = composeConfig[stackEnv];
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return undefined;
  return (cfg as Record<string, unknown>)[field];
}

/** Scope prefixes for one compose stack (runtime project + explicit overrides). */
export function buildStackScopePrefixes(
  stackEnv: Environment,
  composeProject: string,
  appName: string,
  matchContext: AppDockerMatchContext
): string[] {
  const prefixes = new Set<string>(buildContainerNamePrefixes(matchContext));
  prefixes.add(composeProject.toLowerCase());

  const composeConfig = matchContext.composeConfig ?? {};
  const runtime = readComposeEnvField(composeConfig, stackEnv, 'runtimeComposeProject');
  if (typeof runtime === 'string' && runtime.trim()) {
    prefixes.add(runtime.toLowerCase());
  }

  for (const prefix of readStringArray(
    readComposeEnvField(composeConfig, stackEnv, 'containerNamePrefixes')
  )) {
    prefixes.add(prefix.toLowerCase());
  }

  const base = buildAppNamePrefix({ name: appName });
  if (base.length >= 4) prefixes.add(base);

  return [...prefixes];
}

/** Image repository tokens — artifact image names only (avoids unrelated images on shared hosts). */
export function buildImageRepositoryTokens(ctx: AppDockerMatchContext): string[] {
  const tokens = new Set<string>();
  const images = ctx.artifactConfig?.images;
  if (Array.isArray(images)) {
    for (const entry of images) {
      if (!entry || typeof entry !== 'object') continue;
      const image = (entry as { image?: string }).image;
      if (typeof image === 'string' && image.length >= 4) {
        tokens.add(image.toLowerCase());
      }
    }
  }
  return [...tokens];
}

/** Volume/network name prefixes — compose projects + docker-compose `{project}_` prefix. */
export function buildVolumeNetworkPrefixes(ctx: AppDockerMatchContext): string[] {
  const prefixes = new Set<string>(buildContainerNamePrefixes(ctx));
  if (ctx.composeConfig) {
    for (const envCfg of Object.values(ctx.composeConfig)) {
      if (!envCfg || typeof envCfg !== 'object' || Array.isArray(envCfg)) continue;
      const project = (envCfg as Record<string, unknown>).composeProject;
      if (typeof project === 'string') {
        prefixes.add(`${project.toLowerCase()}_`);
      }
    }
  }
  return [...prefixes];
}

function matchesNamePrefix(name: string, prefixes: string[]): boolean {
  const normalized = name.toLowerCase();
  return prefixes.some((prefix) => {
    const p = prefix.toLowerCase();
    return (
      normalized === p ||
      normalized.startsWith(`${p}-`) ||
      normalized.startsWith(`${p}_`) ||
      normalized.includes(`-${p}-`) ||
      normalized.includes(`_${p}_`) ||
      normalized.endsWith(`-${p}`) ||
      normalized.endsWith(`_${p}`)
    );
  });
}

function matchesImageRepository(repository: string, tokens: string[]): boolean {
  if (tokens.length === 0) return false;
  const repo = repository.toLowerCase().split('/').pop() ?? repository.toLowerCase();
  return tokens.some(
    (token) => repo === token || repo.startsWith(`${token}:`) || repo.startsWith(`${token}@`)
  );
}

/** Map a container/resource name to its deployment stack tier (DEV, SIT, PROD, …). */
export function inferResourceDeploymentEnvironment(
  resourceName: string,
  composeConfig?: Record<string, unknown> | null,
  appName?: string
): Environment | null {
  return inferStackEnvironment(resourceName, composeConfig, appName);
}

/** Infer deployment stack from container name — works even when DEV stacks run on a PROD-tagged VM. */
export function inferStackEnvironment(
  resourceName: string,
  composeConfig?: Record<string, unknown> | null,
  appName?: string
): Environment {
  const name = resourceName.toLowerCase();

  // Strongest signal: explicit suffix / segment in the container name
  if (name.endsWith('-dev') || /(^|[-_])dev($|[-_])/.test(name)) return 'DEV';
  if (name.includes('staging') || name.endsWith('-sit') || /(^|[-_])sit($|[-_])/.test(name)) {
    return 'SIT';
  }
  if (name.includes('uat') || name.endsWith('-uat')) return 'UAT';

  if (composeConfig) {
    for (const [envKey, cfgRaw] of Object.entries(composeConfig)) {
      if (!cfgRaw || typeof cfgRaw !== 'object' || Array.isArray(cfgRaw)) continue;
      const project = (cfgRaw as Record<string, unknown>).composeProject;
      if (typeof project === 'string' && name.includes(project.toLowerCase())) {
        return envKey as Environment;
      }
    }
  }

  const basePrefix = appName ? buildAppNamePrefix({ name: appName }) : null;
  if (basePrefix && name.startsWith(`${basePrefix}-`)) return 'PROD';

  return 'PROD';
}

export type ContainerServiceRole = 'database' | 'init' | 'backend' | 'frontend' | 'other';

const ROLE_ORDER: Record<ContainerServiceRole, number> = {
  database: 0,
  init: 1,
  backend: 2,
  frontend: 3,
  other: 4,
};

/** Classify a container into a topology role for map layout. */
export function inferContainerServiceRole(containerName: string): ContainerServiceRole {
  const name = containerName.toLowerCase();
  if (name.includes('db-init') || name.includes('db_init') || name.includes('-init-')) return 'init';
  if (name.includes('frontend') || name.includes('nginx') || name.includes('ui-')) return 'frontend';
  if (name.includes('backend') || name.includes('-api') || name.includes('api-')) return 'backend';
  if (
    name.includes('-db') ||
    name.includes('postgres') ||
    name.includes('mysql') ||
    name.includes('redis') ||
    name.includes('mongo')
  ) {
    return 'database';
  }
  return 'other';
}

export function isStackNodeColocationMismatch(stackEnv: Environment, nodeEnv: Environment): boolean {
  return stackEnv !== nodeEnv;
}

const STACK_ORDER: Environment[] = ['DEV', 'SIT', 'UAT', 'PROD'];

export interface StackGroup<T extends { name: string; serverId: string }> {
  stackEnv: Environment;
  nodeEnv: Environment;
  colocationMismatch: boolean;
  containers: T[];
}

/** Group containers by host node, then by inferred deployment stack. */
export function groupContainersByStack<T extends { name: string; serverId: string }>(
  containers: T[],
  nodeEnvByServerId: Record<string, Environment>,
  composeConfig?: Record<string, unknown> | null,
  appName?: string
): Map<string, StackGroup<T>[]> {
  const byServer = new Map<string, Map<Environment, T[]>>();

  for (const container of containers) {
    const stackEnv = inferStackEnvironment(container.name, composeConfig, appName);
    if (!byServer.has(container.serverId)) byServer.set(container.serverId, new Map());
    const stacks = byServer.get(container.serverId)!;
    if (!stacks.has(stackEnv)) stacks.set(stackEnv, []);
    stacks.get(stackEnv)!.push(container);
  }

  const result = new Map<string, StackGroup<T>[]>();
  for (const [serverId, stacks] of byServer) {
    const nodeEnv = nodeEnvByServerId[serverId] ?? 'PROD';
    const groups: StackGroup<T>[] = STACK_ORDER.filter((env) => stacks.has(env)).map((stackEnv) => {
      const list = stacks.get(stackEnv)!;
      list.sort(
        (a, b) =>
          ROLE_ORDER[inferContainerServiceRole(a.name)] - ROLE_ORDER[inferContainerServiceRole(b.name)]
      );
      return {
        stackEnv,
        nodeEnv,
        colocationMismatch: isStackNodeColocationMismatch(stackEnv, nodeEnv),
        containers: list,
      };
    });
    result.set(serverId, groups);
  }
  return result;
}

export const ROLE_LABELS: Record<ContainerServiceRole, string> = {
  database: 'Database',
  init: 'Init / Job',
  backend: 'Backend API',
  frontend: 'Frontend',
  other: 'Service',
};

export const ROLE_ICONS: Record<ContainerServiceRole, string> = {
  database: '🗄️',
  init: '⚙️',
  backend: '⚡',
  frontend: '🖥️',
  other: '📦',
};

/** @deprecated Use buildContainerNamePrefixes — kept for tests that assert token lists. */
export function buildAppDockerMatchTokens(ctx: AppDockerMatchContext): string[] {
  return [
    ...buildContainerNamePrefixes(ctx),
    ...buildImageRepositoryTokens(ctx),
  ];
}

/** Filter live Docker inventory down to resources belonging to one application. */
export function filterAppDockerResources(
  ctx: AppDockerMatchContext,
  all: {
    containers: Container[];
    images: DockerImage[];
    volumes: DockerVolume[];
    networks: DockerNetwork[];
  }
): AppDockerResources {
  if (ctx.composeConfig && Object.keys(ctx.composeConfig).length === 1) {
    const [stackEnv, cfgRaw] = Object.entries(ctx.composeConfig)[0];
    const project =
      cfgRaw && typeof cfgRaw === 'object' && !Array.isArray(cfgRaw)
        ? (cfgRaw as Record<string, unknown>).composeProject
        : undefined;
    if (typeof project === 'string' && project.trim()) {
      return filterStackDockerResources(
        {
          stackEnv: stackEnv as Environment,
          composeProject: project,
          appName: ctx.name,
          matchContext: ctx,
        },
        all
      );
    }
  }

  const containerPrefixes = buildContainerNamePrefixes(ctx);
  const imageTokens = buildImageRepositoryTokens(ctx);
  const infraPrefixes = buildVolumeNetworkPrefixes(ctx);

  const containers = all.containers.filter((c) =>
    matchesNamePrefix(c.name, containerPrefixes)
  );

  const images = all.images.filter((img) => {
    if (imageTokens.length > 0) {
      return matchesImageRepository(img.repository, imageTokens);
    }
    return matchesNamePrefix(img.repository, containerPrefixes);
  });

  const volumes = all.volumes.filter((vol) => matchesNamePrefix(vol.name, infraPrefixes));

  const networks = all.networks.filter((net) => {
    const name = net.name.toLowerCase();
    if (SYSTEM_NETWORKS.has(name)) return false;
    return matchesNamePrefix(net.name, infraPrefixes);
  });

  return { containers, images, volumes, networks };
}

export interface StackFilterInput {
  stackEnv: Environment;
  composeProject: string;
  appName: string;
  matchContext: AppDockerMatchContext;
}

/**
 * Strict filter for a single compose stack (one environment).
 * Splits SIT/staging from PROD on shared hosts — avoids broad app-name prefix bleed.
 */
export function filterStackDockerResources(
  stack: StackFilterInput,
  all: {
    containers: Container[];
    images: DockerImage[];
    volumes: DockerVolume[];
    networks: DockerNetwork[];
  }
): AppDockerResources {
  const { stackEnv, composeProject, appName, matchContext } = stack;
  const composeConfig = matchContext.composeConfig ?? {};
  const imageTokens = buildImageRepositoryTokens(matchContext);
  const scopePrefixes = buildStackScopePrefixes(stackEnv, composeProject, appName, matchContext);

  const containers = all.containers.filter((c) => {
    const inferred = inferStackEnvironment(c.name, composeConfig, appName);
    if (inferred !== stackEnv) return false;
    return matchesNamePrefix(c.name, scopePrefixes);
  });

  const containerImageRefs = new Set<string>();
  for (const c of containers) {
    const img = c.image.toLowerCase();
    containerImageRefs.add(img);
    const base = img.split('/').pop();
    if (base) containerImageRefs.add(base);
  }

  const images = all.images.filter((img) => {
    const repo = img.repository.toLowerCase();
    const repoBase = repo.split('/').pop() ?? repo;
    const usedByStack = containerImageRefs.has(repo) || containerImageRefs.has(repoBase);
    if (usedByStack) return true;
    if (imageTokens.length > 0 && matchesImageRepository(img.repository, imageTokens)) {
      return true;
    }
    return matchesNamePrefix(repo, scopePrefixes);
  });

  const volumes = all.volumes.filter((vol) => {
    const n = vol.name.toLowerCase();
    if (scopePrefixes.some((p) => n.includes(p) || n.startsWith(`${p}_`))) return true;
    const inferred = inferStackEnvironment(n, composeConfig, appName);
    return inferred === stackEnv && matchesNamePrefix(n, scopePrefixes);
  });

  const networks = all.networks.filter((net) => {
    const name = net.name.toLowerCase();
    if (SYSTEM_NETWORKS.has(name)) return false;
    if (scopePrefixes.some((p) => name.includes(p) || name.startsWith(`${p}_`))) return true;
    const inferred = inferStackEnvironment(name, composeConfig, appName);
    return inferred === stackEnv && matchesNamePrefix(name, scopePrefixes);
  });

  return { containers, images, volumes, networks };
}

export const ENVIRONMENT_BADGE_STYLES: Record<
  Environment,
  { badge: string; dot: string }
> = {
  DEV: {
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    dot: 'bg-sky-400',
  },
  SIT: {
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    dot: 'bg-amber-400',
  },
  UAT: {
    badge: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
    dot: 'bg-violet-400',
  },
  PROD: {
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    dot: 'bg-rose-400',
  },
};
