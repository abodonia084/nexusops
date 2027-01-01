import { useMemo, useState } from 'react';
import { AuditSortBy, AuditSortDir, useAuditLogs } from '../api/audit';
import DateTimeField, { FilterSelect, TimeRangePresets } from './ui/DateTimeField';
import {
  DateTimeParts,
  EMPTY_DATE_TIME,
  presetRange,
  toIsoFromLocalParts,
} from '../utils/dateTimeFilter';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';

const PAGE_SIZE = 25;

const DEFAULT_SERVICES = [
  'Auth',
  'Servers',
  'Applications',
  'Docker',
  'Deployments',
  'Backups',
  'Users',
  'Alerts',
];

function SortHeader({
  label,
  column,
  sortBy,
  sortDir,
  onSort,
}: {
  label: string;
  column: AuditSortBy;
  sortBy: AuditSortBy;
  sortDir: AuditSortDir;
  onSort: (column: AuditSortBy) => void;
}) {
  const active = sortBy === column;
  const Icon = active ? (sortDir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;

  return (
    <button
      type="button"
      onClick={() => onSort(column)}
      className="inline-flex items-center gap-1 hover:text-slate-200 transition"
    >
      {label}
      <Icon className={`h-3 w-3 ${active ? 'text-indigo-400' : 'text-slate-600'}`} />
    </button>
  );
}

export default function AuditView() {
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [fromParts, setFromParts] = useState<DateTimeParts>(EMPTY_DATE_TIME);
  const [toParts, setToParts] = useState<DateTimeParts>(EMPTY_DATE_TIME);
  const [sortBy, setSortBy] = useState<AuditSortBy>('timestamp');
  const [sortDir, setSortDir] = useState<AuditSortDir>('desc');
  const [page, setPage] = useState(0);

  const queryParams = useMemo(
    () => ({
      query: searchQuery || undefined,
      action: actionFilter || undefined,
      service: serviceFilter || undefined,
      fromDate: toIsoFromLocalParts(fromParts),
      toDate: toIsoFromLocalParts(toParts, { endOfDay: true }),
      sortBy,
      sortDir,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    }),
    [searchQuery, actionFilter, serviceFilter, fromParts, toParts, sortBy, sortDir, page]
  );

  const { data, isLoading, isError } = useAuditLogs(queryParams);

  const logs = data?.logs ?? [];
  const total = data?.total ?? 0;
  const actions = useMemo(() => data?.actions ?? [], [data?.actions]);
  const services = useMemo(() => data?.services ?? DEFAULT_SERVICES, [data?.services]);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const showingFrom = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const showingTo = Math.min(total, (page + 1) * PAGE_SIZE);

  const resetPage = () => setPage(0);

  const handleSort = (column: AuditSortBy) => {
    resetPage();
    if (sortBy === column) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(column);
      setSortDir(column === 'timestamp' ? 'desc' : 'asc');
    }
  };

  const applyPreset = (hours: number) => {
    const range = presetRange(hours);
    setFromParts(range.from);
    setToParts(range.to);
    resetPage();
  };

  const clearTimeRange = () => {
    setFromParts(EMPTY_DATE_TIME);
    setToParts(EMPTY_DATE_TIME);
    resetPage();
  };

  const clearFilters = () => {
    setSearchQuery('');
    setActionFilter('');
    setServiceFilter('');
    clearTimeRange();
    setSortBy('timestamp');
    setSortDir('desc');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-100 tracking-tight">Audit Logs</h2>
        <p className="text-xs text-slate-400 mt-1">
          Search and filter platform events by service, action, time range, and sort order.
        </p>
      </div>

      <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] font-mono text-slate-500">
            {data ? `${total} matching events` : 'Loading filters…'}
          </p>
          <TimeRangePresets onPreset={applyPreset} onClear={clearTimeRange} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <FilterSelect
            label="Service"
            value={serviceFilter}
            onChange={(value) => {
              setServiceFilter(value);
              resetPage();
            }}
            options={[
              { value: '', label: 'All services' },
              ...services.map((service) => ({ value: service, label: service })),
            ]}
          />

          <FilterSelect
            label="Action"
            value={actionFilter}
            onChange={(value) => {
              setActionFilter(value);
              resetPage();
            }}
            options={[
              { value: '', label: 'All actions' },
              ...actions.map((action) => ({ value: action, label: action })),
            ]}
          />

          <DateTimeField label="From" value={fromParts} onChange={(value) => { setFromParts(value); resetPage(); }} defaultTime="00:00" />
          <DateTimeField label="To" value={toParts} onChange={(value) => { setToParts(value); resetPage(); }} defaultTime="23:59" />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px] font-mono text-xs">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
            <input
              type="text"
              placeholder="Search user, action, resource, details…"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                resetPage();
              }}
              className="input-field pl-9 text-xs font-mono"
            />
          </div>
          <button type="button" onClick={clearFilters} className="filter-chip">
            Reset all filters
          </button>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        {isLoading && (
          <p className="py-8 text-center text-xs font-mono text-slate-500">Loading audit logs…</p>
        )}

        {isError && (
          <p className="py-8 text-center text-xs font-mono text-rose-400">Failed to load audit logs.</p>
        )}

        {!isLoading && !isError && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs bg-slate-950/25">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/50 text-slate-400 font-mono text-[9px] uppercase font-bold tracking-wider">
                    <th className="py-3 px-4">
                      <SortHeader label="Timestamp" column="timestamp" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="py-3 px-4">
                      <SortHeader label="User" column="username" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="py-3 px-4">
                      <SortHeader label="Action" column="action" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="py-3 px-4">
                      <SortHeader label="Resource" column="resource" sortBy={sortBy} sortDir={sortDir} onSort={handleSort} />
                    </th>
                    <th className="py-3 px-4">Details</th>
                    <th className="py-3 px-4 text-right">IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-300">
                  {logs.length > 0 ? (
                    logs.map((log) => {
                      let eventColor = 'bg-slate-800 text-slate-400';
                      if (log.action.includes('DEPLOY') || log.action.includes('CREATE')) {
                        eventColor = 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/15';
                      } else if (log.action.includes('DELETE') || log.action.includes('STOP') || log.action.includes('DEACTIVATE')) {
                        eventColor = 'bg-rose-500/10 text-rose-400 border border-rose-500/15';
                      } else if (log.action.includes('SUCCESS') || log.action.includes('LOGIN')) {
                        eventColor = 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/15';
                      }

                      return (
                        <tr key={log.id} className="hover:bg-slate-950/20 transition">
                          <td className="py-3 px-4 font-mono text-[10px] text-slate-400 whitespace-nowrap">
                            {new Date(log.timestamp).toLocaleString()}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-200 leading-none mb-0.5">{log.username.split('@')[0]}</p>
                            <span className="text-[8.5px] font-mono text-slate-500">{log.role}</span>
                          </td>
                          <td className="py-3 px-4 font-mono">
                            <span className={`px-2 py-0.5 rounded text-[9.5px] uppercase font-bold ${eventColor}`}>
                              {log.action}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono font-medium text-slate-200 max-w-[200px] truncate" title={log.resource}>
                            {log.resource}
                          </td>
                          <td className="py-3 px-4 max-w-xs text-slate-400 text-xs leading-relaxed truncate" title={log.details ?? ''}>
                            {log.details}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[10px] text-slate-500">
                            {log.ipAddress}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={6} className="py-8 text-center italic text-slate-600 text-xs">
                        No audit events match the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {total > 0 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-slate-800 text-[11px] font-mono text-slate-500">
                <span>
                  Showing {showingFrom}–{showingTo} of {total}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page === 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="flex items-center gap-1 px-2 py-1 rounded border border-slate-800 text-slate-300 disabled:opacity-40 hover:bg-slate-800/50"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </button>
                  <span className="text-slate-400">
                    Page {page + 1} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page + 1 >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="flex items-center gap-1 px-2 py-1 rounded border border-slate-800 text-slate-300 disabled:opacity-40 hover:bg-slate-800/50"
                  >
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
