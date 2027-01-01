import { UserRole } from '../../types';

const MOBILE_VIEWS: Array<{ id: string; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'servers', label: 'Servers' },
  { id: 'applications', label: 'Apps' },
  { id: 'deployments', label: 'Deploy' },
  { id: 'docker', label: 'Docker' },
  { id: 'secrets', label: 'Secrets' },
  { id: 'monitoring', label: 'Monitor' },
  { id: 'backups', label: 'Backups' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'users', label: 'Users' },
  { id: 'audit', label: 'Audit' },
];

interface MobileNavProps {
  currentView: string;
  onViewChange: (view: string) => void;
  currentUserRole: UserRole;
}

export default function MobileNav({ currentView, onViewChange, currentUserRole }: MobileNavProps) {
  return (
    <div className="lg:hidden -mx-4 border-b border-slate-800 bg-slate-900/80 px-4 py-2 backdrop-blur sm:-mx-6">
      <select
        value={currentView}
        onChange={(e) => onViewChange(e.target.value)}
        className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        aria-label="Navigate modules"
      >
        {MOBILE_VIEWS.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
        <option value="logs">Logs</option>
        <option value="rollbacks">Rollbacks</option>
        <option value="blueprint">Guide</option>
      </select>
      <p className="mt-1 text-[10px] text-slate-500">Signed in as {currentUserRole}</p>
    </div>
  );
}
