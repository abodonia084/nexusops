import { useMemo, useState, type ReactNode } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Circle,
  Copy,
  ExternalLink,
  GitBranch,
  KeyRound,
  Layers,
  Rocket,
  Server,
  Shield,
  Terminal,
  Workflow,
} from 'lucide-react';

type SectionId =
  | 'quickstart'
  | 'prerequisites'
  | 'import'
  | 'local-first'
  | 'environments'
  | 'rbac'
  | 'cli'
  | 'troubleshooting'
  | 'docs';

const SECTIONS: { id: SectionId; label: string; icon: typeof BookOpen }[] = [
  { id: 'quickstart', label: 'Quick start', icon: Rocket },
  { id: 'prerequisites', label: 'Prerequisites', icon: Layers },
  { id: 'import', label: 'Import workflow', icon: Workflow },
  { id: 'local-first', label: 'Local-first deploy', icon: GitBranch },
  { id: 'environments', label: 'Environments', icon: Server },
  { id: 'rbac', label: 'RBAC', icon: Shield },
  { id: 'cli', label: 'Import CLI', icon: Terminal },
  { id: 'troubleshooting', label: 'Troubleshooting', icon: KeyRound },
  { id: 'docs', label: 'Documentation', icon: BookOpen },
];

const CHECKLIST = [
  'Docker Compose stack running locally (UI + API + Postgres)',
  'Target Docker host registered with SSH key',
  'Application registered with composeConfig per environment',
  'Secrets catalogued per environment in NexusOps',
  'deploy/ bundle present in your project repository',
  'First SIT deploy triggered from Deployments or CLI',
];

function CopyBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="relative group">
      <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/80 p-4 text-[11px] font-mono text-emerald-300/90 leading-relaxed">
        {code}
      </pre>
      <button
        type="button"
        onClick={copy}
        className="absolute top-2 right-2 rounded-md border border-slate-700 bg-slate-900/90 px-2 py-1 text-[10px] text-slate-400 opacity-0 group-hover:opacity-100 transition hover:text-slate-200"
      >
        <Copy className="inline h-3 w-3 mr-1" />
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function StepCard({ step, title, children }: { step: number; title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-900/40 p-5">
      <div className="flex items-start gap-4">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600/20 text-sm font-bold text-indigo-300 border border-indigo-500/30">
          {step}
        </span>
        <div className="min-w-0 flex-1 space-y-3">
          <h4 className="text-sm font-semibold text-slate-100">{title}</h4>
          <div className="text-xs text-slate-400 leading-relaxed space-y-2">{children}</div>
        </div>
      </div>
    </div>
  );
}

