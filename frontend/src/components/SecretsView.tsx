import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Environment, UserRole } from '../types';
import { useApplications } from '../api/applications';
import {
  useSecrets,
  useCreateSecret,
  useUpdateSecret,
  useDeleteSecret,
  useRevealSecret,
  SecretResponse,
} from '../api/secrets';
import {
  Sliders,
  Plus,
  Eye,
  EyeOff,
  Trash2,
  Lock,
  KeyRound,
  Loader2,
  Pencil,
} from 'lucide-react';

interface SecretsViewProps {
  currentUserRole: UserRole;
  confirmAction?: (message: string, onConfirm: () => void, title?: string) => void;
}

const ENVIRONMENTS: Environment[] = ['DEV', 'SIT', 'UAT', 'PROD'];

const secretFormSchema = z.object({
  key: z
    .string()
    .min(1, 'Key is required')
    .regex(/^[A-Z0-9_]+$/, 'Use A–Z, 0–9 and underscores only'),
  value: z.string().min(1, 'Value is required'),
  type: z.enum(['Normal', 'Secret']),
});

type SecretFormValues = z.infer<typeof secretFormSchema>;

const editSecretFormSchema = z.object({
  value: z.string().min(1, 'Value is required'),
  type: z.enum(['Normal', 'Secret']),
});

type EditSecretFormValues = z.infer<typeof editSecretFormSchema>;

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

