import { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion, AnimatePresence } from 'motion/react';
import {
  Application,
  ApplicationType,
  Environment,
  UserRole,
} from '../types';
import {
  useApplications,
  useCreateApplication,
  useDeleteApplication,
  useUpdateApplication,
  ApplicationResponse,
} from '../api/applications';
import { useServers } from '../api/servers';
import { useMultiServerDockerResources } from '../api/docker';
import DockerOrchestrationMap, { EnvironmentBadge } from './DockerOrchestrationMap';
import CicdSetupBuilder from './CicdSetupBuilder';
import { PipelineConfig } from '../utils/cicdPipelinePreview';
import {
  filterAppDockerResources,
  AppDockerMatchContext,
} from '../utils/appDockerFilter';
import {
  Cpu,
  Plus,
  GitBranch,
  Settings2,
  Trash2,
  ExternalLink,
  Lock,
  Tag,
  Server as ServerIcon,
  Terminal,
  Play,
  XCircle,
  Activity,
  Pencil,
  Zap,
} from 'lucide-react';

interface ApplicationsViewProps {
  currentUserRole: UserRole;
  confirmAction?: (message: string, onConfirm: () => void, title?: string) => void;
}

// ---------------------------------------------------------------------------
// Zod create-form schema (react-hook-form)
// ---------------------------------------------------------------------------
const applicationFormSchema = z.object({
  name: z.string().min(1, 'Application name is required'),
  applicationType: z.string().min(1, 'Application type is required'),
  description: z.string().optional(),
  repositoryUrl: z.string().min(1, 'Repository URL is required'),
  defaultBranch: z.string().min(1, 'Default branch is required'),
  dockerfileLocation: z.string().min(1, 'Dockerfile path is required'),
  buildCommand: z.string().optional(),
  startCommand: z.string().optional(),
  healthCheckUrl: z
    .string()
    .min(1, 'Health check route is required')
    .refine((v) => v.startsWith('/'), 'Health check URL must start with /'),
  publishedPort: z.number().int().min(1).max(65535).optional(),
  containerPort: z.number().int().min(1).max(65535).optional(),
  deployStrategy: z
    .enum(['local_build_artifact', 'remote_git_build', 'docker_compose']),
  composeConfigJson: z.string().optional(),
  artifactConfigJson: z.string().optional(),
  tagsInput: z.string().optional(),
  environments: z
    .array(z.enum(['DEV', 'SIT', 'UAT', 'PROD']))
    .min(1, 'Map at least one staging environment'),
  serverIds: z.array(z.string()).min(1, 'Link at least one compute server'),
});

type ApplicationFormValues = z.infer<typeof applicationFormSchema>;

/** Empty number inputs mean "not set", not NaN. */
const optionalNumber = (value: unknown) =>
  value === '' || value == null ? undefined : Number(value);

const FORM_DEFAULTS: ApplicationFormValues = {
  name: '',
  applicationType: 'Generic Docker',
  description: '',
  repositoryUrl: '',
  defaultBranch: 'main',
  dockerfileLocation: './Dockerfile',
  buildCommand: 'npm run build',
  startCommand: 'node index.js',
  healthCheckUrl: '/health',
  publishedPort: undefined,
  containerPort: undefined,
  deployStrategy: 'local_build_artifact',
  composeConfigJson: '',
  artifactConfigJson: '',
  tagsInput: '',
  environments: ['DEV'],
  serverIds: [],
};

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

const COMPOSE_STARTER_TEMPLATE: Partial<ApplicationFormValues> = {
  applicationType: 'NodeJS',
  deployStrategy: 'local_build_artifact',
  environments: ['SIT', 'PROD'],
  dockerfileLocation: './Dockerfile',
  healthCheckUrl: '/health',
  publishedPort: 8080,
  containerPort: 3000,
  composeConfigJson: JSON.stringify(
    {
      SIT: {
        composeFile: 'docker-compose.staging.yml',
        composeProject: 'my-app-staging',
        services: ['backend', 'frontend'],
        remotePath: '/home/deploy/my-app-staging',
        remoteEnv: 'staging',
        remoteDeployScript: './deploy/scripts/deploy.sh',
        healthPort: 8080,
        healthPath: '/health',
      },
      PROD: {
        composeFile: 'docker-compose.yml',
        composeProject: 'my-app-prod',
        services: ['backend', 'frontend'],
        remotePath: '/home/deploy/my-app-prod',
        remoteEnv: 'production',
        remoteDeployScript: './deploy/scripts/deploy.sh',
        healthPort: 8080,
        healthPath: '/health',
      },
    },
    null,
    2
  ),
  artifactConfigJson: JSON.stringify(
    {
      archiveName: 'my-app-images.tar.gz',
      images: [
        { image: 'my-app-backend', tarFile: 'my-app-backend.tar' },
        { image: 'my-app-frontend', tarFile: 'my-app-frontend.tar' },
      ],
    },
    null,
    2
  ),
};

function applyManifestToForm(
  raw: string,
  setValue: (name: keyof ApplicationFormValues, value: unknown, opts?: object) => void
): boolean {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const reg =
      (parsed.nexusops_registration as Record<string, unknown>) ||
      (parsed.nexusopsRegistration as Record<string, unknown>) ||
      parsed;
    const app = (reg.application as Record<string, unknown>) || reg;
    if (app.name) setValue('name', app.name, { shouldValidate: true, shouldDirty: true });
    if (app.repositoryUrl) setValue('repositoryUrl', app.repositoryUrl, { shouldValidate: true, shouldDirty: true });
    if (app.defaultBranch) setValue('defaultBranch', app.defaultBranch, { shouldValidate: true, shouldDirty: true });
    if (app.applicationType) setValue('applicationType', app.applicationType, { shouldValidate: true, shouldDirty: true });
    if (app.description) setValue('description', app.description, { shouldValidate: true, shouldDirty: true });
    if (app.deployStrategy) setValue('deployStrategy', app.deployStrategy, { shouldValidate: true, shouldDirty: true });
    if (Array.isArray(app.environments)) {
      setValue('environments', app.environments, { shouldValidate: true, shouldDirty: true });
    }
    const compose = app.composeConfig || reg.composeConfig;
    if (compose) {
      setValue('composeConfigJson', JSON.stringify(compose, null, 2), { shouldValidate: true, shouldDirty: true });
    }
    const artifact = app.artifactConfig || reg.artifactConfig;
    if (artifact) {
      setValue('artifactConfigJson', JSON.stringify(artifact, null, 2), { shouldValidate: true, shouldDirty: true });
    }
    if (Array.isArray(app.tags)) {
      setValue('tagsInput', (app.tags as string[]).join(', '), { shouldValidate: true, shouldDirty: true });
    }
    return true;
  } catch {
    return false;
  }
}

