import { AlertIncident, Deployment } from '../types';
import { useDashboardSummary } from '../api/dashboard';
import PageHeader from './ui/PageHeader';
import LoadingState from './ui/LoadingState';
import EmptyState from './ui/EmptyState';
import {
  Server as ServerIcon,
  Cpu,
  Layers,
  Activity,
  AlertTriangle,
  Play,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight
} from 'lucide-react';

interface DashboardViewProps {
  onViewChange: (view: string) => void;
}

export default function DashboardView({ onViewChange }: DashboardViewProps) {
  const { data, isLoading, isError } = useDashboardSummary();

  if (isLoading) {
    return <LoadingState label="Loading dashboard…" />;
  }

  if (isError || !data) {
    return (
      <EmptyState
        title="Unable to load dashboard"
        description="Check that the API is running and try refreshing the page."
      />
    );
  }

  const {
    counts,
    aggregateCpu,
    servers,
    recentDeployments,
    activeIncidents,
  } = data;

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'Success':
        return (
          <span className="flex items-center gap-1.5 text-xs text-emerald-400 font-mono font-medium">
            <CheckCircle2 className="h-3.5 w-3.5" /> Success
          </span>
        );
      case 'Running':
        return (
          <span className="flex items-center gap-1.5 text-xs text-indigo-400 font-mono font-medium animate-pulse">
            <Clock className="h-3.5 w-3.5 animate-spin" /> Running
          </span>
        );
      case 'Failed':
        return (
          <span className="flex items-center gap-1.5 text-xs text-rose-400 font-mono font-medium">
            <XCircle className="h-3.5 w-3.5" /> Failed
          </span>
        );
      case 'Rolled Back':
        return (
          <span className="flex items-center gap-1.5 text-xs text-amber-400 font-mono font-medium">
            <RefreshCwPlaceholder className="h-3.5 w-3.5" /> Rolled Back
          </span>
        );
      default:
        return <span className="text-xs text-slate-400 font-mono">{status}</span>;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Overview of infrastructure health, recent deployments, and active incidents."
      />

      {activeIncidents.length > 0 && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-4 flex items-start gap-3.5 shadow-xl shadow-rose-950/10 hover:border-rose-400/40 transition">
          <div className="h-9 w-9 rounded-lg bg-rose-500/20 flex items-center justify-center shrink-0 border border-rose-500/30">
            <AlertTriangle className="h-4.5 w-4.5 text-rose-400 animate-bounce" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-xs font-semibold text-rose-200">ACTIVE INFRASTRUCTURE ALERTS</h3>
            <div className="mt-1 space-y-1">
              {activeIncidents.map((inc: AlertIncident) => (
                <p key={inc.id} className="text-slate-300 text-xs">
                  • <span className="font-semibold text-rose-300">{inc.resource}</span>: {inc.message}
                </p>
              ))}
            </div>
            <button
              onClick={() => onViewChange('alerts')}
              className="mt-2 text-[11px] font-mono text-rose-300 hover:text-rose-100 font-medium inline-flex items-center gap-1 transition"
            >
              Configure alert policies and slack integrations <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => onViewChange('servers')}
          className="bg-slate-900 border border-slate-800/80 p-5 rounded-2xl flex items-center justify-between cursor-pointer hover:border-slate-700 hover:shadow-lg hover:shadow-slate-950/20 transition-all group"
        >
          <div className="space-y-1">
            <span className="text-xs font-mono font-medium text-slate-400/90 uppercase tracking-wider">CLUSTER SERVERS</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-50">{counts.healthyServers}</span>
              <span className="text-xs font-mono text-slate-500">/ {counts.totalServers} Active</span>
            </div>
            <span className="block text-[10px] text-slate-400 font-mono">
              {counts.criticalServers > 0
                ? `⚠️ ${counts.criticalServers} Node needs action`
                : counts.totalServers > 0
                ? '🟢 All hosts online'
                : 'No servers registered'}
            </span>
          </div>
          <div className="h-12 w-12 rounded-xl bg-slate-800 flex items-center justify-center border border-slate-700/50 group-hover:bg-indigo-600/10 group-hover:border-indigo-500/20 transition">
            <ServerIcon className="h-6 w-6 text-slate-400 group-hover:text-indigo-400 transition" />
          </div>
        </div>

        <div
          onClick={() => onViewChange('applications')}
          className="bg-slate-900 border border-slate-800/80 p-5 rounded-2xl flex items-center justify-between cursor-pointer hover:border-slate-700 hover:shadow-lg hover:shadow-slate-950/20 transition-all group"
        >
          <div className="space-y-1">
            <span className="text-xs font-mono font-medium text-slate-400/90 uppercase tracking-wider">APP REGISTRY</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-50">{counts.totalApplications}</span>
              <span className="text-xs font-mono text-slate-500">Service maps</span>
            </div>
            <span className="block text-[10px] text-slate-400 font-mono">
              Registered applications
            </span>
          </div>
          <div className="h-12 w-12 rounded-xl bg-slate-800 flex items-center justify-center border border-slate-700/50 group-hover:bg-indigo-600/10 group-hover:border-indigo-500/20 transition">
            <Layers className="h-6 w-6 text-slate-400 group-hover:text-indigo-400 transition" />
          </div>
        </div>

        <div
          onClick={() => onViewChange('deployments')}
          className="bg-slate-900 border border-slate-800/80 p-5 rounded-2xl flex items-center justify-between cursor-pointer hover:border-slate-700 hover:shadow-lg hover:shadow-slate-950/20 transition-all group"
        >
          <div className="space-y-1">
            <span className="text-xs font-mono font-medium text-slate-400/90 uppercase tracking-wider">ACTIVE BUILDS</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-50">{counts.runningDeployments}</span>
              <span className="text-xs font-mono text-slate-500">running build</span>
            </div>
            <span className="block text-[10px] text-slate-400 font-mono">
              Total logs processed: {counts.totalDeployments}
            </span>
          </div>
          <div className="h-12 w-12 rounded-xl bg-slate-800 flex items-center justify-center border border-slate-700/50 group-hover:bg-indigo-600/10 group-hover:border-indigo-500/20 transition">
            <Cpu className="h-6 w-6 text-slate-400 group-hover:text-indigo-400 transition" />
          </div>
        </div>

        <div
          onClick={() => onViewChange('monitoring')}
          className="bg-slate-900 border border-slate-800/80 p-5 rounded-2xl flex items-center justify-between cursor-pointer hover:border-slate-700 hover:shadow-lg hover:shadow-slate-950/20 transition-all group"
        >
          <div className="space-y-1">
            <span className="text-xs font-mono font-medium text-slate-400/90 uppercase tracking-wider">GLOBAL AVERAGE LOAD</span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-slate-50">{aggregateCpu}%</span>
              <span className="text-xs font-mono text-slate-500">aggregate Core</span>
            </div>
            <span className="block text-[10px] text-slate-400 font-mono">
              {counts.totalServers > 0 ? 'Cached host metrics' : 'No metrics yet'}
            </span>
          </div>
          <div className="h-12 w-12 rounded-xl bg-slate-800 flex items-center justify-center border border-slate-700/50 group-hover:bg-indigo-600/10 group-hover:border-indigo-500/20 transition">
            <Activity className="h-6 w-6 text-slate-400 group-hover:text-indigo-400 transition" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-slate-900 border border-slate-800/80 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-200">Infrastructure Node Grid</h3>
                <p className="text-[11px] font-mono text-slate-400">DEV / SIT / UAT / PROD Servers registered</p>
              </div>
              <button
                onClick={() => onViewChange('servers')}
                className="text-[11px] font-mono text-indigo-400 hover:text-indigo-300 transition inline-flex items-center gap-1 font-medium"
              >
                Register server <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            {servers.length === 0 ? (
              <p className="text-xs text-slate-500 font-mono py-4 text-center">No servers registered yet.</p>
            ) : (
              <div className="space-y-3">
                {servers.map((server) => {
                  const getStatusColor = (st: string) => {
                    if (st === 'Healthy') return 'bg-emerald-500 text-emerald-400';
                    if (st === 'Warning') return 'bg-amber-500 text-amber-400';
                    if (st === 'Critical') return 'bg-rose-500 text-rose-400';
                    return 'bg-slate-600 text-slate-400';
                  };

                  return (
                    <div
                      key={server.id}
                      className="p-3.5 rounded-xl border border-slate-800/60 bg-slate-950/20 hover:border-slate-800 flex items-center justify-between transition group-all"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-8.5 w-8.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center block shrink-0">
                          <ServerIcon className="h-4.5 w-4.5 text-slate-400 group-hover:text-slate-200" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h4 className="text-xs font-semibold text-slate-200 truncate">{server.name}</h4>
                            <span className="text-[8.5px] uppercase tracking-wide font-mono px-1 bg-slate-800/80 border border-slate-700/30 text-slate-300 rounded">
                              {server.environment}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-slate-400 truncate">
                            {server.ipAddress}:{server.sshPort}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-6">
                        {server.status !== 'Offline' && (
                          <div className="hidden sm:flex items-center gap-4 text-[11px] font-mono select-none">
                            <div className="w-16">
                              <span className="text-slate-500 text-[10px]">CPU</span>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <div className="flex-1 bg-slate-850 h-1.5 rounded-full overflow-hidden border border-slate-800">
                                  <div
                                    className={`h-full rounded-full ${server.metrics.cpu > 80 ? 'bg-rose-500' : 'bg-indigo-500'}`}
                                    style={{ width: `${server.metrics.cpu}%` }}
                                  />
                                </div>
                                <span className="text-[10px] font-semibold text-slate-300">{server.metrics.cpu}%</span>
                              </div>
                            </div>
                            <div className="w-16">
                              <span className="text-slate-500 text-[10px]">RAM</span>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <div className="flex-1 bg-slate-850 h-1.5 rounded-full overflow-hidden border border-slate-800">
                                  <div
                                    className={`h-full rounded-full ${server.metrics.ram > 80 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                    style={{ width: `${server.metrics.ram}%` }}
                                  />
                                </div>
                                <span className="text-[10px] font-semibold text-slate-300">{server.metrics.ram}%</span>
                              </div>
                            </div>
                            <div className="w-16">
                              <span className="text-slate-500 text-[10px]">DISK</span>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <div className="flex-1 bg-slate-850 h-1.5 rounded-full overflow-hidden border border-slate-800">
                                  <div
                                    className={`h-full rounded-full ${server.metrics.disk > 80 ? 'bg-amber-500' : 'bg-indigo-650'}`}
                                    style={{ width: `${server.metrics.disk}%` }}
                                  />
                                </div>
                                <span className="text-[10px] font-semibold text-slate-300">{server.metrics.disk}%</span>
                              </div>
                            </div>
                          </div>
                        )}

                        <span className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${getStatusColor(server.status).split(' ')[0]}`} />
                          <span className={`text-[11px] font-mono font-medium ${getStatusColor(server.status).split(' ')[1]}`}>
                            {server.status}
                          </span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800/80 rounded-2xl p-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-200 font-sans">Recent Deployments</h3>
              <p className="text-[11px] font-mono text-slate-400">V1 Git actions & Docker builds</p>
            </div>

            {recentDeployments.length === 0 ? (
              <p className="text-xs text-slate-500 font-mono py-4 text-center">No deployments recorded yet.</p>
            ) : (
              <div className="flow-root">
                <ul className="-mb-8">
                  {recentDeployments.map((dep: Deployment, depIdx: number) => (
                    <li key={dep.id}>
                      <div className="relative pb-8">
                        {depIdx !== recentDeployments.length - 1 ? (
                          <span className="absolute top-4 left-4 -ml-px h-full w-0.5 bg-slate-800" aria-hidden="true" />
                        ) : null}
                        <div className="relative flex space-x-3 items-start">
                          <div>
                            <span className="h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border border-slate-800">
                              {dep.status === 'Success' ? (
                                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-400" />
                              ) : dep.status === 'Failed' ? (
                                <XCircle className="h-4.5 w-4.5 text-rose-400" />
                              ) : (
                                <Clock className="h-4.5 w-4.5 text-indigo-400 animate-spin" />
                              )}
                            </span>
                          </div>
                          <div className="flex-1 min-w-0 pt-0.5">
                            <div className="text-xs text-slate-300">
                              <span className="font-semibold text-slate-100">{dep.applicationName}</span>
                            </div>
                            <div className="text-[10px] font-mono text-slate-400/90 mt-0.5">
                              {dep.gitRefType}: <span className="text-indigo-400">{dep.gitRefValue}</span> ·{' '}
                              {dep.commitHash.substring(0, 7)}
                            </div>
                            <p className="text-[11px] text-slate-400 truncate mt-1">
                              &ldquo;{dep.commitMessage}&rdquo;
                            </p>
                            <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-slate-500">
                              <span>By: {dep.deployedBy.split('@')[0]}</span>
                              <span>{getStatusBadge(dep.status)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button
              onClick={() => onViewChange('deployments')}
              className="w-full text-center py-2 border border-slate-800/80 hover:border-slate-705 bg-slate-950/20 text-xs font-mono text-slate-300 rounded-xl hover:text-white transition inline-flex items-center justify-center gap-1.5"
            >
              <Play className="h-3.5 w-3.5 text-slate-400" /> View deployment logs
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function RefreshCwPlaceholder({ className }: { className: string }) {
  return <Clock className={`${className} rotate-180 text-amber-400`} />;
}
