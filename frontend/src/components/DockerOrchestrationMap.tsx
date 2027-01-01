import { Container, DockerImage, DockerNetwork, DockerVolume, Environment, Server } from '../types';
import {
  AppDockerResources,
  buildAppNamePrefix,
  ENVIRONMENT_BADGE_STYLES,
  groupContainersByStack,
  inferContainerServiceRole,
  inferStackEnvironment,
  isStackNodeColocationMismatch,
  ROLE_ICONS,
  ROLE_LABELS,
} from '../utils/appDockerFilter';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Box,
  ChevronDown,
  ChevronUp,
  HardDrive,
  Loader2,
  Network,
  Server as ServerIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FC } from 'react';
import { motion, AnimatePresence } from 'motion/react';

const MIN_DISCOVERY_MS = 1500;

/** Keeps the discovery animation visible long enough to read, including on cache hits. */
function useDiscoveryReveal(
  discoveryKey: number,
  dataReady: boolean
): { showFullDiscovery: boolean; justRevealed: boolean } {
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    setMinElapsed(false);
    const timer = setTimeout(() => setMinElapsed(true), MIN_DISCOVERY_MS);
    return () => clearTimeout(timer);
  }, [discoveryKey]);

  const showFullDiscovery = !dataReady || !minElapsed;
  const justRevealed = dataReady && minElapsed;

  return { showFullDiscovery, justRevealed };
}

