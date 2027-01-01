import { useEffect, useMemo, useState } from 'react';
import { Container, UserRole } from '../types';
import { useServers } from '../api/servers';
import { useApplications } from '../api/applications';
import {
  useHostDockerInventory,
  useContainerAction,
  useRemoveContainer,
  useRemoveImage,
  usePrune,
  fetchContainerLogs,
  ContainerAction,
  PruneResource,
} from '../api/docker';
import {
  AnimatedEntrance,
  DockerResourcePanel,
  useDiscoveryReveal,
} from './docker/DockerLoadingUi';
import DockerResourceToolbar from './docker/DockerResourceToolbar';
import DockerStackSidebar from './docker/DockerStackSidebar';
import {
  defaultDockerListControls,
  filterAndSortContainers,
  filterAndSortImages,
  filterAndSortNetworks,
  filterAndSortVolumes,
  uniqueDrivers,
  type DockerListControls,
  type DockerResourceTab,
} from '../utils/dockerResourceFilters';
import {
  applyStackSelection,
  buildDockerStacksForServer,
  type DockerStackSelection,
} from '../utils/dockerStackClassifier';
import {
  List,
  Layers,
  HardDrive,
  Globe,
  Terminal,
  Search,
  Play,
  Square,
  RefreshCw,
  Trash2,
  Lock,
  Download,
  Loader2,
  ServerCrash,
  AlertTriangle,
} from 'lucide-react';

interface DockerViewProps {
  currentUserRole: UserRole;
  confirmAction?: (message: string, onConfirm: () => void, title?: string) => void;
}

function extractErrorDetail(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((d) => (d as { msg?: string })?.msg)
      .filter((m): m is string => Boolean(m));
    if (msgs.length) return msgs.join('; ');
  }
  return fallback;
}

type TabControlsState = Record<DockerResourceTab, DockerListControls>;

function createDefaultTabControls(): TabControlsState {
  return {
    containers: defaultDockerListControls('containers'),
    images: defaultDockerListControls('images'),
    volumes: defaultDockerListControls('volumes'),
    networks: defaultDockerListControls('networks'),
  };
}

function NoFilterMatches({ colSpan, label }: { colSpan: number; label: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-10 text-center">
        <p className="text-slate-400 text-xs font-medium">No {label} match the current search or filters.</p>
        <p className="text-[10px] text-slate-600 font-mono mt-1">Try clearing filters or broadening your search.</p>
      </td>
    </tr>
  );
}

function formatTabCount(query: { isPending: boolean; data?: unknown }, count: number): string {
  if (query.isPending && query.data === undefined) return '…';
  return String(count);
}

function isQueryReady(query: { isLoading: boolean; isPending: boolean }): boolean {
  return !query.isLoading && !query.isPending;
}

function isQueryRefetching(
  serverSelected: boolean,
  query: { isFetching: boolean; isPending: boolean }
): boolean {
  return serverSelected && query.isFetching && !query.isPending;
}

