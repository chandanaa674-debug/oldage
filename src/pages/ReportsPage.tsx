import { useCallback, useEffect, useState } from 'react';
import { Download, FileText } from 'lucide-react';
import {
  apiRequest,
  downloadAuthenticatedFile,
  getTodayLocalIso,
} from '../api/client';
import { DoseStatusLabel } from '../components/StatusLabel';
import type { MonthlyReportData, Patient } from '../types';

interface ReportsPageProps {
  onToast: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function ReportsPage({ onToast }: ReportsPageProps) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [month, setMonth] = useState(getTodayLocalIso().slice(0, 7));
  const [monthlyScopePatient, setMonthlyScopePatient] = useState('');
  const [report, setReport] = useState<MonthlyReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);

  const loadPatients = useCallback(async () => {
    try {
      const res = await apiRequest<{ patients: Patient[] }>('/api/patients');
      setPatients(res.patients);
      if (res.patients.length > 0 && !selectedPatientId) {
        setSelectedPatientId(res.patients[0].id);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load residents.');
    }
  }, [onToast, selectedPatientId]);

  const loadMonthly = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ month });
      if (monthlyScopePatient) qs.set('patientId', monthlyScopePatient);
      const data = await apiRequest<MonthlyReportData>(`/api/reports/monthly?${qs.toString()}`);
      setReport(data);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load monthly report.');
    } finally {
      setLoading(false);
    }
  }, [month, monthlyScopePatient, onToast]);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  useEffect(() => {
    loadMonthly();
  }, [loadMonthly]);

  async function handleDownloadPatientPdf() {
    if (!selectedPatientId) return;
    setExporting('patient');
    try {
      await downloadAuthenticatedFile(
        `/api/reports/patient/${selectedPatientId}/pdf`,
        'MedMinder_Patient_History.pdf'
      );
      onToast('success', 'Resident history PDF downloaded.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(null);
    }
  }

  async function handleDownloadMonthlyPdf() {
    setExporting('monthly');
    try {
      const qs = new URLSearchParams({ month });
      if (monthlyScopePatient) qs.set('patientId', monthlyScopePatient);
      await downloadAuthenticatedFile(
        `/api/reports/monthly/pdf?${qs.toString()}`,
        `MedMinder_Monthly_Report_${month}.pdf`
      );
      onToast('success', 'Monthly medication PDF downloaded.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(null);
    }
  }

  const adherencePct =
    report && report.totalRecorded > 0
      ? `${Math.round((report.given / report.totalRecorded) * 100)}%`
      : '—';

  return (
    <div className="space-y-6">
      {/* Two PDF Report Action Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-surface border border-line p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 text-teal-deep">
              <FileText className="h-5 w-5" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-ink">Resident History PDF</h2>
            </div>
            <p className="text-sm text-ink-muted">
              Complete printable record including resident profile, allergies, conditions, attached
              medical report names, active medicines, and recent dose history.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label htmlFor="pdf-resident" className="block text-xs font-semibold text-ink-muted mb-1">
                Choose resident
              </label>
              <select
                id="pdf-resident"
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Room {p.roomNumber}-{p.bedNumber})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!selectedPatientId || exporting === 'patient'}
              onClick={handleDownloadPatientPdf}
              className="w-full h-12 rounded-xl bg-teal-brand text-white font-semibold text-[15px] hover:bg-teal-hover disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting === 'patient' ? 'Generating PDF...' : 'Download Resident History PDF'}
            </button>
          </div>
        </section>

        <section className="rounded-2xl bg-surface border border-line p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 text-teal-deep">
              <FileText className="h-5 w-5" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-ink">Monthly Medication Report PDF</h2>
            </div>
            <p className="text-sm text-ink-muted">
              Summary counts and full dose-by-dose log for a selected month across all residents or
              a single resident.
            </p>
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="report-month" className="block text-xs font-semibold text-ink-muted mb-1">
                  Month
                </label>
                <input
                  id="report-month"
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
                />
              </div>
              <div>
                <label htmlFor="report-scope" className="block text-xs font-semibold text-ink-muted mb-1">
                  Scope
                </label>
                <select
                  id="report-scope"
                  value={monthlyScopePatient}
                  onChange={(e) => setMonthlyScopePatient(e.target.value)}
                  className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
                >
                  <option value="">All accessible residents</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              disabled={exporting === 'monthly'}
              onClick={handleDownloadMonthlyPdf}
              className="w-full h-12 rounded-xl bg-teal-deep text-white font-semibold text-[15px] hover:opacity-95 disabled:opacity-60 inline-flex items-center justify-center gap-2"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting === 'monthly' ? 'Generating PDF...' : 'Download Monthly Report PDF'}
            </button>
          </div>
        </section>
      </div>

      {/* Live Preview Table */}
      <section className="rounded-2xl bg-surface border border-line overflow-hidden">
        <div className="px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-ink">Monthly Preview · {month}</h3>
            {report && (
              <p className="text-sm text-ink-muted mt-0.5 tabular-nums">
                Recorded: <span className="font-semibold text-ink">{report.totalRecorded}</span>
                {' · '}Given: <span className="font-semibold text-status-given">{report.given}</span>
                {' · '}Missed: <span className="font-semibold text-status-alert">{report.missed}</span>
                {' · '}Refused: <span className="font-semibold text-status-pending">{report.refused}</span>
                {' · '}Completion: <span className="font-semibold text-teal-deep">{adherencePct}</span>
              </p>
            )}
          </div>
        </div>

        {loading ? (
          <div className="h-48 animate-pulse bg-cream-soft/50" />
        ) : !report || report.logs.length === 0 ? (
          <p className="p-8 text-center text-sm text-ink-muted">
            No dose records were logged for {month}.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-cream-soft border-b border-line text-ink-muted">
                  <th className="py-3 px-6 font-semibold">Date &amp; Time</th>
                  <th className="py-3 px-4 font-semibold">Resident</th>
                  <th className="py-3 px-4 font-semibold">Medicine</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Caretaker</th>
                  <th className="py-3 px-6 font-semibold">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.logs.slice(0, 60).map((row, idx) => (
                  <tr key={`${row.scheduledDate}-${row.scheduledTime}-${row.patientName}-${idx}`}>
                    <td className="py-3 px-6 font-mono tabular-nums whitespace-nowrap">
                      {row.scheduledDate} · {row.scheduledTime}
                    </td>
                    <td className="py-3 px-4 font-medium text-ink">
                      {row.patientName} <span className="text-xs text-ink-muted">(R{row.roomNumber})</span>
                    </td>
                    <td className="py-3 px-4 text-ink-muted">
                      {row.medicineName} {row.dosage}
                    </td>
                    <td className="py-3 px-4"><DoseStatusLabel status={row.status} /></td>
                    <td className="py-3 px-4 text-ink-muted">{row.recordedByName}</td>
                    <td className="py-3 px-6 text-ink-muted">{row.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
