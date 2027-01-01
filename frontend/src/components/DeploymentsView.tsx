import { useEffect, useMemo, useState } from 'react';
import { UserRole } from '../types';
import { useApplications } from '../api/applications';
import { useServers } from '../api/servers';
import {
  useDeployments,
  DeploymentResponse,
  DeploymentStatus,
} from '../api/deployments';
import LocalDeployPanel from './LocalDeployPanel';
import { isLocalFirstStrategy } from '../utils/localDeployConfig';
import {
  GitBranch,
  ShieldAlert,
  Terminal,
  Loader2,
} from 'lucide-react';

interface DeploymentsViewProps {
  currentUserRole: UserRole;
}

function statusStyle(status: DeploymentStatus): string {
  switch (status) {
    case 'Success':
      return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/15';
    case 'Failed':
      return 'bg-rose-500/10 text-rose-400 border border-rose-500/15';
    case 'Running':
      return 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/15 animate-pulse';
    case 'Pending':
      return 'bg-amber-500/10 text-amber-400 border border-amber-500/15';
    case 'Rolled Back':
      return 'bg-amber-500/10 text-amber-400 border border-amber-500/15';
    default:
      return 'bg-slate-800 text-slate-400';
  }
}

export default function DeploymentsView({ currentUserRole }: DeploymentsViewProps) {
  const { data: appsData, isLoading: appsLoading } = useApplications();
  const applications = appsData?.applications ?? [];
  const { data: serversData } = useServers();
  const servers = serversData?.servers ?? [];
  const { data: deploymentsData, isLoading: depsLoading } = useDeployments();
  const deployments = deploymentsData?.deployments ?? [];

  const canDeploy = currentUserRole === 'Admin' || currentUserRole === 'DevOps';

  const [selectedAppId, setSelectedAppId] = useState('');

  useEffect(() => {
    if (!selectedAppId && applications.length > 0) {
      setSelectedAppId(applications[0].id);
    }
  }, [applications, selectedAppId]);

  const selectedApp = useMemo(
    () => applications.find((a) => a.id === selectedAppId),
    [applications, selectedAppId]
  );

  const linkedServers = useMemo(() => {
    if (!selectedApp) return [];
    return servers.filter((s) => selectedApp.serverIds.includes(s.id));
  }, [selectedApp, servers]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-100 tracking-tight">Manual & Local Deployment Engine</h2>
        <p className="text-xs text-slate-400 mt-1">
          Trigger local-first deploys from your laptop until Git webhooks are enabled on the server.
          Use <strong className="text-slate-300">Version Rollbacks</strong> to revert prior successful
          local deployments.
        </p>
      </div>

      <div className="bg-slate-900 border border-slate-800/80 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end gap-4">
          <div className="flex-1">
            <label className="block text-slate-400 mb-1.5 font-mono text-[10px] uppercase tracking-wider">
              Application
            </label>
            <select
              value={selectedAppId}
              onChange={(e) => setSelectedAppId(e.target.value)}
              disabled={appsLoading}
              className="w-full max-w-md bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="">{appsLoading ? 'Loading…' : '-- Choose App --'}</option>
              {applications.map((app) => (
                <option key={app.id} value={app.id}>
                  📦 {app.name}
                  {isLocalFirstStrategy(app.deployStrategy) ? ' · local-first' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {!canDeploy && (
          <div className="bg-slate-950/40 p-4 border border-rose-500/20 text-rose-300 rounded-xl flex items-center gap-3 text-xs">
            <ShieldAlert className="h-5 w-5 text-rose-500 shrink-0" />
            <span>
              Triggering deployments requires Admin or DevOps clearance. You can still view history below.
            </span>
          </div>
        )}

        {selectedApp && (
          <LocalDeployPanel
            applicationId={selectedApp.id}
            appName={selectedApp.name}
            deployStrategy={selectedApp.deployStrategy}
            defaultBranch={selectedApp.defaultBranch}
            environments={selectedApp.environments}
            linkedServers={linkedServers}
            composeConfig={selectedApp.composeConfig ?? undefined}
            canDeploy={canDeploy}
          />
        )}
      </div>

      <div className="bg-slate-900 border border-slate-800/80 rounded-2xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-200">Deployment Pipeline History</h3>

        {depsLoading ? (
          <div className="p-8 text-center flex items-center justify-center gap-2 text-slate-500 text-xs">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading deployment history…
          </div>
        ) : deployments.length === 0 ? (
          <div className="p-8 border border-dashed border-slate-800 rounded-xl text-center">
            <Terminal className="h-8 w-8 text-slate-600 mx-auto mb-2" />
            <p className="text-slate-400 text-xs font-medium">No deployments recorded yet</p>
          </div>
        ) : (
          <div className="overflow-x-auto select-none rounded-xl border border-slate-800/60">
            <table className="w-full border-collapse text-left text-xs bg-slate-950/20">
              <thead>
                <tr className="border-b border-slate-850 bg-slate-900/50 text-slate-400 font-mono text-[10px] uppercase font-bold tracking-wider">
                  <th className="py-3.5 px-4">Deployment ID</th>
                  <th className="py-3.5 px-4">Application</th>
                  <th className="py-3.5 px-4">Target Server</th>
                  <th className="py-3.5 px-4">Git ref</th>
                  <th className="py-3.5 px-4">Commit</th>
                  <th className="py-3.5 px-4">Triggered At</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-5">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-850 text-slate-300 font-sans">
                {deployments.map((dep: DeploymentResponse) => (
                  <tr key={dep.id} className="hover:bg-slate-900/40 transition">
                    <td className="py-3 px-4 font-mono text-[10.5px] text-slate-400 select-all">
                      #{dep.id.slice(0, 8)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-100">{dep.applicationName}</td>
                    <td className="py-3 px-4">
                      <div>
                        <p className="font-medium text-slate-300 leading-none mb-0.5">{dep.serverName}</p>
                        <span className="text-[8.5px] font-mono uppercase bg-slate-850 px-1 rounded text-indigo-400 border border-slate-800">
                          {dep.environment}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[10.5px]">
                      <div className="flex items-center gap-1">
                        <GitBranch className="h-3 w-3 text-slate-500" />
                        <span className="text-slate-300">
                          {dep.gitRefType === 'rollback' ? 'rollback' : dep.gitRefValue}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 max-w-56">
                      <div className="truncate text-slate-400 text-xs">{dep.commitMessage || '—'}</div>
                      <span className="text-[9.5px] font-mono text-slate-600 block leading-none mt-1 select-all">
                        commit: {dep.commitHash.slice(0, 8)}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[10px] text-slate-400">
                      {new Date(dep.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${statusStyle(dep.status)}`}
                      >
                        {dep.status}
                      </span>
                    </td>
                    <td className="py-3 px-5 font-mono text-slate-400 text-[11px]">
                      {dep.durationMs > 0 ? `${(dep.durationMs / 1000).toFixed(1)}s` : '--'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