function parseOptionalJson(
  raw: string | undefined,
  fieldLabel: string
): Record<string, unknown> | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`${fieldLabel} must be a JSON object.`);
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON';
    throw new Error(`${fieldLabel}: ${msg}`);
  }
}

export default function ApplicationsView({
  currentUserRole,
  confirmAction,
}: ApplicationsViewProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingApp, setEditingApp] = useState<ApplicationResponse | null>(null);

  // Expanded console state representation
  const [expandedAppId, setExpandedAppId] = useState<string | null>(null);
  const [expandedTab, setExpandedTab] = useState<'docker' | 'cicd'>('docker');
  const [dockerDiscoveryKey, setDockerDiscoveryKey] = useState(0);

  // ---- Live data (replaces prop drilling) ---------------------------------
  const { data: applicationsData, isLoading: appsLoading } = useApplications();
  const { data: serversData } = useServers();
  const createApp = useCreateApplication();
  const updateApp = useUpdateApplication();
  const deleteApp = useDeleteApplication();

  const apiApplications = applicationsData?.applications ?? [];

  const servers = serversData?.servers ?? [];

  // Normalise API DTOs (serverIds/createdAt) into the local Application shape
  // the rest of this view (and the DevOps console) already understands.
  const applications: Application[] = (applicationsData?.applications ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    description: a.description ?? '',
    repositoryUrl: a.repositoryUrl,
    applicationType: a.applicationType as ApplicationType,
    defaultBranch: a.defaultBranch,
    dockerfileLocation: a.dockerfileLocation ?? './Dockerfile',
    buildCommand: a.buildCommand ?? '',
    startCommand: a.startCommand ?? '',
    healthCheckUrl: a.healthCheckUrl ?? '',
    publishedPort: a.publishedPort ?? undefined,
    containerPort: a.containerPort ?? undefined,
    tags: a.tags ?? [],
    environments: (a.environments ?? []) as Environment[],
    servers: a.serverIds ?? [],
  }));

  // Live Docker inventory is fetched when the DevOps console is open (see below).

  // Interactive CI/CD Workflows memory store (saves user-defined DevOps settings locally)
  const [customPipelines, setCustomPipelines] = useState<Record<string, PipelineConfig>>(() => {
    return {
      'app-01': {
        triggerBranch: 'main',
        runLinter: true,
        runTests: true,
        runSecScan: true,
        runDockerBuild: true,
        runNodeDeploy: true,
        registryUrl: 'registry.opsdeck.internal/production',
        autoDeploy: true,
        configured: true
      },
      'app-02': {
        triggerBranch: 'production',
        runLinter: true,
        runTests: true,
        runSecScan: false,
        runDockerBuild: true,
        runNodeDeploy: true,
        registryUrl: 'registry.opsdeck.internal/ops',
        autoDeploy: true,
        configured: true
      }
    };
  });

  // Simulated Pipeline execution logs
  const [liveLogAppId, setLiveLogAppId] = useState<string | null>(null);
  const [liveLogProgress, setLiveLogProgress] = useState<number>(0);
  const [liveLogStatus, setLiveLogStatus] = useState<'idle' | 'running' | 'success' | 'failed'>('idle');
  const [simulatedLogs, setSimulatedLogs] = useState<string[]>([]);
  const terminalBottomRef = useRef<HTMLDivElement | null>(null);

  // Local form state for custom CI/CD builder inputs
  const [cicdBranch, setCicdBranch] = useState('main');
  const [cicdLinter, setCicdLinter] = useState(true);
  const [cicdTests, setCicdTests] = useState(true);
  const [cicdSec, setCicdSec] = useState(true);
  const [cicdDocker, setCicdDocker] = useState(true);
  const [cicdDeploy, setCicdDeploy] = useState(true);
  const [cicdRegistry, setCicdRegistry] = useState('registry.opsdeck.internal/production');
  const [cicdAuto, setCicdAuto] = useState(true);

  // ---- Create form (react-hook-form + zod) --------------------------------
  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<ApplicationFormValues>({
    resolver: zodResolver(applicationFormSchema),
    defaultValues: FORM_DEFAULTS,
  });

  const selectedEnvs = watch('environments') ?? [];
  const selectedServers = watch('serverIds') ?? [];

  const {
    register: registerEdit,
    handleSubmit: handleSubmitEdit,
    reset: resetEdit,
    setValue: setEditValue,
    watch: watchEdit,
    formState: { errors: editErrors },
  } = useForm<ApplicationFormValues>({
    resolver: zodResolver(applicationFormSchema),
    defaultValues: FORM_DEFAULTS,
  });

  const editSelectedEnvs = watchEdit('environments') ?? [];
  const editSelectedServers = watchEdit('serverIds') ?? [];

  useEffect(() => {
    if (!editingApp) return;
    resetEdit({
      name: editingApp.name,
      applicationType: editingApp.applicationType,
      description: editingApp.description ?? '',
      repositoryUrl: editingApp.repositoryUrl,
      defaultBranch: editingApp.defaultBranch,
      dockerfileLocation: editingApp.dockerfileLocation ?? './Dockerfile',
      buildCommand: editingApp.buildCommand ?? '',
      startCommand: editingApp.startCommand ?? '',
      healthCheckUrl: editingApp.healthCheckUrl ?? '/health',
      publishedPort: editingApp.publishedPort ?? undefined,
      containerPort: editingApp.containerPort ?? undefined,
      deployStrategy:
        (editingApp.deployStrategy as ApplicationFormValues['deployStrategy']) ??
        'local_build_artifact',
      composeConfigJson: editingApp.composeConfig
        ? JSON.stringify(editingApp.composeConfig, null, 2)
        : '',
      artifactConfigJson: editingApp.artifactConfig
        ? JSON.stringify(editingApp.artifactConfig, null, 2)
        : '',
      tagsInput: (editingApp.tags ?? []).join(', '),
      environments: (editingApp.environments ?? []) as Environment[],
      serverIds: editingApp.serverIds ?? [],
    });
  }, [editingApp, resetEdit]);

  // Sync settings when selecting another app
  useEffect(() => {
    if (expandedAppId) {
      const existing = customPipelines[expandedAppId] || {
        triggerBranch: 'main',
        runLinter: true,
        runTests: true,
        runSecScan: false,
        runDockerBuild: true,
        runNodeDeploy: true,
        registryUrl: 'registry.opsdeck.internal/app',
        autoDeploy: false,
        configured: false
      };
      setCicdBranch(existing.triggerBranch);
      setCicdLinter(existing.runLinter);
      setCicdTests(existing.runTests);
      setCicdSec(existing.runSecScan);
      setCicdDocker(existing.runDockerBuild);
      setCicdDeploy(existing.runNodeDeploy);
      setCicdRegistry(existing.registryUrl);
      setCicdAuto(existing.autoDeploy);
    }
  }, [expandedAppId, customPipelines]);

  // Scroll to bottom of terminal during logs stream
  useEffect(() => {
    if (terminalBottomRef.current) {
      terminalBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [simulatedLogs]);

  const canModify = currentUserRole !== 'Viewer';
  const canDeploy = currentUserRole === 'Admin' || currentUserRole === 'DevOps';
  const canDelete = currentUserRole === 'Admin' || currentUserRole === 'DevOps';

  const toggleEnv = (env: Environment) => {
    const next = selectedEnvs.includes(env)
      ? selectedEnvs.filter((e) => e !== env)
      : [...selectedEnvs, env];
    setValue('environments', next, { shouldValidate: true, shouldDirty: true });
  };

  const toggleServer = (serverId: string) => {
    const next = selectedServers.includes(serverId)
      ? selectedServers.filter((s) => s !== serverId)
      : [...selectedServers, serverId];
    setValue('serverIds', next, { shouldValidate: true, shouldDirty: true });
  };

  const toggleEditEnv = (env: Environment) => {
    const next = editSelectedEnvs.includes(env)
      ? editSelectedEnvs.filter((e) => e !== env)
      : [...editSelectedEnvs, env];
    setEditValue('environments', next, { shouldValidate: true, shouldDirty: true });
  };

  const toggleEditServer = (serverId: string) => {
    const next = editSelectedServers.includes(serverId)
      ? editSelectedServers.filter((s) => s !== serverId)
      : [...editSelectedServers, serverId];
    setEditValue('serverIds', next, { shouldValidate: true, shouldDirty: true });
  };

  const buildApplicationPayload = (values: ApplicationFormValues, includeName = true) => {
    const tags = (values.tagsInput ?? '')
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);
    const composeConfig = parseOptionalJson(values.composeConfigJson, 'Compose config');
    const artifactConfig = parseOptionalJson(values.artifactConfigJson, 'Artifact config');

    if (
      (values.deployStrategy === 'local_build_artifact' ||
        values.deployStrategy === 'docker_compose') &&
      (!composeConfig || !artifactConfig)
    ) {
      throw new Error('Local-first deploy requires both Compose config and Artifact config JSON.');
    }

    const payload = {
      description: values.description || undefined,
      repositoryUrl: values.repositoryUrl,
      applicationType: values.applicationType,
      defaultBranch: values.defaultBranch,
      dockerfileLocation: values.dockerfileLocation,
      buildCommand: values.buildCommand,
      startCommand: values.startCommand,
      healthCheckUrl: values.healthCheckUrl,
      publishedPort: values.publishedPort,
      containerPort: values.containerPort,
      deployStrategy: values.deployStrategy,
      composeConfig,
      artifactConfig,
      tags,
      environments: values.environments,
      serverIds: values.serverIds,
    };

    if (includeName) {
      return { name: values.name, ...payload };
    }
    return payload;
  };

  const onSubmit = async (values: ApplicationFormValues) => {
    if (!canModify) return;

    try {
      await createApp.mutateAsync(buildApplicationPayload(values) as Parameters<typeof createApp.mutateAsync>[0]);
      reset(FORM_DEFAULTS);
      setShowAddModal(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : extractErrorDetail(err, 'Could not create application registry.');
      alert(`Error: ${msg}`);
    }
  };

  const onEditSubmit = async (values: ApplicationFormValues) => {
    if (!canModify || !editingApp) return;

    try {
      const payload = buildApplicationPayload(values, false);
      if (values.name !== editingApp.name) {
        Object.assign(payload, { name: values.name });
      }
      await updateApp.mutateAsync({ id: editingApp.id, payload });
      setEditingApp(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : extractErrorDetail(err, 'Could not update application registry.');
      alert(`Error: ${msg}`);
    }
  };

  const openEditApp = (appId: string) => {
    const app = apiApplications.find((a) => a.id === appId);
    if (app) setEditingApp(app);
  };

  const handleDelete = (app: Application) => {
    if (!canDelete) {
      alert('Permission Denied: only Admin or DevOps accounts can decommission applications.');
      return;
    }
    const msg = `Are you sure you want to delete application registry '${app.name}'? This deletes all associated environmental keys!`;
    const performDelete = async () => {
      try {
        await deleteApp.mutateAsync(app.id);
              } catch (err) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 409) {
          alert('Cannot delete: this application is referenced by an active deployment or dependency.');
        } else {
          alert(`Error: ${extractErrorDetail(err, 'Could not delete application registry.')}`);
        }
      }
    };
    if (confirmAction) {
      confirmAction(msg, performDelete, 'Delete Application Registry');
    } else if (confirm(msg)) {
      performDelete();
    }
  };

  const buildDockerMatchContext = (appId: string): AppDockerMatchContext => {
    const apiApp = apiApplications.find((a) => a.id === appId);
    const localApp = applications.find((a) => a.id === appId);
    return {
      name: apiApp?.name ?? localApp?.name ?? '',
      tags: apiApp?.tags ?? localApp?.tags,
      composeConfig: apiApp?.composeConfig ?? null,
      artifactConfig: apiApp?.artifactConfig ?? null,
    };
  };

  const activeAppForConsole = applications.find((a) => a.id === expandedAppId);
  const activeAppApi = apiApplications.find((a) => a.id === expandedAppId);
  const activeDockerMatchContext = activeAppForConsole
    ? buildDockerMatchContext(activeAppForConsole.id)
    : null;
  const consoleServerIds = activeAppForConsole?.servers ?? [];
  const consoleLinkedServers = servers.filter((s) => consoleServerIds.includes(s.id));
  const dockerLive = useMultiServerDockerResources(consoleServerIds, {
    enabled: Boolean(expandedAppId && expandedTab === 'docker' && consoleServerIds.length > 0),
  });

  useEffect(() => {
    if (expandedAppId && expandedTab === 'docker') {
      setDockerDiscoveryKey((k) => k + 1);
    }
  }, [expandedAppId, expandedTab]);

  const activeAppResources = activeAppForConsole
    ? filterAppDockerResources(buildDockerMatchContext(activeAppForConsole.id), dockerLive)
    : { containers: [], images: [], volumes: [], networks: [] };

  // Submit and save custom application CI/CD settings
  const handleSaveCicdSettings = (appId: string, appName: string) => {
    if (!canModify) {
      alert("Permission Denied: Viewer accounts cannot edit CI/CD triggers.");
      return;
    }

    setCustomPipelines((prev) => ({
      ...prev,
      [appId]: {
        triggerBranch: cicdBranch,
        runLinter: cicdLinter,
        runTests: cicdTests,
        runSecScan: cicdSec,
        runDockerBuild: cicdDocker,
        runNodeDeploy: cicdDeploy,
        registryUrl: cicdRegistry,
        autoDeploy: cicdAuto,
        configured: true
      }
    }));

    
    alert(`CI/CD pipeline specification successfully written for '${appName}'! You can now run a Live Test build.`);
  };

  // Trigger simulated pipeline logs progression (uses current form state)
  const triggerPipelineRunSimulation = (appId: string, appName: string, pipe: PipelineConfig) => {
    if (liveLogStatus === 'running') return;

    setLiveLogAppId(appId);
    setLiveLogStatus('running');
    setLiveLogProgress(5);
    setSimulatedLogs([`[PIPELINE_INIT] Launching cloud CI/CD container daemon for ${appName.toUpperCase()}...`]);

    const stepLogs: { msg: string; prg: number; delay: number }[] = [
      { msg: `[PIPELINE_INIT] Initializing git webhook payload handshake...`, prg: 12, delay: 500 },
      { msg: `[PIPELINE_INIT] Checking out repository source refs/heads/${pipe.triggerBranch}...`, prg: 20, delay: 900 },
      { msg: `[PIPELINE_INIT] Local commit reference: sha1(a9d38c11029ba88ef7722d)`, prg: 25, delay: 500 }
    ];

    if (pipe.runLinter) {
      stepLogs.push({ msg: `[CI: LINT] Fetching dependency trees and spawning linter pipeline...`, prg: 32, delay: 1000 });
      stepLogs.push({ msg: `[CI: LINT] Running 'npm run lint' checking static components...`, prg: 40, delay: 800 });
      stepLogs.push({ msg: `[CI: LINT] ✓ Standard rules check satisfied. No warnings generated.`, prg: 45, delay: 400 });
    }

    if (pipe.runTests) {
      stepLogs.push({ msg: `[CI: TEST] Launching continuous testing node cluster...`, prg: 52, delay: 800 });
      stepLogs.push({ msg: `[CI: TEST] Running Vitest test specs suite [spec/**/*.test.tsx]`, prg: 60, delay: 1100 });
      stepLogs.push({ msg: `[CI: TEST] PASS  spec/controllers/auth.test.ts (2.89s)\nPASS  spec/utils/payload.test.ts (1.14s)`, prg: 68, delay: 500 });
      stepLogs.push({ msg: `[CI: TEST] ✓ Test run passed successfully. Code coverage: 94.6%`, prg: 74, delay: 400 });
    }

    if (pipe.runSecScan) {
      stepLogs.push({ msg: `[CI: SECURITY] Spawning Trivy vulnerability container scanner...`, prg: 78, delay: 900 });
      stepLogs.push({ msg: `[CI: SECURITY] ✓ Zero High or Critical CVE packages resolved in cluster manifest.`, prg: 82, delay: 500 });
    }

    if (pipe.runDockerBuild) {
      stepLogs.push({ msg: `[CD: BUILD] Initiating Docker layers compilation context...`, prg: 86, delay: 1200 });
      stepLogs.push({ msg: `[CD: BUILD] Step 1/4 : FROM alpine:latest\nStep 2/4 : RUN apk add --no-cache nodejs npm\nStep 3/4 : COPY . .\nStep 4/4 : CMD ["node", "server.js"]`, prg: 90, delay: 1400 });
      stepLogs.push({ msg: `[CD: BUILD] Tagging build: ${pipe.registryUrl}:latest`, prg: 93, delay: 600 });
      stepLogs.push({ msg: `[CD: BUILD] ✓ Successfully pushed image layers hash sha256:719f9b to secure cluster registry.`, prg: 96, delay: 700 });
    }

    if (pipe.runNodeDeploy) {
      stepLogs.push({ msg: `[CD: DEPLOY] Notifying target host server SSH channels...`, prg: 98, delay: 800 });
      stepLogs.push({ msg: `[CD: DEPLOY] Successfully triggered rollouts update to active physical server containers!`, prg: 99, delay: 600 });
    }

    stepLogs.push({ msg: `[PIPELINE_COMPLETE] 🎉 SUCCESS: CI/CD workflow executed successfully on refs/heads/${pipe.triggerBranch}. App service online.`, prg: 100, delay: 600 });

    let ptr = 0;
    const runNextLog = () => {
      if (ptr < stepLogs.length) {
        const current = stepLogs[ptr];
        setTimeout(() => {
          setSimulatedLogs((prev) => [...prev, current.msg]);
          setLiveLogProgress(current.prg);
          ptr++;
          runNextLog();
        }, current.delay);
      } else {
        setLiveLogStatus('success');
              }
    };

    runNextLog();
  };

  const currentPipelineConfig = (): PipelineConfig => ({
    triggerBranch: cicdBranch,
    runLinter: cicdLinter,
    runTests: cicdTests,
    runSecScan: cicdSec,
    runDockerBuild: cicdDocker,
    runNodeDeploy: cicdDeploy,
    registryUrl: cicdRegistry,
    autoDeploy: cicdAuto,
    configured: activeAppForConsole
      ? Boolean(customPipelines[activeAppForConsole.id]?.configured)
      : false,
  });

  return (
    <div className="space-y-6">
      {/* Title */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight flex items-center gap-2">
            Application Registries
            <span className="text-[10px] bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 font-mono font-bold uppercase py-0.5 px-2 rounded-full">
              {applications.length} Active Services
            </span>
          </h2>
          <p className="text-xs text-slate-400 font-sans mt-0.5">
            Configure code-to-cloud mapping specifications, inspect connected container infrastructure, and configure pipeline builders.
          </p>
        </div>
        {canModify ? (
          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl flex items-center gap-2 shadow-lg shadow-indigo-600/15 cursor-pointer transition"
          >
            <Plus className="h-4 w-4" /> Create Application
          </button>
        ) : (
          <span className="px-4 py-2 bg-slate-800 border border-slate-705 text-slate-500 text-xs font-mono rounded-xl flex items-center gap-2 select-none">
            <Lock className="h-3.5 w-3.5" /> Registry Guarded
          </span>
        )}
      </div>

      {/* Information Callout Banner about existing modules */}
      <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-4 text-xs text-slate-400 space-y-2">
        <p className="font-semibold text-slate-200 uppercase tracking-wider font-mono text-[10px] text-indigo-400 flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 animate-pulse" /> DevOps CORE Integration Information:
        </p>
        <p className="leading-relaxed">
          DevOps CORE features a completely functional <strong className="text-slate-300">Docker Orchestration Dashboard</strong> and real deployments via <strong className="text-slate-300">Deployments → Trigger</strong>.
          The inline <strong className="text-indigo-400">DevOps Console & CI/CD Builder</strong> below is a <strong className="text-amber-400">preview-only simulator</strong> — use the Deployments module for production pipeline runs and live WebSocket logs.
        </p>
      </div>

      {/* Loading / empty states */}
      {appsLoading && (
        <div className="text-xs font-mono text-slate-500 italic py-2">Loading application registries…</div>
      )}
      {!appsLoading && applications.length === 0 && (
        <div className="bg-slate-900/40 border border-dashed border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500 font-mono">
          No application registries yet. {canModify ? 'Create one to begin mapping code to your cluster.' : 'Awaiting an authorized operator to register services.'}
        </div>
      )}

      {/* Grid List of Applications */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {applications.map((app) => {
          // Get servers linked to this service
          const mappedServers = servers.filter((s) => app.servers.includes(s.id));

          // Get active CI/CD configurations
          const activePipeline = customPipelines[app.id] || {
            triggerBranch: app.defaultBranch,
            runLinter: true,
            runTests: true,
            runSecScan: false,
            runDockerBuild: true,
            runNodeDeploy: true,
            registryUrl: `registry.opsdeck.internal/${app.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
            autoDeploy: false,
            configured: false
          };

          const isExpanded = expandedAppId === app.id;

          return (
            <div
              key={app.id}
              className={`bg-slate-900 border rounded-2xl p-5 flex flex-col justify-between hover:shadow-xl hover:shadow-slate-950/20 transition-all duration-300 group ${
                isExpanded ? 'border-indigo-500 bg-slate-900/90 ring-1 ring-indigo-500/30' : 'border-slate-800/85 hover:border-slate-700/80'
              }`}
            >
              <div className="space-y-4">
                {/* Header */}
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
                      <Cpu className="h-5.5 w-5.5 text-indigo-400" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-100 font-sans tracking-tight">{app.name}</h3>
                      <p className="text-[10px] font-mono text-indigo-400 mt-0.5 uppercase tracking-wider">{app.applicationType} Service Code</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    {canModify && (
                      <button
                        onClick={() => openEditApp(app.id)}
                        className="text-slate-500 hover:text-indigo-400 p-1 rounded hover:bg-indigo-500/5 transition cursor-pointer"
                        title="Edit registry"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        onClick={() => handleDelete(app)}
                        className="text-slate-500 hover:text-rose-450 p-1 rounded hover:bg-rose-500/5 transition opacity-0 group-hover:opacity-100 cursor-pointer"
                        title="Remove Registry mapping"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Description */}
                <p className="text-xs text-slate-400 leading-relaxed font-sans min-h-10">
                  {app.description}
                </p>

                {/* Key Properties Grid */}
                <div className="space-y-2 border-t border-b border-slate-800/60 py-3 text-[11px] font-mono">
                  {/* Repo URL */}
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[10px]">REPOSITORY URL</span>
                    <a
                      href={app.repositoryUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-slate-300 hover:text-indigo-400 flex items-center gap-1 transition max-w-48 truncate"
                    >
                      {app.repositoryUrl.replace('https://', '')} <ExternalLink className="h-3 w-3 text-slate-500 inline" />
                    </a>
                  </div>
                  {/* Branch */}
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[10px]">DEFAULT BRANCH</span>
                    <div className="text-slate-350 flex items-center gap-1">
                      <GitBranch className="h-3.5 w-3.5 text-slate-505" /> {app.defaultBranch}
                    </div>
                  </div>
                  {/* Dockerfile */}
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[10px]">DOCKERFILE PATH</span>
                    <span className="text-slate-300 font-semibold">{app.dockerfileLocation}</span>
                  </div>
                  {/* Build Command */}
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[10px]">BUILD COMMAND</span>
                    <span className="text-slate-350 bg-slate-950 px-1.5 py-0.5 rounded text-[10px] font-mono border border-slate-850">{app.buildCommand}</span>
                  </div>
                  {/* Health Check URL */}
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 text-[10px]">HEALTHCHECK URL</span>
                    <span className="text-emerald-400 font-semibold">{app.healthCheckUrl}</span>
                  </div>
                </div>

                {/* Target environments mapping */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider block">Staging Environments</span>
                    <div className="flex flex-wrap gap-1">
                      {['DEV', 'SIT', 'UAT', 'PROD'].map((env) => {
                        const isActive = app.environments.includes(env as Environment);
                        return (
                          <span
                            key={env}
                            className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold tracking-tight border ${
                              isActive
                                ? 'bg-indigo-900/40 border-indigo-700/65 text-indigo-400'
                                : 'bg-slate-950/20 border-slate-800/40 text-slate-600'
                            }`}
                          >
                            {env}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Linked Server Nodes */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-mono text-slate-500 uppercase tracking-wider block">Assigned Cluster Nodes</span>
                    {mappedServers.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {mappedServers.map((srv) => (
                          <span
                            key={srv.id}
                            className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-[10px] text-slate-300 font-sans inline-flex items-center gap-1.5"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
                            {srv.name}
                            <EnvironmentBadge environment={srv.environment as Environment} compact />
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[10px] text-slate-600 font-mono italic">No server nodes linked</p>
                    )}
                  </div>
                </div>

                {/* Subtag Badges and Pipeline Active status indicator */}
                <div className="flex items-center justify-between pt-2">
                  <div className="flex flex-wrap gap-1">
                    {app.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-1.5 py-0.5 bg-slate-850 text-slate-500 text-[9px] rounded border border-slate-800 inline-flex items-center gap-0.5 font-mono"
                      >
                        <Tag className="h-2.5 w-2.5 text-slate-600" /> {tag}
                      </span>
                    ))}
                  </div>

                  <div className="text-[10px] font-mono font-bold flex items-center gap-1.5">
                    {activePipeline.configured ? (
                      <span className="text-emerald-400 flex items-center gap-1">
                        <Zap className="h-3 w-3 fill-emerald-400 text-emerald-400" />
                        CI/CD ACTIVE
                      </span>
                    ) : (
                      <span className="text-slate-500">
                        CI/CD NOT SET
                      </span>
                    )}
                  </div>
                </div>
              {/* LAUNCH DEVOPS CONSOLE POPUP */}
              <div className="mt-4 pt-4 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => {
                    setExpandedAppId(app.id);
                    setExpandedTab('docker');
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-800 hover:border-indigo-500/50 bg-slate-950 hover:bg-indigo-900/10 text-slate-300 hover:text-indigo-400 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Settings2 className="h-4 w-4" />
                  Launch DevOps Console
                </button>
              </div>
              </div>
            </div>
          );
        })}
      </div>
         {/* DEVOPS CONSOLE POPUP MODAL */}
      <AnimatePresence>
        {expandedAppId && activeAppForConsole && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop Blur overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setExpandedAppId(null)}
              className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm"
            />

            {/* Modal Card content box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ type: 'spring', duration: 0.35, bounce: 0.08 }}
              className="relative w-full max-w-5xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl h-[90vh] flex flex-col overflow-hidden z-10 animate-scaleIn"
            >
              {/* Header */}
              <div className="flex items-center justify-between p-5 border-b border-slate-800 bg-slate-950/40">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center">
                    <Settings2 className="h-5.5 w-5.5 text-indigo-400" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                      {activeAppForConsole.name}
                      <span className="text-[10px] bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 font-mono font-bold uppercase py-0.5 px-2 rounded-full">
                        DevOps Console
                      </span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5 font-sans">
                      Orchestration control center, live telemetry logs, and GitHub automated CI/CD pipeline generator.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedAppId(null)}
                  className="text-slate-500 hover:text-slate-300 p-1.5 rounded-lg hover:bg-slate-850 transition cursor-pointer"
                  title="Close DevOps Console"
                >
                  <XCircle className="h-5 w-5" />
                </button>
              </div>

              {/* Console Tab Switches */}
              <div className="flex px-5 pt-3 bg-slate-950/20 border-b border-slate-800 gap-2">
                <button
                  type="button"
                  onClick={() => setExpandedTab('docker')}
                  className={`px-4 py-2.5 text-xs font-semibold flex items-center gap-2 transition cursor-pointer border-b-2 -mb-[1px] ${
                    expandedTab === 'docker'
                      ? 'border-indigo-500 text-indigo-400 font-bold'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <ServerIcon className="h-3.5 w-3.5" />
                  Docker Map
                </button>
                <button
                  type="button"
                  onClick={() => setExpandedTab('cicd')}
                  className={`px-4 py-2.5 text-xs font-semibold flex items-center gap-2 transition cursor-pointer border-b-2 -mb-[1px] ${
                    expandedTab === 'cicd'
                      ? 'border-indigo-500 text-indigo-400 font-bold'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Terminal className="h-3.5 w-3.5" />
                  CI/CD Setup Builder
                </button>
              </div>

              {/* Content Panel Area */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {/* TAB PANEL 1: DOCKER VIRTUAL ORCHESTRATION SPECS */}
                {expandedTab === 'docker' && (
                  <DockerOrchestrationMap
                    linkedServers={consoleLinkedServers}
                    resources={activeAppResources}
                    composeConfig={activeAppApi?.composeConfig ?? activeDockerMatchContext?.composeConfig}
                    appName={activeAppApi?.name ?? activeDockerMatchContext?.name}
                    discoveryKey={dockerDiscoveryKey}
                    isLoading={dockerLive.isLoading}
                    isPending={dockerLive.isPending}
                    isFetching={dockerLive.isFetching}
                    isRefetching={dockerLive.isRefetching}
                    isError={dockerLive.isError}
                  />
                )}

                {/* TAB PANEL 2: INTEGRATED CI/CD WORKFLOW BUILDER */}
                {expandedTab === 'cicd' && activeAppForConsole && (
                  <CicdSetupBuilder
                    appName={activeAppForConsole.name}
                    defaultBranch={activeAppForConsole.defaultBranch}
                    repositoryUrl={activeAppForConsole.repositoryUrl}
                    deployStrategy={activeAppApi?.deployStrategy}
                    canModify={canModify}
                    branch={cicdBranch}
                    registry={cicdRegistry}
                    linter={cicdLinter}
                    tests={cicdTests}
                    secScan={cicdSec}
                    dockerBuild={cicdDocker}
                    nodeDeploy={cicdDeploy}
                    autoDeploy={cicdAuto}
                    configured={Boolean(customPipelines[activeAppForConsole.id]?.configured)}
                    onBranchChange={setCicdBranch}
                    onRegistryChange={setCicdRegistry}
                    onLinterChange={setCicdLinter}
                    onTestsChange={setCicdTests}
                    onSecScanChange={setCicdSec}
                    onDockerBuildChange={setCicdDocker}
                    onNodeDeployChange={setCicdDeploy}
                    onAutoDeployChange={setCicdAuto}
                    onSave={() => handleSaveCicdSettings(activeAppForConsole.id, activeAppForConsole.name)}
                    onRunTest={() =>
                      triggerPipelineRunSimulation(
                        activeAppForConsole.id,
                        activeAppForConsole.name,
                        currentPipelineConfig()
                      )
                    }
                    liveLogStatus={liveLogStatus}
                    liveLogProgress={liveLogProgress}
                    simulatedLogs={simulatedLogs}
                    showLiveLog={liveLogAppId === activeAppForConsole.id}
                    onDismissSuccess={() => {
                      setLiveLogStatus('idle');
                      setLiveLogAppId(null);
                    }}
                    terminalBottomRef={terminalBottomRef}
                    applicationId={activeAppForConsole.id}
                    environments={activeAppApi?.environments ?? activeAppForConsole.environments}
                    linkedServers={consoleLinkedServers}
                    composeConfig={activeAppApi?.composeConfig ?? activeDockerMatchContext?.composeConfig}
                    canDeploy={canDeploy}
                  />
                )}
              </div>

              {/* Close Button / Bottom Control Strip */}
              <div className="p-4 bg-slate-950/40 border-t border-slate-800 flex items-center justify-end px-6">
                <button
                  type="button"
                  onClick={() => setExpandedAppId(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-350 text-xs font-semibold rounded-xl transition cursor-pointer"
                >
                  Close Console
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CREATE / EDIT APP MODAL */}
      <AnimatePresence>
        {(showAddModal || editingApp) && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            {/* Backdrop Blur overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setShowAddModal(false);
                setEditingApp(null);
              }}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
            />

            {/* Modal Card content box */}
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: 'spring', duration: 0.35, bounce: 0.08 }}
              className="relative bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl p-6 shadow-2xl z-10"
            >
              {(() => {
                const isEdit = Boolean(editingApp);
                const r = isEdit ? registerEdit : register;
                const errs = isEdit ? editErrors : errors;
                const envs = isEdit ? editSelectedEnvs : selectedEnvs;
                const srvs = isEdit ? editSelectedServers : selectedServers;
                const onToggleEnv = isEdit ? toggleEditEnv : toggleEnv;
                const onToggleServer = isEdit ? toggleEditServer : toggleServer;

                return (
                  <>
              <div className="flex items-start justify-between gap-3 mb-4 border-b border-slate-800/60 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-100">
                    {isEdit ? 'Edit Application Registry' : 'Register Code Application'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 font-sans">
                    Local-first deploy: build on your laptop, upload artifact, run remote compose script.
                  </p>
                </div>
                {!isEdit && (
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      Object.entries(COMPOSE_STARTER_TEMPLATE).forEach(([key, value]) => {
                        setValue(key as keyof ApplicationFormValues, value as never, {
                          shouldValidate: true,
                          shouldDirty: true,
                        });
                      });
                    }}
                    className="px-2.5 py-1.5 text-[10px] font-mono rounded border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20"
                  >
                    Compose starter
                  </button>
                  <label className="px-2.5 py-1.5 text-[10px] font-mono rounded border border-slate-600 bg-slate-800/50 text-slate-300 hover:bg-slate-800 cursor-pointer">
                    Import manifest
                    <input
                      type="file"
                      accept=".yaml,.yml,.json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          const text = String(reader.result ?? '');
                          const ok = applyManifestToForm(text, setValue as never);
                          if (!ok) window.alert('Could not parse manifest — use JSON or YAML converted to JSON.');
                        };
                        reader.readAsText(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                )}
              </div>

              <form
                onSubmit={isEdit ? handleSubmitEdit(onEditSubmit) : handleSubmit(onSubmit)}
                className="space-y-4 text-xs h-[70vh] overflow-y-auto pr-2"
              >
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">APP DESCRIPTIVE NAME</label>
                    <input
                      type="text"
                      {...r('name')}
                      placeholder="e.g. Portal Engine Microservice"
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                    {errs.name && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.name.message}</p>}
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">APPLICATION TYPE</label>
                    <select
                      {...r('applicationType')}
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="React">React App</option>
                      <option value="Angular">Angular App</option>
                      <option value="FastAPI">Python FastAPI</option>
                      <option value="Flask">Python Flask</option>
                      <option value="NodeJS">NodeJS Service</option>
                      <option value="Spring Boot">Java Spring Boot</option>
                      <option value="Generic Docker">Generic Docker App</option>
                    </select>
                    {errs.applicationType && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.applicationType.message}</p>}
                  </div>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">DESCRIPTION</label>
                  <textarea
                    {...r('description')}
                    placeholder="What is this application role inside your cluster architecture?"
                    className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 h-16"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">GIT REPOSITORY URL</label>
                    <input
                      type="text"
                      {...r('repositoryUrl')}
                      placeholder="https://github.com/company/telemetry-log-daemon.git"
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                    {errs.repositoryUrl && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.repositoryUrl.message}</p>}
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">DEFAULT BRANCH</label>
                    <input
                      type="text"
                      {...r('defaultBranch')}
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    />
                    {errs.defaultBranch && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.defaultBranch.message}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">BUILD COMMAND (HOOK)</label>
                    <input
                      type="text"
                      {...r('buildCommand')}
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                    />
                    {errs.buildCommand && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.buildCommand.message}</p>}
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">START COMMAND (RUN)</label>
                    <input
                      type="text"
                      {...r('startCommand')}
                      placeholder="node index.js"
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                    />
                    {errs.startCommand && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.startCommand.message}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">DOCKERFILE PATH</label>
                    <input
                      type="text"
                      {...r('dockerfileLocation')}
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                    />
                    {errs.dockerfileLocation && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.dockerfileLocation.message}</p>}
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">HEALTH CHECK ROUTE</label>
                    <input
                      type="text"
                      {...r('healthCheckUrl')}
                      placeholder="/health"
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                    />
                    {errs.healthCheckUrl && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.healthCheckUrl.message}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">HOST PUBLISHED PORT</label>
                    <input
                      type="number"
                      {...r('publishedPort', { setValueAs: optionalNumber })}
                      placeholder="8080"
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                    />
                    {errs.publishedPort && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.publishedPort.message}</p>}
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">CONTAINER PORT</label>
                    <input
                      type="number"
                      {...r('containerPort', { setValueAs: optionalNumber })}
                      placeholder="8080"
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                    />
                    {errs.containerPort && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.containerPort.message}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">DEPLOY STRATEGY</label>
                    <select
                      {...r('deployStrategy')}
                      className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      <option value="local_build_artifact">Local build + artifact (recommended)</option>
                      <option value="docker_compose">Docker Compose (alias)</option>
                      <option value="remote_git_build">Remote git build (server needs Git)</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <p className="text-[10px] text-slate-500 font-mono leading-relaxed pb-2">
                      Targets without Git must use local build + artifact.
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">
                    COMPOSE CONFIG (JSON per environment)
                  </label>
                  <textarea
                    {...r('composeConfigJson')}
                    placeholder='{"SIT":{"composeFile":"docker-compose.staging.yml","remotePath":"/path",...}}'
                    className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 h-28 font-mono text-[10px]"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">
                    ARTIFACT CONFIG (JSON — images + archive name)
                  </label>
                  <textarea
                    {...r('artifactConfigJson')}
                    placeholder='{"archiveName":"app-images.tar.gz","images":[...]}'
                    className="w-full bg-slate-950 border border-slate-805 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 h-24 font-mono text-[10px]"
                  />
                </div>

                {/* Environments Toggles */}
                <div>
                  <label className="block text-slate-400 mb-1.5 font-mono uppercase text-[9px] tracking-wider">PERMITTED STAGING ENVIRONMENTS</label>
                  <div className="flex gap-2.5">
                    {['DEV', 'SIT', 'UAT', 'PROD'].map((env) => {
                      const isSelected = envs.includes(env as Environment);
                      return (
                        <button
                          key={env}
                          type="button"
                          onClick={() => onToggleEnv(env as Environment)}
                          className={`px-3 py-1.5 rounded-lg border text-[11px] font-mono font-bold tracking-tight transition cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-600/20 border-indigo-500 text-indigo-400'
                              : 'bg-slate-950 border-slate-800/80 text-slate-500'
                          }`}
                        >
                          {env}
                        </button>
                      );
                    })}
                  </div>
                  {errs.environments && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.environments.message}</p>}
                </div>

                {/* Target servers mapping list */}
                <div>
                  <label className="block text-slate-400 mb-1.5 font-mono uppercase text-[9px] tracking-wider">LINKED COMPUTE SERVERS</label>
                  {servers.length > 0 ? (
                    <div className="grid grid-cols-2 gap-2 h-24 overflow-y-auto bg-slate-950 p-2.5 rounded-lg border border-slate-800/85">
                      {servers.map((srv) => {
                        const isSelected = srvs.includes(srv.id);
                        return (
                          <button
                            key={srv.id}
                            type="button"
                            onClick={() => onToggleServer(srv.id)}
                            className={`p-1.5 rounded text-left truncate flex items-center gap-2 border text-[11px] transition cursor-pointer ${
                              isSelected
                                ? 'bg-slate-900 border-indigo-500/50 text-slate-200 font-semibold'
                                : 'bg-slate-950/20 border-transparent text-slate-500 hover:text-slate-400'
                            }`}
                          >
                            <span>{isSelected ? '🟢' : '⚫'}</span>
                            <span>{srv.name} ({srv.environment})</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] font-mono text-rose-400 italic">No nodes available. Register a server hostname first!</p>
                  )}
                  {errs.serverIds && <p className="text-rose-400 text-[10px] mt-1 font-mono">{errs.serverIds.message}</p>}
                </div>

                {/* Tags */}
                <div>
                  <label className="block text-slate-400 mb-1 font-mono uppercase text-[9px] tracking-wider">TAGS (comma separated)</label>
                  <input
                    type="text"
                    {...r('tagsInput')}
                    placeholder="microservice, core, public"
                    className="w-full bg-slate-950 border border-slate-800 rounded-md p-2 text-slate-200 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                {/* Footer */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddModal(false);
                      setEditingApp(null);
                    }}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-705 text-slate-300 rounded font-semibold transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isEdit ? updateApp.isPending : createApp.isPending}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded font-semibold transition cursor-pointer hover:shadow-lg hover:shadow-indigo-600/15 disabled:opacity-50"
                  >
                    {isEdit
                      ? updateApp.isPending
                        ? 'Saving…'
                        : 'Save changes'
                      : createApp.isPending
                        ? 'Creating…'
                        : 'Create app mapping'}
                  </button>
                </div>
              </form>
                  </>
                );
              })()}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
