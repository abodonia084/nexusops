export interface EnvComposeConfig {
  composeFile?: string;
  remotePath?: string;
  remoteEnv?: string;
  remoteDeployScript?: string;
  services?: string[];
  healthPort?: number;
  healthPath?: string;
  composeProject?: string;
}

export function isLocalFirstStrategy(deployStrategy?: string | null): boolean {
  if (!deployStrategy) return true;
  const s = deployStrategy.toLowerCase();
  return s === 'local_build_artifact' || s === 'docker_compose';
}

export function resolveEnvComposeConfig(
  composeConfig: Record<string, unknown> | null | undefined,
  environment: string
): EnvComposeConfig | null {
  if (!composeConfig || !environment) return null;
  const raw = composeConfig[environment] ?? composeConfig[environment.toUpperCase()];
  if (!raw || typeof raw !== 'object') return null;
  return raw as EnvComposeConfig;
}

/** Environments enabled on the app but missing a composeConfig block (local-first deploy). */
export function missingComposeConfigEnvironments(
  environments: string[],
  composeConfig: Record<string, unknown> | null | undefined
): string[] {
  if (!environments.length) return [];
  return environments.filter((env) => {
    const cfg = resolveEnvComposeConfig(composeConfig, env);
    return !cfg?.remotePath || !cfg?.composeFile || !cfg?.remoteEnv;
  });
}

export function deployLogLineClass(log: string): string {
  if (log.startsWith('[VCS]')) return 'text-amber-300';
  if (log.startsWith('[BUILD]')) return 'text-sky-300';
  if (log.startsWith('[PACK]') || log.startsWith('[UPLOAD]')) return 'text-cyan-300';
  if (log.startsWith('[COMPOSE]')) return 'text-violet-300';
  if (log.startsWith('[SSH]')) return 'text-purple-400';
  if (log.startsWith('[HEALTH]')) return 'text-pink-400';
  if (log.startsWith('[SUCCESS]')) return 'text-emerald-400 font-bold';
  if (log.startsWith('[ERROR]') || log.startsWith('[FATAL]') || log.startsWith('[CLIENT]'))
    return 'text-rose-400 font-bold';
  if (log.startsWith('[PIPELINE_INIT]') || log.startsWith('[ROLLBACK_INIT]'))
    return 'text-slate-300';
  return 'text-slate-300';
}

export const LOCAL_DEPLOY_STEPS = [
  { tag: 'VCS', label: 'Clone on laptop (VPN → Git)' },
  { tag: 'BUILD', label: 'docker compose build (local Docker)' },
  { tag: 'PACK', label: 'Export image tarball' },
  { tag: 'UPLOAD', label: 'SFTP upload to target host' },
  { tag: 'COMPOSE', label: 'Remote deploy.sh --artifact' },
  { tag: 'HEALTH', label: 'Readiness probe on host' },
] as const;
