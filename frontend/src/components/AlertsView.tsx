import { FormEvent, useState } from 'react';
import { UserRole } from '../types';
import {
  useAlertRules,
  useIncidents,
  useNotificationChannels,
  useToggleAlertRule,
  useResolveIncident,
  useCreateAlertRule,
  useDeleteAlertRule,
  AlertRuleCreatePayload,
} from '../api/alerts';
import { Bell, Slack, Mail, CheckCircle2, AlertTriangle, Plus, Trash2 } from 'lucide-react';

interface AlertsViewProps {
  currentUserRole: UserRole;
}

export default function AlertsView({ currentUserRole }: AlertsViewProps) {
  const canModify = currentUserRole === 'Admin' || currentUserRole === 'DevOps';

  const { data: rulesData, isLoading: rulesLoading, error: rulesError } = useAlertRules();
  const { data: incidentsData, isLoading: incidentsLoading } = useIncidents();
  const { data: channels } = useNotificationChannels();

  const toggleRule = useToggleAlertRule();
  const resolveIncident = useResolveIncident();
  const createRule = useCreateAlertRule();
  const deleteRule = useDeleteAlertRule();

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<AlertRuleCreatePayload>({
    name: '',
    metric: 'CPU',
    threshold: 80,
    comparison: 'greater_than',
    durationMinutes: 5,
    channels: ['slack'],
    isEnabled: true,
  });

  const alertRules = rulesData?.rules ?? [];
  const incidents = incidentsData?.incidents ?? [];

  const handleToggleRuleClick = (ruleId: string, ruleName: string, wasEnabled: boolean) => {
    if (!canModify) {
      alert('Permission Denied: Alert triggering policies can only be adjusted by DevOps/Admin roles.');
      return;
    }
    toggleRule.mutate(ruleId, {
      onSuccess: () => {
        alert(`Rule "${ruleName}" ${wasEnabled ? 'deactivated' : 'activated'}.`);
      },
    });
  };

  const handleCreate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canModify) return;
    createRule.mutate(form, {
      onSuccess: (rule) => {
        alert(`Alert rule "${rule.name}" created.`);
        setShowCreate(false);
        setForm({
          name: '',
          metric: 'CPU',
          threshold: 80,
          comparison: 'greater_than',
          durationMinutes: 5,
          channels: ['slack'],
          isEnabled: true,
        });
      },
    });
  };

  const channelCards = [
    { key: 'slack' as const, label: 'Slack Webhook integrations', icon: Slack, hook: '#ops-incident-stream' },
    { key: 'teams' as const, label: 'Microsoft Teams Connector', icon: null, hook: 'Ops_Deployment_Hub' },
    { key: 'email' as const, label: 'Ops Email Notification Alerts', icon: Mail, hook: 'alert-group@opsdeck.com' },
  ];

  if (rulesError) {
    return (
      <div className="p-6 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 text-sm">
        Failed to load alert rules. Ensure the backend is running and you are authenticated.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight font-sans">
            Notification Channels & Alert Rules
          </h2>
          <p className="text-xs text-slate-400">
            Configure threshold rules, assign notification channels, and review active incidents.
          </p>
        </div>
        {canModify && (
          <button
            type="button"
            onClick={() => setShowCreate(!showCreate)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> New Rule
          </button>
        )}
      </div>

      {showCreate && canModify && (
        <form
          onSubmit={handleCreate}
          className="bg-slate-900 border border-slate-800 p-5 rounded-2xl grid grid-cols-1 md:grid-cols-2 gap-4 text-xs"
        >
          <div>
            <label className="text-slate-400 block mb-1">Rule name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-slate-200"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Metric</label>
            <select
              value={form.metric}
              onChange={(e) =>
                setForm({ ...form, metric: e.target.value as AlertRuleCreatePayload['metric'] })
              }
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-slate-200"
            >
              <option value="CPU">CPU</option>
              <option value="RAM">RAM</option>
              <option value="Disk">Disk</option>
              <option value="Latency">Latency</option>
              <option value="FailureRate">FailureRate</option>
            </select>
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Threshold</label>
            <input
              type="number"
              required
              min={0}
              value={form.threshold}
              onChange={(e) => setForm({ ...form, threshold: Number(e.target.value) })}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-slate-200"
            />
          </div>
          <div>
            <label className="text-slate-400 block mb-1">Comparison</label>
            <select
              value={form.comparison}
              onChange={(e) =>
                setForm({
                  ...form,
                  comparison: e.target.value as AlertRuleCreatePayload['comparison'],
                })
              }
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-slate-200"
            >
              <option value="greater_than">greater than</option>
              <option value="less_than">less than</option>
            </select>
          </div>
          <div className="md:col-span-2 flex gap-3 flex-wrap">
            {(['slack', 'teams', 'email'] as const).map((ch) => (
              <label key={ch} className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.channels.includes(ch)}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...form.channels, ch]
                      : form.channels.filter((c) => c !== ch);
                    setForm({ ...form, channels: next as AlertRuleCreatePayload['channels'] });
                  }}
                />
                {ch}
              </label>
            ))}
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={createRule.isPending || form.channels.length === 0}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {createRule.isPending ? 'Creating…' : 'Create Rule'}
            </button>
          </div>
        </form>
      )}

      <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl space-y-4">
        <h3 className="text-xs font-semibold font-mono uppercase text-slate-500 tracking-wider">
          Webhook Notification Channels
        </h3>
        <p className="text-[10px] text-slate-500">
          Channel availability reflects server env configuration (SLACK_WEBHOOK_URL, TEAMS_WEBHOOK_URL,
          EMAIL_WEBHOOK_URL).
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-sans">
          {channelCards.map(({ key, label, icon: Icon, hook }) => {
            const active = channels?.[key] ?? false;
            return (
              <div
                key={key}
                className={`p-4 border rounded-xl flex items-center justify-between ${
                  active
                    ? 'border-emerald-500/30 bg-emerald-500/5 text-slate-200'
                    : 'border-slate-800 bg-slate-950/20 text-slate-400 opacity-60'
                }`}
              >
                <div className="flex items-center gap-3">
                  {Icon ? (
                    <Icon className={`h-5 w-5 ${active ? 'text-[#e01e5a]' : 'text-slate-500'}`} />
                  ) : (
                    <span className="text-sm">🟪</span>
                  )}
                  <div>
                    <span className="font-semibold block text-slate-100">{label}</span>
                    <span className="text-[10.5px] font-mono text-slate-400">hook: {hook}</span>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] uppercase font-mono font-bold ${
                    active ? 'bg-emerald-500/10 text-emerald-400' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {active ? 'CONFIGURED' : 'NOT SET'}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-slate-900 border border-slate-850 p-6 rounded-2xl space-y-4">
            <h3 className="text-sm font-semibold text-slate-200 flex items-center gap-2">
              <Bell className="h-4 w-4 text-indigo-400" /> Alert Threshold Policies
            </h3>
            {rulesLoading ? (
              <p className="text-slate-500 text-xs">Loading rules…</p>
            ) : alertRules.length === 0 ? (
              <p className="text-slate-500 text-xs italic">No alert rules configured yet.</p>
            ) : (
              <div className="space-y-3 font-mono text-xs">
                {alertRules.map((rule) => (
                  <div
                    key={rule.id}
                    className={`p-4 border rounded-xl flex items-center justify-between transition ${
                      rule.isEnabled
                        ? 'border-slate-800 bg-slate-950/15'
                        : 'border-slate-900/60 bg-slate-950/5 opacity-50'
                    }`}
                  >
                    <div className="space-y-1">
                      <h4 className="text-xs font-semibold text-slate-100 font-sans">{rule.name}</h4>
                      <p className="text-[10px] text-slate-400">
                        Trigger: {rule.metric} {rule.comparison === 'greater_than' ? '>' : '<'}{' '}
                        {rule.threshold}
                        {rule.metric === 'CPU' ||
                        rule.metric === 'RAM' ||
                        rule.metric === 'Disk' ||
                        rule.metric === 'FailureRate'
                          ? '%'
                          : 'ms'}{' '}
                        for {rule.durationMinutes} mins
                      </p>
                      <div className="flex gap-1.5 pt-1.5">
                        {rule.channels.map((ch) => (
                          <span
                            key={ch}
                            className="px-1.5 py-0.5 bg-slate-850 border border-slate-800 text-[9px] uppercase rounded text-slate-400"
                          >
                            {ch}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {canModify && (
                        <button
                          type="button"
                          onClick={() =>
                            deleteRule.mutate(rule.id, {
                              onSuccess: () => alert(`Rule "${rule.name}" removed.`),
                            })
                          }
                          className="p-1.5 text-rose-400 hover:bg-rose-500/10 rounded cursor-pointer"
                          title="Delete rule"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleRuleClick(rule.id, rule.name, rule.isEnabled)}
                        disabled={!canModify || toggleRule.isPending}
                        className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 text-[10.5px] cursor-pointer disabled:opacity-50"
                      >
                        {rule.isEnabled ? '🟢 ACTIVE' : '🔴 DISABLED'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-850 p-6 rounded-2xl space-y-4">
            <h3 className="text-sm font-semibold text-slate-200">Incident Event logs</h3>
            {incidentsLoading ? (
              <p className="text-slate-500 text-xs">Loading incidents…</p>
            ) : incidents.length === 0 ? (
              <p className="text-slate-500 text-xs italic">No incidents recorded.</p>
            ) : (
              <ul className="-mb-8">
                {incidents.map((inc, incIdx) => (
                  <li key={inc.id}>
                    <div className="relative pb-8">
                      {incIdx !== incidents.length - 1 ? (
                        <span
                          className="absolute top-4 left-4 -ml-px h-full w-0.5 bg-slate-800"
                          aria-hidden="true"
                        />
                      ) : null}
                      <div className="relative flex space-x-3 items-start">
                        <span
                          className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 border ${
                            inc.isResolved
                              ? 'border-emerald-500/20 bg-emerald-500/5'
                              : 'border-rose-500/20 bg-rose-500/5 animate-pulse'
                          }`}
                        >
                          {inc.isResolved ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          ) : (
                            <AlertTriangle className="h-4 w-4 text-rose-400" />
                          )}
                        </span>
                        <div className="flex-1 min-w-0 pt-0.5">
                          <span className="font-semibold block text-xs text-slate-200">{inc.ruleName}</span>
                          <p className="text-[10px] font-mono text-slate-400 mt-1">
                            Resource: <span className="text-slate-300">{inc.resource}</span>
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1">{inc.message}</p>
                          <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-slate-500">
                            <span>{new Date(inc.createdAt).toLocaleString()}</span>
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                  inc.isResolved
                                    ? 'text-emerald-400 bg-emerald-500/10'
                                    : 'text-rose-400 bg-rose-500/10'
                                }`}
                              >
                                {inc.isResolved ? 'RESOLVED' : 'ACTIVE'}
                              </span>
                              {canModify && !inc.isResolved && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    resolveIncident.mutate(inc.id, {
                                      onSuccess: () =>
                                        alert(`Incident on ${inc.resource} marked resolved.`),
                                    })
                                  }
                                  className="text-indigo-400 hover:underline cursor-pointer"
                                >
                                  Resolve
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
