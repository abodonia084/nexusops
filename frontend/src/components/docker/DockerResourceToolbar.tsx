import { ArrowDownAZ, ArrowUpAZ, Filter, Search, X } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  CONTAINER_SORT_OPTIONS,
  DockerListControls,
  DockerResourceTab,
  IMAGE_SORT_OPTIONS,
  NETWORK_SORT_OPTIONS,
  SortDirection,
  VOLUME_SORT_OPTIONS,
} from '../../utils/dockerResourceFilters';

interface SortOption {
  key: string;
  label: string;
}

const SORT_OPTIONS: Record<DockerResourceTab, readonly SortOption[]> = {
  containers: CONTAINER_SORT_OPTIONS,
  images: IMAGE_SORT_OPTIONS,
  volumes: VOLUME_SORT_OPTIONS,
  networks: NETWORK_SORT_OPTIONS,
};

interface DockerResourceToolbarProps {
  tab: DockerResourceTab;
  controls: DockerListControls;
  onChange: (patch: Partial<DockerListControls>) => void;
  onReset: () => void;
  filteredCount: number;
  totalCount: number;
  driverOptions?: string[];
}

function SelectField({
  label,
  value,
  onChange,
  children,
  className = '',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`flex flex-col gap-1 ${className}`}>
      <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200 font-mono focus:outline-none focus:ring-1 focus:ring-indigo-500 min-w-[7.5rem]"
      >
        {children}
      </select>
    </label>
  );
}

export default function DockerResourceToolbar({
  tab,
  controls,
  onChange,
  onReset,
  filteredCount,
  totalCount,
  driverOptions = [],
}: DockerResourceToolbarProps) {
  const sortOptions = SORT_OPTIONS[tab];
  const hasActiveFilters =
    controls.search.trim() !== '' ||
    controls.statusFilter !== 'all' ||
    controls.driverFilter !== 'all' ||
    controls.tagFilter !== 'all';

  const toggleSortDir = () => {
    onChange({ sortDir: controls.sortDir === 'asc' ? 'desc' : 'asc' });
  };

  return (
    <div className="px-4 py-3 border-b border-slate-800/80 bg-slate-950/30 space-y-3">
      <div className="flex flex-col lg:flex-row lg:items-end gap-3">
        <label className="flex-1 flex flex-col gap-1 min-w-[12rem]">
          <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500 flex items-center gap-1">
            <Search className="h-3 w-3" /> Search
          </span>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500 pointer-events-none" />
            <input
              type="text"
              value={controls.search}
              onChange={(e) => onChange({ search: e.target.value })}
              placeholder={
                tab === 'containers'
                  ? 'Name, image, ports, ID…'
                  : tab === 'images'
                    ? 'Repository, tag, ID…'
                    : tab === 'volumes'
                      ? 'Volume name, driver…'
                      : 'Network name, subnet…'
              }
              className="w-full bg-slate-900 border border-slate-700/80 rounded-lg pl-8 pr-8 py-1.5 text-[11px] text-slate-200 font-mono placeholder:text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {controls.search && (
              <button
                type="button"
                onClick={() => onChange({ search: '' })}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </label>

        {tab === 'containers' && (
          <SelectField
            label="Status"
            value={controls.statusFilter}
            onChange={(v) => onChange({ statusFilter: v as DockerListControls['statusFilter'] })}
          >
            <option value="all">All statuses</option>
            <option value="running">Running</option>
            <option value="stopped">Stopped</option>
            <option value="restarting">Restarting</option>
          </SelectField>
        )}

        {tab === 'images' && (
          <SelectField
            label="Tag filter"
            value={controls.tagFilter}
            onChange={(v) => onChange({ tagFilter: v as DockerListControls['tagFilter'] })}
          >
            <option value="all">All tags</option>
            <option value="latest">Latest only</option>
            <option value="tagged">Tagged</option>
            <option value="untagged">Untagged / dangling</option>
          </SelectField>
        )}

        {(tab === 'volumes' || tab === 'networks') && driverOptions.length > 0 && (
          <SelectField
            label="Driver"
            value={controls.driverFilter}
            onChange={(v) => onChange({ driverFilter: v })}
          >
            <option value="all">All drivers</option>
            {driverOptions.map((driver) => (
              <option key={driver} value={driver}>
                {driver}
              </option>
            ))}
          </SelectField>
        )}

        <SelectField
          label="Sort by"
          value={controls.sortKey}
          onChange={(v) => onChange({ sortKey: v })}
        >
          {sortOptions.map((opt) => (
            <option key={opt.key} value={opt.key}>
              {opt.label}
            </option>
          ))}
        </SelectField>

        <div className="flex flex-col gap-1">
          <span className="text-[9px] font-mono uppercase tracking-wider text-slate-500">Order</span>
          <button
            type="button"
            onClick={toggleSortDir}
            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-900 border border-slate-700/80 rounded-lg text-[11px] text-slate-200 font-mono hover:border-indigo-500/40 hover:text-indigo-300 transition cursor-pointer"
            title={controls.sortDir === 'asc' ? 'Ascending — click to reverse' : 'Descending — click to reverse'}
          >
            {controls.sortDir === 'asc' ? (
              <ArrowDownAZ className="h-3.5 w-3.5 text-indigo-400" />
            ) : (
              <ArrowUpAZ className="h-3.5 w-3.5 text-indigo-400" />
            )}
            {controls.sortDir === 'asc' ? 'A → Z' : 'Z → A'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
        <span className="text-slate-500 flex items-center gap-1.5">
          <Filter className="h-3 w-3 text-indigo-400/70" />
          Showing{' '}
          <span className="text-slate-300 font-semibold">{filteredCount}</span>
          {filteredCount !== totalCount && (
            <>
              {' '}
              of <span className="text-slate-400">{totalCount}</span>
            </>
          )}{' '}
          {tab}
        </span>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="text-indigo-400 hover:text-indigo-300 flex items-center gap-1 cursor-pointer transition"
          >
            <X className="h-3 w-3" /> Clear filters
          </button>
        )}
      </div>
    </div>
  );
}

export type { SortDirection };