export default function DockerView({
  currentUserRole,
  confirmAction,
}: DockerViewProps) {
  const { data: serversData, isLoading: serversLoading } = useServers();
  const servers = serversData?.servers ?? [];

  const [selectedServerId, setSelectedServerId] = useState<string>('');
  // Default to the first server once the list resolves.
  useEffect(() => {
    if (!selectedServerId && servers.length > 0) {
      setSelectedServerId(servers[0].id);
    }
  }, [servers, selectedServerId]);

  const selectedServer = servers.find((s) => s.id === selectedServerId);

  const [activeTab, setActiveTab] = useState<DockerResourceTab>('containers');
  const [selectedStackId, setSelectedStackId] = useState<DockerStackSelection>('all');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [discoveryKey, setDiscoveryKey] = useState(0);
  const [tabControls, setTabControls] = useState<TabControlsState>(createDefaultTabControls);

  const { data: appsData, isLoading: appsLoading } = useApplications();
  const serverStacks = useMemo(
    () => buildDockerStacksForServer(appsData?.applications ?? [], selectedServerId),
    [appsData?.applications, selectedServerId]
  );

  useEffect(() => {
    if (selectedServerId) {
      setDiscoveryKey((k) => k + 1);
    }
  }, [selectedServerId]);

  useEffect(() => {
    if (!selectedServerId) return;
    if (serverStacks.length > 0) {
      setSelectedStackId(serverStacks[0].id);
    } else {
      setSelectedStackId('all');
    }
  }, [selectedServerId, serverStacks]);

  useEffect(() => {
    setTabControls(createDefaultTabControls());
  }, [selectedServerId, selectedStackId]);

  const inventory = useHostDockerInventory(selectedServerId || undefined, { autoRefresh });
  const {
    containers: allContainers,
    images: allImages,
    volumes: allVolumes,
    networks: allNetworks,
    containersQ,
    imagesQ,
    volumesQ,
    networksQ,
    isInventoryReady,
    isAnyFetching,
    refetchAll,
  } = inventory;

  const scopedInventory = useMemo(
    () =>
      applyStackSelection(
        {
          containers: allContainers,
          images: allImages,
          volumes: allVolumes,
          networks: allNetworks,
        },
        serverStacks,
        selectedStackId
      ),
    [allContainers, allImages, allVolumes, allNetworks, serverStacks, selectedStackId]
  );

  const { containers, images, volumes, networks } = scopedInventory;

  const filteredContainers = useMemo(
    () => filterAndSortContainers(containers, tabControls.containers),
    [containers, tabControls.containers]
  );
  const filteredImages = useMemo(
    () => filterAndSortImages(images, tabControls.images),
    [images, tabControls.images]
  );
  const filteredVolumes = useMemo(
    () => filterAndSortVolumes(volumes, tabControls.volumes),
    [volumes, tabControls.volumes]
  );
  const filteredNetworks = useMemo(
    () => filterAndSortNetworks(networks, tabControls.networks),
    [networks, tabControls.networks]
  );

  const volumeDrivers = useMemo(() => uniqueDrivers(volumes), [volumes]);
  const networkDrivers = useMemo(() => uniqueDrivers(networks), [networks]);

  const containerAction = useContainerAction(selectedServerId || undefined);
  const removeContainer = useRemoveContainer(selectedServerId || undefined);
  const removeImage = useRemoveImage(selectedServerId || undefined);
  const prune = usePrune(selectedServerId || undefined);

  const canModify = currentUserRole === 'Admin' || currentUserRole === 'DevOps';
  const canPurge = currentUserRole === 'Admin';

  // ── Log viewer state ─────────────────────────────────────────────────────
  const [logTarget, setLogTarget] = useState<string>('');
  const [logLines, setLogLines] = useState<string[]>([]);
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState<string>('');
  const [logSearchQuery, setLogSearchQuery] = useState('');

  // Reset transient state when switching hosts.
  useEffect(() => {
    setLogTarget('');
    setLogLines([]);
    setLogError('');
  }, [selectedServerId]);

  const loadLogs = async (containerName: string) => {
    if (!selectedServerId || !containerName) return;
    setLogTarget(containerName);
    setLogLoading(true);
    setLogError('');
    try {
      const res = await fetchContainerLogs(selectedServerId, containerName, 200);
      setLogLines(res.lines);
          } catch (err) {
      setLogLines([]);
      setLogError(extractErrorDetail(err, 'Failed to fetch container logs.'));
    } finally {
      setLogLoading(false);
    }
  };

  const handleContainerAction = async (c: Container, action: ContainerAction) => {
    if (!canModify) {
      alert(
        'Permission Denied: Your active role lacks DevOps or Admin clearance to dispatch container control frames.'
      );
      return;
    }
    try {
      const res = await containerAction.mutateAsync({ name: c.name, action });
            alert(`Container '${c.name}' ${action} dispatched successfully. ${res.message}`);
    } catch (err) {
      alert(extractErrorDetail(err, `Failed to ${action} container '${c.name}'.`));
    }
  };

  const handleDeleteContainer = (c: Container) => {
    if (!canPurge) {
      alert(
        'Permission Denied: Core Docker container decommissioning can only be dispatched by Root Admin users.'
      );
      return;
    }
    const msg = `CRITICAL WARNING: Completely PURGE container '${c.name}' on server '${c.serverName}'? This forces removal (docker rm -f) and is non-reversible.`;
    const performDelete = async () => {
      try {
        await removeContainer.mutateAsync(c.name);
                alert(`Container '${c.name}' purged successfully.`);
        if (logTarget === c.name) {
          setLogTarget('');
          setLogLines([]);
        }
      } catch (err) {
        alert(extractErrorDetail(err, `Failed to purge container '${c.name}'.`));
      }
    };
    if (confirmAction) {
      confirmAction(msg, performDelete, 'Decommission Docker Container');
    } else if (confirm(msg)) {
      performDelete();
    }
  };

  const handleDeleteImage = (imageRef: string) => {
    if (!canPurge) {
      alert('Permission Denied: Image removal requires Root Admin clearance.');
      return;
    }
    const msg = `Remove image '${imageRef}' from server '${selectedServer?.name ?? selectedServerId}'?`;
    const performDelete = async () => {
      try {
        const res = await removeImage.mutateAsync(imageRef);
        alert(res.message);
      } catch (err) {
        alert(extractErrorDetail(err, `Failed to remove image '${imageRef}'.`));
      }
    };
    if (confirmAction) {
      confirmAction(msg, performDelete, 'Remove Docker Image');
    } else if (confirm(msg)) {
      performDelete();
    }
  };

  const handlePrune = (resource: PruneResource, label: string) => {
    if (!canPurge) {
      alert('Permission Denied: Docker prune operations require Root Admin clearance.');
      return;
    }
    const msg = `Prune ${label} on server '${selectedServer?.name ?? selectedServerId}'? Unused ${label} will be permanently removed.`;
    const performPrune = async () => {
      try {
        const res = await prune.mutateAsync(resource);
                alert(`Prune complete: ${res.message}`);
      } catch (err) {
        alert(extractErrorDetail(err, `Failed to prune ${label}.`));
      }
    };
    if (confirmAction) {
      confirmAction(msg, performPrune, `Prune Docker ${label}`);
    } else if (confirm(msg)) {
      performPrune();
    }
  };

  const exportLogs = () => {
    if (logLines.length === 0) {
      alert('No logs loaded to export.');
      return;
    }
    const blob = new Blob([logLines.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OpsDeck_logs_${logTarget || 'container'}.log`;
    a.click();
    URL.revokeObjectURL(url);
        alert(`Downloaded logs file payload successfully: OpsDeck_logs_${logTarget}.log`);
  };

  const filteredLogs = logLines.filter((l) =>
    l.toLowerCase().includes(logSearchQuery.toLowerCase())
  );

  // ── Shared small renderers ────────────────────────────────────────────────
  const activeQuery =
    activeTab === 'containers'
      ? containersQ
      : activeTab === 'images'
      ? imagesQ
      : activeTab === 'volumes'
      ? volumesQ
      : networksQ;

  const gatewayError = (activeQuery.error as { response?: { data?: { detail?: string } } })
    ?.response?.data?.detail;

  const { showFullDiscovery } = useDiscoveryReveal(discoveryKey, isInventoryReady);

  const handleManualRefresh = async () => {
    if (!selectedServerId || manualRefreshing) return;
    setManualRefreshing(true);
    try {
      await refetchAll();
    } finally {
      setManualRefreshing(false);
    }
  };

  const hostDetail = selectedServer
    ? `${selectedServer.ipAddress} · ${selectedServer.environment} · ${selectedServer.hostname}`
    : undefined;

  return (
    <div className="space-y-6">
      {/* Title + host selector — single row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-slate-100 tracking-tight shrink-0">
          Docker Resource Manager
        </h2>
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <label className="text-[10px] uppercase font-mono text-slate-500 tracking-wider">
            Target Host
          </label>
          <select
            value={selectedServerId}
            onChange={(e) => setSelectedServerId(e.target.value)}
            disabled={serversLoading || servers.length === 0}
            className="bg-slate-900 border border-slate-700/80 p-2 rounded-lg text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 min-w-56 disabled:opacity-40"
          >
            {servers.length === 0 ? (
              <option value="">{serversLoading ? 'Loading hosts…' : 'No servers registered'}</option>
            ) : (
              servers.map((s) => (
                <option key={s.id} value={s.id}>
                  🖥️ {s.name} ({s.environment}) — {s.ipAddress}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={!selectedServerId || manualRefreshing || isAnyFetching}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-mono text-slate-300 hover:border-indigo-500/40 hover:text-indigo-300 disabled:opacity-40 transition"
            title="Refresh Docker inventory over SSH"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${manualRefreshing || isAnyFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <label className="inline-flex items-center gap-2 px-2.5 py-2 rounded-lg border border-slate-800 bg-slate-950/40 text-[10px] font-mono text-slate-500 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="rounded border-slate-600 bg-slate-900 text-indigo-500 focus:ring-indigo-500/30"
            />
            Auto (60s)
          </label>
          {(manualRefreshing || isAnyFetching) && !showFullDiscovery && (
            <Loader2 className="h-4 w-4 text-indigo-400 animate-spin" />
          )}
        </div>
      </div>

      {/* No server registered */}
      {!serversLoading && servers.length === 0 && (
        <div className="bg-slate-900 border border-dashed border-slate-800 rounded-2xl p-10 text-center">
          <ServerCrash className="h-9 w-9 text-slate-600 mx-auto mb-3" />
          <p className="text-slate-300 text-sm font-medium">No compute hosts registered</p>
          <p className="text-[11px] text-slate-500 font-mono mt-1">
            Register a server under the Servers module to manage its Docker resources here.
          </p>
        </div>
      )}

      {selectedServerId && (
        <div className="flex flex-col lg:flex-row gap-6">
          <DockerStackSidebar
            stacks={serverStacks}
            selection={selectedStackId}
            onSelect={setSelectedStackId}
            inventory={{
              containers: allContainers,
              images: allImages,
              volumes: allVolumes,
              networks: allNetworks,
            }}
            appsLoading={appsLoading}
          />

          <div className="flex-1 min-w-0 space-y-6">
          {/* Navigation Subtabs */}
          <div className="border-b border-slate-800 flex items-center justify-between bg-slate-950/20 px-4 rounded-xl">
            <div className="flex gap-2">
              <button
                onClick={() => setActiveTab('containers')}
                className={`py-3.5 px-4 text-xs font-semibold font-mono tracking-tight border-b-2 transition flex items-center gap-2 cursor-pointer ${
                  activeTab === 'containers'
                    ? 'border-indigo-500 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <List className="h-4 w-4 text-indigo-400" /> Containers ({formatTabCount(containersQ, containers.length)})
              </button>
              <button
                onClick={() => setActiveTab('images')}
                className={`py-3.5 px-4 text-xs font-semibold font-mono tracking-tight border-b-2 transition flex items-center gap-2 cursor-pointer ${
                  activeTab === 'images'
                    ? 'border-indigo-500 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Layers className="h-4 w-4 text-violet-400" /> Images ({formatTabCount(imagesQ, images.length)})
              </button>
              <button
                onClick={() => setActiveTab('volumes')}
                className={`py-3.5 px-4 text-xs font-semibold font-mono tracking-tight border-b-2 transition flex items-center gap-2 cursor-pointer ${
                  activeTab === 'volumes'
                    ? 'border-indigo-500 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <HardDrive className="h-4 w-4 text-emerald-400" /> Volumes ({formatTabCount(volumesQ, volumes.length)})
              </button>
              <button
                onClick={() => setActiveTab('networks')}
                className={`py-3.5 px-4 text-xs font-semibold font-mono tracking-tight border-b-2 transition flex items-center gap-2 cursor-pointer ${
                  activeTab === 'networks'
                    ? 'border-indigo-500 text-slate-100'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Globe className="h-4 w-4 text-pink-400" /> Networks ({formatTabCount(networksQ, networks.length)})
              </button>
            </div>
            {!canModify && (
              <span className="text-[10px] uppercase font-mono text-amber-500 bg-amber-500/10 border border-amber-500/20 py-1 px-2.5 rounded font-bold tracking-wider flex items-center gap-1.5 select-none">
                <Lock className="h-3.5 w-3.5" /> Read-Only Node Controls
              </span>
            )}
          </div>

          {/* Gateway / daemon error banner */}
          {activeQuery.isError && (
            <div className="bg-rose-500/5 border border-rose-500/20 text-rose-300 rounded-xl p-4 flex items-start gap-3 text-xs">
              <AlertTriangle className="h-5 w-5 text-rose-500 shrink-0" />
              <div>
                <span className="font-semibold block font-sans">Docker daemon unreachable</span>
                <span className="font-mono text-[11px] text-rose-400/90">
                  {gatewayError ||
                    'Could not reach the Docker daemon on this host. Confirm SSH connectivity and that Docker is installed/running (use the Servers SSH test).'}
                </span>
              </div>
            </div>
          )}

          {/* Containers tab */}
          {activeTab === 'containers' && !activeQuery.isError && (
            <DockerResourcePanel
              discoveryKey={discoveryKey}
              dataReady={isQueryReady(containersQ)}
              isError={containersQ.isError}
              isRefetching={isQueryRefetching(Boolean(selectedServerId), containersQ)}
              skipDiscovery={containersQ.data !== undefined}
              tab="containers"
              hostName={selectedServer?.name}
              hostDetail={hostDetail}
              columnCount={8}
              skeletonRows={7}
              isEmpty={containers.length === 0}
              empty={
                <div className="p-10 text-center">
                  <List className="h-8 w-8 text-slate-600 mx-auto mb-2" />
                  <p className="text-slate-400 text-xs font-medium">No containers on this host</p>
                </div>
              }
            >
              {({ playEntrance }) => (
                <>
                  <DockerResourceToolbar
                    tab="containers"
                    controls={tabControls.containers}
                    onChange={(patch) =>
                      setTabControls((prev) => ({
                        ...prev,
                        containers: { ...prev.containers, ...patch },
                      }))
                    }
                    onReset={() =>
                      setTabControls((prev) => ({
                        ...prev,
                        containers: defaultDockerListControls('containers'),
                      }))
                    }
                    filteredCount={filteredContainers.length}
                    totalCount={containers.length}
                  />
                  <div className="overflow-x-auto select-none">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-slate-800 bg-slate-950/30 text-slate-400 font-mono text-[10px] uppercase font-bold tracking-wider">
                      <tr className="border-b border-slate-850">
                        <th className="py-3 px-4">Container ID / Name</th>
                        <th className="py-3 px-4">Sourced Image Tag</th>
                        <th className="py-3 px-4">Node host location</th>
                        <th className="py-3 px-4">Network Ports mappings</th>
                        <th className="py-3 px-4">Memory footprint</th>
                        <th className="py-3 px-4">CPU Core usage</th>
                        <th className="py-3 px-4">Status & Uptime</th>
                        <th className="py-3 px-5 text-right">Controller action logs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850 text-slate-300 font-sans">
                      {filteredContainers.length === 0 && containers.length > 0 ? (
                        <NoFilterMatches colSpan={8} label="containers" />
                      ) : (
                      filteredContainers.map((c, rowIdx) => {
                        const isRunning = c.status === 'running';
                        return (
                          <AnimatedEntrance
                            key={c.id}
                            as="tr"
                            index={rowIdx}
                            active={playEntrance}
                            className="hover:bg-slate-950/20 transition"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <span
                                  onClick={() => loadLogs(c.name)}
                                  className="h-4.5 w-4.5 text-[9px] rounded-md font-mono bg-indigo-500/10 border border-indigo-500/15 flex items-center justify-center text-indigo-400 font-bold hover:bg-indigo-600 hover:text-white cursor-pointer"
                                  title="Open Console Logger"
                                >
                                  $_
                                </span>
                                <div>
                                  <span className="font-semibold text-slate-200 block truncate font-sans text-xs">
                                    {c.name}
                                  </span>
                                  <span className="text-[9px] font-mono text-slate-500 select-all block leading-none">
                                    id: {c.id}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-400 text-[11px] truncate max-w-44">
                              {c.image}
                            </td>
                            <td className="py-3 px-4 text-slate-300 font-sans font-medium text-xs">
                              🖥️ {c.serverName}
                            </td>
                            <td className="py-3 px-4 font-mono text-[11px] text-indigo-400 select-all">
                              {c.ports}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-400 text-[11px]">
                              {c.memoryUsage}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-400 text-[11px]">
                              {c.cpuPercent > 0 ? `${c.cpuPercent}%` : '0%'}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex flex-col">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold tracking-tight border uppercase w-fit ${
                                    isRunning
                                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20'
                                      : 'bg-rose-500/15 text-rose-400 border-rose-500/20'
                                  }`}
                                >
                                  {c.status}
                                </span>
                                <span className="text-[10px] text-slate-500 font-mono mt-0.5 leading-none">
                                  {c.uptime}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                {isRunning ? (
                                  <button
                                    onClick={() => handleContainerAction(c, 'stop')}
                                    disabled={containerAction.isPending}
                                    className="p-1.5 bg-slate-800 hover:bg-rose-500/10 text-slate-400 hover:text-rose-400 border border-slate-705 rounded-lg transition disabled:opacity-40"
                                    title="Stop Docker Container"
                                  >
                                    <Square className="h-3.5 w-3.5 fill-current" />
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleContainerAction(c, 'start')}
                                    disabled={containerAction.isPending}
                                    className="p-1.5 bg-slate-800 hover:bg-emerald-500/10 text-slate-400 hover:text-emerald-400 border border-slate-705 rounded-lg transition disabled:opacity-40"
                                    title="Start Docker Container"
                                  >
                                    <Play className="h-3.5 w-3.5 fill-current" />
                                  </button>
                                )}
                                <button
                                  onClick={() => handleContainerAction(c, 'restart')}
                                  disabled={containerAction.isPending}
                                  className="p-1.5 bg-slate-800 hover:bg-indigo-500/10 text-slate-400 hover:text-indigo-400 border border-slate-705 rounded-lg transition disabled:opacity-40"
                                  title="Force Warm Restart"
                                >
                                  <RefreshCw className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDeleteContainer(c)}
                                  disabled={removeContainer.isPending}
                                  className="p-1.5 bg-slate-800 hover:bg-rose-500/10 text-slate-400 hover:text-rose-400 border border-slate-705 rounded-lg transition disabled:opacity-40"
                                  title="Decommission Container (Admin)"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </AnimatedEntrance>
                        );
                      })
                      )}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </DockerResourcePanel>
          )}

          {/* Images tab */}
          {activeTab === 'images' && !activeQuery.isError && (
            <DockerResourcePanel
              discoveryKey={discoveryKey}
              dataReady={isQueryReady(imagesQ)}
              isError={imagesQ.isError}
              isRefetching={isQueryRefetching(Boolean(selectedServerId), imagesQ)}
              skipDiscovery={imagesQ.data !== undefined}
              tab="images"
              hostName={selectedServer?.name}
              hostDetail={hostDetail}
              columnCount={canPurge ? 5 : 4}
              skeletonRows={5}
              compactSkeleton
              isEmpty={images.length === 0}
              empty={<p className="text-slate-500 italic text-xs p-6">No images on this host.</p>}
            >
              {({ playEntrance }) => (
                <div className="space-y-0">
                  <DockerResourceToolbar
                    tab="images"
                    controls={tabControls.images}
                    onChange={(patch) =>
                      setTabControls((prev) => ({
                        ...prev,
                        images: { ...prev.images, ...patch },
                      }))
                    }
                    onReset={() =>
                      setTabControls((prev) => ({
                        ...prev,
                        images: defaultDockerListControls('images'),
                      }))
                    }
                    filteredCount={filteredImages.length}
                    totalCount={images.length}
                  />
                  <div className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold font-mono uppercase text-slate-400 tracking-wider">
                      Image Registries on Host
                    </h3>
                    {canPurge && (
                      <button
                        onClick={() => handlePrune('images', 'images')}
                        disabled={prune.isPending}
                        className="px-3 py-1.5 bg-slate-800 border border-slate-705 rounded hover:bg-slate-705 text-xs text-slate-300 font-mono transition disabled:opacity-40"
                      >
                        🧹 Prune dangling Images
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto select-none rounded-xl border border-slate-800/60">
                    <table className="w-full border-collapse text-left text-xs text-slate-300">
                      <thead className="bg-slate-950/40 border-b border-slate-850 text-slate-500 font-mono text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Repository ID</th>
                          <th className="py-3 px-4">Tag</th>
                          <th className="py-3 px-4">Size</th>
                          <th className="py-3 px-4">Created</th>
                          {canPurge && <th className="py-3 px-4 text-right">Actions</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-850">
                        {filteredImages.length === 0 && images.length > 0 ? (
                          <NoFilterMatches colSpan={canPurge ? 5 : 4} label="images" />
                        ) : (
                        filteredImages.map((img, rowIdx) => {
                          const imageRef =
                            img.repository === '<none>' ? img.id : `${img.repository}:${img.tag}`;
                          return (
                            <AnimatedEntrance
                              key={`${img.id}-${img.tag}`}
                              as="tr"
                              index={rowIdx}
                              active={playEntrance}
                            >
                              <td className="py-3.5 px-4 font-bold text-slate-200">
                                <span className="flex items-center gap-2">
                                  🐳 {img.repository}
                                  <span className="px-1 py-0.5 rounded text-[8px] bg-slate-800 text-slate-450 font-mono select-all">
                                    {img.id}
                                  </span>
                                </span>
                              </td>
                              <td className="py-3.5 px-4 font-mono text-indigo-400 text-xs">{img.tag}</td>
                              <td className="py-3.5 px-4 font-mono">{img.size}</td>
                              <td className="py-3.5 px-4 text-slate-400 text-xs">{img.created}</td>
                              {canPurge && (
                                <td className="py-3.5 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteImage(imageRef)}
                                    disabled={removeImage.isPending}
                                    className="p-1.5 bg-slate-800 hover:bg-rose-500/10 text-slate-400 hover:text-rose-400 border border-slate-705 rounded-lg transition disabled:opacity-40"
                                    title="Remove image"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </td>
                              )}
                            </AnimatedEntrance>
                          );
                        })
                        )}
                      </tbody>
                    </table>
                  </div>
                  </div>
                </div>
              )}
            </DockerResourcePanel>
          )}

          {/* Volumes tab */}
          {activeTab === 'volumes' && !activeQuery.isError && (
            <DockerResourcePanel
              discoveryKey={discoveryKey}
              dataReady={isQueryReady(volumesQ)}
              isError={volumesQ.isError}
              isRefetching={isQueryRefetching(Boolean(selectedServerId), volumesQ)}
              skipDiscovery={volumesQ.data !== undefined}
              tab="volumes"
              hostName={selectedServer?.name}
              hostDetail={hostDetail}
              columnCount={4}
              skeletonRows={5}
              compactSkeleton
              isEmpty={volumes.length === 0}
              empty={<p className="text-slate-500 italic text-xs p-6">No volumes on this host.</p>}
            >
              {({ playEntrance }) => (
                <div className="space-y-0">
                  <DockerResourceToolbar
                    tab="volumes"
                    controls={tabControls.volumes}
                    onChange={(patch) =>
                      setTabControls((prev) => ({
                        ...prev,
                        volumes: { ...prev.volumes, ...patch },
                      }))
                    }
                    onReset={() =>
                      setTabControls((prev) => ({
                        ...prev,
                        volumes: defaultDockerListControls('volumes'),
                      }))
                    }
                    filteredCount={filteredVolumes.length}
                    totalCount={volumes.length}
                    driverOptions={volumeDrivers}
                  />
                  <div className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold font-mono uppercase text-slate-400 tracking-wider">
                      Docker Persistent Storage volumes
                    </h3>
                    {canPurge && (
                      <button
                        onClick={() => handlePrune('volumes', 'volumes')}
                        disabled={prune.isPending}
                        className="px-3 py-1.5 bg-slate-800 border border-slate-705 rounded hover:bg-slate-705 text-xs text-slate-300 font-mono transition disabled:opacity-40"
                      >
                        🧹 Prune unused Volumes
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto select-none rounded-xl border border-slate-800/60">
                    <table className="w-full border-collapse text-left text-xs text-slate-300">
                      <thead className="bg-slate-950/40 border-b border-slate-850 text-slate-500 font-mono text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Volume Name</th>
                          <th className="py-3 px-4">Driver</th>
                          <th className="py-3 px-4">Scope</th>
                          <th className="py-3 px-4">Size on Host</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-850 font-mono">
                        {filteredVolumes.length === 0 && volumes.length > 0 ? (
                          <NoFilterMatches colSpan={4} label="volumes" />
                        ) : (
                        filteredVolumes.map((vol, rowIdx) => (
                          <AnimatedEntrance key={vol.name} as="tr" index={rowIdx} active={playEntrance}>
                            <td className="py-3.5 px-4 font-bold text-slate-200">📂 {vol.name}</td>
                            <td className="py-3.5 px-4">{vol.driver}</td>
                            <td className="py-3.5 px-4">{vol.scope}</td>
                            <td className="py-3.5 px-4 font-semibold text-emerald-400">{vol.size}</td>
                          </AnimatedEntrance>
                        ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  </div>
                </div>
              )}
            </DockerResourcePanel>
          )}

          {/* Networks tab */}
          {activeTab === 'networks' && !activeQuery.isError && (
            <DockerResourcePanel
              discoveryKey={discoveryKey}
              dataReady={isQueryReady(networksQ)}
              isError={networksQ.isError}
              isRefetching={isQueryRefetching(Boolean(selectedServerId), networksQ)}
              skipDiscovery={networksQ.data !== undefined}
              tab="networks"
              hostName={selectedServer?.name}
              hostDetail={hostDetail}
              columnCount={4}
              skeletonRows={5}
              compactSkeleton
              isEmpty={networks.length === 0}
              empty={<p className="text-slate-500 italic text-xs p-6">No networks on this host.</p>}
            >
              {({ playEntrance }) => (
                <div className="space-y-0">
                  <DockerResourceToolbar
                    tab="networks"
                    controls={tabControls.networks}
                    onChange={(patch) =>
                      setTabControls((prev) => ({
                        ...prev,
                        networks: { ...prev.networks, ...patch },
                      }))
                    }
                    onReset={() =>
                      setTabControls((prev) => ({
                        ...prev,
                        networks: defaultDockerListControls('networks'),
                      }))
                    }
                    filteredCount={filteredNetworks.length}
                    totalCount={networks.length}
                    driverOptions={networkDrivers}
                  />
                  <div className="p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold font-mono uppercase text-slate-400 tracking-wider">
                      Docker Bridge & Overlay virtual subnets
                    </h3>
                    {canPurge && (
                      <button
                        onClick={() => handlePrune('networks', 'networks')}
                        disabled={prune.isPending}
                        className="px-3 py-1.5 bg-slate-800 border border-slate-705 rounded hover:bg-slate-705 text-xs text-slate-300 font-mono transition disabled:opacity-40"
                      >
                        🧹 Prune unused Networks
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto select-none rounded-xl border border-slate-800/60">
                    <table className="w-full border-collapse text-left text-xs text-slate-300">
                      <thead className="bg-slate-950/40 border-b border-slate-850 text-slate-500 font-mono text-[10px]">
                        <tr>
                          <th className="py-3 px-4">Network Name</th>
                          <th className="py-3 px-4">Driver type</th>
                          <th className="py-3 px-4">Scope configuration</th>
                          <th className="py-3 px-4">Subnet block</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-850 font-mono text-xs">
                        {filteredNetworks.length === 0 && networks.length > 0 ? (
                          <NoFilterMatches colSpan={4} label="networks" />
                        ) : (
                        filteredNetworks.map((net, rowIdx) => (
                          <AnimatedEntrance key={net.name} as="tr" index={rowIdx} active={playEntrance}>
                            <td className="py-3.5 px-4 font-bold text-slate-200">🕸️ {net.name}</td>
                            <td className="py-3.5 px-4">{net.driver}</td>
                            <td className="py-3.5 px-4">{net.scope}</td>
                            <td className="py-3.5 px-4 text-indigo-400 font-semibold select-all">
                              {net.subnet}
                            </td>
                          </AnimatedEntrance>
                        ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  </div>
                </div>
              )}
            </DockerResourcePanel>
          )}

          {/* Live STDOUT console log stream */}
          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-indigo-400 font-mono font-bold text-xs">
                <Terminal className="h-4.5 w-4.5" />
                <span>CONTAINER INSTANCE LOG ENGINE (STDOUT & STDERR)</span>
              </div>

              <div className="flex items-center gap-4 text-xs font-mono">
                <select
                  value={logTarget}
                  onChange={(e) => {
                    if (e.target.value) loadLogs(e.target.value);
                    else {
                      setLogTarget('');
                      setLogLines([]);
                    }
                  }}
                  className="bg-slate-900 border border-slate-700/80 p-1.5 rounded-lg text-slate-200 text-xs focus:outline-none"
                >
                  <option value="">— Select container —</option>
                  {containers.map((c) => (
                    <option key={c.id} value={c.name}>
                      🐳 {c.name}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    placeholder="Lookup line..."
                    value={logSearchQuery}
                    onChange={(e) => setLogSearchQuery(e.target.value)}
                    className="bg-slate-900 border border-slate-700/80 pl-8 pr-3 py-1 w-44 rounded-lg text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                {logTarget && (
                  <button
                    onClick={() => loadLogs(logTarget)}
                    disabled={logLoading}
                    className="p-1 px-2.5 bg-slate-800 text-slate-300 hover:text-white rounded border border-slate-705 flex items-center gap-1.5 transition disabled:opacity-40"
                    title="Refresh log tail"
                  >
                    <RefreshCw className={`h-3 w-3 ${logLoading ? 'animate-spin' : ''}`} /> Refresh
                  </button>
                )}

                <button
                  onClick={exportLogs}
                  className="p-1 px-2.5 bg-slate-800 text-slate-300 hover:text-white rounded border border-slate-705 flex items-center gap-1.5 transition"
                  title="Download stdout payload dump"
                >
                  <Download className="h-3 w-3" /> Export
                </button>
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-900 p-4 rounded-xl max-h-56 overflow-y-auto font-mono text-[11px] text-slate-300 space-y-1">
              {logLoading ? (
                <div className="text-slate-500 flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Tailing container logs…
                </div>
              ) : logError ? (
                <p className="text-rose-400">{logError}</p>
              ) : !logTarget ? (
                <p className="text-slate-500 italic">
                  Select a container (or click its <span className="text-indigo-400">$_</span> badge) to
                  stream its last 200 log lines.
                </p>
              ) : filteredLogs.length > 0 ? (
                filteredLogs.map((log, idx) => {
                  let style = 'text-slate-300';
                  if (log.includes('[ERROR]') || log.toLowerCase().includes('error'))
                    style = 'text-rose-400 font-semibold';
                  if (log.includes('[WARN]') || log.toLowerCase().includes('warn'))
                    style = 'text-amber-400';
                  if (log.includes('[SUCCESS]')) style = 'text-emerald-400';
                  if (log.includes('[DEBUG]')) style = 'text-indigo-400';
                  return (
                    <div key={idx} className={`${style} hover:bg-slate-950/20 py-0.5 px-1 rounded`}>
                      {log}
                    </div>
                  );
                })
              ) : (
                <p className="text-slate-500 italic">
                  {logLines.length === 0
                    ? 'No log output returned for this container.'
                    : 'No lines match the active search filter.'}
                </p>
              )}
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