export default function SecretsView({
  currentUserRole,
  confirmAction,
}: SecretsViewProps) {
  const { data: appsData, isLoading: appsLoading } = useApplications();
  const applications = appsData?.applications ?? [];

  const [selectedAppId, setSelectedAppId] = useState<string>('');
  const [selectedEnv, setSelectedEnv] = useState<Environment>('DEV');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingSecret, setEditingSecret] = useState<SecretResponse | null>(null);
  const [revealed, setRevealed] = useState<Record<string, string>>({});

  const canModify = currentUserRole !== 'Viewer';
  const canReveal = currentUserRole === 'Admin' || currentUserRole === 'DevOps';

  // Default to the first application once the list arrives.
  useEffect(() => {
    if (!selectedAppId && applications.length > 0) {
      setSelectedAppId(applications[0].id);
    }
  }, [applications, selectedAppId]);

  const { data: secretsData, isLoading: secretsLoading } = useSecrets({
    applicationId: selectedAppId || undefined,
    environment: selectedEnv,
  });
  const variables = secretsData?.variables ?? [];

  const createSecret = useCreateSecret();
  const updateSecret = useUpdateSecret();
  const deleteSecret = useDeleteSecret();
  const revealSecret = useRevealSecret();

  const selectedApp = useMemo(
    () => applications.find((a) => a.id === selectedAppId),
    [applications, selectedAppId]
  );

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<SecretFormValues>({
    resolver: zodResolver(secretFormSchema),
    defaultValues: { key: '', value: '', type: 'Normal' },
  });

  const {
    register: registerEdit,
    handleSubmit: handleSubmitEdit,
    reset: resetEdit,
    watch: watchEdit,
    formState: { errors: editErrors, isSubmitting: isEditSubmitting },
  } = useForm<EditSecretFormValues>({
    resolver: zodResolver(editSecretFormSchema),
    defaultValues: { value: '', type: 'Normal' },
  });

  useEffect(() => {
    if (!editingSecret) return;
    resetEdit({
      value: editingSecret.type === 'Normal' ? editingSecret.value : '',
      type: editingSecret.type,
    });
  }, [editingSecret, resetEdit]);

  const onSwitchScope = (next: { appId?: string; env?: Environment }) => {
    if (next.appId !== undefined) setSelectedAppId(next.appId);
    if (next.env !== undefined) setSelectedEnv(next.env);
    setRevealed({}); // never carry decrypted values across scopes
  };

  const onSubmit = async (values: SecretFormValues) => {
    if (!canModify || !selectedAppId) return;
    try {
      await createSecret.mutateAsync({
        applicationId: selectedAppId,
        environment: selectedEnv,
        key: values.key,
        value: values.value,
        type: values.type,
      });
            reset({ key: '', value: '', type: 'Normal' });
      setShowAddModal(false);
    } catch (err) {
      alert(extractErrorDetail(err, 'Failed to create variable.'));
    }
  };

  const onEditSubmit = async (values: EditSecretFormValues) => {
    if (!canModify || !editingSecret) return;
    try {
      await updateSecret.mutateAsync({
        id: editingSecret.id,
        payload: { value: values.value, type: values.type },
      });
      setRevealed((prev) => {
        const next = { ...prev };
        delete next[editingSecret.id];
        return next;
      });
      setEditingSecret(null);
    } catch (err) {
      alert(extractErrorDetail(err, 'Failed to update variable.'));
    }
  };

  const handleToggleReveal = async (v: SecretResponse) => {
    if (v.type !== 'Secret') return;
    if (revealed[v.id] !== undefined) {
      setRevealed((prev) => {
        const next = { ...prev };
        delete next[v.id];
        return next;
      });
      return;
    }
    if (!canReveal) {
      alert('Permission Gated: Sensitive values can only be decrypted by DevOps or Admin clearances.');
      return;
    }
    try {
      const res = await revealSecret.mutateAsync(v.id);
      setRevealed((prev) => ({ ...prev, [v.id]: res.value }));
          } catch (err) {
      alert(extractErrorDetail(err, 'Reveal denied.'));
    }
  };

  const handleDelete = (v: SecretResponse) => {
    if (!canModify) {
      alert('Permission Denied: Your active role cannot remove environmental settings.');
      return;
    }
    const msg = `Are you sure you want to remove config key '${v.key}'?`;
    const performDelete = async () => {
      try {
        await deleteSecret.mutateAsync(v.id);
              } catch (err) {
        alert(extractErrorDetail(err, 'Failed to delete variable.'));
      }
    };
    if (confirmAction) {
      confirmAction(msg, performDelete, 'Remove Configuration Key');
    } else if (confirm(msg)) {
      performDelete();
    }
  };

  const selectedType = watch('type');
  const editSelectedType = watchEdit('type');

  return (
    <div className="space-y-6">
      {/* Title */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight">Environments Keys & Secrets Manager</h2>
          <p className="text-xs text-slate-400">
            Define container environmental variables, injection targets, and securely store salted keys encrypted-at-rest.
          </p>
        </div>
        {canModify ? (
          <button
            onClick={() => setShowAddModal(true)}
            disabled={!selectedAppId}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl flex items-center gap-2 shadow-lg shadow-indigo-600/15 disabled:opacity-40 cursor-pointer transition"
          >
            <Plus className="h-4 w-4" /> Declare Key
          </button>
        ) : (
          <span className="px-4 py-2 bg-slate-800 border border-slate-705 text-slate-500 text-xs font-mono rounded-xl flex items-center gap-2 select-none">
            <Lock className="h-3.5 w-3.5" /> Environmental Guard Active
          </span>
        )}
      </div>

      {/* Main Panel layout */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {/* Left App Picker Column */}
        <div className="md:col-span-1 space-y-4">
          <div className="bg-slate-900 border border-slate-800/80 p-4.5 rounded-2xl space-y-3.5">
            <h3 className="text-xs font-mono uppercase text-slate-400 tracking-wider">Services List</h3>
            <div className="space-y-1.5">
              {appsLoading && (
                <div className="flex items-center gap-2 text-xs text-slate-500 px-3 py-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading services…
                </div>
              )}
              {!appsLoading && applications.length === 0 && (
                <p className="text-[11px] text-slate-500 font-mono px-3 py-2">
                  No applications registered yet.
                </p>
              )}
              {applications.map((app) => (
                <button
                  key={app.id}
                  onClick={() => onSwitchScope({ appId: app.id })}
                  className={`w-full text-left p-3 text-xs rounded-xl font-medium tracking-tight border transition flex items-center gap-2 cursor-pointer ${
                    selectedAppId === app.id
                      ? 'bg-indigo-600/15 border-indigo-500/40 text-indigo-400 font-semibold'
                      : 'bg-slate-950/20 border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  📦 {app.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Main Table Column (Staging selector & key listing) */}
        <div className="md:col-span-3 space-y-6">
          <div className="border-b border-slate-800 flex gap-2 bg-slate-950/20 px-4 rounded-xl">
            {ENVIRONMENTS.map((env) => (
              <button
                key={env}
                onClick={() => onSwitchScope({ env })}
                className={`py-3.5 px-4.5 text-xs font-semibold font-mono tracking-tight border-b-2 transition cursor-pointer ${
                  selectedEnv === env
                    ? 'border-indigo-500 text-indigo-400'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                🌍 {env} Environment
              </button>
            ))}
          </div>

          <div className="bg-slate-900 border border-slate-850 rounded-2xl p-6 space-y-4 shadow-xl shadow-slate-950/10">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-slate-200">
                  {selectedApp?.name || 'Select Application'}
                </h4>
                <p className="text-[11px] font-mono text-slate-500">
                  Variables resolved for {selectedEnv} runtime context
                </p>
              </div>

              <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400 bg-slate-950 py-1 px-2.5 rounded-lg border border-slate-800">
                <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                <span>AES-256 Storage Engine: <span className="text-emerald-400 font-semibold">Active</span></span>
              </div>
            </div>

            {secretsLoading ? (
              <div className="p-8 text-center flex items-center justify-center gap-2 text-slate-500 text-xs">
                <Loader2 className="h-4 w-4 animate-spin" /> Resolving variables…
              </div>
            ) : variables.length > 0 ? (
              <div className="overflow-x-auto rounded-xl border border-slate-800/80 mt-4 select-none">
                <table className="w-full border-collapse text-left text-xs bg-slate-950/20">
                  <thead>
                    <tr className="border-b border-slate-850 bg-slate-900/50 text-slate-400 font-mono text-[9.5px] uppercase font-bold tracking-wider">
                      <th className="py-3 px-4">Key Constant</th>
                      <th className="py-3 px-4">Resolve Type</th>
                      <th className="py-3 px-4">Mapped Environmental Value</th>
                      <th className="py-3 px-5 text-right font-sans">Clearance Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-850 text-slate-300 font-mono">
                    {variables.map((v) => {
                      const isSecret = v.type === 'Secret';
                      const revealedValue = revealed[v.id];
                      const isRevealed = revealedValue !== undefined;

                      return (
                        <tr key={v.id} className="hover:bg-slate-950/20 transition">
                          <td className="py-3 px-4 text-slate-200 font-semibold select-all">
                            {v.key}
                          </td>
                          <td className="py-3 px-4 text-xs font-sans">
                            <span
                              className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                                isSecret
                                  ? 'bg-rose-500/10 text-rose-400 border border-rose-500/15'
                                  : 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/15'
                              }`}
                            >
                              {v.type}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-400 select-all max-w-72 truncate">
                            {isSecret && !isRevealed ? (
                              <span className="text-slate-600 font-sans tracking-widest bg-slate-900 px-2 py-0.5 rounded text-[10px] select-none italic font-bold">
                                ••••••••••••••••••••••••••
                              </span>
                            ) : (
                              <span className="text-slate-300 font-mono text-[11.5px]">
                                {isSecret ? revealedValue : v.value}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap font-sans">
                            <div className="flex items-center justify-end gap-2.5">
                              {isSecret && canReveal && (
                                <button
                                  onClick={() => handleToggleReveal(v)}
                                  disabled={revealSecret.isPending}
                                  className="text-slate-400 hover:text-slate-200 p-1 rounded disabled:opacity-40"
                                  title={isRevealed ? 'Obscure Secret constant' : 'Decrypt Secret Constant'}
                                >
                                  {isRevealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                </button>
                              )}
                              {canModify && (
                                <>
                                  <button
                                    onClick={() => setEditingSecret(v)}
                                    className="text-slate-400 hover:text-indigo-300 p-1 rounded transition cursor-pointer"
                                    title="Edit variable"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDelete(v)}
                                    className="text-slate-500 hover:text-rose-450 p-1 rounded hover:bg-rose-500/5 transition cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-8 border border-dashed border-slate-800 rounded-xl text-center">
                <Sliders className="h-8 w-8 text-slate-600 mx-auto mb-2" />
                <p className="text-slate-400 text-xs font-medium">No active constants populated under {selectedEnv}</p>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                  {canModify
                    ? 'Click “Declare Key” on the upper margin to insert keys'
                    : 'Read-only access — no variables to display'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ADD CONSTANT MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-100">Declare Environment Parameter</h3>
            <p className="text-xs text-slate-400 mt-1 mb-4">
              Declaring for <span className="text-indigo-400 font-semibold">{selectedApp?.name}</span> /{' '}
              <span className="text-indigo-400 font-semibold">{selectedEnv}</span>. Secret values are AES-256
              encrypted before persistence.
            </p>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-mono">KEY CONSTANT NAME</label>
                <input
                  type="text"
                  {...register('key')}
                  onChange={(e) =>
                    setValue('key', e.target.value.toUpperCase().replace(/\s+/g, '_'), {
                      shouldValidate: true,
                    })
                  }
                  placeholder="e.g. AWS_ACCESS_KEY_ID"
                  className="w-full bg-slate-950 border border-slate-800 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                />
                {errors.key && <p className="text-rose-400 text-[11px] mt-1">{errors.key.message}</p>}
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-mono">PARAMETER UNENCRYPTED VALUE</label>
                <input
                  type="text"
                  {...register('value')}
                  placeholder="Constant value payload string..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                />
                {errors.value && <p className="text-rose-400 text-[11px] mt-1">{errors.value.message}</p>}
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-mono">STORAGE ENCRYPTION RULES</label>
                <select
                  {...register('type')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                >
                  <option value="Normal">Normal Variable (Unencrypted plain constant)</option>
                  <option value="Secret">Secret Variable (Enforce secure AES at rest encryption)</option>
                </select>
                {selectedType === 'Secret' && (
                  <p className="text-[10px] text-emerald-400/80 font-mono mt-1">
                    Value will be AES-256-GCM encrypted and masked in listings.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    reset({ key: '', value: '', type: 'Normal' });
                    setShowAddModal(false);
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-705 text-slate-300 rounded font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || createSecret.isPending}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded font-semibold transition cursor-pointer hover:shadow-lg hover:shadow-indigo-600/15 disabled:opacity-50 flex items-center gap-2"
                >
                  {(isSubmitting || createSecret.isPending) && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Encrypt & Save constant
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT CONSTANT MODAL */}
      {editingSecret && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <h3 className="text-sm font-bold text-slate-100">Edit Environment Parameter</h3>
            <p className="text-xs text-slate-400 mt-1 mb-4">
              Updating <span className="text-indigo-400 font-mono font-semibold">{editingSecret.key}</span>{' '}
              in {selectedEnv}.
            </p>

            <form onSubmit={handleSubmitEdit(onEditSubmit)} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-mono">KEY (read-only)</label>
                <input
                  type="text"
                  readOnly
                  value={editingSecret.key}
                  className="w-full bg-slate-950/50 border border-slate-800 rounded-md p-2 text-slate-500 font-mono cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-mono">VALUE</label>
                <input
                  type="text"
                  {...registerEdit('value')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                />
                {editErrors.value && (
                  <p className="text-rose-400 text-[11px] mt-1">{editErrors.value.message}</p>
                )}
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-mono">STORAGE TYPE</label>
                <select
                  {...registerEdit('type')}
                  className="w-full bg-slate-950 border border-slate-800 rounded-md p-2 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                >
                  <option value="Normal">Normal Variable</option>
                  <option value="Secret">Secret Variable (AES encrypted)</option>
                </select>
                {editSelectedType === 'Secret' && (
                  <p className="text-[10px] text-slate-500 font-mono mt-1">
                    Enter a new value to replace the encrypted secret
                    {canReveal ? ' (reveal in table first if you need the current value).' : '.'}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingSecret(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-705 text-slate-300 rounded font-semibold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isEditSubmitting || updateSecret.isPending}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded font-semibold transition cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  {(isEditSubmitting || updateSecret.isPending) && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Save changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
