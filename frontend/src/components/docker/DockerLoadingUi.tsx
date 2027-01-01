import { useEffect, useState, type FC, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Activity, Loader2, Server as ServerIcon } from 'lucide-react';

export const MIN_DOCKER_DISCOVERY_MS = 1500;

export const DOCKER_TAB_PHASES = {
  containers: [
    'Establishing SSH session…',
    'Running docker ps on host…',
    'Collecting CPU & memory stats…',
    'Building container inventory…',
  ],
  images: [
    'Establishing SSH session…',
    'Querying docker images…',
    'Reading layer sizes & tags…',
    'Assembling image registry view…',
  ],
  volumes: [
    'Establishing SSH session…',
    'Scanning docker volume mounts…',
    'Reading driver & scope metadata…',
    'Mapping persistent storage…',
  ],
  networks: [
    'Establishing SSH session…',
    'Discovering bridge & overlay networks…',
    'Resolving subnet allocations…',
    'Building network topology…',
  ],
} as const;

export type DockerResourceTab = keyof typeof DOCKER_TAB_PHASES;

/** Keeps discovery animation visible long enough to read, including on React Query cache hits. */
export function useDiscoveryReveal(
  discoveryKey: number,
  dataReady: boolean
): { showFullDiscovery: boolean; justRevealed: boolean } {
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    setMinElapsed(false);
    const timer = setTimeout(() => setMinElapsed(true), MIN_DOCKER_DISCOVERY_MS);
    return () => clearTimeout(timer);
  }, [discoveryKey]);

  const showFullDiscovery = !dataReady || !minElapsed;
  const justRevealed = dataReady && minElapsed;

  return { showFullDiscovery, justRevealed };
}

export function usePlayEntrance(justRevealed: boolean, discoveryKey: number): boolean {
  const [playEntrance, setPlayEntrance] = useState(false);

  useEffect(() => {
    if (!justRevealed) {
      setPlayEntrance(false);
      return;
    }
    setPlayEntrance(true);
    const timer = setTimeout(() => setPlayEntrance(false), 1200);
    return () => clearTimeout(timer);
  }, [justRevealed, discoveryKey]);

  return playEntrance;
}

export function useSlowRefetch(_isRefetching: boolean, showFullDiscovery: boolean): boolean {
  // Background refetch must not overlay the resource tables — it blocked interaction.
  void showFullDiscovery;
  return false;
}

export function DockerDiscoveryStatus({
  phases,
  badge = 'Discovering…',
}: {
  phases: readonly string[];
  badge?: string;
}) {
  const [phaseIdx, setPhaseIdx] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setPhaseIdx((i) => (i + 1) % phases.length), 1800);
    return () => clearInterval(timer);
  }, [phases]);

  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-800/60 bg-slate-950/40">
      <div className="flex items-center gap-2 min-w-0">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400 shrink-0" />
        <AnimatePresence mode="wait">
          <motion.p
            key={phaseIdx}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.25 }}
            className="text-[10px] font-mono text-indigo-300 truncate"
          >
            {phases[phaseIdx]}
          </motion.p>
        </AnimatePresence>
      </div>
      <span className="text-[9px] font-mono text-slate-600 uppercase tracking-wider shrink-0">{badge}</span>
    </div>
  );
}

export function DockerHostDiscoveryHeader({
  hostName,
  hostDetail,
}: {
  hostName: string;
  hostDetail?: string;
}) {
  return (
    <div className="px-5 py-4 border-b border-slate-800/80 bg-slate-900/50">
      <div className="flex items-center gap-3">
        <motion.div
          animate={{
            boxShadow: [
              '0 0 0 0 rgba(99,102,241,0.4)',
              '0 0 0 8px rgba(99,102,241,0)',
              '0 0 0 0 rgba(99,102,241,0)',
            ],
          }}
          transition={{ duration: 2, repeat: Infinity }}
          className="h-10 w-10 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex items-center justify-center shrink-0"
        >
          <ServerIcon className="h-5 w-5 text-indigo-400" />
        </motion.div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-100 truncate">{hostName}</p>
          {hostDetail && (
            <p className="text-[10px] font-mono text-slate-500 truncate">{hostDetail}</p>
          )}
        </div>
        <motion.div
          className="ml-auto flex items-center gap-1.5 text-[10px] font-mono text-indigo-400/80"
          animate={{ opacity: [0.5, 1, 0.5] }}
          transition={{ duration: 1.5, repeat: Infinity }}
        >
          <Activity className="h-3.5 w-3.5" />
          Live sync
        </motion.div>
      </div>
    </div>
  );
}

