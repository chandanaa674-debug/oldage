import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Camera,
  Download,
  FileText,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  apiRequest,
  downloadAuthenticatedFile,
  formatDateDisplay,
  formatDateTimeDisplay,
  getTodayLocalIso,
} from '../api/client';
import { Avatar } from '../components/Avatar';
import { Modal } from '../components/Modal';
import { SafetyBanner } from '../components/SafetyBanner';
import { ActiveText, DoseStatusLabel, SeverityText } from '../components/StatusLabel';
import type {
  AuthUser,
  Caretaker,
  Doctor,
  Patient,
  PatientFullProfile,
  SeverityLevel,
} from '../types';

interface PatientProfilePageProps {
  patientId: string;
  user: AuthUser;
  onBack: () => void;
  onOpenSchedule: (patientId: string) => void;
  onToast: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function PatientProfilePage({
  patientId,
  user,
  onBack,
  onOpenSchedule,
  onToast,
}: PatientProfilePageProps) {
  const [profile, setProfile] = useState<PatientFullProfile | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [caretakers, setCaretakers] = useState<Caretaker[]>([]);
  const [loading, setLoading] = useState(true);
  const [editModal, setEditModal] = useState(false);
  const [diseaseModal, setDiseaseModal] = useState(false);
  const [allergyModal, setAllergyModal] = useState(false);
  const [uploadingDiseaseId, setUploadingDiseaseId] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [editForm, setEditForm] = useState({
    name: '',
    age: '75',
    gender: 'Female' as Patient['gender'],
    bloodGroup: '',
    roomNumber: '',
    bedNumber: '',
    admissionDate: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    familyContactName: '',
    familyContactPhone: '',
    doctorId: '',
    caretakerId: '',
    status: 'Active' as Patient['status'],
    notes: '',
  });

  const [diseaseForm, setDiseaseForm] = useState({
    name: '',
    diagnosedDate: getTodayLocalIso(),
    severity: 'Moderate' as SeverityLevel,
    notes: '',
  });
  const [diseaseReportFile, setDiseaseReportFile] = useState<File | null>(null);

  const [allergyForm, setAllergyForm] = useState({
    allergen: '',
    reaction: '',
    severity: 'Moderate' as SeverityLevel,
    notes: '',
  });

  const isAdmin = user.role === 'admin';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<PatientFullProfile>(`/api/patients/${patientId}`);
      setProfile(data);
      if (isAdmin) {
        const [dRes, cRes] = await Promise.all([
          apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
          apiRequest<{ caretakers: Caretaker[] }>('/api/caretakers'),
        ]);
        setDoctors(dRes.doctors);
        setCaretakers(cRes.caretakers);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load resident profile.');
    } finally {
      setLoading(false);
    }
  }, [patientId, isAdmin, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  function openEditModal() {
    if (!profile) return;
    const p = profile.patient;
    setEditForm({
      name: p.name,
      age: String(p.age),
      gender: p.gender,
      bloodGroup: p.bloodGroup,
      roomNumber: p.roomNumber,
      bedNumber: p.bedNumber,
      admissionDate: p.admissionDate,
      emergencyContactName: p.emergencyContactName,
      emergencyContactPhone: p.emergencyContactPhone,
      familyContactName: p.familyContactName,
      familyContactPhone: p.familyContactPhone,
      doctorId: p.doctorId || '',
      caretakerId: p.caretakerId || '',
      status: p.status,
      notes: p.notes,
    });
    setEditModal(true);
  }

  async function handleUpdatePatient(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest(`/api/patients/${patientId}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...editForm,
          age: Number(editForm.age),
          doctorId: editForm.doctorId || null,
          caretakerId: editForm.caretakerId || null,
        }),
      });
      onToast('success', 'Resident details updated.');
      setEditModal(false);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update resident.');
    }
  }

  async function handlePhotoUpload(file: File) {
    try {
      const fd = new FormData();
      fd.append('photo', file);
      await apiRequest(`/api/patients/${patientId}/photo`, { method: 'POST', body: fd });
      onToast('success', 'Resident photo updated.');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Photo upload failed.');
    }
  }

  async function handleAddDisease(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<{ disease: { id: string } }>(`/api/patients/${patientId}/diseases`, {
        method: 'POST',
        body: JSON.stringify(diseaseForm),
      });
      if (diseaseReportFile) {
        const fd = new FormData();
        fd.append('report', diseaseReportFile);
        await apiRequest(`/api/diseases/${res.disease.id}/report`, { method: 'POST', body: fd });
      }
      onToast('success', `Recorded condition "${diseaseForm.name}".`);
      setDiseaseModal(false);
      setDiseaseForm({ name: '', diagnosedDate: getTodayLocalIso(), severity: 'Moderate', notes: '' });
      setDiseaseReportFile(null);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to add condition.');
    }
  }

  async function handleUploadReportForDisease(diseaseId: string, file: File) {
    setUploadingDiseaseId(diseaseId);
    try {
      const fd = new FormData();
      fd.append('report', file);
      await apiRequest(`/api/diseases/${diseaseId}/report`, { method: 'POST', body: fd });
      onToast('success', 'Medical report attached.');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingDiseaseId(null);
    }
  }

  async function handleDeleteDisease(diseaseId: string) {
    try {
      await apiRequest(`/api/diseases/${diseaseId}`, { method: 'DELETE' });
      onToast('info', 'Condition removed.');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to remove condition.');
    }
  }

  async function handleAddAllergy(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest(`/api/patients/${patientId}/allergies`, {
        method: 'POST',
        body: JSON.stringify(allergyForm),
      });
      onToast('success', `Recorded allergy "${allergyForm.allergen}".`);
      setAllergyModal(false);
      setAllergyForm({ allergen: '', reaction: '', severity: 'Moderate', notes: '' });
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to add allergy.');
    }
  }

  async function handleDeleteAllergy(allergyId: string) {
    try {
      await apiRequest(`/api/allergies/${allergyId}`, { method: 'DELETE' });
      onToast('info', 'Allergy removed.');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to remove allergy.');
    }
  }

  async function handleDownloadPdf() {
    try {
      await downloadAuthenticatedFile(
        `/api/reports/patient/${patientId}/pdf`,
        `MedMinder_Patient_History.pdf`
      );
      onToast('success', 'PDF history report downloaded.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to export PDF.');
    }
  }

  if (loading || !profile) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-36 rounded-2xl bg-surface border border-line" />
        <div className="h-64 rounded-2xl bg-surface border border-line" />
      </div>
    );
  }

  const { patient, doctor, caretaker, diseases, allergies, medicines, recentDoseLogs } = profile;
  const activeWarnings = medicines.flatMap((m) => m.allergyWarnings || []);

  return (
    <div className="space-y-6">
      {/* Top Action Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="h-10 px-4 rounded-xl border border-line-strong bg-surface text-ink text-sm font-semibold hover:bg-cream inline-flex items-center gap-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Residents
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenSchedule(patient.id)}
            className="h-10 px-4 rounded-xl border border-teal-border bg-teal-soft text-teal-deep text-sm font-semibold hover:bg-teal-border/40"
          >
            Today&apos;s Doses
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="h-10 px-4 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover inline-flex items-center gap-2"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export PDF History
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={openEditModal}
              className="h-10 px-4 rounded-xl border border-line-strong bg-surface text-ink text-sm font-semibold hover:bg-cream"
            >
              Edit Profile
            </button>
          )}
        </div>
      </div>

      {/* Prominent Safety Banner */}
      <SafetyBanner allergies={allergies} diseases={diseases} allergyWarnings={activeWarnings} />

      {/* Resident Header Card */}
      <section className="rounded-2xl bg-surface border border-line p-6">
        <div className="flex flex-col sm:flex-row items-start gap-5">
          <div className="relative">
            <Avatar name={patient.name} photoUrl={patient.photoUrl} size="xl" />
            {isAdmin && (
              <>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handlePhotoUpload(file);
                  }}
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  aria-label="Upload resident photo"
                  className="absolute -bottom-2 -right-2 h-9 w-9 rounded-lg bg-teal-brand text-white border-2 border-surface flex items-center justify-center hover:bg-teal-hover"
                >
                  <Camera className="h-4 w-4" />
                </button>
              </>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-semibold text-ink">{patient.name}</h2>
              <ActiveText active={patient.status === 'Active'} activeLabel="Active Resident" inactiveLabel="Discharged" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-sm">
              <p><span className="text-ink-muted">Room / Bed:</span> <span className="font-mono font-semibold">{patient.roomNumber}-{patient.bedNumber}</span></p>
              <p><span className="text-ink-muted">Age / Gender:</span> <span className="font-medium tabular-nums">{patient.age} · {patient.gender}</span></p>
              <p><span className="text-ink-muted">Blood Group:</span> <span className="font-mono font-semibold">{patient.bloodGroup || '—'}</span></p>
              <p><span className="text-ink-muted">Admitted:</span> <span className="font-medium">{formatDateDisplay(patient.admissionDate)}</span></p>
              <p><span className="text-ink-muted">Doctor:</span> <span className="font-medium">{doctor ? `${doctor.name}` : 'Unassigned'}</span></p>
              <p><span className="text-ink-muted">Caretaker:</span> <span className="font-medium">{caretaker ? `${caretaker.name} (${caretaker.shift})` : 'Unassigned'}</span></p>
              <p className="sm:col-span-2 lg:col-span-3">
                <span className="text-ink-muted">Emergency Contact:</span>{' '}
                <span className="font-medium">{patient.emergencyContactName} ({patient.emergencyContactPhone})</span>
                {patient.familyContactName && (
                  <>
                    {' · '}
                    <span className="text-ink-muted">Family:</span>{' '}
                    <span className="font-medium">{patient.familyContactName} {patient.familyContactPhone}</span>
                  </>
                )}
              </p>
            </div>

            {patient.notes && (
              <p className="text-sm text-ink-muted pt-2 border-t border-line">{patient.notes}</p>
            )}
          </div>
        </div>
      </section>

      {/* Allergies & Existing Conditions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl bg-surface border border-line overflow-hidden">
          <div className="px-6 py-4 border-b border-line flex items-center justify-between gap-3">
            <h3 className="text-lg font-semibold text-ink">Allergies</h3>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setAllergyModal(true)}
                className="h-9 px-3.5 rounded-lg bg-status-alert text-white text-sm font-semibold hover:opacity-95 inline-flex items-center gap-1.5"
              >
                <Plus className="h-4 w-4" />
                Add Allergy
              </button>
            )}
          </div>
          {allergies.length === 0 ? (
            <p className="p-6 text-sm text-ink-muted">No allergies recorded for this resident.</p>
          ) : (
            <div className="divide-y divide-line">
              {allergies.map((a) => (
                <div key={a.id} className="px-6 py-4 flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink">{a.allergen}</p>
                      <span className="text-ink-subtle">·</span>
                      <SeverityText severity={a.severity} />
                    </div>
                    {a.reaction && <p className="text-sm text-ink-muted mt-0.5">Reaction: {a.reaction}</p>}
                    {a.notes && <p className="text-xs text-ink-subtle mt-0.5">{a.notes}</p>}
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAllergy(a.id)}
                      aria-label={`Remove allergy ${a.allergen}`}
                      className="h-9 w-9 rounded-lg text-ink-subtle hover:text-status-alert hover:bg-status-alert-bg flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-surface border border-line overflow-hidden">
          <div className="px-6 py-4 border-b border-line flex items-center justify-between gap-3">
            <h3 className="text-lg font-semibold text-ink">Existing Conditions &amp; Reports</h3>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setDiseaseModal(true)}
                className="h-9 px-3.5 rounded-lg bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover inline-flex items-center gap-1.5"
              >
                <Plus className="h-4 w-4" />
                Add Condition
              </button>
            )}
          </div>
          {diseases.length === 0 ? (
            <p className="p-6 text-sm text-ink-muted">No existing conditions recorded.</p>
          ) : (
            <div className="divide-y divide-line">
              {diseases.map((d) => (
                <div key={d.id} className="px-6 py-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-ink">{d.name}</p>
                        <span className="text-ink-subtle">·</span>
                        <SeverityText severity={d.severity} />
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Diagnosed: {d.diagnosedDate ? formatDateDisplay(d.diagnosedDate) : 'Not recorded'}
                      </p>
                      {d.notes && <p className="text-sm text-ink-muted mt-1">{d.notes}</p>}
                    </div>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDeleteDisease(d.id)}
                        aria-label={`Remove condition ${d.name}`}
                        className="h-9 w-9 rounded-lg text-ink-subtle hover:text-status-alert hover:bg-status-alert-bg flex items-center justify-center shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {d.reportFileKey ? (
                      <button
                        type="button"
                        onClick={() =>
                          downloadAuthenticatedFile(
                            `/api/diseases/${d.id}/report`,
                            d.reportFileName || 'medical_report'
                          ).catch((err) => onToast('error', err instanceof Error ? err.message : 'Download failed.'))
                        }
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-brand hover:underline"
                      >
                        <FileText className="h-4 w-4" />
                        {d.reportFileName || 'Download report'}
                      </button>
                    ) : (
                      <span className="text-xs text-ink-subtle">No report attached</span>
                    )}

                    {isAdmin && (
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-teal-brand cursor-pointer">
                        <Upload className="h-3.5 w-3.5" />
                        {uploadingDiseaseId === d.id
                          ? 'Uploading...'
                          : d.reportFileKey
                            ? 'Replace report'
                            : 'Upload report'}
                        <input
                          type="file"
                          accept="application/pdf,image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleUploadReportForDisease(d.id, file);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Prescribed Medicines */}
      <section className="rounded-2xl bg-surface border border-line overflow-hidden">
        <div className="px-6 py-4 border-b border-line flex items-center justify-between gap-2">
          <h3 className="text-lg font-semibold text-ink">Prescribed Medicines</h3>
          <span className="text-xs text-ink-muted">{medicines.length} total</span>
        </div>
        {medicines.length === 0 ? (
          <p className="p-6 text-sm text-ink-muted">No medicines recorded for this resident.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-cream-soft border-b border-line text-ink-muted">
                  <th className="py-3 px-6 font-semibold">Medicine</th>
                  <th className="py-3 px-4 font-semibold">Daily Schedule</th>
                  <th className="py-3 px-4 font-semibold">Food</th>
                  <th className="py-3 px-4 font-semibold">Prescribing Doctor</th>
                  <th className="py-3 px-4 font-semibold text-right">Stock</th>
                  <th className="py-3 px-6 font-semibold">Expiry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {medicines.map((m) => (
                  <tr key={m.id} className="hover:bg-cream-soft/70">
                    <td className="py-3.5 px-6">
                      <p className="font-semibold text-ink">{m.name}</p>
                      <p className="text-xs text-ink-muted">{m.dosage}</p>
                      {m.allergyWarnings && m.allergyWarnings.length > 0 && (
                        <p className="text-xs font-semibold text-status-alert mt-0.5">
                          Allergy alert: {m.allergyWarnings.map((w) => w.allergen).join(', ')}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums">{m.timing.join(', ')}</td>
                    <td className="py-3.5 px-4 text-ink-muted">{m.foodTiming}</td>
                    <td className="py-3.5 px-4 text-ink-muted">{m.doctorName || '—'}</td>
                    <td className={`py-3.5 px-4 text-right font-mono tabular-nums font-semibold ${m.stockQuantity <= m.lowStockThreshold ? 'text-status-alert' : 'text-ink'}`}>
                      {m.stockQuantity}
                    </td>
                    <td className="py-3.5 px-6 text-ink-muted whitespace-nowrap">
                      {formatDateDisplay(m.expiryDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Dose History */}
      <section className="rounded-2xl bg-surface border border-line overflow-hidden">
        <div className="px-6 py-4 border-b border-line">
          <h3 className="text-lg font-semibold text-ink">Recent Medication History</h3>
        </div>
        {recentDoseLogs.length === 0 ? (
          <p className="p-6 text-sm text-ink-muted">No doses have been logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-cream-soft border-b border-line text-ink-muted">
                  <th className="py-3 px-6 font-semibold">Date &amp; Slot</th>
                  <th className="py-3 px-4 font-semibold">Medicine</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Recorded By</th>
                  <th className="py-3 px-6 font-semibold">Reason / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {recentDoseLogs.slice(0, 30).map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 px-6 whitespace-nowrap font-mono tabular-nums">
                      {log.scheduledDate} · {log.scheduledTime}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-semibold text-ink">{log.medicineName}</span>{' '}
                      <span className="text-ink-muted">{log.dosage}</span>
                    </td>
                    <td className="py-3 px-4"><DoseStatusLabel status={log.status} /></td>
                    <td className="py-3 px-4 text-ink-muted">
                      {log.recordedByName}
                      <span className="block text-xs text-ink-subtle">{formatDateTimeDisplay(log.recordedAt)}</span>
                    </td>
                    <td className="py-3 px-6 text-ink-muted">{log.reason || log.allergyOverrideNote || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Resident Modal */}
      <Modal open={editModal} onClose={() => setEditModal(false)} title="Edit Resident Profile" maxWidth="xl">
        <form onSubmit={handleUpdatePatient} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-ink mb-1">Full name *</label>
              <input type="text" required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Age *</label>
              <input type="number" required min={40} max={125} value={editForm.age} onChange={(e) => setEditForm({ ...editForm, age: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 tabular-nums" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Status</label>
              <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value as Patient['status'] })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5">
                <option value="Active">Active</option>
                <option value="Discharged">Discharged</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Room *</label>
              <input type="text" required value={editForm.roomNumber} onChange={(e) => setEditForm({ ...editForm, roomNumber: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Bed *</label>
              <input type="text" required value={editForm.bedNumber} onChange={(e) => setEditForm({ ...editForm, bedNumber: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Assigned doctor</label>
              <select value={editForm.doctorId} onChange={(e) => setEditForm({ ...editForm, doctorId: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5">
                <option value="">Unassigned</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Assigned caretaker</label>
              <select value={editForm.caretakerId} onChange={(e) => setEditForm({ ...editForm, caretakerId: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5">
                <option value="">Unassigned</option>
                {caretakers.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.shift})</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Emergency contact *</label>
              <input type="text" required value={editForm.emergencyContactName} onChange={(e) => setEditForm({ ...editForm, emergencyContactName: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Emergency phone *</label>
              <input type="tel" required value={editForm.emergencyContactPhone} onChange={(e) => setEditForm({ ...editForm, emergencyContactPhone: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-ink mb-1">Care notes</label>
              <textarea rows={2} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="w-full rounded-xl border border-line-strong bg-cream-soft px-3.5 py-2" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-line">
            <button type="button" onClick={() => setEditModal(false)} className="h-11 px-5 rounded-xl border border-line-strong bg-surface text-sm font-semibold">Cancel</button>
            <button type="submit" className="h-11 px-6 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover">Save Changes</button>
          </div>
        </form>
      </Modal>

      {/* Add Condition Modal */}
      <Modal open={diseaseModal} onClose={() => setDiseaseModal(false)} title="Add Existing Condition" subtitle="Optionally attach a PDF or image medical report (max 5 MB)." maxWidth="md">
        <form onSubmit={handleAddDisease} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Condition / disease *</label>
            <input type="text" required value={diseaseForm.name} onChange={(e) => setDiseaseForm({ ...diseaseForm, name: e.target.value })} placeholder="e.g. Diabetes, Hypertension, Heart Disease" className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Diagnosed date</label>
              <input type="date" value={diseaseForm.diagnosedDate} onChange={(e) => setDiseaseForm({ ...diseaseForm, diagnosedDate: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Severity</label>
              <select value={diseaseForm.severity} onChange={(e) => setDiseaseForm({ ...diseaseForm, severity: e.target.value as SeverityLevel })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5">
                <option value="Mild">Mild</option>
                <option value="Moderate">Moderate</option>
                <option value="Severe">Severe</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Notes</label>
            <textarea rows={2} value={diseaseForm.notes} onChange={(e) => setDiseaseForm({ ...diseaseForm, notes: e.target.value })} className="w-full rounded-xl border border-line-strong bg-cream-soft px-3.5 py-2" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Medical report (PDF, JPG, PNG, WebP)</label>
            <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setDiseaseReportFile(e.target.files?.[0] || null)} className="w-full text-sm text-ink-muted file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-teal-soft file:text-teal-deep file:font-semibold" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setDiseaseModal(false)} className="h-11 px-5 rounded-xl border border-line-strong text-sm font-semibold">Cancel</button>
            <button type="submit" className="h-11 px-6 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover">Save Condition</button>
          </div>
        </form>
      </Modal>

      {/* Add Allergy Modal */}
      <Modal open={allergyModal} onClose={() => setAllergyModal(false)} title="Record Allergy" subtitle="Allergies are displayed prominently on the resident profile and daily dose screen." maxWidth="md">
        <form onSubmit={handleAddAllergy} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Allergen / medicine *</label>
            <input type="text" required value={allergyForm.allergen} onChange={(e) => setAllergyForm({ ...allergyForm, allergen: e.target.value })} placeholder="e.g. Penicillin, Aspirin, Sulfa" className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Severity</label>
            <select value={allergyForm.severity} onChange={(e) => setAllergyForm({ ...allergyForm, severity: e.target.value as SeverityLevel })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5">
              <option value="Mild">Mild</option>
              <option value="Moderate">Moderate</option>
              <option value="Severe">Severe</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Recorded reaction</label>
            <input type="text" value={allergyForm.reaction} onChange={(e) => setAllergyForm({ ...allergyForm, reaction: e.target.value })} placeholder="e.g. Rash, swelling, wheezing" className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Notes</label>
            <textarea rows={2} value={allergyForm.notes} onChange={(e) => setAllergyForm({ ...allergyForm, notes: e.target.value })} className="w-full rounded-xl border border-line-strong bg-cream-soft px-3.5 py-2" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setAllergyModal(false)} className="h-11 px-5 rounded-xl border border-line-strong text-sm font-semibold">Cancel</button>
            <button type="submit" className="h-11 px-6 rounded-xl bg-status-alert text-white text-sm font-semibold hover:opacity-95">Save Allergy</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