export default function BlueprintView() {
  const [active, setActive] = useState<SectionId>('quickstart');
  const [checked, setChecked] = useState<Record<number, boolean>>({});

  const progress = useMemo(() => {
    const done = Object.values(checked).filter(Boolean).length;
    return Math.round((done / CHECKLIST.length) * 100);
  }, [checked]);

  return (
    <div className="space-y-6 pb-10">
      {/* Hero */}
      <div className="relative overflow-hidden rounded-2xl border border-indigo-500/20 bg-gradient-to-br from-indigo-950/40 via-slate-900 to-slate-950 p-8">
        <div className="relative z-10 max-w-2xl">
          <p className="text-[10px] font-mono uppercase tracking-widest text-indigo-400 mb-2">Developer guide</p>
          <h2 className="text-2xl font-bold text-white tracking-tight">Onboard your project to NexusOps</h2>
          <p className="mt-3 text-sm text-slate-400 leading-relaxed">
            Register servers and applications, configure local-first artifact deploys, and promote across{' '}
            <span className="text-slate-300 font-mono text-xs">DEV → SIT → UAT → PROD</span> without Git on
            production hosts.
          </p>
        </div>
        <BookOpen className="absolute right-8 top-8 h-24 w-24 text-indigo-500/10" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Side nav */}
        <nav className="lg:col-span-3 space-y-1">
          <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500 px-2 mb-2">Sections</p>
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActive(id)}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-medium transition ${
                active === id
                  ? 'bg-indigo-600/20 text-indigo-200 border border-indigo-500/30'
                  : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
              {active === id && <ChevronRight className="ml-auto h-3 w-3" />}
            </button>
          ))}

          <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900/50 p-4">
            <p className="text-[10px] font-mono uppercase text-slate-500 mb-2">Onboarding checklist</p>
            <div className="h-1.5 rounded-full bg-slate-800 mb-3 overflow-hidden">
              <div className="h-full bg-indigo-500 transition-all" style={{ width: `${progress}%` }} />
            </div>
            <ul className="space-y-2">
              {CHECKLIST.map((item, i) => (
                <li key={item}>
                  <button
                    type="button"
                    onClick={() => setChecked((c) => ({ ...c, [i]: !c[i] }))}
                    className="flex items-start gap-2 text-left text-[11px] text-slate-400 hover:text-slate-200 w-full"
                  >
                    {checked[i] ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-slate-600" />
                    )}
                    <span className={checked[i] ? 'line-through text-slate-500' : ''}>{item}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        {/* Content */}
        <div className="lg:col-span-9 space-y-5">
          {active === 'quickstart' && (
            <>
              <StepCard step={1} title="Start the platform">
                <p>From the repository root, boot Postgres, API, and UI:</p>
                <CopyBlock code="docker compose up -d --build" />
                <p>
                  Open the UI at <code className="text-indigo-300">http://localhost:3000</code> and sign in with a
                  seeded Admin account (see README).
                </p>
              </StepCard>
              <StepCard step={2} title="Prepare your application repo">
                <p>
                  Your project should include a <code className="text-slate-300">deploy/</code> directory with
                  remote scripts, compose files per environment, and optionally{' '}
                  <code className="text-slate-300">deploy/nexusops/manifest.yaml</code> for automated registration.
                </p>
              </StepCard>
              <StepCard step={3} title="Run the import CLI">
                <CopyBlock
                  code={`cp scripts/project_import/project.example.yaml my-app.nexusops.yaml
# Edit paths, server, composeConfig, secrets
python scripts/project_import/import_project.py -c my-app.nexusops.yaml full`}
                />
              </StepCard>
            </>
          )}

          {active === 'prerequisites' && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/30 p-6 space-y-4 text-xs text-slate-400">
              <ul className="list-disc pl-5 space-y-2">
                <li>Docker Desktop or Engine + Compose v2 on your laptop</li>
                <li>VPN or network access to private Git and target SSH hosts</li>
                <li>
                  <code className="text-slate-300">GIT_CREDENTIALS_TOKEN</code> in backend <code className="text-slate-300">.env</code>{' '}
                  for private repository clones during deploy
                </li>
                <li>SSH private key authorized on each target host (register PEM in Servers module)</li>
                <li>Python 3.12+ with <code className="text-slate-300">pyyaml</code> and <code className="text-slate-300">paramiko</code> for import scripts</li>
              </ul>
            </div>
          )}

          {active === 'import' && (
            <div className="space-y-4">
              <StepCard step={1} title="Register the Docker host">
                <p>
                  Servers → Register host with hostname, IP, SSH user, and upload your PEM key. Run SSH test (Admin/DevOps).
                </p>
              </StepCard>
              <StepCard step={2} title="Register the application">
                <p>
                  Applications → set repository URL, deploy strategy <strong className="text-slate-300">local_build_artifact</strong>,
                  map servers, and paste <code className="text-slate-300">composeConfig</code> JSON per environment.
                  Use <strong className="text-slate-300">Import manifest</strong> in the modal to load from your repo file.
                </p>
              </StepCard>
              <StepCard step={3} title="Configure secrets">
                <p>
                  Secrets & Variables → create Normal and Secret keys per application and environment. Never commit secret values to Git.
                </p>
              </StepCard>
              <StepCard step={4} title="Deploy">
                <p>
                  Deployments → select environment, target host, Git ref → trigger pipeline. Watch live WebSocket logs.
                  For compose apps, NexusOps builds on your laptop, uploads artifacts, and runs remote{' '}
                  <code className="text-slate-300">deploy.sh --artifact</code>.
                </p>
              </StepCard>
            </div>
          )}

          {active === 'local-first' && (
            <div className="space-y-4 text-xs text-slate-400 leading-relaxed">
              <p>
                Target servers often have no Git or source tree. NexusOps clones on your laptop, runs{' '}
                <code className="text-slate-300">docker compose build</code>, packages images, SFTPs the tarball, then SSH
                executes your project&apos;s deploy script with <code className="text-slate-300">--artifact</code>.
              </p>
              <CopyBlock
                code={`# Laptop (automatic via NexusOps deploy pipeline)
git clone → docker compose build → tar.gz → scp → ./deploy/scripts/deploy.sh --artifact`}
              />
              <p>
                See{' '}
                <code className="text-indigo-300">docs/architecture/local-first-deployment-model.md</code> for the full model.
              </p>
            </div>
          )}

          {active === 'environments' && (
            <div className="overflow-hidden rounded-xl border border-slate-800">
              <table className="w-full text-xs">
                <thead className="bg-slate-900/80 text-slate-500 font-mono uppercase text-[10px]">
                  <tr>
                    <th className="text-left p-3">Env</th>
                    <th className="text-left p-3">Typical use</th>
                    <th className="text-left p-3">composeConfig</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-400">
                  {[
                    ['DEV', 'Developer sandbox on laptop', 'Optional — local compose only'],
                    ['SIT', 'Integration / staging on shared host', 'Required — remotePath + staging compose'],
                    ['UAT', 'Pre-production validation', 'Separate remotePath and ports from SIT'],
                    ['PROD', 'Live workloads', 'Production compose + stricter secrets'],
                  ].map(([env, use, cfg]) => (
                    <tr key={env} className="hover:bg-slate-900/40">
                      <td className="p-3 font-mono text-indigo-300">{env}</td>
                      <td className="p-3">{use}</td>
                      <td className="p-3">{cfg}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {active === 'rbac' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {[
                ['Admin', 'Full control — users, servers, purge, secrets'],
                ['DevOps', 'Deploy, SSH test, containers, backups, reveal secrets'],
                ['Developer', 'Register apps, deploy, normal env vars, read logs'],
                ['Viewer', 'Read-only across all modules'],
              ].map(([role, caps]) => (
                <div key={role} className="rounded-lg border border-slate-800 bg-slate-900/40 p-4">
                  <p className="font-semibold text-slate-200">{role}</p>
                  <p className="mt-1 text-slate-500">{caps}</p>
                </div>
              ))}
            </div>
          )}

          {active === 'cli' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-400">
                Reusable CLI at <code className="text-indigo-300">scripts/project_import/import_project.py</code> — driven by
                YAML config from your project path through registration, remote sync, and deploy.
              </p>
              <CopyBlock
                code={`python scripts/project_import/import_project.py -c my-app.nexusops.yaml setup
python scripts/project_import/import_project.py -c my-app.nexusops.yaml check
python scripts/project_import/import_project.py -c my-app.nexusops.yaml sync-deploy
python scripts/project_import/import_project.py -c my-app.nexusops.yaml deploy
python scripts/project_import/import_project.py -c my-app.nexusops.yaml full`}
              />
              <p className="text-[11px] text-slate-500">
                Set <code className="text-slate-400">PROJECT_SSH_PASSWORD</code> for remote sync. Copy{' '}
                <code className="text-slate-400">project.example.yaml</code> as a starting template.
              </p>
            </div>
          )}

          {active === 'troubleshooting' && (
            <div className="space-y-3 text-xs">
              {[
                ['401 on API', 'Re-login; verify VITE_API_BASE_URL matches API origin'],
                ['WebSocket log stream drops', 'Ensure nginx proxy passes Upgrade headers; rebuild frontend container'],
                ['Git clone fails in deploy', 'Set GIT_CREDENTIALS_TOKEN; GIT_SSL_VERIFY for corporate CAs'],
                ['COMPOSE step CRLF errors', 'Run sync-deploy or import CLI to normalize .sh line endings on host'],
                ['Missing composeConfig', 'Edit application — each deploy env needs remotePath, composeFile, healthPort'],
              ].map(([issue, fix]) => (
                <div key={issue} className="rounded-lg border border-slate-800 bg-slate-900/30 px-4 py-3 flex gap-3">
                  <span className="font-mono text-rose-400/90 shrink-0 w-40">{issue}</span>
                  <span className="text-slate-400">{fix}</span>
                </div>
              ))}
            </div>
          )}

          {active === 'docs' && (
            <ul className="space-y-2 text-xs">
              {[
                ['docs/README.md', 'Documentation index'],
                ['docs/architecture/local-first-deployment-model.md', 'Local-first deploy model'],
                ['docs/architecture/api_specification.md', 'REST API contract'],
                ['docs/architecture/security_architecture.md', 'RBAC matrix'],
                ['docs/ops/e2e_qa_runbook.md', 'Live host QA checklist'],
                ['scripts/project_import/README.md', 'Project import CLI reference'],
              ].map(([path, desc]) => (
                <li
                  key={path}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/30 px-4 py-3"
                >
                  <span>
                    <code className="text-indigo-300">{path}</code>
                    <span className="text-slate-500 ml-2">— {desc}</span>
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 text-slate-600" />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
