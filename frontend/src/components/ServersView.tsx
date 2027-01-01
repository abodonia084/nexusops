import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Server as ServerIcon,
  Plus,
  Trash2,
  Pencil,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  Terminal,
  XCircle,
  Lock,
} from 'lucide-react';
import { Server, UserRole } from '../types';
import { useServers, useCreateServer, useUpdateServer, useDeleteServer, useTestSsh, ServerUpdatePayload } from '../api/servers';

// ---------------------------------------------------------------------------
// Zod form schema
// ---------------------------------------------------------------------------
const serverFormSchema = z.object({
  name: z.string().min(1, 'Name is required').max(150),
  description: z.string().optional(),
  hostname: z.string().min(1, 'Hostname is required').max(255),
  ipAddress: z.string().min(1, 'IP address is required').max(45),
  sshPort: z.number('Port must be a number').int().min(1, 'Port must be ≥ 1').max(65535, 'Port must be ≤ 65535'),
  sshUsername: z.string().min(1, 'SSH username is required').max(100),
  sshPrivateKey: z.string().min(1, 'SSH private key is required'),
  environment: z.enum(['DEV', 'SIT', 'UAT', 'PROD']),
  tagsInput: z.string().optional(),
});

type ServerFormValues = z.infer<typeof serverFormSchema>;

// Edit schema — SSH key is optional (blank = keep existing)
const editFormSchema = z.object({
  name: z.string().min(1, 'Name is required').max(150),
  description: z.string().optional(),
  hostname: z.string().min(1, 'Hostname is required').max(255),
  ipAddress: z.string().min(1, 'IP address is required').max(45),
  sshPort: z.number('Port must be a number').int().min(1, 'Port must be ≥ 1').max(65535, 'Port must be ≤ 65535'),
  sshUsername: z.string().min(1, 'SSH username is required').max(100),
  sshPrivateKey: z.string().optional(),
  environment: z.enum(['DEV', 'SIT', 'UAT', 'PROD']),
  tagsInput: z.string().optional(),
});

type EditFormValues = z.infer<typeof editFormSchema>;

// ---------------------------------------------------------------------------
// Component props — servers are fetched internally; no prop drilling needed
// ---------------------------------------------------------------------------
interface ServersViewProps {
  currentUserRole: UserRole;
  confirmAction?: (message: string, onConfirm: () => void, title?: string) => void;
}

