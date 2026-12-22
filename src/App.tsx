import { useCallback, useEffect, useState } from 'react';
import { apiRequest, setAuthToken, setUnauthorizedHandler } from './api/client';
import { Layout } from './components/Layout';
import { ToastStack, type ToastMessage } from './components/Toast';
import { AuditLogPage } from './pages/AuditLogPage';
import { AuthPage } from './pages/AuthPage';
import { CaretakersPage } from './pages/CaretakersPage';
import { DashboardPage } from './pages/DashboardPage';
import { DoctorsPage } from './pages/DoctorsPage';
import { MedicinesPage } from './pages/MedicinesPage';
import { PatientProfilePage } from './pages/PatientProfilePage';
import { PatientsPage } from './pages/PatientsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SchedulePage } from './pages/SchedulePage';
import type { AppPage, AuthUser } from './types';

const PAGE_META: Record<AppPage, { title: string; subtitle: string }> = {
  dashboard: { title: 'Dashboard', subtitle: "Today's medication overview, alerts, and 7-day record" },
  schedule: { title: 'Daily Medication Schedule', subtitle: 'Record doses as Given, Missed, or Refused with safety checks' },
  patients: { title: 'Residents', subtitle: 'Resident profiles, room assignments, allergies, and conditions' },
  'patient-profile': { title: 'Resident Profile', subtitle: 'Allergies, conditions, medical reports, and medication history' },
  medicines: { title: 'Medicines & Stock', subtitle: 'Prescribed dosages, stock levels, expiry dates, and allergy checks' },
  caretakers: { title: 'Caretakers', subtitle: 'Staff roster, shifts, assigned residents, and login access' },
  doctors: { title: 'Doctors', subtitle: 'Reference records of prescribing physicians (no login)' },
  reports: { title: 'Reports', subtitle: 'Download printable resident history and monthly medication PDFs' },
  audit: { title: 'Audit Log', subtitle: 'Traceable log of who changed what and when' },
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activePage, setActivePage] = useState<AppPage>('dashboard');
  const [selectedPatientId, setSelectedPatientId] = useState<string>('');
  const [schedulePatientFilter, setSchedulePatientFilter] = useState<string>('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleError = useCallback((msg: string) => pushToast('error', msg), [pushToast]);

  const clearSession = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setActivePage('dashboard');
    setSelectedPatientId('');
    setSchedulePatientFilter('');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
      pushToast('info', 'Your session expired. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession, pushToast]);

  useEffect(() => {
    apiRequest<{ setupRequired: boolean }>('/api/auth/status')
      .then((res) => setSetupRequired(res.setupRequired))
      .catch(() => setSetupRequired(false))
      .finally(() => setBooting(false));
  }, []);

  function handleAuthenticated(token: string, loggedInUser: AuthUser) {
    setAuthToken(token);
    setSetupRequired(false);
    setUser(loggedInUser);
    setActivePage('dashboard');
    pushToast('success', `Welcome back, ${loggedInUser.name}.`);
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless
    }
    clearSession();
  }

  function handleNavigate(page: AppPage, patientId?: string) {
    if (page === 'patient-profile' && patientId) {
      setSelectedPatientId(patientId);
    }
    if (page === 'schedule') {
      setSchedulePatientFilter(patientId || '');
    }
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-cream flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="font-display text-2xl font-semibold text-teal-deep">MedMinder</p>
          <p className="text-sm text-ink-muted">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <AuthPage setupRequired={setupRequired} onAuthenticated={handleAuthenticated} />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const meta = PAGE_META[activePage];

  return (
    <>
      <Layout
        user={user}
        activePage={activePage}
        onNavigate={(p) => handleNavigate(p)}
        onLogout={handleLogout}
        pageTitle={meta.title}
        pageSubtitle={meta.subtitle}
      >
        {activePage === 'dashboard' && (
          <DashboardPage user={user} onNavigate={handleNavigate} onError={handleError} />
        )}
        {activePage === 'schedule' && (
          <SchedulePage
            initialPatientId={schedulePatientFilter}
            onOpenProfile={(pid) => handleNavigate('patient-profile', pid)}
            onToast={pushToast}
          />
        )}
        {activePage === 'patients' && (
          <PatientsPage
            user={user}
            onOpenProfile={(pid) => handleNavigate('patient-profile', pid)}
            onToast={pushToast}
          />
        )}
        {activePage === 'patient-profile' && selectedPatientId && (
          <PatientProfilePage
            patientId={selectedPatientId}
            user={user}
            onBack={() => handleNavigate('patients')}
            onOpenSchedule={(pid) => handleNavigate('schedule', pid)}
            onToast={pushToast}
          />
        )}
        {activePage === 'medicines' && <MedicinesPage user={user} onToast={pushToast} />}
        {activePage === 'caretakers' && user.role === 'admin' && (
          <CaretakersPage onToast={pushToast} />
        )}
        {activePage === 'doctors' && user.role === 'admin' && (
          <DoctorsPage onToast={pushToast} />
        )}
        {activePage === 'reports' && <ReportsPage onToast={pushToast} />}
        {activePage === 'audit' && user.role === 'admin' && <AuditLogPage onToast={pushToast} />}
      </Layout>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
