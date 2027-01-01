import { useEffect, useState } from 'react';
import type { User } from '../../types';

interface AppStatusBarProps {
  user: User;
  activeIncidents: number;
}

function formatClock(date: Date) {
  return date.toLocaleString(undefined, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function AppStatusBar({ user, activeIncidents }: AppStatusBarProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-800/60 pb-3">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
        <span className="shrink-0 text-[11px] font-medium uppercase tracking-[0.14em] text-indigo-400">
          NexusOps Platform
        </span>
        <span className="hidden text-slate-700 sm:inline" aria-hidden>
          ·
        </span>
        <p className="min-w-0 truncate text-sm text-slate-300">
          Signed in as <span className="font-medium text-slate-100">{user.username}</span>
          <span className="mx-1.5 text-slate-600">·</span>
          <span className="text-slate-400">{user.role}</span>
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-slate-500 sm:gap-3">
        <span className="whitespace-nowrap rounded-full border border-slate-800 bg-slate-900/60 px-2.5 py-1 font-mono">
          {formatClock(now)}
        </span>
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1 text-emerald-400">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
          Session active
        </span>
        {activeIncidents > 0 && (
          <span className="whitespace-nowrap rounded-full border border-rose-500/20 bg-rose-500/5 px-2.5 py-1 text-rose-300">
            {activeIncidents} open incident{activeIncidents === 1 ? '' : 's'}
          </span>
        )}
      </div>
    </div>
  );
}
