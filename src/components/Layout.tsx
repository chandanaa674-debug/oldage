import { useState, type ReactNode } from 'react';
import {
  CalendarClock,
  ClipboardList,
  FileText,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  Stethoscope,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { AppPage, AuthUser } from '../types';
import { Avatar } from './Avatar';

interface LayoutProps {
  user: AuthUser;
  activePage: AppPage;
  onNavigate: (page: AppPage) => void;
  onLogout: () => void;
  pageTitle: string;
  pageSubtitle?: string;
  headerAction?: ReactNode;
  children: ReactNode;
}

interface NavItem {
  id: AppPage;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'schedule', label: 'Daily Schedule', icon: CalendarClock },
  { id: 'patients', label: 'Residents', icon: Users },
  { id: 'medicines', label: 'Medicines', icon: Pill },
  { id: 'caretakers', label: 'Caretakers', icon: UserCog, adminOnly: true },
  { id: 'doctors', label: 'Doctors', icon: Stethoscope, adminOnly: true },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'audit', label: 'Audit Log', icon: History, adminOnly: true },
];

export function Layout({
  user,
  activePage,
  onNavigate,
  onLogout,
  pageTitle,
  pageSubtitle,
  headerAction,
  children,
}: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || user.role === 'admin');

  const currentNavId = activePage === 'patient-profile' ? 'patients' : activePage;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-teal-deep text-cream">
      <div className="flex items-center justify-between px-6 py-6 border-b border-white/10">
        <button
          type="button"
          onClick={() => {
            onNavigate('dashboard');
            setMobileOpen(false);
          }}
          className="flex items-center gap-3 text-left"
        >
          <span className="h-9 w-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
            <ClipboardList className="h-5 w-5 text-cream" aria-hidden="true" />
          </span>
          <span className="font-display text-xl font-semibold tracking-tight text-white whitespace-nowrap">
            MedMinder
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden h-10 w-10 rounded-lg text-white/80 hover:bg-white/10 flex items-center justify-center"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-1" aria-label="Main navigation">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentNavId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                setMobileOpen(false);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-[15px] font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-cream text-teal-deep font-semibold'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4 space-y-3">
        <div className="flex items-center gap-3 px-2 py-1">
          <Avatar name={user.name} photoUrl={user.photoUrl} size="sm" className="border-white/20" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white truncate">{user.name}</p>
            <p className="text-xs text-white/75 capitalize">{user.role}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-2.5 text-sm font-medium text-white hover:bg-white/10 transition-colors"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-cream text-ink">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-ink/45"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] h-full shadow-xl">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur border-b border-line px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden h-11 w-11 rounded-xl border border-line bg-cream-soft text-ink flex items-center justify-center shrink-0"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-semibold text-ink truncate">{pageTitle}</h1>
                {pageSubtitle && (
                  <p className="text-sm text-ink-muted truncate mt-0.5">{pageSubtitle}</p>
                )}
              </div>
            </div>
            {headerAction && <div className="shrink-0 flex items-center gap-2">{headerAction}</div>}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 w-full max-w-[1400px] mx-auto">
          {children}
        </main>

        <footer className="px-4 sm:px-6 lg:px-8 py-4 border-t border-line bg-cream-soft text-xs text-ink-subtle flex flex-wrap items-center justify-between gap-2">
          <span>MedMinder · Medication records only — never suggests medicines or alters doses.</span>
          <span className="font-medium text-ink-muted">
            {user.role === 'admin' ? 'Admin access' : 'Caretaker access (assigned residents only)'}
          </span>
        </footer>
      </div>
    </div>
  );
}