export function DockerTableSkeleton({
  rowCount = 6,
  columnCount,
  compact = false,
}: {
  rowCount?: number;
  columnCount: number;
  compact?: boolean;
}) {
  return (
    <div className="overflow-x-auto select-none">
      <table className="w-full border-collapse text-left text-xs">
        <thead className="border-b border-slate-800 bg-slate-950/30">
          <tr>
            {Array.from({ length: columnCount }).map((_, j) => (
              <th key={j} className={`${compact ? 'py-2.5 px-3' : 'py-3 px-4'}`}>
                <div className="h-2.5 rounded bg-slate-800/80 animate-pulse w-3/4" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-850">
          {Array.from({ length: rowCount }).map((_, i) => (
            <motion.tr
              key={i}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: [0.35, 0.75, 0.35], x: 0 }}
              transition={{
                duration: 2.1,
                repeat: Infinity,
                delay: i * 0.1,
                ease: 'easeInOut',
              }}
              className="relative"
            >
              {Array.from({ length: columnCount }).map((_, j) => (
                <td key={j} className={`${compact ? 'py-3 px-3' : 'py-3.5 px-4'} relative`}>
                  <motion.div
                    className="absolute inset-y-2 inset-x-2 bg-gradient-to-r from-transparent via-indigo-400/8 to-transparent pointer-events-none"
                    animate={{ x: ['-120%', '120%'] }}
                    transition={{
                      duration: 2.2,
                      repeat: Infinity,
                      ease: 'linear',
                      delay: i * 0.08 + j * 0.05,
                    }}
                  />
                  <div
                    className="h-3 rounded bg-slate-700/70 animate-pulse relative"
                    style={{ width: `${55 + ((i + j) % 4) * 10}%` }}
                  />
                </td>
              ))}
            </motion.tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DockerRefetchBanner() {
  return (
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
  );
}

export function DockerRefetchShimmer() {
  return (
    <motion.div
      className="absolute inset-0 z-10 pointer-events-none bg-indigo-950/15 rounded-2xl"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <motion.div
        className="absolute inset-0 bg-gradient-to-r from-transparent via-indigo-400/10 to-transparent"
        animate={{ x: ['-100%', '100%'] }}
        transition={{ duration: 1.8, repeat: Infinity, ease: 'linear' }}
      />
    </motion.div>
  );
}

export const AnimatedEntrance: FC<{
  children: ReactNode;
  index?: number;
  active?: boolean;
  as?: 'div' | 'tr';
  className?: string;
}> = ({ children, index = 0, active = false, as = 'div', className }) => {
  if (!active) {
    if (as === 'tr') {
      return <tr className={className}>{children}</tr>;
    }
    return <>{children}</>;
  }

  const MotionTag = as === 'tr' ? motion.tr : motion.div;

  return (
    <MotionTag
      className={className}
      initial={{ opacity: 0, y: as === 'tr' ? 0 : 8, x: as === 'tr' ? -12 : 0, filter: 'blur(4px)' }}
      animate={{ opacity: 1, y: 0, x: 0, filter: 'blur(0px)' }}
      transition={{
        duration: 0.4,
        delay: index * 0.04,
        ease: [0.22, 1, 0.36, 1],
      }}
    >
      {children}
    </MotionTag>
  );
};

interface DockerResourcePanelProps {
  discoveryKey: number;
  dataReady: boolean;
  isError: boolean;
  isRefetching: boolean;
  tab: DockerResourceTab;
  hostName?: string;
  hostDetail?: string;
  columnCount: number;
  skeletonRows?: number;
  compactSkeleton?: boolean;
  panelClassName?: string;
  empty?: ReactNode;
  isEmpty: boolean;
  /** When true, skip the minimum discovery timer (data was prefetched before tab opened). */
  skipDiscovery?: boolean;
  children: ReactNode | ((ctx: { playEntrance: boolean }) => ReactNode);
}

/** Animated discovery → content transition for Docker resource tables. */
export function DockerResourcePanel({
  discoveryKey,
  dataReady,
  isError,
  isRefetching,
  tab,
  hostName,
  hostDetail,
  columnCount,
  skeletonRows,
  compactSkeleton,
  panelClassName = 'bg-slate-900 border border-slate-850 rounded-2xl overflow-hidden shadow-xl shadow-slate-950/20',
  empty,
  isEmpty,
  skipDiscovery = false,
  children,
}: DockerResourcePanelProps) {
  const discovery = useDiscoveryReveal(discoveryKey, dataReady);
  const showFullDiscovery = skipDiscovery ? !dataReady : discovery.showFullDiscovery;
  const justRevealed = skipDiscovery ? dataReady : discovery.justRevealed;
  const playEntrance = usePlayEntrance(justRevealed, discoveryKey);
  const showSlowRefetch = useSlowRefetch(isRefetching, showFullDiscovery);
  const phases = DOCKER_TAB_PHASES[tab];

  if (isError) {
    return null;
  }

  return (
    <div className={`relative ${panelClassName} ${showSlowRefetch ? 'ring-1 ring-indigo-500/25' : ''}`}>
      {showSlowRefetch && <DockerRefetchShimmer />}

      <AnimatePresence mode="wait">
        {showFullDiscovery ? (
          <motion.div
            key={`discovery-${discoveryKey}-${tab}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 0.99, filter: 'blur(4px)' }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            {hostName && <DockerHostDiscoveryHeader hostName={hostName} hostDetail={hostDetail} />}
            <DockerDiscoveryStatus phases={phases} />
            <div className="p-1">
              <DockerTableSkeleton
                rowCount={skeletonRows}
                columnCount={columnCount}
                compact={compactSkeleton}
              />
            </div>
          </motion.div>
        ) : (
          <motion.div
            key={`content-${discoveryKey}-${tab}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          >
            {isEmpty
              ? empty
              : typeof children === 'function'
                ? children({ playEntrance })
                : children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
