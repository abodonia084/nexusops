import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Database, Download, HelpCircle, Lock, ShieldCheck } from 'lucide-react';
import { useApplications } from '../api/applications';
import { useBackups, useTriggerBackup, downloadBackup } from '../api/backups';
import { useServers } from '../api/servers';
import { BackupItem, UserRole } from '../types';

interface BackupsViewProps {
  currentUserRole: UserRole;
}

function extractErrorDetail(err: unknown, fallback: string): string {
  const maybe = err as { response?: { data?: { detail?: unknown } } };
  const detail = maybe.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  return fallback;
}

export default function BackupsView({ currentUserRole }: BackupsViewProps) {
  const [selectedAppId, setSelectedAppId] = useState('');
  const [selectedServerId, setSelectedServerId] = useState('');
  const [backupType, setBackupType] = useState<'Application' | 'Database'>('Database');
  const [databaseName, setDatabaseName] = useState('');

  const canTrigger =
    currentUserRole === 'Admin' || currentUserRole === 'DevOps' || currentUserRole === 'Developer';
  const canDownload = currentUserRole === 'Admin' || currentUserRole === 'DevOps';
  const { data: appsData, isLoading: appsLoading } = useApplications();
  const { data: serversData } = useServers();
  const applications = appsData?.applications ?? [];
  const servers = serversData?.servers ?? [];
  const { data: backupsData, isLoading: backupsLoading } = useBackups({
    applicationId: selectedAppId || undefined,
  });
  const triggerBackup = useTriggerBackup();

  const selectedApp = applications.find((app) => app.id === selectedAppId);
  const mappedServers = useMemo(() => {
    const ids = new Set(selectedApp?.serverIds ?? []);
    return servers.filter((server) => ids.has(server.id));
  }, [selectedApp, servers]);

  useEffect(() => {
    if (!selectedAppId && applications.length > 0) {
      setSelectedAppId(applications[0].id);
    }
  }, [applications, selectedAppId]);

  useEffect(() => {
    if (mappedServers.length > 0 && !mappedServers.some((server) => server.id === selectedServerId)) {
      setSelectedServerId(mappedServers[0].id);
    }
  }, [mappedServers, selectedServerId]);

  useEffect(() => {
    if (selectedApp && !databaseName) {
      setDatabaseName(`db_${selectedApp.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_prod`);
    }
  }, [databaseName, selectedApp]);

  const handleInstantBackup = async (e: FormEvent) => {
    e.preventDefault();
    if (!canTrigger) {
      alert('Permission denied: only Admin, DevOps, and Developer can trigger backups.');
      return;
    }
    if (!selectedAppId || !selectedServerId) {
      alert('Select an application with at least one mapped server.');
      return;
    }

    try {
      const backup = await triggerBackup.mutateAsync({
        applicationId: selectedAppId,
        serverId: selectedServerId,
        type: backupType,
        databaseName: backupType === 'Database' ? databaseName.trim() : undefined,
      });
            alert('Backup queued. Refresh the table after the background task completes.');
    } catch (err) {
      alert(extractErrorDetail(err, 'Failed to trigger backup.'));
    }
  };

  const backups = backupsData?.backups ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-100 tracking-tight font-sans">Database & App Backups Controller</h2>
          <p className="text-xs text-slate-400 font-sans">
            Trigger real host-side pg_dump archives and application repository snapshots.
          </p>
        </div>
        {!canTrigger && (
          <span className="px-4 py-2 bg-slate-800 border border-slate-700 text-slate-500 text-xs font-mono rounded-xl flex items-center gap-2 select-none">
            <Lock className="h-3.5 w-3.5" /> Snapshot trigger gated
          </span>
        )}
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-200">Construct Instant Snapshot</h3>

        {canTrigger ? (
          <form onSubmit={handleInstantBackup} className="grid grid-cols-1 md:grid-cols-5 gap-4 text-xs font-mono">
            <div>
              <label className="block text-slate-400 mb-1.5 uppercase text-[10px]">Application</label>
              <select
                value={selectedAppId}
                onChange={(e) => {
                  setSelectedAppId(e.target.value);
                  setSelectedServerId('');
                  setDatabaseName('');
                }}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                {appsLoading && <option>Loading applications…</option>}
                {applications.map((app) => (
                  <option key={app.id} value={app.id}>📦 {app.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5 uppercase text-[10px]">Execution Host</label>
              <select
                value={selectedServerId}
                onChange={(e) => setSelectedServerId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                {mappedServers.length === 0 && <option value="">No mapped servers</option>}
                {mappedServers.map((server) => (
                  <option key={server.id} value={server.id}>🖥 {server.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5 uppercase text-[10px]">Backup Type</label>
              <select
                value={backupType}
                onChange={(e) => setBackupType(e.target.value as 'Application' | 'Database')}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="Database">Database Dump (.dump)</option>
                <option value="Application">Application Repository (.tar.gz)</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1.5 uppercase text-[10px]">Database Name</label>
              <input
                value={databaseName}
                onChange={(e) => setDatabaseName(e.target.value)}
                disabled={backupType !== 'Database'}
                placeholder="postgres_db_name"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-40"
              />
            </div>

            <div className="flex items-end justify-end">
              <button
                type="submit"
                disabled={triggerBackup.isPending || applications.length === 0 || mappedServers.length === 0}
                className="w-full px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 hover:shadow-lg hover:shadow-indigo-600/10 text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition disabled:opacity-40 cursor-pointer"
              >
                <Database className="h-4 w-4" />
                {triggerBackup.isPending ? 'Queuing…' : 'Establish Snapshot'}
              </button>
            </div>
          </form>
        ) : (
          <div className="bg-slate-950/40 p-4.5 border border-rose-500/20 text-rose-300 rounded-xl flex items-center gap-3 text-xs leading-normal">
            <ShieldCheck className="h-5 w-5 text-rose-500 shrink-0" />
            <span>Viewer role is read-only. Developers may trigger snapshots; download and restore remain Admin/DevOps only.</span>
          </div>
        )}

        <div className="flex items-start gap-2 text-[11px] text-slate-500">
          <HelpCircle className="h-4 w-4 shrink-0 text-slate-600" />
          <p>Archives are written on the selected host under <span className="font-mono text-slate-400">/tmp/nexusops-backups</span>. Database backups require <span className="font-mono text-slate-400">pg_dump</span> and DB access from that host.</p>
        </div>
      </div>

      <div className="bg-slate-900 border border-slate-850 rounded-2xl p-6 space-y-4 shadow-xl shadow-slate-950/10">
        <h3 className="text-sm font-semibold text-slate-200">Backup Snapshot History</h3>
        <div className="overflow-x-auto rounded-xl border border-slate-800/80 mt-4 select-none">
          <table className="w-full border-collapse text-left text-xs bg-slate-950/20">
            <thead>
              <tr className="border-b border-slate-850 bg-slate-900/50 text-slate-400 font-mono text-[10px] uppercase font-bold tracking-wider">
                <th className="py-3 px-4">Backup ID</th>
                <th className="py-3 px-4">App Target</th>
                <th className="py-3 px-4">Artifact</th>
                <th className="py-3 px-4 text-right">Size</th>
                <th className="py-3 px-4">Triggered By</th>
                <th className="py-3 px-4">Created</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Options</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-850 text-slate-300">
              {backupsLoading && (
                <tr><td colSpan={8} className="py-8 text-center text-slate-500">Loading backup history…</td></tr>
              )}
              {!backupsLoading && backups.length === 0 && (
                <tr><td colSpan={8} className="py-8 text-center text-slate-500">No backups recorded for this scope.</td></tr>
              )}
              {backups.map((bak) => renderBackupRow(bak, canDownload))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function renderBackupRow(backup: BackupItem, canDownload: boolean) {
  const getStatusStyle = (status: BackupItem['status']) => {
    if (status === 'Success') return 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/15';
    if (status === 'Failed') return 'bg-rose-500/10 text-rose-400 border border-rose-500/15';
    return 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/15 animate-pulse';
  };

  return (
    <tr key={backup.id} className="hover:bg-slate-950/20 transition font-sans">
      <td className="py-3 px-4 font-mono text-slate-400 text-[10.5px]">#{backup.id.slice(0, 8)}</td>
      <td className="py-3 px-4 font-semibold text-slate-200">{backup.applicationName ?? '—'}</td>
      <td className="py-3 px-4 font-mono text-xs max-w-56 truncate">
        {backup.type === 'Database' ? `📂 ${backup.databaseName ?? 'database'} (.dump)` : '📦 repository_archive (.tar.gz)'}
      </td>
      <td className="py-3 px-4 font-mono text-right text-emerald-400 font-bold">{backup.size}</td>
      <td className="py-3 px-4 font-mono text-slate-400 text-[11px]">{backup.triggeredBy.split('@')[0]}</td>
      <td className="py-3 px-4 font-mono text-[10px] text-slate-500">{new Date(backup.createdAt).toLocaleString()}</td>
      <td className="py-3 px-4">
        <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${getStatusStyle(backup.status)}`}>
          {backup.status}
        </span>
      </td>
      <td className="py-3 px-5 text-right font-mono">
        {backup.status === 'Success' && canDownload && (
          <button
            type="button"
            onClick={async () => {
              try {
                await downloadBackup(backup.id);
                alert(`Downloaded backup archive ${backup.id.slice(0, 8)}.`);
              } catch {
                alert('Failed to download backup artifact.');
              }
            }}
            className="text-indigo-400 hover:text-indigo-300 flex items-center gap-1 hover:underline text-xs shrink-0 self-end ml-auto"
          >
            <Download className="h-3 w-3" /> Download
          </button>
        )}
      </td>
    </tr>
  );
}