// ---------------------------------------------------------------------------
// ServersView
// ---------------------------------------------------------------------------
export default function ServersView({
  currentUserRole,
  confirmAction,
}: ServersViewProps) {
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingServer, setEditingServer] = useState<Server | null>(null);
  const [testingServerId, setTestingServerId] = useState<string | null>(null);
  const [sshLogs, setSshLogs] = useState<string[]>([]);
  const [testResult, setTestResult] = useState<'success' | 'failed' | null>(null);

  // Data + mutations
  const { data, isLoading, isError } = useServers();
  const createServer = useCreateServer();
  const updateServer = useUpdateServer();
  const deleteServer = useDeleteServer();
  const testSsh = useTestSsh();

  const servers = data?.servers ?? [];

  // RBAC guards
  const canModify = currentUserRole === 'Admin' || currentUserRole === 'DevOps';
  const canDelete = currentUserRole === 'Admin'; // Admin-only per security matrix §10.3

  // ---------------------------------------------------------------------------
  // Form
  // ---------------------------------------------------------------------------
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ServerFormValues>({
    resolver: zodResolver(serverFormSchema),
    defaultValues: { sshPort: 22, sshUsername: 'ops-admin', environment: 'DEV' },
  });

  const {
    register: registerEdit,
    handleSubmit: handleSubmitEdit,
    reset: resetEdit,
    formState: { errors: editErrors },
  } = useForm<EditFormValues>({
    resolver: zodResolver(editFormSchema),
  });

  useEffect(() => {
    if (editingServer) {
      resetEdit({
        name: editingServer.name,
        description: editingServer.description ?? '',
        hostname: editingServer.hostname,
        ipAddress: editingServer.ipAddress,
        sshPort: editingServer.sshPort,
        sshUsername: editingServer.sshUsername,
        sshPrivateKey: '',
        environment: editingServer.environment as 'DEV' | 'SIT' | 'UAT' | 'PROD',
        tagsInput: (editingServer.tags ?? []).join(', '),
      });
    }
  }, [editingServer, resetEdit]);

  const onEditSubmit = async (values: EditFormValues) => {
    if (!editingServer) return;
    const tags = values.tagsInput
      ? values.tagsInput.split(',').map((t) => t.trim()).filter(Boolean)
      : [];
    const payload: ServerUpdatePayload = {
      name: values.name,
      description: values.description,
      hostname: values.hostname,
      ipAddress: values.ipAddress,
      sshPort: values.sshPort,
      sshUsername: values.sshUsername,
      environment: values.environment,
      tags,
    };
    if (values.sshPrivateKey) {
      payload.sshPrivateKey = values.sshPrivateKey;
    }
    try {
      await updateServer.mutateAsync({ id: editingServer.id, payload });
            setEditingServer(null);
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        'Failed to update server.';
      alert(`Error: ${detail}`);
    }
  };

  const onSubmit = async (values: ServerFormValues) => {
    const tags = values.tagsInput
      ? values.tagsInput.split(',').map((t) => t.trim()).filter(Boolean)
      : [];
    try {
      await createServer.mutateAsync({
        name: values.name,
        description: values.description,
        hostname: values.hostname,
        ipAddress: values.ipAddress,
        sshPort: values.sshPort,
        sshUsername: values.sshUsername,
        sshPrivateKey: values.sshPrivateKey,
        environment: values.environment,
        tags,
      });
            reset();
      setShowAddModal(false);
    } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        'Failed to register server.';
      alert(`Error: ${detail}`);
    }
  };

  // ---------------------------------------------------------------------------
  // SSH diagnostics
  // ---------------------------------------------------------------------------
  const handleTestSsh = async (srv: Server) => {
    setTestingServerId(srv.id);
    setTestResult(null);
    setSshLogs([
      `[INFO] Initializing SSH connector over port ${srv.sshPort}...`,
      `[INFO] Decrypting stored authentication key material...`,
      `[INFO] Dialing socket connection to ${srv.hostname} [${srv.ipAddress}]...`,
    ]);

    try {
      const result = await testSsh.mutateAsync(srv.id);
      setSshLogs((prev) => [
        ...prev,
        `[SUCCESS] Authenticated as '${srv.sshUsername}'. Latency: ${result.latencyMs}ms.`,
        `[DIAGNOSTIC] Docker engine: ${result.dockerInstalled ? 'installed and accessible' : 'not found on PATH'}.`,
        `[SUCCESS] System checks completed: ${result.status}`,
      ]);
      setTestResult('success');
          } catch (err: unknown) {
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
        'Connection timed out.';
      setSshLogs((prev) => [...prev, `[FATAL] Dial failed: ${detail}`]);
      setTestResult('failed');
          }
  };

  // ---------------------------------------------------------------------------
  // Delete / decommission
  // ---------------------------------------------------------------------------
  const handleDelete = (srv: Server) => {
    const msg = `Permanently decommission "${srv.name}"? Applications exclusively hosted here will lose their compute target.`;
    const performDelete = async () => {
      try {
        await deleteServer.mutateAsync(srv.id);
              } catch (err: unknown) {
        const axiosErr = err as { response?: { status?: number; data?: { detail?: string } } };
        const detail = axiosErr?.response?.data?.detail ?? 'Delete failed.';
        if (axiosErr?.response?.status === 409) {
          alert(`Decommission Blocked: ${detail}`);
        } else {
          alert(`Error: ${detail}`);
        }
      }
    };
    if (confirmAction) {
      confirmAction(msg, () => { void performDelete(); }, 'Decommission Server Node');
    } else {
      void performDelete();
    }
  };

  // ---------------------------------------------------------------------------
  // UI helpers
  // ---------------------------------------------------------------------------
  const getHealthBorder = (s: Server['status']) => {
    if (s === 'Healthy') return 'border-slate-800 hover:border-emerald-500/30';
    if (s === 'Warning') return 'border-amber-500/40 hover:border-amber-400/50';
    if (s === 'Critical') return 'border-rose-500/40 hover:border-rose-400/50';
    return 'border-slate-800 opacity-60';
  };

  const getStatusIcon = (s: Server['status']) => {
    if (s === 'Healthy') return <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
    if (s === 'Warning') return <AlertTriangle className="h-4 w-4 text-amber-400 animate-pulse" />;
    if (s === 'Critical') return <AlertTriangle className="h-4 w-4 text-rose-400" />;
    return <XCircle className="h-4 w-4 text-slate-500" />;
  };

  const inputCls =
    'w-full bg-slate-950 border border-slate-800 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500';
  const errorCls = 'text-rose-400 text-[10px] mt-1';

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div className="space-y-6">
      {/* Title bar */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight">Registered Servers Manager</h2>
          <p className="text-xs text-slate-400">
            Provision, authorize, connect, and verify target hosts carrying container clusters.
          </p>
        </div>
        {canModify ? (
          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl flex items-center gap-2 shadow-lg shadow-indigo-600/15 cursor-pointer transition"
          >
            <Plus className="h-4 w-4" /> Add Server
          </button>
        ) : (
          <span className="px-4 py-2 bg-slate-800 border border-slate-700 text-slate-500 text-xs font-mono rounded-xl flex items-center gap-2 select-none">
            <Lock className="h-3.5 w-3.5" /> Read-Only Node Grid
          </span>
        )}
      </div>

      {/* SSH diagnostic terminal */}
      {testingServerId && (
        <div className="bg-slate-950 border border-slate-800 w-full rounded-2xl p-5 font-mono text-xs flex flex-col space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2 text-indigo-400 font-bold">
              <Terminal className="h-4 w-4" />
              <span>SSH HANDSHAKE LIVE LOGGER</span>
            </div>
            {testResult === 'success' && (
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-semibold text-[10px]">
                PASS: CONNECTION OK
              </span>
            )}
            {testResult === 'failed' && (
              <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-400 font-semibold text-[10px]">
                FAIL: SOCKET ERROR
              </span>
            )}
            {!testResult && (
              <span className="text-[10px] text-slate-400 animate-pulse">Connecting...</span>
            )}
          </div>

          <div className="max-h-52 overflow-y-auto space-y-1.5 p-3 bg-slate-900/60 rounded-lg text-slate-300">
            {sshLogs.map((log, idx) => {
              let color = 'text-slate-300';
              if (log.includes('[SUCCESS]')) color = 'text-emerald-400';
              if (log.includes('[DIAGNOSTIC]')) color = 'text-indigo-400';
              if (log.includes('[FATAL]')) color = 'text-rose-400 font-semibold';
              return (
                <div key={idx} className={color}>
                  {log}
                </div>
              );
            })}
          </div>

          <button
            onClick={() => {
              setTestingServerId(null);
              setSshLogs([]);
              setTestResult(null);
            }}
            className="self-end px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10.5px] rounded font-semibold transition"
          >
            Clear Log Frame
          </button>
        </div>
      )}

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-20 text-slate-400 text-sm">
          <RotateCw className="h-5 w-5 animate-spin mr-2" />
          Loading servers...
        </div>
      )}

      {/* Error */}
      {isError && (
        <div className="flex items-center justify-center py-20 text-rose-400 text-sm">
          Failed to load servers. Verify the backend is reachable.
        </div>
      )}

      {/* Server grid */}
      {!isLoading && !isError && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {servers.length === 0 && (
            <div className="col-span-2 text-center py-16 text-slate-500 text-sm">
              No servers registered yet. Add a server host to get started.
            </div>
          )}

          {servers.map((srv) => (
            <div
              key={srv.id}
              className={`bg-slate-900 border ${getHealthBorder(srv.status)} rounded-2xl p-6 flex flex-col justify-between transition-all hover:shadow-xl hover:shadow-slate-950/30`}
            >
              <div className="space-y-4">
                {/* Header */}
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div className="h-10 w-10 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center justify-center shrink-0">
                      <ServerIcon className="h-5 w-5 text-indigo-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-100">{srv.name}</h3>
                        <span className="text-[9px] font-mono uppercase bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700/45 text-slate-300 font-semibold select-none">
                          {srv.environment}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">{srv.hostname}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {getStatusIcon(srv.status)}
                    <span className="text-xs font-mono font-medium text-slate-300">{srv.status}</span>
                  </div>
                </div>

                {/* Description */}
                <p className="text-xs text-slate-400 leading-relaxed font-sans min-h-8">
                  {srv.description}
                </p>

                {/* Details grid */}
                <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-950/20 border border-slate-800/40 text-[11px] font-mono">
                  <div>
                    <span className="text-slate-500">IP ADDRESS</span>
                    <p className="text-slate-300 font-semibold mt-0.5">{srv.ipAddress}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">SSH CREDENTIAL</span>
                    <p className="text-slate-300 font-semibold mt-0.5">
                      {srv.sshUsername} : {srv.sshPort}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">DOCKER ENGINE</span>
                    <p className="text-slate-300 font-semibold mt-0.5">{srv.metrics.dockerStatus}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">UPTIME</span>
                    <p className="text-slate-300 font-semibold mt-0.5 truncate">{srv.metrics.uptime}</p>
                  </div>
                </div>

                {/* Metrics bars */}
                {srv.status !== 'Offline' && (
                  <div className="space-y-2.5">
                    {/* CPU */}
                    <div>
                      <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
                        <span>CPU load capacity</span>
                        <span className="text-slate-300 font-semibold">{srv.metrics.cpu}%</span>
                      </div>
                      <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden border border-slate-700">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${srv.metrics.cpu > 80 ? 'bg-rose-500' : 'bg-indigo-600'}`}
                          style={{ width: `${srv.metrics.cpu}%` }}
                        />
                      </div>
                    </div>
                    {/* RAM */}
                    <div>
                      <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
                        <span>Physical Memory (RAM)</span>
                        <span className="text-slate-300 font-semibold">{srv.metrics.ram}%</span>
                      </div>
                      <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden border border-slate-700">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${srv.metrics.ram > 85 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                          style={{ width: `${srv.metrics.ram}%` }}
                        />
                      </div>
                    </div>
                    {/* Disk */}
                    <div>
                      <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
                        <span>Cluster Disk Storage</span>
                        <span className="text-slate-300 font-semibold">{srv.metrics.disk}%</span>
                      </div>
                      <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden border border-slate-700">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${srv.metrics.disk > 90 ? 'bg-rose-500' : 'bg-indigo-500'}`}
                          style={{ width: `${srv.metrics.disk}%` }}
                        />
                      </div>
                    </div>
                    {/* Load averages — optional, omitted when not populated by metrics agent */}
                    {srv.metrics.loadAverage && (
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-mono">
                        <span>LOAD AVERAGES (1m, 5m, 15m):</span>
                        <span className="text-slate-400 font-medium">
                          {srv.metrics.loadAverage.join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Tags */}
                <div className="flex flex-wrap gap-1.5">
                  {(srv.tags ?? []).map((tag) => (
                    <span
                      key={tag}
                      className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-mono text-slate-400"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* Action row */}
              <div className="mt-5 border-t border-slate-800 pb-1 pt-4 flex items-center justify-between">
                <button
                  onClick={() => handleTestSsh(srv)}
                  disabled={testingServerId === srv.id || !canModify || testSsh.isPending}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-mono font-semibold rounded-lg flex items-center gap-1.5 transition disabled:opacity-40 cursor-pointer"
                >
                  <RotateCw
                    className={`h-3 w-3 ${testingServerId === srv.id ? 'animate-spin' : ''}`}
                  />
                  Test SSH Diagnostics
                </button>

                <div className="flex items-center gap-1">
                  {canModify && (
                    <button
                      onClick={() => setEditingServer(srv)}
                      className="p-1.5 text-slate-500 hover:text-indigo-400 hover:bg-indigo-500/5 rounded-lg transition"
                      title="Edit Server"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                  {canDelete && (
                    <button
                      onClick={() => handleDelete(srv)}
                      disabled={deleteServer.isPending}
                      className="p-1.5 text-slate-500 hover:text-rose-400 hover:bg-rose-500/5 rounded-lg transition disabled:opacity-40"
                      title="Decommission Server"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* EDIT SERVER MODAL */}
      {editingServer && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-100">Edit Server — {editingServer.name}</h3>
            <p className="text-xs text-slate-400 mt-1 mb-4">
              Leave the SSH private key blank to keep the existing encrypted key.
            </p>

            <form onSubmit={handleSubmitEdit(onEditSubmit)} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 mb-1 font-mono">SERVER NAME</label>
                  <input {...registerEdit('name')} className={inputCls} />
                  {editErrors.name && <p className={errorCls}>{editErrors.name.message}</p>}
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-mono">ENVIRONMENT</label>
                  <select {...registerEdit('environment')} className={inputCls}>
                    <option value="DEV">DEV</option>
                    <option value="SIT">SIT</option>
                    <option value="UAT">UAT</option>
                    <option value="PROD">PROD</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-mono">DESCRIPTION</label>
                <textarea
                  {...registerEdit('description')}
                  className={`${inputCls} h-16`}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 mb-1 font-mono">HOSTNAME / FQDN</label>
                  <input {...registerEdit('hostname')} className={inputCls} />
                  {editErrors.hostname && <p className={errorCls}>{editErrors.hostname.message}</p>}
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-mono">IP ADDRESS</label>
                  <input {...registerEdit('ipAddress')} className={inputCls} />
                  {editErrors.ipAddress && <p className={errorCls}>{editErrors.ipAddress.message}</p>}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-2">
                  <label className="block text-slate-400 mb-1 font-mono">SSH USERNAME</label>
                  <input {...registerEdit('sshUsername')} className={inputCls} />
                  {editErrors.sshUsername && <p className={errorCls}>{editErrors.sshUsername.message}</p>}
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-mono">SSH PORT</label>
                  <input
                    type="number"
                    {...registerEdit('sshPort', { valueAsNumber: true })}
                    className={inputCls}
                  />
                  {editErrors.sshPort && <p className={errorCls}>{editErrors.sshPort.message}</p>}
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-mono">HOST TAGS (comma-separated)</label>
                <input
                  {...registerEdit('tagsInput')}
                  placeholder="primary, worker, proxy"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-mono">
                  NEW SSH PRIVATE KEY{' '}
                  <span className="text-slate-600 normal-case font-sans">(leave blank to keep current)</span>
                </label>
                <textarea
                  {...registerEdit('sshPrivateKey')}
                  placeholder={'-----BEGIN OPENSSH PRIVATE KEY-----\n...'}
                  className={`${inputCls} font-mono h-24 text-[10px]`}
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingServer(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={updateServer.isPending}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded font-semibold transition hover:shadow-lg hover:shadow-indigo-600/10 cursor-pointer disabled:opacity-60"
                >
                  {updateServer.isPending ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD SERVER MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-100">Register Target Server Host</h3>
            <p className="text-xs text-slate-400 mt-1 mb-4">
              Supply host settings and SSH private key. The key is AES-256-GCM encrypted at rest.
            </p>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 text-xs">
              {/* Name + Environment */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 mb-1 font-mono">SERVER NAME</label>
                  <input {...register('name')} placeholder="e.g. Prod API Worker" className={inputCls} />
                  {errors.name && <p className={errorCls}>{errors.name.message}</p>}
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-mono">ENVIRONMENT</label>
                  <select {...register('environment')} className={inputCls}>
                    <option value="DEV">DEV</option>
                    <option value="SIT">SIT</option>
                    <option value="UAT">UAT</option>
                    <option value="PROD">PROD</option>
                  </select>
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-slate-400 mb-1 font-mono">DESCRIPTION</label>
                <textarea
                  {...register('description')}
                  placeholder="Internal node description..."
                  className={`${inputCls} h-16`}
                />
              </div>

              {/* Hostname + IP */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 mb-1 font-mono">HOSTNAME / FQDN</label>
                  <input
                    {...register('hostname')}
                    placeholder="e.g. prod-worker.internal"
                    className={inputCls}
                  />
                  {errors.hostname && <p className={errorCls}>{errors.hostname.message}</p>}
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-mono">IP ADDRESS</label>
                  <input
                    {...register('ipAddress')}
                    placeholder="e.g. 10.140.0.12"
                    className={inputCls}
                  />
                  {errors.ipAddress && <p className={errorCls}>{errors.ipAddress.message}</p>}
                </div>
              </div>

              {/* SSH Username + Port */}
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-2">
                  <label className="block text-slate-400 mb-1 font-mono">SSH USERNAME</label>
                  <input {...register('sshUsername')} className={inputCls} />
                  {errors.sshUsername && <p className={errorCls}>{errors.sshUsername.message}</p>}
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-mono">SSH PORT</label>
                  <input
                    type="number"
                    {...register('sshPort', { valueAsNumber: true })}
                    className={inputCls}
                  />
                  {errors.sshPort && <p className={errorCls}>{errors.sshPort.message}</p>}
                </div>
              </div>

              {/* Tags */}
              <div>
                <label className="block text-slate-400 mb-1 font-mono">HOST TAGS (comma-separated)</label>
                <input
                  {...register('tagsInput')}
                  placeholder="primary, worker, proxy"
                  className={inputCls}
                />
              </div>

              {/* SSH Private Key */}
              <div>
                <label className="block text-slate-400 mb-1 font-mono">
                  SSH PRIVATE KEY (Enforced Encryption-at-Rest)
                </label>
                <textarea
                  {...register('sshPrivateKey')}
                  placeholder={'-----BEGIN OPENSSH PRIVATE KEY-----\n...'}
                  className={`${inputCls} font-mono h-24 text-[10px]`}
                />
                {errors.sshPrivateKey && (
                  <p className={errorCls}>{errors.sshPrivateKey.message}</p>
                )}
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    setShowAddModal(false);
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createServer.isPending}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded font-semibold transition hover:shadow-lg hover:shadow-indigo-600/10 cursor-pointer disabled:opacity-60"
                >
                  {createServer.isPending ? 'Saving...' : 'Save Host Key'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
