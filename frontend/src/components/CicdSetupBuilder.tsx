import { useMemo, useState, type RefObject } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  GitBranch,
  Package,
  Play,
  Rocket,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Terminal,
  TestTube2,
  Zap,
} from 'lucide-react';
import { generateYmlPreview, PipelineConfig } from '../utils/cicdPipelinePreview';
import LocalDeployPanel from './LocalDeployPanel';
import { Server } from '../types';

export type LiveLogStatus = 'idle' | 'running' | 'success' | 'failed';

interface CicdSetupBuilderProps {
  appName: string;
  defaultBranch: string;
  repositoryUrl?: string;
  deployStrategy?: string;
  canModify: boolean;
  branch: string;
  registry: string;
  linter: boolean;
  tests: boolean;
  secScan: boolean;
  dockerBuild: boolean;
  nodeDeploy: boolean;
  autoDeploy: boolean;
  configured: boolean;
  onBranchChange: (v: string) => void;
  onRegistryChange: (v: string) => void;
  onLinterChange: (v: boolean) => void;
  onTestsChange: (v: boolean) => void;
  onSecScanChange: (v: boolean) => void;
  onDockerBuildChange: (v: boolean) => void;
  onNodeDeployChange: (v: boolean) => void;
  onAutoDeployChange: (v: boolean) => void;
  onSave: () => void;
  onRunTest: () => void;
  liveLogStatus: LiveLogStatus;
  liveLogProgress: number;
  simulatedLogs: string[];
  showLiveLog: boolean;
  onDismissSuccess: () => void;
  terminalBottomRef?: RefObject<HTMLDivElement | null>;
  /** Real local-first deploy (NexusOps backend) */
  applicationId?: string;
  environments?: string[];
  linkedServers?: Server[];
  composeConfig?: Record<string, unknown> | null;
  canDeploy?: boolean;
}

type StageId = 'lint' | 'test' | 'scan' | 'build' | 'deploy';

const STAGES: {
  id: StageId;
  label: string;
  short: string;
  description: string;
  icon: typeof ScanLine;
  phase: 'CI' | 'CD';
}[] = [
  {
    id: 'lint',
    label: 'Lint',
    short: 'Lint',
    description: 'Static analysis & style rules',
    icon: ScanLine,
    phase: 'CI',
  },
  {
    id: 'test',
    label: 'Test',
    short: 'Test',
    description: 'Unit & integration suite',
    icon: TestTube2,
    phase: 'CI',
  },
  {
    id: 'scan',
    label: 'Security',
    short: 'Scan',
    description: 'CVE & dependency audit',
    icon: ShieldCheck,
    phase: 'CI',
  },
  {
    id: 'build',
    label: 'Build',
    short: 'Build',
    description: 'Compile & push image layers',
    icon: Package,
    phase: 'CD',
  },
  {
    id: 'deploy',
    label: 'Deploy',
    short: 'Deploy',
    description: 'Trigger NexusOps rollout',
    icon: Rocket,
    phase: 'CD',
  },
];

function stageEnabled(id: StageId, props: CicdSetupBuilderProps): boolean {
  switch (id) {
    case 'lint':
      return props.linter;
    case 'test':
      return props.tests;
    case 'scan':
      return props.secScan;
    case 'build':
      return props.dockerBuild;
    case 'deploy':
      return props.nodeDeploy;
  }
}

function toggleStage(id: StageId, props: CicdSetupBuilderProps) {
  switch (id) {
    case 'lint':
      props.onLinterChange(!props.linter);
      break;
    case 'test':
      props.onTestsChange(!props.tests);
      break;
    case 'scan':
      props.onSecScanChange(!props.secScan);
      break;
    case 'build':
      props.onDockerBuildChange(!props.dockerBuild);
      break;
    case 'deploy':
      props.onNodeDeployChange(!props.nodeDeploy);
      break;
  }
}

function FlowConnector({ active }: { active: boolean }) {
  return (
    <div className="flex items-center shrink-0 px-0.5" aria-hidden>
      <div
        className={`h-px w-4 sm:w-6 transition-colors ${
          active ? 'bg-indigo-400/70' : 'bg-slate-700/60'
        }`}
      />
      <div
        className={`w-0 h-0 border-y-[3px] border-y-transparent border-l-[5px] ${
          active ? 'border-l-indigo-400/70' : 'border-l-slate-700/60'
        }`}
      />
    </div>
  );
}

