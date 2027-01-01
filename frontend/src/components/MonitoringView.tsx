import { useMemo, useState } from 'react';
import { Activity, RefreshCw, Cpu, Server, AlertTriangle } from 'lucide-react';
import { UserRole } from '../types';
import { useMonitoringOverview, useCollectServerMetrics, useMetricsHistory } from '../api/monitoring';
import { useServers } from '../api/servers';

interface MonitoringViewProps {
  currentUserRole: UserRole;
}

export default function MonitoringView({ currentUserRole }: MonitoringViewProps) {
  const canCollect = currentUserRole === 'Admin' || currentUserRole === 'DevOps';
  const { data: overview, isLoading, error, refetch, isFetching } = useMonitoringOverview();
  const { data: serversData } = useServers();
  const collectMetrics = useCollectServerMetrics();

  const [selectedServerId, setSelectedServerId] = useState<string>('');

  const servers = overview?.servers ?? [];
  const aggregateCpu = overview?.aggregateCpu ?? 0;
  const aggregateRam = overview?.aggregateRam ?? 0;
  const aggregateDisk = overview?.aggregateDisk ?? 0;
  const openIncidents = overview?.openIncidents ?? 0;

  const selected = useMemo(
    () => servers.find((s) => s.serverId === selectedServerId) ?? servers[0],
    [servers, selectedServerId]
  );

  const activeServerId = selected?.serverId ?? '';
  const { data: historyData } = useMetricsHistory(activeServerId || undefined, 24);

  const historyCpu = useMemo(() => {
    const points = historyData?.points ?? [];
    if (points.length > 0) {
      return points.map((p) => p.cpu);
    }
    if (!selected) return [0];
    return [selected.metrics.cpu];
  }, [historyData?.points, selected]);

  const historyRam = useMemo(() => {
    const points = historyData?.points ?? [];
    if (points.length > 0) {
      return points.map((p) => p.ram);
    }
    if (!selected) return [0];
    return [selected.metrics.ram];
  }, [historyData?.points, selected]);

  const getSvgPath = (data: number[], height: number, maxVal: number) => {
    const width = 500;
    const padding = 10;
    const stepX = (width - padding * 2) / (data.length - 1);
    const points = data.map((val, idx) => {
      const x = padding + idx * stepX;
      const y = height - padding - (val / maxVal) * (height - padding * 2);
      return `${x},${y}`;
    });
    return `M ${points.join(' L ')}`;
  };

  const getAreaSvgPath = (data: number[], height: number, maxVal: number) => {
    const linePath = getSvgPath(data, height, maxVal);
    const width = 500;
    const padding = 10;
    return `${linePath} L ${width - padding},${height - padding} L ${padding},${height - padding} Z`;
  };

  const handleRefreshAll = async () => {
    if (!canCollect) {
      refetch();
      return;
    }
    const ids = serversData?.servers.map((s) => s.id) ?? [];
    for (const id of ids) {
      try {
        await collectMetrics.mutateAsync(id);
      } catch {
        // continue with remaining hosts
      }
    }
    refetch();
  };

  if (error) {
    return (
      <div className="p-6 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 text-sm">
        Failed to load monitoring data.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight font-sans">
            Host Telemetry Dashboard
          </h2>
          <p className="text-xs text-slate-400">
            Live CPU, RAM, and disk metrics from registered compute hosts (cached + refresh via SSH).
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono">
          {servers.length > 0 && (
            <select
              value={selected?.serverId ?? ''}
              onChange={(e) => setSelectedServerId(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-slate-200"
            >
              {servers.map((s) => (
                <option key={s.serverId} value={s.serverId}>
                  {s.serverName} ({s.environment})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={collectMetrics.isPending || isFetching}
            className="px-3 py-1.5 rounded-lg border flex items-center gap-1.5 cursor-pointer font-semibold text-[11px] bg-emerald-500/10 border-emerald-500/30 text-emerald-400 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 ${collectMetrics.isPending || isFetching ? 'animate-spin' : ''}`}
            />
            {canCollect ? 'Collect Live Metrics' : 'Refresh Cache'}
          </button>
        </div>
      </div>

      {openIncidents > 0 && (
        <div className="flex items-center gap-2 p-3 bg-rose-500/10 border border-rose-500/25 rounded-xl text-rose-300 text-xs">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {openIncidents} open alert incident{openIncidents !== 1 ? 's' : ''} — check Alerts module.
        </div>
      )}

      {isLoading ? (
        <p className="text-slate-500 text-sm">Loading monitoring overview…</p>
      ) : servers.length === 0 ? (
        <p className="text-slate-500 text-sm italic">No servers registered — add a host in Servers first.</p>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
              <span className="text-slate-500 uppercase text-[10px]">Cluster avg CPU</span>
              <p className="text-2xl font-mono font-bold text-slate-100">{aggregateCpu}%</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
              <span className="text-slate-500 uppercase text-[10px]">Cluster avg RAM</span>
              <p className="text-2xl font-mono font-bold text-slate-100">{aggregateRam}%</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-xl">
              <span className="text-slate-500 uppercase text-[10px]">Cluster avg Disk</span>
              <p className="text-2xl font-mono font-bold text-slate-100">{aggregateDisk}%</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
                    <Cpu className="h-4 w-4 text-indigo-400" />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-slate-200">
                      {selected?.serverName} — CPU
                    </h3>
                    <p className="text-[10px] font-mono text-slate-500">Uptime: {selected?.metrics.uptime}</p>
                  </div>
                </div>
                <span className="text-xl font-bold text-slate-100 font-mono">
                  {selected?.metrics.cpu ?? 0}%
                </span>
              </div>
              <div className="bg-slate-950/40 p-2 rounded-xl border border-slate-800/40">
                <svg viewBox="0 0 500 130" className="w-full h-32">
                  <path d={getAreaSvgPath(historyCpu, 130, 100)} fill="url(#cpuGradPhase7)" />
                  <path
                    d={getSvgPath(historyCpu, 130, 100)}
                    fill="none"
                    stroke="#6366f1"
                    strokeWidth="2"
                  />
                  <defs>
                    <linearGradient id="cpuGradPhase7" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                    <Server className="h-4 w-4 text-emerald-400" />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-slate-200">
                      {selected?.serverName} — RAM
                    </h3>
                    <p className="text-[10px] font-mono text-slate-500">
                      Failure rate (24h): {selected?.failureRatePct ?? 0}%
                    </p>
                  </div>
                </div>
                <span className="text-xl font-bold text-slate-100 font-mono">
                  {selected?.metrics.ram ?? 0}%
                </span>
              </div>
              <div className="bg-slate-950/40 p-2 rounded-xl border border-slate-800/40">
                <svg viewBox="0 0 500 130" className="w-full h-32">
                  <path d={getAreaSvgPath(historyRam, 130, 100)} fill="url(#ramGradPhase7)" />
                  <path
                    d={getSvgPath(historyRam, 130, 100)}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="2"
                  />
                  <defs>
                    <linearGradient id="ramGradPhase7" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-4 lg:col-span-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-lg bg-pink-500/10 border border-pink-500/20 flex items-center justify-center">
                    <Activity className="h-4 w-4 text-pink-400" />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-slate-200">Disk utilization</h3>
                    <p className="text-[10px] font-mono text-slate-500">
                      Status: {selected?.status} · Docker: {selected?.metrics.dockerStatus}
                    </p>
                  </div>
                </div>
                <span className="text-xl font-bold text-slate-100 font-mono">
                  {selected?.metrics.disk ?? 0}%
                </span>
              </div>
              <div className="w-full bg-slate-950 rounded-full h-3 border border-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-rose-500 transition-all"
                  style={{ width: `${Math.min(100, selected?.metrics.disk ?? 0)}%` }}
                />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