function EnvironmentBadge({
  environment,
  label,
  compact = false,
}: {
  environment: Environment;
  label?: string;
  compact?: boolean;
}) {
  const styles = ENVIRONMENT_BADGE_STYLES[environment];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border font-mono font-bold uppercase tracking-wider ${
        compact ? 'px-1.5 py-0.5 text-[8px]' : 'px-2 py-0.5 text-[9px]'
      } ${styles.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${styles.dot}`} />
      {label ?? environment}
    </span>
  );
}

function ConnectorArrow({ horizontal = true }: { horizontal?: boolean }) {
  if (horizontal) {
    return (
      <div className="flex items-center shrink-0 px-1" aria-hidden>
        <div className="h-px w-6 bg-gradient-to-r from-indigo-500/40 to-indigo-400/70" />
        <div className="w-0 h-0 border-y-[4px] border-y-transparent border-l-[6px] border-l-indigo-400/70" />
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center py-1 shrink-0" aria-hidden>
      <div className="w-px h-5 bg-gradient-to-b from-indigo-500/40 to-indigo-400/70" />
      <div className="w-0 h-0 border-x-[4px] border-x-transparent border-t-[6px] border-t-indigo-400/70" />
    </div>
  );
}

function AnimatedFlowConnector({ active = true }: { active?: boolean }) {
  if (!active) {
    return <ConnectorArrow horizontal />;
  }
  return (
    <div className="relative flex items-center shrink-0 w-8 sm:w-10 h-4 px-0.5 overflow-hidden" aria-hidden>
      <div className="h-px w-full bg-slate-700/80" />
      <motion.div
        className="absolute top-1/2 -translate-y-1/2 h-1.5 w-1.5 rounded-full bg-indigo-400 shadow-[0_0_8px_rgba(129,140,248,0.8)]"
        animate={{ left: ['-10%', '110%'] }}
        transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }}
      />
      <div className="absolute right-0 w-0 h-0 border-y-[3px] border-y-transparent border-l-[5px] border-l-indigo-400/60" />
    </div>
  );
}

const LOADING_PHASES = [
  'Establishing SSH session…',
  'Querying docker ps on host…',
  'Loading images, volumes & networks…',
  'Mapping containers to deployment stacks…',
];

const LOADING_PLACEHOLDERS = [
  { label: 'Database', icon: '🗄️' },
  { label: 'Init / Job', icon: '⚙️' },
  { label: 'Backend API', icon: '⚡' },
  { label: 'Frontend', icon: '🖥️' },
];

function LoadingContainerSkeleton({ label, icon, index }: { label: string; icon: string; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.92 }}
      animate={{
        opacity: [0.55, 1, 0.55],
        y: [0, -3, 0],
        scale: [0.98, 1, 0.98],
      }}
      transition={{
        duration: 2.2,
        repeat: Infinity,
        delay: index * 0.18,
        ease: 'easeInOut',
      }}
      className="relative min-w-[148px] max-w-[180px] rounded-xl border border-indigo-500/25 bg-slate-900/60 p-3 shadow-lg shadow-indigo-950/30 overflow-hidden"
    >
      <motion.div
        className="absolute inset-0 bg-gradient-to-r from-transparent via-indigo-400/15 to-transparent"
        animate={{ x: ['-120%', '120%'] }}
        transition={{ duration: 2, repeat: Infinity, ease: 'linear', delay: index * 0.15 }}
      />
      <div className="absolute -top-2 left-3 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-[8px] font-mono text-slate-500 uppercase tracking-wider">
        {label}
      </div>
      <div className="pt-1 space-y-2 relative">
        <div className="flex items-start gap-1.5">
          <motion.span
            className="text-base leading-none mt-0.5"
            animate={{ rotate: [0, 8, -8, 0] }}
            transition={{ duration: 2.5, repeat: Infinity, delay: index * 0.2 }}
          >
            {icon}
          </motion.span>
          <div className="flex-1 space-y-1.5">
            <div className="h-2.5 rounded bg-slate-700/80 animate-pulse" style={{ width: `${70 - index * 8}%` }} />
            <div className="h-2 rounded bg-slate-800/80 animate-pulse w-3/4" />
          </div>
        </div>
        <div className="h-4 w-14 rounded bg-emerald-500/10 border border-emerald-500/20 animate-pulse" />
        <div className="space-y-1 border-t border-slate-800/80 pt-2">
          <div className="h-2 rounded bg-slate-800 animate-pulse w-full" />
          <div className="h-2 rounded bg-slate-800/70 animate-pulse w-2/3" />
        </div>
      </div>
    </motion.div>
  );
}

const DockerMapLoadingAnimation: FC<{ server: Server; nodeEnv: Environment }> = ({ server, nodeEnv }) => {
  const [phaseIdx, setPhaseIdx] = useState(0);

  useEffect(() => {
    const timer = setInterval(
      () => setPhaseIdx((i) => (i + 1) % LOADING_PHASES.length),
      1800
    );
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="rounded-2xl border border-indigo-500/20 bg-slate-950/40 overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-800/80 bg-slate-900/50">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <motion.div
              animate={{ boxShadow: ['0 0 0 0 rgba(99,102,241,0.4)', '0 0 0 8px rgba(99,102,241,0)', '0 0 0 0 rgba(99,102,241,0)'] }}
              transition={{ duration: 2, repeat: Infinity }}
              className="h-11 w-11 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center"
            >
              <ServerIcon className="h-5 w-5 text-indigo-400" />
            </motion.div>
            <div>
              <p className="text-sm font-bold text-slate-100">{server.name}</p>
              <p className="text-[10px] font-mono text-slate-500">
                {server.ipAddress} · {server.hostname}
              </p>
            </div>
          </div>
          <EnvironmentBadge environment={nodeEnv} label={`Host · ${nodeEnv}`} />
        </div>
      </div>

      <div className="flex justify-center py-2 bg-slate-950/20">
        <motion.div
          animate={{ opacity: [0.4, 1, 0.4] }}
          transition={{ duration: 1.5, repeat: Infinity }}
        >
          <ConnectorArrow horizontal={false} />
        </motion.div>
      </div>

      <div className="px-4 pb-2">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
            <AnimatePresence mode="wait">
              <motion.p
                key={phaseIdx}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.25 }}
                className="text-[10px] font-mono text-indigo-300"
              >
                {LOADING_PHASES[phaseIdx]}
              </motion.p>
            </AnimatePresence>
          </div>
          <span className="text-[9px] font-mono text-slate-600 uppercase tracking-wider">Discovering…</span>
        </div>

        <div className="rounded-xl border border-slate-700/60 bg-slate-900/30 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-800/60 bg-slate-950/30 flex items-center gap-2">
            <Activity className="h-3.5 w-3.5 text-indigo-400/70 animate-pulse" />
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-bold">
              Deployment Stack
            </span>
            <span className="h-4 w-10 rounded bg-slate-800 animate-pulse" />
          </div>
          <div className="p-4 overflow-x-auto">
            <div className="flex items-center min-w-min">
              {LOADING_PLACEHOLDERS.map((item, idx) => (
                <div key={item.label} className="flex items-center">
                  {idx > 0 && <AnimatedFlowConnector />}
                  <LoadingContainerSkeleton label={item.label} icon={item.icon} index={idx} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

function ContainerMapCard({
  container,
  namePrefix,
  entranceIndex = 0,
  animateEntrance = false,
}: {
  container: Container;
  namePrefix?: string;
  entranceIndex?: number;
  animateEntrance?: boolean;
}) {
  const role = inferContainerServiceRole(container.name);
  const running = container.status === 'running';
  const shortName =
    namePrefix && container.name.toLowerCase().startsWith(`${namePrefix.toLowerCase()}-`)
      ? container.name.slice(namePrefix.length + 1)
      : container.name;

  const card = (
    <div
      className={`relative min-w-[148px] max-w-[180px] rounded-xl border p-3 shadow-lg transition-colors ${
        running
          ? 'bg-slate-900/95 border-slate-700/80 shadow-indigo-950/20 hover:border-indigo-500/40'
          : 'bg-slate-950/80 border-slate-800/60 opacity-80'
      }`}
    >
      <div className="absolute -top-2 left-3 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-[8px] font-mono text-slate-400 uppercase tracking-wider">
        {ROLE_LABELS[role]}
      </div>
      <div className="pt-1 space-y-2">
        <div className="flex items-start gap-1.5">
          <span className="text-base leading-none mt-0.5">{ROLE_ICONS[role]}</span>
          <p className="text-[10px] font-mono font-bold text-slate-100 leading-tight break-all">
            {shortName}
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`px-1.5 py-0.5 rounded text-[8px] font-mono font-bold uppercase ${
              running
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                : 'bg-slate-800 text-slate-500 border border-slate-700'
            }`}
          >
            {container.status}
          </span>
        </div>
        <div className="space-y-0.5 text-[9px] font-mono text-slate-500 border-t border-slate-800/80 pt-2">
          <p className="truncate" title={container.image}>
            {container.image.split('/').pop()}
          </p>
          <p className="text-slate-400 truncate" title={container.ports}>
            {container.ports}
          </p>
          {running && (
            <p className="text-slate-600">
              CPU {container.cpuPercent}% · {container.memoryUsage.split('/')[0]?.trim()}
            </p>
          )}
        </div>
      </div>
    </div>
  );

  if (!animateEntrance) {
    return card;
  }

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.88, y: 14, filter: 'blur(6px)' }}
      animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
      transition={{
        duration: 0.45,
        delay: entranceIndex * 0.08,
        ease: [0.22, 1, 0.36, 1],
      }}
    >
      {card}
    </motion.div>
  );
}

interface DockerOrchestrationMapProps {
  linkedServers: Server[];
  resources: AppDockerResources;
  composeConfig?: Record<string, unknown> | null;
  appName?: string;
  discoveryKey?: number;
  isLoading: boolean;
  isPending?: boolean;
  isFetching: boolean;
  isRefetching?: boolean;
  isError: boolean;
}

export default function DockerOrchestrationMap({
  linkedServers,
  resources,
  composeConfig,
  appName,
  discoveryKey = 0,
  isLoading,
  isPending = false,
  isFetching,
  isRefetching = false,
  isError,
}: DockerOrchestrationMapProps) {
  const [infraExpanded, setInfraExpanded] = useState(false);
  const [playEntrance, setPlayEntrance] = useState(false);
  const [showSlowRefetch, setShowSlowRefetch] = useState(false);

  const dataReady = !isLoading && !isPending;
  const { showFullDiscovery, justRevealed } = useDiscoveryReveal(discoveryKey, dataReady);

  useEffect(() => {
    if (!justRevealed) {
      setPlayEntrance(false);
      return;
    }
    setPlayEntrance(true);
    const timer = setTimeout(() => setPlayEntrance(false), 1200);
    return () => clearTimeout(timer);
  }, [justRevealed, discoveryKey]);

  useEffect(() => {
    if (!isRefetching || showFullDiscovery) {
      setShowSlowRefetch(false);
      return;
    }
    const timer = setTimeout(() => setShowSlowRefetch(true), 400);
    return () => clearTimeout(timer);
  }, [isRefetching, showFullDiscovery]);

  const nodeEnvByServerId = useMemo(
    () =>
      Object.fromEntries(linkedServers.map((s) => [s.id, s.environment as Environment])) as Record<
        string,
        Environment
      >,
    [linkedServers]
  );

  const stackGroupsByServer = useMemo(
    () =>
      groupContainersByStack(
        resources.containers,
        nodeEnvByServerId,
        composeConfig,
        appName
      ),
    [resources.containers, nodeEnvByServerId, composeConfig, appName]
  );

  const mismatchCount = useMemo(() => {
    let count = 0;
    for (const groups of stackGroupsByServer.values()) {
      count += groups.filter((g) => g.colocationMismatch).length;
    }
    return count;
  }, [stackGroupsByServer]);

  const displayNamePrefix = appName ? buildAppNamePrefix({ name: appName }) : undefined;

  if (linkedServers.length === 0) {
    return (
      <div className="p-4 rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-200 text-xs flex items-start gap-2">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
        <span>No compute servers are linked to this application. Edit the registry and assign at least one host.</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Legend */}
      <div className="rounded-xl border border-indigo-500/20 bg-indigo-950/20 p-4">
        <p className="text-[10px] font-mono uppercase tracking-wider text-indigo-300 font-bold mb-3">
          Docker Map Legend
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] text-slate-400">
          <div className="flex items-start gap-2">
            <ServerIcon className="h-3.5 w-3.5 text-slate-400 mt-0.5 shrink-0" />
            <p>
              <span className="text-slate-200 font-semibold">Node environment</span> — how the VM is registered in
              NexusOps (e.g. PROD host).
            </p>
          </div>
          <div className="flex items-start gap-2">
            <Box className="h-3.5 w-3.5 text-indigo-400 mt-0.5 shrink-0" />
            <p>
              <span className="text-slate-200 font-semibold">Stack environment</span> — inferred from container naming
              (e.g. <code className="text-sky-300">*-dev</code> → DEV, <code className="text-amber-300">*-staging</code>{' '}
              → SIT).
            </p>
          </div>
        </div>
        {mismatchCount > 0 && (
          <div className="mt-3 flex items-start gap-2 p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-200 text-[11px]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>
              {mismatchCount} stack lane{mismatchCount > 1 ? 's' : ''} run on a differently tagged node — common when
              DEV/SIT stacks share a production VM.
            </span>
          </div>
        )}
      </div>

      {showSlowRefetch && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          className="flex items-center gap-2 px-3 py-2 rounded-lg border border-indigo-500/25 bg-indigo-950/40 text-[10px] font-mono text-indigo-300"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
          <motion.span
            animate={{ opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 1.4, repeat: Infinity }}
          >
            Syncing live Docker state over SSH…
          </motion.span>
        </motion.div>
      )}

      <AnimatePresence mode="wait">
        {showFullDiscovery && !isError ? (
          <motion.div
            key={`discovery-${discoveryKey}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 0.985, filter: 'blur(6px)' }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4"
          >
            {linkedServers.map((server) => (
              <DockerMapLoadingAnimation
                key={server.id}
                server={server}
                nodeEnv={server.environment as Environment}
              />
            ))}
          </motion.div>
        ) : (
          <motion.div
            key={`topology-${discoveryKey}`}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-5"
          >
      {isError && (
        <div className="p-4 rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-200 text-xs flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>Could not load Docker state. Check VPN, SSH credentials, and Docker on the host.</span>
        </div>
      )}

      {!isError && (
        <p className="text-[10px] font-mono text-slate-500">
          {resources.containers.length} container{resources.containers.length !== 1 ? 's' : ''} mapped
          {isFetching ? ' · refreshing…' : ''}
        </p>
      )}

      {/* Host topology maps */}
      {linkedServers.map((server) => {
        const stackGroups = stackGroupsByServer.get(server.id) ?? [];
        const nodeEnv = server.environment as Environment;

        return (
          <motion.div
            key={server.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className={`relative rounded-2xl border border-slate-800 bg-slate-950/30 overflow-hidden ${
              showSlowRefetch ? 'ring-1 ring-indigo-500/30' : ''
            }`}
          >
            {showSlowRefetch && (
              <motion.div
                className="absolute inset-0 z-10 pointer-events-none bg-indigo-950/20"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
              >
                <motion.div
                  className="absolute inset-0 bg-gradient-to-r from-transparent via-indigo-400/10 to-transparent"
                  animate={{ x: ['-100%', '100%'] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'linear' }}
                />
              </motion.div>
            )}
            {/* Host header */}
            <div className="px-5 py-4 border-b border-slate-800/80 bg-slate-900/50">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center">
                    <ServerIcon className="h-5 w-5 text-indigo-400" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-100">{server.name}</p>
                    <p className="text-[10px] font-mono text-slate-500">
                      {server.ipAddress} · {server.hostname}
                    </p>
                  </div>
                </div>
                <EnvironmentBadge environment={nodeEnv} label={`Host · ${nodeEnv}`} />
              </div>
            </div>

            {/* Vertical connector from host to stacks */}
            <div className="flex justify-center py-2 bg-slate-950/20">
              <ConnectorArrow horizontal={false} />
            </div>

            {stackGroups.length === 0 ? (
              <div className="p-8 text-center text-[11px] text-slate-500 font-mono border-t border-slate-800/50">
                No application containers detected on this node.
              </div>
            ) : (
              <div className="p-4 space-y-4">
                {stackGroups.map((group) => {
                  const laneBorder =
                    ENVIRONMENT_BADGE_STYLES[group.stackEnv].badge.split(' ').find((c) => c.startsWith('border-')) ??
                    'border-slate-700';

                  return (
                    <div
                      key={`${server.id}-${group.stackEnv}`}
                      className={`rounded-xl border ${laneBorder} bg-slate-900/40 overflow-hidden`}
                    >
                      {/* Stack lane header */}
                      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/60 bg-slate-950/30">
                        <div className="flex items-center gap-2">
                          <Activity className="h-3.5 w-3.5 text-indigo-400" />
                          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
                            Deployment Stack
                          </span>
                          <EnvironmentBadge environment={group.stackEnv} label={group.stackEnv} />
                          <span className="text-[10px] font-mono text-slate-600">
                            {group.containers.length} service{group.containers.length !== 1 ? 's' : ''}
                          </span>
                        </div>
                        {group.colocationMismatch && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/35 bg-amber-500/10 text-amber-300 text-[9px] font-mono font-bold uppercase">
                            <AlertTriangle className="h-3 w-3" />
                            {group.stackEnv} stack on {nodeEnv} host
                          </span>
                        )}
                      </div>

                      {/* Linked container chain */}
                      <div className="p-4 overflow-x-auto">
                        <div className="flex items-center min-w-min">
                          {group.containers.map((container, idx) => (
                            <div key={container.id} className="flex items-center">
                              {idx > 0 && (
                                <AnimatedFlowConnector active={isFetching || showSlowRefetch} />
                              )}
                              <ContainerMapCard
                                container={container}
                                namePrefix={displayNamePrefix}
                                entranceIndex={idx}
                                animateEntrance={playEntrance}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        );
      })}

      {/* Collapsible infra panel */}
      <div className={`rounded-xl border border-slate-800 overflow-hidden ${showSlowRefetch ? 'opacity-80' : ''}`}>
        <button
          type="button"
          onClick={() => setInfraExpanded((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 bg-slate-900/60 hover:bg-slate-900 text-left cursor-pointer transition"
        >
          <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 font-bold flex items-center gap-2">
            <HardDrive className="h-3.5 w-3.5" />
            Images · Volumes · Networks
            <span className="text-slate-600 font-normal normal-case">
              ({resources.images.length} / {resources.volumes.length} / {resources.networks.length})
            </span>
          </span>
          {infraExpanded ? (
            <ChevronUp className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          )}
        </button>
        {infraExpanded && (
          <div className="p-4 grid grid-cols-1 lg:grid-cols-3 gap-4 border-t border-slate-800 bg-slate-950/20">
            <InfraColumn
              title="Images"
              empty="No matching images"
              items={resources.images.map((img) => ({
                key: img.id,
                primary: `${img.repository}:${img.tag}`,
                secondary: img.size,
              }))}
            />
            <InfraColumn
              title="Volumes"
              empty="No matching volumes"
              items={resources.volumes.map((vol) => ({
                key: vol.name,
                primary: vol.name,
                secondary: `${vol.driver} · ${vol.size}`,
              }))}
            />
            <InfraColumn
              title="Networks"
              empty="No matching networks"
              items={resources.networks.map((net) => ({
                key: net.name,
                primary: net.name,
                secondary: `${net.driver} · ${net.subnet}`,
              }))}
            />
          </div>
        )}
      </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function InfraColumn({
  title,
  empty,
  items,
}: {
  title: string;
  empty: string;
  items: { key: string; primary: string; secondary: string }[];
}) {
  return (
    <div className="space-y-2">
      <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-bold flex items-center gap-1.5">
        <Network className="h-3 w-3 text-indigo-400" /> {title}
      </p>
      {items.length === 0 ? (
        <p className="text-[10px] text-slate-600 font-mono italic p-2">{empty}</p>
      ) : (
        items.map((item) => (
          <div
            key={item.key}
            className="p-2.5 rounded-lg border border-slate-800 bg-slate-900/60 text-[10px] font-mono"
          >
            <p className="text-slate-200 font-semibold truncate" title={item.primary}>
              {item.primary}
            </p>
            <p className="text-slate-500 mt-0.5 truncate">{item.secondary}</p>
          </div>
        ))
      )}
    </div>
  );
}

export { EnvironmentBadge, inferStackEnvironment, isStackNodeColocationMismatch };
