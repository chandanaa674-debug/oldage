import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  PackageOpen,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { apiRequest, daysUntil, formatDateDisplay, formatDateTimeDisplay } from '../api/client';
import { Avatar } from '../components/Avatar';
import { SevenDayAdherenceChart, StockStatusChart, TodayBreakdownChart } from '../components/Charts';
import { DoseStatusLabel } from '../components/StatusLabel';
import type { AppPage, AuthUser, DashboardSummary } from '../types';

interface DashboardPageProps {
  user: AuthUser;
  onNavigate: (page: AppPage, patientId?: string) => void;
  onError: (msg: string) => void;
}

export function DashboardPage({ user, onNavigate, onError }: DashboardPageProps) {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<DashboardSummary>('/api/dashboard');
      setSummary(data);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading || !summary) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-2xl bg-surface border border-line" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 h-80 rounded-2xl bg-surface border border-line" />
          <div className="h-80 rounded-2xl bg-surface border border-line" />
        </div>
      </div>
    );
  }

  const { stats } = summary;
  const attentionCards = [
    {
      label: "Today's Scheduled Doses",
      value: stats.todayTotalDoses,
      sub: `${stats.givenCount} given · ${stats.refusedCount} refused`,
      tone: 'text-teal-deep',
      icon: CalendarClock,
      action: () => onNavigate('schedule'),
    },
    {
      label: 'Pending Today',
      value: stats.pendingCount,
      sub: stats.pendingCount === 0 ? 'All scheduled doses logged' : 'Ready to record',
      tone: stats.pendingCount > 0 ? 'text-status-pending' : 'text-status-given',
      icon: CheckCircle2,
      action: () => onNavigate('schedule'),
    },
    {
      label: 'Missed Doses Today',
      value: stats.missedCount,
      sub: stats.missedCount > 0 ? 'Review reasons in schedule' : 'None missed today',
      tone: stats.missedCount > 0 ? 'text-status-alert' : 'text-status-given',
      icon: AlertTriangle,
      action: () => onNavigate('schedule'),
    },
    {
      label: 'Low Stock & Expiring',
      value: stats.lowStockCount + stats.expiringSoonCount,
      sub: `${stats.lowStockCount} low stock · ${stats.expiringSoonCount} expiring ≤30d`,
      tone: stats.lowStockCount + stats.expiringSoonCount > 0 ? 'text-status-pending' : 'text-ink',
      icon: PackageOpen,
      action: () => onNavigate('medicines'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {attentionCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.action}
              className="text-left rounded-2xl bg-surface border border-line p-5 hover:border-teal-border hover:bg-cream-soft transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="text-sm font-medium text-ink-muted">{card.label}</span>
                <Icon className={`h-5 w-5 shrink-0 ${card.tone}`} aria-hidden="true" />
              </div>
              <div>
                <p className={`font-mono text-3xl font-semibold tabular-nums ${card.tone}`}>
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-ink-subtle">{card.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Allergy Conflict Notice (if any) */}
      {stats.allergyAlertCount > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-status-alert-border bg-status-alert-bg px-5 py-4 flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-6 w-6 text-status-alert shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-status-alert">
                {stats.allergyAlertCount} active prescription{stats.allergyAlertCount === 1 ? '' : 's'} flagged for allergy review
              </p>
              <p className="text-sm text-ink mt-0.5">
                Open Medicines or Daily Schedule to confirm details with the prescribing doctor.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('medicines')}
            className="h-11 px-5 rounded-xl bg-status-alert text-white font-semibold text-sm hover:opacity-95 whitespace-nowrap"
          >
            Review Medicines
          </button>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-2 rounded-2xl bg-surface border border-line p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h2 className="text-lg font-semibold text-ink">Last 7 Days Dose Record</h2>
            <span className="text-xs text-ink-subtle">Scheduled vs recorded doses</span>
          </div>
          <SevenDayAdherenceChart data={summary.sevenDayTrend} />
        </section>

        <section className="rounded-2xl bg-surface border border-line p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <h2 className="text-lg font-semibold text-ink">Today&apos;s Breakdown</h2>
            <span className="text-xs text-ink-subtle font-mono">{formatDateDisplay(summary.date)}</span>
          </div>
          <TodayBreakdownChart
            given={summary.statusBreakdown.given}
            pending={summary.statusBreakdown.pending}
            missed={summary.statusBreakdown.missed}
            refused={summary.statusBreakdown.refused}
          />
        </section>
      </div>

      {/* Urgent Doses + Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <section className="lg:col-span-3 rounded-2xl bg-surface border border-line overflow-hidden flex flex-col">
          <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-line">
            <div>
              <h2 className="text-lg font-semibold text-ink">Priority Doses Today</h2>
              <p className="text-xs text-ink-muted">Pending, missed, or allergy-flagged entries</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('schedule')}
              className="h-10 px-4 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              Open Schedule
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {summary.urgentDoses.length === 0 ? (
            <div className="p-8 text-center text-sm text-ink-muted">
              Every scheduled dose for today has been recorded with no pending alerts.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {summary.urgentDoses.map((dose) => (
                <div
                  key={dose.key}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-3 hover:bg-cream-soft transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={dose.patientName} photoUrl={dose.patientPhotoUrl} size="sm" />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onNavigate('patient-profile', dose.patientId)}
                        className="font-semibold text-[15px] text-ink hover:text-teal-brand truncate block text-left"
                      >
                        {dose.patientName}
                      </button>
                      <p className="text-sm text-ink-muted truncate">
                        <span className="font-mono tabular-nums">{dose.scheduledTime}</span>
                        {' · '}
                        {dose.medicineName} {dose.dosage}
                        {' · '}
                        Room {dose.roomNumber}-{dose.bedNumber}
                      </p>
                      {dose.allergies.length > 0 && (
                        <p className="text-xs text-status-alert font-medium mt-0.5 truncate">
                          Allergy: {dose.allergies.map((a) => a.allergen).join(', ')}
                        </p>
                      )}
                    </div>
                  </div>
                  <DoseStatusLabel status={dose.status} />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-2 rounded-2xl bg-surface border border-line p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">Inventory Overview</h2>
            <button
              type="button"
              onClick={() => onNavigate('medicines')}
              className="text-sm font-semibold text-teal-brand hover:underline whitespace-nowrap"
            >
              Manage
            </button>
          </div>
          <StockStatusChart data={summary.stockByCategory} />

          <div className="border-t border-line pt-4 space-y-3">
            <h3 className="text-sm font-semibold text-ink">Low Stock &amp; Expiring Soon</h3>
            {summary.lowStockMedicines.length === 0 && summary.expiringMedicines.length === 0 ? (
              <p className="text-sm text-ink-muted">All active medicines are well-stocked and in date.</p>
            ) : (
              <div className="divide-y divide-line">
                {Array.from(
                  new Map(
                    [...summary.lowStockMedicines, ...summary.expiringMedicines].map((m) => [m.id, m])
                  ).values()
                )
                  .slice(0, 5)
                  .map((med) => {
                    const isLow = med.stockQuantity <= med.lowStockThreshold;
                    const days = daysUntil(med.expiryDate);
                    const isExp = days !== null && days <= 30;
                    return (
                      <div key={med.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink truncate">
                            {med.name} <span className="font-normal text-ink-muted">{med.dosage}</span>
                          </p>
                          <p className="text-xs text-ink-muted truncate">{med.patientName}</p>
                        </div>
                        <div className="text-right shrink-0 text-xs tabular-nums">
                          {isLow && (
                            <p className="font-semibold text-status-alert">{med.stockQuantity} left</p>
                          )}
                          {isExp && (
                            <p className="font-semibold text-status-pending">
                              {days! < 0 ? 'Expired' : `Exp in ${days}d`}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Summary Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="rounded-2xl bg-surface border border-line p-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-ink-muted">
              {user.role === 'admin' ? 'Active Residents' : 'Your Assigned Residents'}
            </p>
            <p className="font-mono text-3xl font-semibold text-ink tabular-nums mt-1">
              {stats.totalPatients}
            </p>
            {user.role === 'admin' && (
              <p className="text-xs text-ink-subtle mt-1">
                {stats.activeCaretakers} active caretakers on roster
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('patients')}
            className="h-11 px-4 rounded-xl border border-line-strong bg-cream-soft text-ink text-sm font-semibold hover:bg-cream inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            View
          </button>
        </section>

        {user.role === 'admin' && (
          <section className="lg:col-span-2 rounded-2xl bg-surface border border-line p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-base font-semibold text-ink">Recent Audit Activity</h2>
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="text-sm font-semibold text-teal-brand hover:underline"
              >
                Full log
              </button>
            </div>
            {summary.recentAudit.length === 0 ? (
              <p className="text-sm text-ink-muted">No recent audit entries.</p>
            ) : (
              <div className="divide-y divide-line">
                {summary.recentAudit.slice(0, 4).map((entry) => (
                  <div key={entry.id} className="py-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className="text-ink min-w-0">
                      <span className="font-semibold">{entry.userName}</span> · {entry.summary}
                    </span>
                    <span className="text-xs text-ink-subtle font-mono tabular-nums shrink-0">
                      {formatDateTimeDisplay(entry.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
