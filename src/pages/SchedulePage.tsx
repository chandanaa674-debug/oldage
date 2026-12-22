import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Lock,
  ShieldAlert,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import {
  apiRequest,
  formatDateTimeDisplay,
  getTodayLocalIso,
} from '../api/client';
import { Avatar } from '../components/Avatar';
import { Modal } from '../components/Modal';
import { SafetyBanner } from '../components/SafetyBanner';
import { DoseStatusLabel } from '../components/StatusLabel';
import type { DoseStatus, Patient, ScheduledDoseItem } from '../types';

interface SchedulePageProps {
  initialPatientId?: string;
  onOpenProfile: (patientId: string) => void;
  onToast: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function SchedulePage({ initialPatientId, onOpenProfile, onToast }: SchedulePageProps) {
  const [dateIso, setDateIso] = useState(getTodayLocalIso());
  const [patientFilter, setPatientFilter] = useState(initialPatientId || '');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Pending' | DoseStatus>('all');
  const [items, setItems] = useState<ScheduledDoseItem[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);

  const [actionDose, setActionDose] = useState<ScheduledDoseItem | null>(null);
  const [actionStatus, setActionStatus] = useState<DoseStatus>('Given');
  const [reason, setReason] = useState('');
  const [allergyOverrideNote, setAllergyOverrideNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (initialPatientId !== undefined) {
      setPatientFilter(initialPatientId);
    }
  }, [initialPatientId]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ date: dateIso });
      if (patientFilter) qs.set('patientId', patientFilter);
      const [sRes, pRes] = await Promise.all([
        apiRequest<{ items: ScheduledDoseItem[] }>(`/api/schedule?${qs.toString()}`),
        apiRequest<{ patients: Patient[] }>('/api/patients'),
      ]);
      setItems(sRes.items);
      setPatients(pRes.patients.filter((p) => p.status === 'Active'));
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load daily schedule.');
    } finally {
      setLoading(false);
    }
  }, [dateIso, patientFilter, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  function openRecordModal(dose: ScheduledDoseItem, status: DoseStatus) {
    if (dose.status !== 'Pending') return; // Duplicate protection
    setActionDose(dose);
    setActionStatus(status);
    setReason('');
    setAllergyOverrideNote('');
  }

  async function submitDose(dose: ScheduledDoseItem, status: DoseStatus, noteReason: string, overrideNote: string) {
    setSubmitting(true);
    try {
      await apiRequest('/api/doses', {
        method: 'POST',
        body: JSON.stringify({
          medicineId: dose.medicineId,
          scheduledDate: dose.scheduledDate,
          scheduledTime: dose.scheduledTime,
          status,
          reason: noteReason,
          allergyOverrideNote: overrideNote,
        }),
      });
      onToast('success', `${dose.medicineName} marked as ${status} for ${dose.patientName}.`);
      setActionDose(null);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to record dose.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleModalSubmit(e: FormEvent) {
    e.preventDefault();
    if (!actionDose) return;
    if ((actionStatus === 'Missed' || actionStatus === 'Refused') && reason.trim().length < 3) {
      onToast('error', `Please enter a reason when marking a dose as ${actionStatus}.`);
      return;
    }
    if (actionStatus === 'Given' && actionDose.allergyWarnings.length > 0 && allergyOverrideNote.trim().length < 5) {
      onToast('error', 'Please enter a doctor confirmation note for the allergy warning.');
      return;
    }
    await submitDose(actionDose, actionStatus, reason.trim(), allergyOverrideNote.trim());
  }

  const filtered = items.filter((item) => statusFilter === 'all' || item.status === statusFilter);
  const counts = {
    all: items.length,
    Pending: items.filter((i) => i.status === 'Pending').length,
    Given: items.filter((i) => i.status === 'Given').length,
    Missed: items.filter((i) => i.status === 'Missed').length,
    Refused: items.filter((i) => i.status === 'Refused').length,
  };

  return (
    <div className="space-y-5">
      {/* Filter Toolbar */}
      <div className="rounded-2xl bg-surface border border-line p-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="schedule-date" className="block text-xs font-semibold text-ink-muted mb-1">
              Date
            </label>
            <input
              id="schedule-date"
              type="date"
              value={dateIso}
              onChange={(e) => setDateIso(e.target.value)}
              className="h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px] text-ink"
            />
          </div>

          <div>
            <label htmlFor="schedule-patient" className="block text-xs font-semibold text-ink-muted mb-1">
              Resident
            </label>
            <select
              id="schedule-patient"
              value={patientFilter}
              onChange={(e) => setPatientFilter(e.target.value)}
              className="h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px] text-ink min-w-[200px]"
            >
              <option value="">All accessible residents</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Room {p.roomNumber}-{p.bedNumber})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-cream-soft border border-line">
          {(['all', 'Pending', 'Given', 'Missed', 'Refused'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap tabular-nums ${
                statusFilter === st
                  ? 'bg-teal-brand text-white'
                  : 'text-ink-muted hover:text-ink hover:bg-surface'
              }`}
            >
              {st === 'all' ? 'All' : st} ({counts[st]})
            </button>
          ))}
        </div>
      </div>

      {/* Dose List */}
      {loading ? (
        <div className="space-y-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 rounded-2xl bg-surface border border-line" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-line p-10 text-center space-y-1">
          <p className="font-semibold text-ink">No scheduled doses match this view</p>
          <p className="text-sm text-ink-muted">Try changing the date, resident, or status filter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((dose) => {
            const isRecorded = dose.status !== 'Pending';
            const isLowStock = dose.stockQuantity <= dose.lowStockThreshold;
            const hasConflict = dose.allergyWarnings.length > 0;

            return (
              <article
                key={dose.key}
                className={`rounded-2xl bg-surface border p-5 sm:p-6 space-y-4 ${
                  hasConflict ? 'border-status-alert-border' : 'border-line'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0">
                    <Avatar name={dose.patientName} photoUrl={dose.patientPhotoUrl} size="md" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="font-mono text-base font-semibold text-teal-deep tabular-nums">
                          {dose.scheduledTime}
                        </span>
                        <span className="text-ink-subtle">·</span>
                        <button
                          type="button"
                          onClick={() => onOpenProfile(dose.patientId)}
                          className="font-display text-lg font-semibold text-ink hover:text-teal-brand text-left"
                        >
                          {dose.patientName}
                        </button>
                        <span className="text-sm text-ink-muted font-mono">
                          Room {dose.roomNumber}-{dose.bedNumber}
                        </span>
                      </div>

                      <p className="mt-1 text-[16px] text-ink">
                        <span className="font-semibold">{dose.medicineName}</span>
                        {' — '}
                        <span>{dose.dosage}</span>
                        {' · '}
                        <span className="font-medium text-teal-deep">{dose.foodTiming}</span>
                        {' · '}
                        <span className={`text-sm font-mono tabular-nums ${isLowStock ? 'text-status-alert font-semibold' : 'text-ink-muted'}`}>
                          Stock: {dose.stockQuantity}
                        </span>
                      </p>

                      {dose.instructions && (
                        <p className="mt-1 text-sm text-ink-muted">{dose.instructions}</p>
                      )}
                    </div>
                  </div>

                  <DoseStatusLabel status={dose.status} />
                </div>

                {/* Safety Info Shown Directly on Every Dose Screen Entry */}
                <SafetyBanner
                  compact
                  allergies={dose.allergies}
                  diseases={dose.diseases}
                  allergyWarnings={dose.allergyWarnings}
                />

                {/* Action Controls or Locked Recorded Receipt */}
                {isRecorded && dose.doseLog ? (
                  <div className="rounded-xl bg-cream-soft border border-line px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div className="flex items-center gap-2 text-ink">
                      <Lock className="h-4 w-4 text-ink-subtle shrink-0" aria-hidden="true" />
                      <span>
                        Recorded as <span className="font-semibold">{dose.doseLog.status}</span> by{' '}
                        <span className="font-semibold">{dose.doseLog.recordedByName}</span> at{' '}
                        <span className="font-mono tabular-nums">{formatDateTimeDisplay(dose.doseLog.recordedAt)}</span>
                      </span>
                    </div>
                    {(dose.doseLog.reason || dose.doseLog.allergyOverrideNote) && (
                      <span className="text-ink-muted">
                        Note: {dose.doseLog.reason || dose.doseLog.allergyOverrideNote}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        if (hasConflict) {
                          openRecordModal(dose, 'Given');
                        } else {
                          submitDose(dose, 'Given', '', '');
                        }
                      }}
                      className={`h-12 px-6 rounded-xl font-semibold text-[15px] inline-flex items-center gap-2 transition-colors disabled:opacity-60 ${
                        hasConflict
                          ? 'bg-status-alert text-white hover:opacity-95'
                          : 'bg-status-given text-white hover:opacity-95'
                      }`}
                    >
                      {hasConflict ? (
                        <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                      )}
                      {hasConflict ? 'Review Allergy & Give' : 'Mark Given'}
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => openRecordModal(dose, 'Missed')}
                      className="h-12 px-5 rounded-xl border border-status-alert-border bg-status-alert-bg text-status-alert font-semibold text-[15px] hover:opacity-90 inline-flex items-center gap-2"
                    >
                      <XCircle className="h-5 w-5" aria-hidden="true" />
                      Mark Missed
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => openRecordModal(dose, 'Refused')}
                      className="h-12 px-5 rounded-xl border border-status-pending-border bg-status-pending-bg text-status-pending font-semibold text-[15px] hover:opacity-90 inline-flex items-center gap-2"
                    >
                      <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                      Mark Refused
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal for Missed / Refused reason or Allergy Override Note */}
      <Modal
        open={Boolean(actionDose)}
        onClose={() => setActionDose(null)}
        title={
          actionStatus === 'Given'
            ? 'Allergy Warning Confirmation'
            : `Mark Dose as ${actionStatus}`
        }
        subtitle={
          actionDose
            ? `${actionDose.patientName} · ${actionDose.medicineName} ${actionDose.dosage} (${actionDose.scheduledDate} ${actionDose.scheduledTime})`
            : undefined
        }
        maxWidth="md"
      >
        {actionDose && (
          <form onSubmit={handleModalSubmit} className="space-y-4">
            <SafetyBanner
              compact
              allergies={actionDose.allergies}
              diseases={actionDose.diseases}
              allergyWarnings={actionDose.allergyWarnings}
            />

            {actionStatus === 'Given' ? (
              <div>
                <label className="block text-sm font-semibold text-ink mb-1">
                  Doctor / supervisor confirmation note *
                </label>
                <textarea
                  required
                  rows={3}
                  value={allergyOverrideNote}
                  onChange={(e) => setAllergyOverrideNote(e.target.value)}
                  placeholder="Enter confirmation from the prescribing doctor before administering this dose..."
                  className="w-full rounded-xl border border-line-strong bg-cream-soft px-3.5 py-2.5 text-[15px]"
                />
              </div>
            ) : (
              <div>
                <label className="block text-sm font-semibold text-ink mb-1">
                  Reason for {actionStatus.toLowerCase()} dose *
                </label>
                <textarea
                  required
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={
                    actionStatus === 'Missed'
                      ? 'e.g. Resident was at clinic visit or sleeping deeply'
                      : 'e.g. Resident declined tablet due to mild nausea'
                  }
                  className="w-full rounded-xl border border-line-strong bg-cream-soft px-3.5 py-2.5 text-[15px]"
                />
              </div>
            )}

            <p className="text-xs text-ink-subtle">
              Once recorded, this dose slot is permanently locked to prevent duplicate entries.
            </p>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setActionDose(null)}
                className="h-11 px-5 rounded-xl border border-line-strong text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-11 px-6 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover disabled:opacity-60"
              >
                {submitting ? 'Recording...' : `Confirm ${actionStatus}`}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
