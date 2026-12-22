import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { Database } from 'lucide-react';
import { apiRequest, getDataMode, setAuthToken, setDataMode, setUnauthorizedHandler } from './api/client';
import { Layout } from './components/Layout';
import { ToastStack, type ToastMessage } from './components/Toast';
import { auth } from './firebase';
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
import {
  fsIsSampleSeeded,
  fsSeedSampleDataOnce,
  resolveFirebaseUserProfile,
  setFirestoreActor,
} from './services/firestoreRepo';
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
  const [canSeedFirestore, setCanSeedFirestore] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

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
    setFirestoreActor(null);
    setDataMode('server');
    setUser(null);
    setCanSeedFirestore(false);
    setActivePage('dashboard');
    setSelectedPatientId('');
    setSchedulePatientFilter('');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (getDataMode() === 'server') {
        clearSession();
        pushToast('info', 'Your session expired. Please sign in again.');
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession, pushToast]);

  useEffect(() => {
    let active = true;
    const statusPromise = fetch('/api/auth/status')
      .then((r) => (r.ok ? r.json() : { setupRequired: false }))
      .then((data: { setupRequired?: boolean }) => {
        if (active) setSetupRequired(Boolean(data.setupRequired));
      })
      .catch(() => undefined);

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      await statusPromise;
      if (!active) return;
      if (fbUser) {
        try {
          const profile = await resolveFirebaseUserProfile(fbUser);
          if (!active) return;
          setDataMode('firestore');
          setFirestoreActor(profile);
          setUser(profile);
          if (profile.role === 'admin') {
            const seeded = await fsIsSampleSeeded();
            if (active) setCanSeedFirestore(!seeded);
          }
        } catch (err) {
          if (active) {
            pushToast('error', err instanceof Error ? err.message : 'Unable to load Firebase profile.');
            await signOut(auth).catch(() => undefined);
          }
        }
      }
      if (active) setBooting(false);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [pushToast]);

  async function handleAuthenticated(token: string, loggedInUser: AuthUser, mode: 'server' | 'firestore') {
    setDataMode(mode);
    if (mode === 'firestore') {
      setAuthToken(null);
      setFirestoreActor(loggedInUser);
      if (loggedInUser.role === 'admin') {
        const seeded = await fsIsSampleSeeded();
        setCanSeedFirestore(!seeded);
      }
    } else {
      setFirestoreActor(null);
      setAuthToken(token);
      setCanSeedFirestore(false);
      setSetupRequired(false);
    }
    setUser(loggedInUser);
    setActivePage('dashboard');
    pushToast('success', `Welcome back, ${loggedInUser.name}.`);
  }

  async function handleLogout() {
    if (getDataMode() === 'firestore') {
      await signOut(auth).catch(() => undefined);
    } else {
      await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    }
    clearSession();
  }

  async function handleSeedFirestoreSamples() {
    setSeeding(true);
    try {
      await fsSeedSampleDataOnce();
      setCanSeedFirestore(false);
      setRefreshTick((t) => t + 1);
      pushToast('success', 'Clearly fake sample data saved to Cloud Firestore.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Unable to load sample data.');
    } finally {
      setSeeding(false);
    }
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
  const headerAction =
    canSeedFirestore && user.role === 'admin' ? (
      <button
        type="button"
        disabled={seeding}
        onClick={handleSeedFirestoreSamples}
        className="h-10 px-4 rounded-xl border border-teal-border bg-teal-soft text-teal-deep text-sm font-semibold hover:bg-teal-border/40 inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
      >
        <Database className="h-4 w-4" aria-hidden="true" />
        {seeding ? 'Loading...' : 'Load Sample Data'}
      </button>
    ) : undefined;

  return (
    <>
      <Layout
        user={user}
        activePage={activePage}
        onNavigate={(p) => handleNavigate(p)}
        onLogout={handleLogout}
        pageTitle={meta.title}
        pageSubtitle={meta.subtitle}
        headerAction={headerAction}
      >
        {activePage === 'dashboard' && (
          <DashboardPage key={refreshTick} user={user} onNavigate={handleNavigate} onError={handleError} />
        )}
        {activePage === 'schedule' && (
          <SchedulePage
            key={refreshTick}
            initialPatientId={schedulePatientFilter}
            onOpenProfile={(pid) => handleNavigate('patient-profile', pid)}
            onToast={pushToast}
          />
        )}
        {activePage === 'patients' && (
          <PatientsPage
            key={refreshTick}
            user={user}
            onOpenProfile={(pid) => handleNavigate('patient-profile', pid)}
            onToast={pushToast}
          />
        )}
        {activePage === 'patient-profile' && selectedPatientId && (
          <PatientProfilePage
            key={`${selectedPatientId}-${refreshTick}`}
            patientId={selectedPatientId}
            user={user}
            onBack={() => handleNavigate('patients')}
            onOpenSchedule={(pid) => handleNavigate('schedule', pid)}
            onToast={pushToast}
          />
        )}
        {activePage === 'medicines' && <MedicinesPage key={refreshTick} user={user} onToast={pushToast} />}
        {activePage === 'caretakers' && user.role === 'admin' && (
          <CaretakersPage key={refreshTick} onToast={pushToast} />
        )}
        {activePage === 'doctors' && user.role === 'admin' && (
          <DoctorsPage key={refreshTick} onToast={pushToast} />
        )}
        {activePage === 'reports' && <ReportsPage key={refreshTick} onToast={pushToast} />}
        {activePage === 'audit' && user.role === 'admin' && <AuditLogPage key={refreshTick} onToast={pushToast} />}
      </Layout>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