export default function CicdSetupBuilder(props: CicdSetupBuilderProps) {
  const {
    appName,
    defaultBranch,
    repositoryUrl,
    deployStrategy,
    canModify,
    branch,
    registry,
    autoDeploy,
    configured,
    onBranchChange,
    onRegistryChange,
    onAutoDeployChange,
    onSave,
    onRunTest,
    liveLogStatus,
    liveLogProgress,
    simulatedLogs,
    showLiveLog,
    onDismissSuccess,
    terminalBottomRef,
    applicationId,
    environments = [],
    linkedServers = [],
    composeConfig,
    canDeploy = false,
  } = props;

  const [copied, setCopied] = useState(false);

  const pipeline: PipelineConfig = useMemo(
    () => ({
      triggerBranch: branch,
      runLinter: props.linter,
      runTests: props.tests,
      runSecScan: props.secScan,
      runDockerBuild: props.dockerBuild,
      runNodeDeploy: props.nodeDeploy,
      registryUrl: registry,
      autoDeploy,
      configured,
    }),
    [
      branch,
      props.linter,
      props.tests,
      props.secScan,
      props.dockerBuild,
      props.nodeDeploy,
      registry,
      autoDeploy,
      configured,
    ]
  );

  const yaml = useMemo(() => generateYmlPreview(appName, pipeline), [appName, pipeline]);

  const enabledCount = STAGES.filter((s) => stageEnabled(s.id, props)).length;
  const isLocalFirst =
    deployStrategy === 'local_build_artifact' || deployStrategy === 'docker_compose';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(yaml);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-indigo-500/20 bg-indigo-950/25 p-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-wider text-indigo-300 font-bold mb-1">
              Pipeline designer
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed max-w-2xl">
              Configure a GitHub Actions workflow preview for{' '}
              <span className="text-slate-200 font-semibold">{appName}</span>.{' '}
              <strong className="text-slate-300 font-semibold">Test run</strong> simulates CI stages;{' '}
              <strong className="text-indigo-300 font-semibold">Deploy locally</strong> runs the real
              NexusOps pipeline (build on laptop → upload → remote compose).
              {isLocalFirst && ' Git webhooks on the server are not required until auto-deploy is enabled.'}
            </p>
          </div>
          <span
            className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[9px] font-mono font-bold uppercase ${
              configured
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-slate-900 border-slate-700 text-slate-500'
            }`}
          >
            {configured ? <CheckCircle2 className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
            {configured ? 'Saved locally' : 'Draft'}
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-950/40 p-4 sm:p-5 overflow-x-auto">
        <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-bold mb-4">
          Pipeline flow · {enabledCount} of {STAGES.length} stages active
        </p>
        <div className="flex items-center min-w-max pb-1">
          <div className="flex flex-col items-center gap-1.5 shrink-0">
            <div className="h-12 w-12 rounded-xl bg-slate-900 border border-indigo-500/30 flex items-center justify-center shadow-lg shadow-indigo-950/30">
              <GitBranch className="h-5 w-5 text-indigo-400" />
            </div>
            <span className="text-[9px] font-mono text-slate-400 font-bold uppercase">Trigger</span>
            <span className="text-[9px] font-mono text-indigo-400">{branch || defaultBranch}</span>
          </div>

          <FlowConnector active />

          <div className="flex items-center gap-0">
            <div className="flex flex-col items-stretch mr-2 shrink-0">
              <span className="text-[8px] font-mono text-sky-400/80 uppercase tracking-widest mb-2 text-center">
                CI
              </span>
              <div className="flex items-center">
                {STAGES.filter((s) => s.phase === 'CI').map((stage, idx, arr) => {
                  const on = stageEnabled(stage.id, props);
                  const Icon = stage.icon;
                  return (
                    <div key={stage.id} className="flex items-center">
                      {idx > 0 && (
                        <FlowConnector active={on && stageEnabled(arr[idx - 1].id, props)} />
                      )}
                      <button
                        type="button"
                        disabled={!canModify}
                        onClick={() => canModify && toggleStage(stage.id, props)}
                        className={`group relative flex flex-col items-center gap-1.5 shrink-0 transition-all cursor-pointer disabled:cursor-not-allowed ${
                          on ? 'opacity-100' : 'opacity-45 hover:opacity-70'
                        }`}
                      >
                        <div
                          className={`h-12 w-12 rounded-xl border flex items-center justify-center transition-all ${
                            on
                              ? 'bg-indigo-500/15 border-indigo-500/40 shadow-md shadow-indigo-950/40 ring-1 ring-indigo-500/20'
                              : 'bg-slate-900 border-slate-700 hover:border-slate-600'
                          }`}
                        >
                          <Icon className={`h-5 w-5 ${on ? 'text-indigo-400' : 'text-slate-500'}`} />
                          {on && (
                            <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-indigo-500 flex items-center justify-center">
                              <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <span className="text-[9px] font-mono font-bold text-slate-300">{stage.short}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <FlowConnector active={enabledCount > 0} />

          <div className="flex flex-col items-stretch shrink-0">
            <span className="text-[8px] font-mono text-rose-400/80 uppercase tracking-widest mb-2 text-center">
              CD
            </span>
            <div className="flex items-center">
              {STAGES.filter((s) => s.phase === 'CD').map((stage, idx, arr) => {
                const on = stageEnabled(stage.id, props);
                const Icon = stage.icon;
                return (
                  <div key={stage.id} className="flex items-center">
                    {idx > 0 && (
                      <FlowConnector active={on && stageEnabled(arr[idx - 1].id, props)} />
                    )}
                    <button
                      type="button"
                      disabled={!canModify}
                      onClick={() => canModify && toggleStage(stage.id, props)}
                      className={`group relative flex flex-col items-center gap-1.5 shrink-0 transition-all cursor-pointer disabled:cursor-not-allowed ${
                        on ? 'opacity-100' : 'opacity-45 hover:opacity-70'
                      }`}
                    >
                      <div
                        className={`h-12 w-12 rounded-xl border flex items-center justify-center transition-all ${
                          on
                            ? 'bg-rose-500/10 border-rose-500/35 shadow-md shadow-rose-950/30 ring-1 ring-rose-500/15'
                            : 'bg-slate-900 border-slate-700 hover:border-slate-600'
                        }`}
                      >
                        <Icon className={`h-5 w-5 ${on ? 'text-rose-400' : 'text-slate-500'}`} />
                        {on && (
                          <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-rose-500 flex items-center justify-center">
                            <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />
                          </span>
                        )}
                      </div>
                      <span className="text-[9px] font-mono font-bold text-slate-300">{stage.short}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <p className="text-[10px] text-slate-600 font-mono mt-3">
          Click a stage node to toggle it · Checkout is always included
        </p>
      </div>

      {showLiveLog && liveLogStatus === 'running' && (
        <div className="rounded-xl border border-indigo-500/25 bg-slate-950 overflow-hidden shadow-xl shadow-indigo-950/20">
          <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-900/80 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
              </span>
              <Terminal className="h-3.5 w-3.5 text-indigo-400" />
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-300">
                Pipeline test run
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-24 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-indigo-500 transition-all duration-300"
                  style={{ width: `${liveLogProgress}%` }}
                />
              </div>
              <span className="text-[10px] font-mono text-indigo-400 font-bold w-8 text-right">
                {liveLogProgress}%
              </span>
            </div>
          </div>
          <div className="p-4 h-48 overflow-y-auto font-mono text-[11px] text-indigo-200/90 space-y-1 select-text">
            {simulatedLogs.map((line, i) => (
              <p key={i} className="whitespace-pre-wrap leading-relaxed">
                {line}
              </p>
            ))}
            <div ref={terminalBottomRef} />
          </div>
        </div>
      )}

      {showLiveLog && liveLogStatus === 'success' && (
        <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-emerald-400 text-xs">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              Pipeline test completed successfully — simulated CI/CD stages passed. Use{' '}
              <strong className="font-semibold">Deploy locally</strong> below for a real rollout.
            </span>
          </div>
          <button
            type="button"
            onClick={onDismissSuccess}
            className="shrink-0 px-3 py-1.5 text-[10px] font-mono font-bold uppercase rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {applicationId && (
        <LocalDeployPanel
          applicationId={applicationId}
          appName={appName}
          deployStrategy={deployStrategy}
          defaultBranch={defaultBranch}
          environments={environments}
          linkedServers={linkedServers}
          composeConfig={composeConfig}
          canDeploy={canDeploy}
          initialBranch={branch || defaultBranch}
          compact
        />
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-950/30 p-5 space-y-4">
            <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-bold flex items-center gap-2">
              <Zap className="h-3.5 w-3.5 text-indigo-400" />
              Trigger & registry
            </p>

            <div className="space-y-3">
              <div>
                <label className="block text-[9px] font-mono uppercase tracking-wider text-slate-500 mb-1.5">
                  Branch trigger
                </label>
                <div className="relative">
                  <GitBranch className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => onBranchChange(e.target.value)}
                    disabled={!canModify}
                    placeholder={defaultBranch}
                    className="w-full pl-8 pr-3 py-2.5 bg-slate-950 border border-slate-800 rounded-lg text-sm font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
                  />
                </div>
                {repositoryUrl && (
                  <p className="text-[9px] font-mono text-slate-600 mt-1 truncate" title={repositoryUrl}>
                    Repo: {repositoryUrl.replace(/^https?:\/\//, '')}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[9px] font-mono uppercase tracking-wider text-slate-500 mb-1.5">
                  Docker registry
                </label>
                <div className="relative">
                  <Package className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={registry}
                    onChange={(e) => onRegistryChange(e.target.value)}
                    disabled={!canModify}
                    placeholder="registry.example.com/my-app"
                    className="w-full pl-8 pr-3 py-2.5 bg-slate-950 border border-slate-800 rounded-lg text-sm font-mono text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-50"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/80">
              <p className="text-[9px] font-mono uppercase tracking-wider text-slate-500 mb-2">
                Stage details
              </p>
              <div className="space-y-1.5">
                {STAGES.map((stage) => {
                  const on = stageEnabled(stage.id, props);
                  const Icon = stage.icon;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      disabled={!canModify}
                      onClick={() => canModify && toggleStage(stage.id, props)}
                      className={`w-full flex items-center gap-3 p-2.5 rounded-lg border text-left transition cursor-pointer disabled:cursor-not-allowed ${
                        on
                          ? 'bg-indigo-500/8 border-indigo-500/25 hover:bg-indigo-500/12'
                          : 'bg-slate-950/50 border-slate-800/80 hover:border-slate-700 opacity-70'
                      }`}
                    >
                      <div
                        className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
                          on ? 'bg-indigo-500/15' : 'bg-slate-900'
                        }`}
                      >
                        <Icon className={`h-4 w-4 ${on ? 'text-indigo-400' : 'text-slate-600'}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] font-semibold text-slate-200">{stage.label}</p>
                        <p className="text-[9px] text-slate-500">{stage.description}</p>
                      </div>
                      <span
                        className={`text-[8px] font-mono font-bold uppercase px-1.5 py-0.5 rounded ${
                          stage.phase === 'CI'
                            ? 'bg-sky-500/10 text-sky-400'
                            : 'bg-rose-500/10 text-rose-400'
                        }`}
                      >
                        {stage.phase}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl border border-slate-800 bg-slate-950/50">
              <div>
                <p className="text-[11px] font-semibold text-slate-200">Auto-deploy on push</p>
                <p className="text-[9px] text-slate-500 mt-0.5">Roll out when pipeline succeeds</p>
              </div>
              <button
                type="button"
                disabled={!canModify}
                onClick={() => onAutoDeployChange(!autoDeploy)}
                className={`relative w-11 h-6 rounded-full transition cursor-pointer disabled:opacity-50 ${
                  autoDeploy ? 'bg-indigo-600' : 'bg-slate-700'
                }`}
                aria-pressed={autoDeploy}
              >
                <span
                  className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    autoDeploy ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={!canModify}
                onClick={onSave}
                className="flex-1 py-2.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-semibold transition cursor-pointer disabled:opacity-40"
              >
                Save pipeline
              </button>
              <button
                type="button"
                disabled={!canModify || liveLogStatus === 'running'}
                onClick={onRunTest}
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-40 shadow-lg shadow-indigo-600/20"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Test run
              </button>
            </div>
          </div>
        </div>

        <div className="xl:col-span-7">
          <div className="rounded-2xl border border-slate-800 bg-slate-950/30 overflow-hidden h-full flex flex-col min-h-[420px]">
            <div className="px-4 py-3 border-b border-slate-800 bg-slate-900/60 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/80" />
                </div>
                <span className="text-[10px] font-mono text-slate-400">.github/workflows/deploy.yml</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[9px] font-mono text-indigo-400 font-bold uppercase hidden sm:inline">
                  GitHub Actions
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-[10px] font-mono text-slate-300 cursor-pointer transition"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy YAML
                    </>
                  )}
                </button>
              </div>
            </div>
            <pre className="flex-1 p-4 overflow-auto font-mono text-[11px] leading-relaxed text-slate-300 selection:bg-indigo-600/30">
              <code>{yaml}</code>
            </pre>
            <div className="px-4 py-3 border-t border-slate-800 bg-slate-950/50 text-[10px] text-slate-500 leading-relaxed">
              Paste into your repository at{' '}
              <code className="text-indigo-400 font-mono">.github/workflows/deploy.yml</code> to enable
              automated runs on push to{' '}
              <span className="text-slate-400 font-mono">{branch || defaultBranch}</span>.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
