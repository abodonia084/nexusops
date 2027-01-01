import {
  LayoutDashboard,
  Server,
  Cpu,
  RefreshCw,
  Sliders,
  FileText,
  Activity,
  Database,
  Bell,
  Eye,
  ShieldCheck,
  BookOpen,
  Power,
  KeyRound,
  History,
} from 'lucide-react';
import { UserRole, User } from '../types';

interface NavigationProps {
  currentView: string;
  onViewChange: (view: string) => void;
  currentUserRole: UserRole;
  incidentCount: number;
  currentUser: User | null;
  onLogout: () => void;
}

export default function Navigation({
  currentView,
  onViewChange,
  currentUserRole,
  incidentCount,
  currentUser,
  onLogout,
}: NavigationProps) {
  const menuItems = [
    { id: 'dashboard', name: 'Dashboard', icon: LayoutDashboard },
    { id: 'servers', name: 'Servers', icon: Server },
    { id: 'applications', name: 'Applications', icon: Cpu },
    { id: 'deployments', name: 'Deployments', icon: RefreshCw },
    { id: 'docker', name: 'Docker', icon: Sliders },
    { id: 'secrets', name: 'Secrets', icon: KeyRound },
    { id: 'logs', name: 'Logs', icon: FileText },
    { id: 'monitoring', name: 'Monitoring', icon: Activity },
    { id: 'backups', name: 'Backups', icon: Database },
    { id: 'rollbacks', name: 'Rollbacks', icon: History },
    { id: 'alerts', name: 'Alerts', icon: Bell },
    { id: 'users', name: 'Users', icon: ShieldCheck },
    { id: 'audit', name: 'Audit', icon: Eye },
    { id: 'blueprint', name: 'Guide', icon: BookOpen },
  ];

  const roleColors: Record<UserRole, string> = {
    Admin: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25',
    DevOps: 'bg-violet-500/10 text-violet-400 border border-violet-500/25',
    Developer: 'bg-indigo-500/10 text-indigo-400 border border-indigo-500/25',
    Viewer: 'bg-amber-500/10 text-amber-400 border border-amber-500/25',
  };

  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-900/95 lg:flex h-screen overflow-y-auto">
      <div className="border-b border-slate-800 p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 shadow-lg shadow-indigo-600/20">
            <Server className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-sm font-semibold text-white">NexusOps</h1>
            <p className="text-[11px] text-slate-500">DevOps platform</p>
          </div>
        </div>
      </div>

      <div className="border-b border-slate-800/80 px-4 py-3">
        <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Your role</p>
        <div className="mt-2">
          <span
            className={`inline-flex rounded-md px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${roleColors[currentUserRole]}`}
          >
            {currentUserRole}
          </span>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 px-3 py-4">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onViewChange(item.id)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/15'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className={`h-4 w-4 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                {item.name}
              </span>
              {item.id === 'alerts' && incidentCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-semibold text-white">
                  {incidentCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {currentUser && (
        <div className="border-t border-slate-800 bg-slate-950/40 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600/90 text-xs font-semibold text-white uppercase">
              {currentUser.username.substring(0, 2)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-200">{currentUser.username}</p>
              <p className="truncate text-xs text-slate-500">{currentUser.email}</p>
            </div>
            <button
              onClick={onLogout}
              title="Sign out"
              className="rounded-md p-2 text-slate-500 transition hover:bg-slate-800 hover:text-rose-400"
            >
              <Power className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
