import { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Power, Server } from 'lucide-react';
import { useAuthStore } from './store/useAuthStore';
import { useIncidents } from './api/alerts';
import { UiProvider, useUi } from './context/UiContext';
import AppStatusBar from './components/ui/AppStatusBar';
import MobileNav from './components/ui/MobileNav';

import LoginPage from './components/LoginPage';
import Navigation from './components/Navigation';
import DashboardView from './components/DashboardView';
import ServersView from './components/ServersView';
import ApplicationsView from './components/ApplicationsView';
import DeploymentsView from './components/DeploymentsView';
import DockerView from './components/DockerView';
import SecretsView from './components/SecretsView';
import MonitoringView from './components/MonitoringView';
import LoggingView from './components/LoggingView';
import RollbacksView from './components/RollbacksView';
import AlertsView from './components/AlertsView';
import BackupsView from './components/BackupsView';
import UsersView from './components/UsersView';
import AuditView from './components/AuditView';
import BlueprintView from './components/BlueprintView';

function AppShell() {
  const [currentView, setCurrentView] = useState<string>('dashboard');
  const { confirmAction } = useUi();

  const currentUser = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const currentUserRole = currentUser ? currentUser.role : 'Viewer';

  const { data: incidentsData } = useIncidents(undefined, { enabled: !!currentUser });
  const incidents = incidentsData?.incidents ?? [];

  const handleLogout = async () => {
    await logout();
    localStorage.removeItem('nexusops_active_user');
  };

  const activeAlarmsCount = incidents.filter((i) => !i.isResolved).length;

  if (!currentUser) {
    return <LoginPage onLoginSuccess={() => {}} />;
  }

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100 font-sans overflow-hidden">
      <Navigation
        currentView={currentView}
        onViewChange={setCurrentView}
        currentUserRole={currentUserRole}
        incidentCount={activeAlarmsCount}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      <main className="flex-1 overflow-y-auto bg-slate-950 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="flex items-center justify-between lg:hidden">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600">
                <Server className="h-4 w-4 text-white" />
              </div>
              <span className="text-sm font-semibold text-white">NexusOps</span>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-lg border border-slate-800 p-2 text-slate-400 hover:text-rose-400"
              aria-label="Sign out"
            >
              <Power className="h-4 w-4" />
            </button>
          </div>
          <AppStatusBar user={currentUser} activeIncidents={activeAlarmsCount} />
          <MobileNav
            currentView={currentView}
            onViewChange={setCurrentView}
            currentUserRole={currentUserRole}
          />

          <AnimatePresence mode="wait">
            <motion.div
              key={currentView}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className="w-full"
            >
              {currentView === 'dashboard' && <DashboardView onViewChange={setCurrentView} />}

              {currentView === 'servers' && (
                <ServersView currentUserRole={currentUserRole} confirmAction={confirmAction} />
              )}

              {currentView === 'applications' && (
                <ApplicationsView currentUserRole={currentUserRole} confirmAction={confirmAction} />
              )}

              {currentView === 'deployments' && (
                <DeploymentsView currentUserRole={currentUserRole} />
              )}

              {currentView === 'docker' && (
                <DockerView currentUserRole={currentUserRole} confirmAction={confirmAction} />
              )}

              {currentView === 'secrets' && (
                <SecretsView currentUserRole={currentUserRole} confirmAction={confirmAction} />
              )}

              {currentView === 'logs' && <LoggingView />}

              {currentView === 'monitoring' && <MonitoringView currentUserRole={currentUserRole} />}

              {currentView === 'backups' && <BackupsView currentUserRole={currentUserRole} />}

              {currentView === 'alerts' && <AlertsView currentUserRole={currentUserRole} />}

              {currentView === 'rollbacks' && (
                <RollbacksView currentUserRole={currentUserRole} confirmAction={confirmAction} />
              )}

              {currentView === 'users' && <UsersView currentUserRole={currentUserRole} />}

              {currentView === 'audit' && <AuditView />}

              {currentView === 'blueprint' && <BlueprintView />}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <UiProvider>
      <AppShell />
    </UiProvider>
  );
}
