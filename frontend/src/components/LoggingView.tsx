import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download, Pause, Play, Search, Terminal } from 'lucide-react';
import { useServers } from '../api/servers';
import { useContainers, fetchContainerLogs } from '../api/docker';
import DateTimeField, { FilterSelect, TimeRangePresets } from './ui/DateTimeField';
import {
  DateTimeParts,
  EMPTY_DATE_TIME,
  presetRange,
  toIsoFromLocalParts,
} from '../utils/dateTimeFilter';
import { LogLevel, parseDockerLogLine } from '../utils/logLineParser';

type LogSortDir = 'asc' | 'desc';

interface DisplayLogLine {
  raw: string;
  message: string;
  containerName: string;
  serverName: string;
  timestamp: Date | null;
  level: LogLevel;
}

const LEVEL_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'All levels' },
  { value: 'ERROR', label: 'Error' },
  { value: 'WARN', label: 'Warn' },
  { value: 'INFO', label: 'Info' },
  { value: 'DEBUG', label: 'Debug' },
];

export default function LoggingView() {
  const { data: serversData } = useServers();
  const servers = serversData?.servers ?? [];

  const [serverId, setServerId] = useState<string>('');
  const [containerName, setContainerName] = useState<string>('');
  const [environmentFilter, setEnvironmentFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [fromParts, setFromParts] = useState<DateTimeParts>(EMPTY_DATE_TIME);
  const [toParts, setToParts] = useState<DateTimeParts>(EMPTY_DATE_TIME);
  const [sortDir, setSortDir] = useState<LogSortDir>('desc');
  const [isLiveTailing, setIsLiveTailing] = useState(false);
  const [logsList, setLogsList] = useState<DisplayLogLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredServers = useMemo(() => {
    if (!environmentFilter) return servers;
    return servers.filter((s) => s.environment === environmentFilter);
  }, [servers, environmentFilter]);

  const environments = useMemo(
    () => [...new Set(servers.map((s) => s.environment))].sort(),
    [servers]
  );

  const { data: containersData } = useContainers(serverId || undefined);
  const containers = containersData?.containers ?? [];
  const selectedServer = servers.find((s) => s.id === serverId);

  const loadLogs = useCallback(async () => {
    if (!serverId || !containerName) return;
    setLoading(true);
    setError(null);
    try {
      const resp = await fetchContainerLogs(serverId, containerName, 200);
      const serverName = selectedServer?.name ?? serverId;
      setLogsList(
        resp.lines.map((line) => {
          const parsed = parseDockerLogLine(line);
          return {
            raw: parsed.raw,
            message: parsed.message,
            containerName: resp.containerName,
            serverName,
            timestamp: parsed.timestamp,
            level: parsed.level,
          };
        })
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to fetch container logs.');
      setLogsList([]);
    } finally {
      setLoading(false);
    }
  }, [serverId, containerName, selectedServer?.name]);

  useEffect(() => {
    if (filteredServers.length && !filteredServers.some((s) => s.id === serverId)) {
      setServerId(filteredServers[0].id);
      setContainerName('');
    }
  }, [filteredServers, serverId]);

  useEffect(() => {
    if (servers.length && !serverId) {
      setServerId(servers[0].id);
    }
  }, [servers, serverId]);

  useEffect(() => {
    if (containers.length && !containerName) {
      setContainerName(containers[0].name);
    }
  }, [containers, containerName]);

  useEffect(() => {
    if (serverId && containerName) {
      void loadLogs();
    }
  }, [serverId, containerName, loadLogs]);

  useEffect(() => {
    if (!isLiveTailing || !serverId || !containerName) return;
    const interval = setInterval(() => {
      void loadLogs();
    }, 5000);
    return () => clearInterval(interval);
  }, [isLiveTailing, serverId, containerName, loadLogs]);

  const fromIso = toIsoFromLocalParts(fromParts);
  const toIso = toIsoFromLocalParts(toParts, { endOfDay: true });
  const fromDate = fromIso ? new Date(fromIso) : null;
  const toDate = toIso ? new Date(toIso) : null;

  const filteredLogs = useMemo(() => {
    const q = searchQuery.toLowerCase();
    let rows = logsList.filter((log) => {
      if (levelFilter && log.level !== levelFilter) return false;
      if (fromDate && log.timestamp && log.timestamp < fromDate) return false;
      if (toDate && log.timestamp && log.timestamp > toDate) return false;
      if (fromDate && !log.timestamp) return false;
      if (toDate && !log.timestamp) return false;
      return (
        log.message.toLowerCase().includes(q) ||
        log.raw.toLowerCase().includes(q) ||
        log.containerName.toLowerCase().includes(q) ||
        log.serverName.toLowerCase().includes(q)
      );
    });

    rows = [...rows].sort((a, b) => {
      const aTime = a.timestamp?.getTime() ?? 0;
      const bTime = b.timestamp?.getTime() ?? 0;
      return sortDir === 'desc' ? bTime - aTime : aTime - bTime;
    });

    return rows;
  }, [logsList, searchQuery, levelFilter, fromDate, toDate, sortDir]);

  const applyPreset = (hours: number) => {
    const range = presetRange(hours);
    setFromParts(range.from);
    setToParts(range.to);
  };

  const clearTimeRange = () => {
    setFromParts(EMPTY_DATE_TIME);
    setToParts(EMPTY_DATE_TIME);
  };

  const clearFilters = () => {
    setSearchQuery('');
    setLevelFilter('');
    setEnvironmentFilter('');
    clearTimeRange();
    setSortDir('desc');
  };

  const handleExport = () => {
    const blob = new Blob([filteredLogs.map((l) => l.raw).join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexusops_logs_${containerName || 'export'}.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const levelBadge = (level: LogLevel) => {
    if (level === 'INFO') return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25';
    if (level === 'WARN') return 'bg-amber-500/10 text-amber-400 border border-amber-500/25';
    if (level === 'ERROR') return 'bg-rose-500/10 text-rose-400 border border-rose-500/25';
    return 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/25';
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-100 tracking-tight">Container Logs</h2>
        <p className="text-xs text-slate-400 mt-1">
          Tail Docker stdout/stderr with service, level, time range, and sort filters.
        </p>
      </div>

      <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] font-mono text-slate-500">
            {loading ? 'Loading…' : `${filteredLogs.length} matching lines`}
          </p>
          <TimeRangePresets onPreset={applyPreset} onClear={clearTimeRange} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <FilterSelect
            label="Environment"
            value={environmentFilter}
            onChange={(value) => {
              setEnvironmentFilter(value);
              setContainerName('');
            }}
            options={[
              { value: '', label: 'All environments' },
              ...environments.map((env) => ({ value: env, label: env })),
            ]}
          />

          <FilterSelect
            label="Host"
            value={serverId}
            onChange={(value) => {
              setServerId(value);
              setContainerName('');
            }}
            options={[
              ...(filteredServers.length === 0 ? [{ value: '', label: 'No hosts' }] : []),
              ...filteredServers.map((s) => ({
                value: s.id,
                label: `${s.name} (${s.environment})`,
              })),
            ]}
            disabled={filteredServers.length === 0}
          />

          <FilterSelect
            label="Container"
            value={containerName}
            onChange={setContainerName}
            options={[
              ...(containers.length === 0 ? [{ value: '', label: 'No containers' }] : []),
              ...containers.map((c) => ({ value: c.name, label: c.name })),
            ]}
            disabled={!serverId || containers.length === 0}
          />

          <FilterSelect
            label="Level"
            value={levelFilter}
            onChange={setLevelFilter}
            options={LEVEL_OPTIONS}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <DateTimeField label="From" value={fromParts} onChange={setFromParts} defaultTime="00:00" />
          <DateTimeField label="To" value={toParts} onChange={setToParts} defaultTime="23:59" />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] font-mono text-xs">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              placeholder="Search log lines…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input-field pl-9 text-xs font-mono"
            />
          </div>

          <button
            type="button"
            onClick={() => setSortDir((dir) => (dir === 'desc' ? 'asc' : 'desc'))}
            className="filter-chip inline-flex items-center gap-1.5"
          >
            {sortDir === 'desc' ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />}
            {sortDir === 'desc' ? 'Newest first' : 'Oldest first'}
          </button>

          <button
            type="button"
            onClick={() => setIsLiveTailing(!isLiveTailing)}
            disabled={!containerName}
            className={`filter-chip inline-flex items-center gap-1.5 disabled:opacity-40 ${
              isLiveTailing ? 'border-emerald-500/30 text-emerald-400' : ''
            }`}
          >
            {isLiveTailing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {isLiveTailing ? 'Live tail ON' : 'Live tail OFF'}
          </button>

          <button type="button" onClick={clearFilters} className="filter-chip">
            Reset filters
          </button>
        </div>
      </div>

      <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
        <div className="p-3.5 bg-slate-900/60 border-b border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2 font-mono font-bold text-xs text-indigo-400">
            <Terminal className="h-4 w-4" />
            <span>DOCKER LOG STREAM</span>
          </div>
          <button
            type="button"
            onClick={handleExport}
            disabled={filteredLogs.length === 0}
            className="p-1.5 px-3 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10.5px] font-mono text-slate-300 rounded cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
          >
            <Download className="h-3.5 w-3.5" /> Export .log
          </button>
        </div>

        <div className="p-5 bg-slate-950 max-h-[32rem] overflow-y-auto font-mono text-[11px] leading-relaxed space-y-1">
          {error && <p className="text-rose-400 text-center py-4">{error}</p>}
          {loading && filteredLogs.length === 0 && !error && (
            <p className="text-slate-500 text-center py-4 italic">Loading logs…</p>
          )}
          {!loading && !error && filteredLogs.length === 0 && (
            <p className="text-slate-600 text-center py-6 italic">
              {servers.length === 0
                ? 'Register a server to view container logs.'
                : 'No log lines match the current filters.'}
            </p>
          )}
          {filteredLogs.map((log, idx) => (
            <div
              key={`${log.raw}-${idx}`}
              className="flex flex-col sm:flex-row sm:items-start gap-2 py-1 border-b border-slate-900/50 hover:bg-slate-900/30 px-1 rounded"
            >
              <span className="text-[10px] text-slate-500 shrink-0 w-36 whitespace-nowrap">
                {log.timestamp ? log.timestamp.toLocaleString() : '—'}
              </span>
              <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase w-14 text-center shrink-0 ${levelBadge(log.level)}`}>
                {log.level}
              </span>
              <span className="text-[10px] text-indigo-400/90 shrink-0 font-semibold">
                [{log.containerName}@{log.serverName}]
              </span>
              <span className="text-slate-200 break-all">{log.message}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
