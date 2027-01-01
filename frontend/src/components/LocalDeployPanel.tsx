import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DeploymentStatus,
  useDeploymentLogs,
  useTriggerDeployment,
} from '../api/deployments';
import { Server } from '../types';
import {
  deployLogLineClass,
  isLocalFirstStrategy,
  LOCAL_DEPLOY_STEPS,
  missingComposeConfigEnvironments,
  resolveEnvComposeConfig,
} from '../utils/localDeployConfig';
import {
  GitBranch,
  Laptop,
  Loader2,
  Play,
  Server as ServerIcon,
  Terminal,
  Upload,
} from 'lucide-react';

interface LocalDeployPanelProps {
  applicationId: string;
  appName: string;
  deployStrategy?: string | null;
  defaultBranch: string;
  environments: string[];
  linkedServers: Server[];
  composeConfig?: Record<string, unknown> | null;
  canDeploy: boolean;
  /** Pre-fill branch from CI/CD builder */
  initialBranch?: string;
  compact?: boolean;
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

function statusStyle(status: DeploymentStatus): string {
  switch (status) {
    case 'Success':
      return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/15';
    case 'Failed':
      return 'bg-rose-500/10 text-rose-400 border border-rose-500/15';
    case 'Running':
      return 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/15 animate-pulse';
    default:
      return 'bg-amber-500/10 text-amber-400 border border-amber-500/15';
  }
}

export default function LocalDeployPanel({
  applicationId,
  appName,
  deployStrategy,
  defaultBranch,
  environments,
  linkedServers,
  composeConfig,
  canDeploy,
  initialBranch,
  compact = false,
}: LocalDeployPanelProps) {
  const triggerDeploy = useTriggerDeployment();
  const [environment, setEnvironment] = useState(environments[0] ?? '');
  const [serverId, setServerId] = useState('');
  const [gitRefType, setGitRefType] = useState<'branch' | 'tag' | 'commit'>('branch');
  const [gitRefValue, setGitRefValue] = useState(initialBranch || defaultBranch || 'main');
  const [activeDeploymentId, setActiveDeploymentId] = useState<string | null>(null);

  const { lines, status: streamStatus, isStreaming } = useDeploymentLogs(activeDeploymentId);
  const logsEndRef = useRef<HTMLDivElement>(null);

  const localFirst = isLocalFirstStrategy(deployStrategy);

  useEffect(() => {
    setEnvironment(environments[0] ?? '');
  }, [applicationId, environments]);

  useEffect(() => {
    if (linkedServers.length === 1) {
      setServerId(linkedServers[0].id);
    } else if (!linkedServers.some((s) => s.id === serverId)) {
      setServerId('');
    }
  }, [linkedServers, serverId]);

  useEffect(() => {
    if (initialBranch) setGitRefValue(initialBranch);
  }, [initialBranch]);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  const envCompose = useMemo(
    () => resolveEnvComposeConfig(composeConfig, environment),
    [composeConfig, environment]
  );

  const unconfiguredEnvs = useMemo(
    () => missingComposeConfigEnvironments(environments, composeConfig),
    [environments, composeConfig]
  );

  const missingLocalConfig =
    localFirst &&
    (!composeConfig || !envCompose?.remotePath || !envCompose?.composeFile || !envCompose?.remoteEnv);

  const handleDeploy = async () => {
    if (!canDeploy || !applicationId || !serverId || !environment || !gitRefValue.trim()) return;
    try {
      const res = await triggerDeploy.mutateAsync({
        applicationId,
        serverId,
        environment,
        gitRefType,
        gitRefValue: gitRefValue.trim(),
      });
      setActiveDeploymentId(res.deploymentId);
    } catch (err) {
      alert(extractErrorDetail(err, 'Failed to trigger local deployment.'));
    }
  };

  return (
    <div
      className={`rounded-2xl border ${
        localFirst ? 'border-indigo-500/25 bg-indigo-950/20' : 'border-amber-500/25 bg-amber-950/15'
      } ${compact ? 'p-4 space-y-3' : 'p-5 space-y-4'}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-wider text-indigo-300 font-bold flex items-center gap-2 mb-1">
            <Laptop className="h-3.5 w-3.5" />
            {localFirst ? 'Local-first deploy' : 'Remote git build'}
          </p>
          <p className="text-[11px] text-slate-400 leading-relaxed max-w-2xl">
            {localFirst ? (
              <>
                Build on <span className="text-slate-200">this machine</span> (Git + Docker Desktop),
                upload artifact via SFTP, run{' '}
                <code className="text-indigo-300">deploy.sh --artifact</code> on the host — no Git on
                server required.
              </>
            ) : (
              <>Legacy mode: clone and build on the target server (requires Git on host).</>
            )}
          </p>
        </div>
        <span className="shrink-0 text-[9px] font-mono uppercase px-2 py-1 rounded border border-slate-700 bg-slate-900 text-slate-400">
          {deployStrategy ?? 'local_build_artifact'}
        </span>
      </div>

      {localFirst && (
        <div className="flex flex-wrap gap-2">
          {LOCAL_DEPLOY_STEPS.map((step) => (
            <span
              key={step.tag}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-800 bg-slate-950/50 text-[9px] font-mono text-slate-400"
            >
              <span className="text-indigo-400 font-bold">{step.tag}</span>
              {step.label}
            </span>
          ))}
        </div>
      )}

      {envCompose && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[10px] font-mono text-slate-500 border border-slate-800/80 rounded-xl p-3 bg-slate-950/40">
          <p>
            <span className="text-slate-600">Compose file:</span>{' '}
            <span className="text-slate-300">{envCompose.composeFile ?? '—'}</span>
          </p>
          <p>
            <span className="text-slate-600">Remote path:</span>{' '}
            <span className="text-indigo-300 truncate">{envCompose.remotePath ?? '—'}</span>
          </p>
          <p>
            <span className="text-slate-600">Remote env:</span>{' '}
            <span className="text-slate-300">{envCompose.remoteEnv ?? environment.toLowerCase()}</span>
          </p>
          <p>
            <span className="text-slate-600">Services:</span>{' '}
            <span className="text-slate-300">{(envCompose.services ?? []).join(', ') || '—'}</span>
          </p>
        </div>
      )}

      {missingLocalConfig && (
        <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
          {envCompose
            ? 'Add composeConfig fields (composeFile, remotePath, remoteEnv) for this environment.'
            : (
              <>
                No <strong>composeConfig.{environment}</strong> entry for this environment. Edit the
                application and add a JSON block per env (DEV/SIT/UAT/PROD), or run the{' '}
                <code className="text-amber-200">project import CLI</code> (see Guide → Import CLI).
              </>
            )}
        </p>
      )}

      {unconfiguredEnvs.length > 0 && !missingLocalConfig && (
        <p className="text-[10px] text-slate-500 font-mono">
          Other envs without compose config: {unconfiguredEnvs.join(', ')}
        </p>
      )}

      {canDeploy ? (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-3">
            <label className="block text-slate-500 mb-1 font-mono text-[9px] uppercase">Environment</label>
            <select
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 focus:ring-1 focus:ring-indigo-500"
            >
              {environments.map((env) => (
                <option key={env} value={env}>
                  {env}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-slate-500 mb-1 font-mono text-[9px] uppercase">Target host</label>
            <select
              value={serverId}
              onChange={(e) => setServerId(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 focus:ring-1 focus:ring-indigo-500"
            >
              <option value="">— Select host —</option>
              {linkedServers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.environment})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-slate-500 mb-1 font-mono text-[9px] uppercase">Git ref type</label>
            <select
              value={gitRefType}
              onChange={(e) => setGitRefType(e.target.value as 'branch' | 'tag' | 'commit')}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 focus:ring-1 focus:ring-indigo-500"
            >
              <option value="branch">Branch</option>
              <option value="tag">Tag</option>
              <option value="commit">Commit SHA</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-slate-500 mb-1 font-mono text-[9px] uppercase flex items-center gap-1">
              <GitBranch className="h-3 w-3" /> Ref value
            </label>
            <input
              type="text"
              value={gitRefValue}
              onChange={(e) => setGitRefValue(e.target.value)}
              placeholder={defaultBranch || 'main'}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 font-mono focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <div className="md:col-span-1 flex items-end">
            <button
              type="button"
              onClick={handleDeploy}
              disabled={
                triggerDeploy.isPending ||
                isStreaming ||
                !serverId ||
                !environment ||
                !gitRefValue.trim() ||
                missingLocalConfig
              }
              className="w-full px-3 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg flex items-center justify-center gap-1.5 transition disabled:opacity-40 cursor-pointer shadow-lg shadow-indigo-600/15"
              title={`Deploy ${appName} locally`}
            >
              {triggerDeploy.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : localFirst ? (
                <Upload className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
            </button>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-slate-500 font-mono">Admin or DevOps role required to deploy.</p>
      )}

      {linkedServers.length === 0 && (
        <p className="text-[11px] text-amber-300 flex items-center gap-2">
          <ServerIcon className="h-3.5 w-3.5" /> Link at least one compute server to this application.
        </p>
      )}

      {activeDeploymentId && (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 bg-slate-900/50">
            <span className="text-indigo-400 font-mono font-bold text-[10px] flex items-center gap-2">
              <Terminal className={`h-3.5 w-3.5 ${isStreaming ? 'animate-pulse' : ''}`} />
              LIVE LOCAL DEPLOY · {appName}
            </span>
            <span className="font-mono text-[9px] text-slate-500">{activeDeploymentId.slice(0, 8)}</span>
            {!isStreaming && streamStatus && (
              <span
                className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${statusStyle(streamStatus)}`}
              >
                {streamStatus}
              </span>
            )}
          </div>
          <div className="p-3 max-h-56 overflow-y-auto font-mono text-[11px] space-y-0.5">
            {lines.length === 0 && (
              <div className="text-slate-500 flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Connecting to pipeline…
              </div>
            )}
            {lines.map((log, idx) => (
              <div key={idx} className={deployLogLineClass(log)}>
                {log}
              </div>
            ))}
            <div ref={logsEndRef} />
          </div>
        </div>
      )}
    </div>
  );
}
