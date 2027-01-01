import { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  ArrowLeftRight,
  CheckCircle2,
  Laptop,
  ListRestart,
  Lock,
  Terminal,
} from 'lucide-react';
import { useApplications } from '../api/applications';
import {
  DeploymentResponse,
  useDeploymentLogs,
  useDeployments,
  useTriggerRollback,
} from '../api/deployments';
import { deployLogLineClass, isLocalFirstStrategy } from '../utils/localDeployConfig';
import { UserRole } from '../types';

interface RollbacksViewProps {
  currentUserRole: UserRole;
  confirmAction?: (message: string, onConfirm: () => void, title?: string) => void;
}

function extractErrorDetail(err: unknown, fallback: string): string {
  const maybe = err as { response?: { data?: { detail?: unknown } } };
  const detail = maybe.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  return fallback;
}

export default function RollbacksView({
  currentUserRole,
  confirmAction,
}: RollbacksViewProps) {
  const [selectedAppId, setSelectedAppId] = useState('');
  const [environmentFilter, setEnvironmentFilter] = useState('');
  const [liveDeploymentId, setLiveDeploymentId] = useState<string | null>(null);

  const canModify = currentUserRole === 'Admin' || currentUserRole === 'DevOps';
  const { data: appsData, isLoading: appsLoading } = useApplications();
  const applications = appsData?.applications ?? [];
  const selectedApp = useMemo(
    () => applications.find((a) => a.id === selectedAppId),
    [applications, selectedAppId]
  );
  const localFirst = isLocalFirstStrategy(selectedApp?.deployStrategy);

  const deploymentsQuery = useDeployments({ applicationId: selectedAppId || undefined });
  const deployments = deploymentsQuery.data?.deployments ?? [];
  const triggerRollback = useTriggerRollback();
  const logState = useDeploymentLogs(liveDeploymentId);

  useEffect(() => {
    if (!selectedAppId && applications.length > 0) {
      setSelectedAppId(applications[0].id);
    }
  }, [applications, selectedAppId]);

  useEffect(() => {
    if (selectedApp?.environments?.length) {
      setEnvironmentFilter((prev) =>
        prev && selectedApp.environments.includes(prev) ? prev : selectedApp.environments[0]
      );
    } else {
      setEnvironmentFilter('');
    }
  }, [selectedAppId, selectedApp?.environments]);

  useEffect(() => {
    if (logState.status === 'Success' || logState.status === 'Failed') {
      deploymentsQuery.refetch();
    }
  }, [deploymentsQuery, logState.status]);

  const envDeployments = useMemo(
    () =>
      environmentFilter
        ? deployments.filter((d) => d.environment === environmentFilter)
        : deployments,
    [deployments, environmentFilter]
  );

  const successful = envDeployments
    .filter((d) => d.status === 'Success')
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  const currentRelease = successful[0];
  const rollbackTargets = successful.filter(
    (d) => d.id !== currentRelease?.id && d.gitRefType !== 'rollback'
  );

  const handleRollback = (targetRelease: DeploymentResponse) => {
    if (!canModify) {
      alert('Permission denied: only Admin and DevOps can trigger rollbacks.');
      return;
    }

    const localNote = localFirst
      ? ' Local-first: NexusOps will rebuild that commit on your laptop and re-upload the artifact.'
      : '';
    const msg = `Execute rollback of '${targetRelease.applicationName}' (${targetRelease.environment}) to commit ${targetRelease.commitHash.substring(0, 8)} on ${targetRelease.serverName}?${localNote}`;
    const performRollback = async () => {
      try {
        const response = await triggerRollback.mutateAsync(targetRelease.id);
        setLiveDeploymentId(response.deploymentId);
      } catch (err) {
        alert(extractErrorDetail(err, 'Failed to trigger rollback.'));
      }
    };

    if (confirmAction) {
      confirmAction(msg, performRollback, 'Execute Live Cluster Rollback');
    } else if (confirm(msg)) {
      performRollback();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight font-sans">
            Version Rollback Controller
          </h2>
          <p className="text-xs text-slate-400">
            Revert to a prior successful release on the same environment and host.
            {localFirst && ' Local-first apps rebuild the target commit locally before upload.'}
          </p>
        </div>
        {!canModify && (
          <span className="px-4 py-2 bg-slate-800 border border-slate-700 text-slate-500 text-xs font-mono rounded-xl flex items-center gap-2 select-none">
            <Lock className="h-3.5 w-3.5" /> Reverts gated
          </span>
        )}
      </div>

      {localFirst && selectedApp && (
        <div className="rounded-xl border border-indigo-500/25 bg-indigo-950/20 p-4 flex gap-3 text-xs text-slate-400">
          <Laptop className="h-5 w-5 text-indigo-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-indigo-300 font-semibold text-[11px] mb-1">
              Local-first rollback · {selectedApp.name}
            </p>
            <p className="leading-relaxed">
              Rollback does not pull Git on the server. NexusOps clones commit{' '}
              <code className="text-slate-300 font-mono">{'{target SHA}'}</code> on this machine,
              rebuilds Docker images, uploads the tarball, and runs{' '}
              <code className="text-indigo-300 font-mono">deploy.sh --artifact</code> — same path as
              manual local deploy.
            </p>
          </div>
        </div>
      )}

      {liveDeploymentId && (
        <div className="bg-slate-950 border border-slate-800 p-5 rounded-2xl flex flex-col space-y-3 font-mono text-xs">
          <div className="flex justify-between items-center border-b border-slate-800 pb-2">
            <span className="text-indigo-400 font-bold flex items-center gap-2">
              <Terminal className={`h-4.5 w-4.5 ${logState.isStreaming ? 'animate-pulse' : ''}`} />
              {localFirst ? 'LOCAL-FIRST ROLLBACK STREAM' : 'ROLLBACK PIPELINE STREAM'}
            </span>
            {logState.status && (
              <span
                className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                  logState.status === 'Success'
                    ? 'bg-emerald-500/10 text-emerald-400'
                    : 'bg-rose-500/10 text-rose-400'
                }`}
              >
                {logState.status}
              </span>
            )}
          </div>
          <div className="max-h-52 overflow-y-auto space-y-1 bg-slate-900/40 p-3 rounded">
            {logState.lines.length === 0 && (
              <div className="text-slate-500">Waiting for rollback logs…</div>
            )}
            {logState.lines.map((log, idx) => (
              <div key={`${idx}-${log}`} className={deployLogLineClass(log)}>
                {log}
              </div>
            ))}
          </div>
          {!logState.isStreaming && logState.status && (
            <button
              onClick={() => setLiveDeploymentId(null)}
              className="self-end px-3 py-1 bg-slate-800 hover:bg-slate-700 rounded text-[10.5px] font-semibold text-slate-300 hover:text-white transition cursor-pointer"
            >
              Close stream console
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="md:col-span-1 space-y-4">
          <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-3">
            <span className="text-[10px] font-mono uppercase text-slate-500 font-semibold tracking-wider block">
              Service Select
            </span>
            <div className="space-y-1.5">
              {appsLoading && <p className="text-xs text-slate-500">Loading applications…</p>}
              {applications.map((app) => (
                <button
                  key={app.id}
                  onClick={() => setSelectedAppId(app.id)}
                  className={`w-full text-left p-3 text-xs rounded-xl font-medium border transition flex items-center gap-2 cursor-pointer ${
                    selectedAppId === app.id
                      ? 'bg-indigo-600/15 border-indigo-500/40 text-indigo-400 font-semibold select-none'
                      : 'bg-slate-950/20 border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="truncate">
                    📦 {app.name}
                    {isLocalFirstStrategy(app.deployStrategy) ? (
                      <span className="text-[9px] text-indigo-400/80 ml-1">· local</span>
                    ) : null}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {selectedApp && selectedApp.environments.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl space-y-2">
              <span className="text-[10px] font-mono uppercase text-slate-500 font-semibold tracking-wider block">
                Environment
              </span>
              <select
                value={environmentFilter}
                onChange={(e) => setEnvironmentFilter(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                {selectedApp.environments.map((env) => (
                  <option key={env} value={env}>
                    {env}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-600 font-mono">
                Rollbacks are scoped to one environment at a time.
              </p>
            </div>
          )}
        </div>

        <div className="md:col-span-3 space-y-5">
          <div className="bg-slate-900 border border-emerald-500/20 p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2">
              <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-[9px] font-mono rounded font-bold uppercase select-none tracking-wider">
                CURRENT SUCCESSFUL RELEASE
                {environmentFilter ? ` · ${environmentFilter}` : ''}
              </span>
              {deploymentsQuery.isLoading ? (
                <p className="text-xs text-slate-500 italic">Loading deployment history…</p>
              ) : currentRelease ? (
                <ReleaseSummary release={currentRelease} localFirst={localFirst} />
              ) : (
                <p className="text-xs text-slate-500 italic">
                  No successful deployments in {environmentFilter || 'this app'} yet.
                </p>
              )}
            </div>

            <span className="px-3.5 py-1.5 rounded-xl border border-emerald-500/10 bg-emerald-500/5 text-emerald-400 font-mono text-xs font-semibold flex items-center gap-1.5 select-none shrink-0 w-fit">
              <CheckCircle2 className="h-4 w-4" /> HEALTHY LIVE
            </span>
          </div>

          <div className="bg-slate-900 border border-slate-850 rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-200 font-sans">
              Historical Successful Releases (Rollback Targets)
            </h3>

            {rollbackTargets.length > 0 ? (
              <div className="space-y-3">
                {rollbackTargets.map((rel) => (
                  <div
                    key={rel.id}
                    className="p-4 rounded-xl border border-slate-800 bg-slate-950/25 hover:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition"
                  >
                    <ReleaseSummary release={rel} compact localFirst={localFirst} />
                    <button
                      onClick={() => handleRollback(rel)}
                      disabled={!canModify || triggerRollback.isPending}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-indigo-600 border border-slate-700 hover:border-indigo-500 text-slate-300 hover:text-white font-mono text-xs font-semibold rounded-lg flex items-center gap-1.5 transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                    >
                      <ListRestart className="h-3.5 w-3.5" />
                      {localFirst ? 'Rebuild & revert' : 'Revert to this SHA'}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 border border-dashed border-slate-850 rounded-xl text-center">
                {canModify ? (
                  <ArrowLeftRight className="h-8 w-8 text-slate-650 mx-auto mb-2" />
                ) : (
                  <AlertOctagon className="h-8 w-8 text-slate-650 mx-auto mb-2" />
                )}
                <p className="text-slate-400 text-xs font-medium">No rollback targets available</p>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                  Need at least two successful deployments in {environmentFilter || 'this environment'}.
                  Trigger a local deploy from Deployments or CI/CD first.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ReleaseSummary({
  release,
  compact = false,
  localFirst = false,
}: {
  release: DeploymentResponse;
  compact?: boolean;
  localFirst?: boolean;
}) {
  return (
    <div className="space-y-1">
      <h4 className={`font-semibold text-slate-100 font-sans ${compact ? 'text-xs' : 'text-sm'}`}>
        {release.commitMessage || `Deployment ${release.id.slice(0, 8)}`}
      </h4>
      <p className="text-[11px] font-mono text-slate-400">
        ref: <span className="text-indigo-400">{release.gitRefValue}</span> · hash:{' '}
        <span className="text-slate-300 font-semibold">{release.commitHash.substring(0, 8)}</span> · by:{' '}
        {release.deployedBy.split('@')[0]}
      </p>
      <span className="block text-[10px] text-slate-500 font-sans mt-0.5">
        Server <span className="font-semibold text-slate-400">{release.serverName}</span> (
        {release.environment}) · {new Date(release.timestamp).toLocaleString()} · type{' '}
        {release.gitRefType}
        {localFirst && release.gitRefType !== 'rollback' && (
          <span className="text-indigo-400/80"> · local-first eligible</span>
        )}
      </span>
    </div>
  );
}
