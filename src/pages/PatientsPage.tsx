import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, ChevronRight, Plus, Search } from 'lucide-react';
import { apiRequest, getTodayLocalIso } from '../api/client';
import { Avatar } from '../components/Avatar';
import { Modal } from '../components/Modal';
import { ActiveText } from '../components/StatusLabel';
import type { AuthUser, Caretaker, Doctor, Patient } from '../types';

interface PatientsPageProps {
  user: AuthUser;
  onOpenProfile: (patientId: string) => void;
  onToast: (tone: 'success' | 'error' | 'info', text: string) => void;
}

const EMPTY_FORM = {
  name: '',
  age: '75',
  gender: 'Female' as Patient['gender'],
  bloodGroup: 'O+',
  roomNumber: '',
  bedNumber: 'A',
  admissionDate: getTodayLocalIso(),
  emergencyContactName: '',
  emergencyContactPhone: '',
  familyContactName: '',
  familyContactPhone: '',
  doctorId: '',
  caretakerId: '',
  status: 'Active' as Patient['status'],
  notes: '',
};

export function PatientsPage({ user, onOpenProfile, onToast }: PatientsPageProps) {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [caretakers, setCaretakers] = useState<Caretaker[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Active' | 'Discharged'>('Active');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const isAdmin = user.role === 'admin';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const pRes = await apiRequest<{ patients: Patient[] }>('/api/patients');
      setPatients(pRes.patients);
      if (isAdmin) {
        const [dRes, cRes] = await Promise.all([
          apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
          apiRequest<{ caretakers: Caretaker[] }>('/api/caretakers'),
        ]);
        setDoctors(dRes.doctors);
        setCaretakers(cRes.caretakers);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load residents.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = patients.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.roomNumber.toLowerCase().includes(q) ||
      (p.caretakerName || '').toLowerCase().includes(q) ||
      (p.doctorName || '').toLowerCase().includes(q) ||
      (p.diseases || []).some((d) => d.name.toLowerCase().includes(q)) ||
      (p.allergies || []).some((a) => a.allergen.toLowerCase().includes(q))
    );
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await apiRequest<{ patient: Patient }>('/api/patients', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          age: Number(form.age),
          doctorId: form.doctorId || null,
          caretakerId: form.caretakerId || null,
        }),
      });
      if (photoFile) {
        const fd = new FormData();
        fd.append('photo', photoFile);
        await apiRequest(`/api/patients/${created.patient.id}/photo`, { method: 'POST', body: fd });
      }
      onToast('success', `Added resident ${created.patient.name}.`);
      setModalOpen(false);
      setForm(EMPTY_FORM);
      setPhotoFile(null);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save resident.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-md min-w-[220px]">
            <Search className="h-4 w-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, room, condition, or allergy..."
              className="w-full h-11 rounded-xl border border-line-strong bg-surface pl-10 pr-4 text-[15px] text-ink placeholder:text-ink-subtle"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-surface border border-line">
            {(['Active', 'Discharged', 'all'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-teal-brand text-white'
                    : 'text-ink-muted hover:text-ink hover:bg-cream-soft'
                }`}
              >
                {status === 'all' ? 'All' : status}
              </button>
            ))}
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setForm({ ...EMPTY_FORM, admissionDate: getTodayLocalIso() });
              setPhotoFile(null);
              setModalOpen(true);
            }}
            className="h-11 px-5 rounded-xl bg-teal-brand text-white font-semibold text-sm hover:bg-teal-hover inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Resident
          </button>
        )}
      </div>

      {/* Directory */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-44 rounded-2xl bg-surface border border-line" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-line p-10 text-center space-y-2">
          <p className="font-semibold text-ink">No matching residents found</p>
          <p className="text-sm text-ink-muted">
            {isAdmin
              ? 'Try another search term or add a new resident record.'
              : 'Only residents assigned to your caretaker account are shown here.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((p) => {
            const hasAllergies = (p.allergies || []).length > 0;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onOpenProfile(p.id)}
                className="text-left rounded-2xl bg-surface border border-line p-5 hover:border-teal-border hover:bg-cream-soft transition-colors flex flex-col gap-3"
              >
                <div className="flex items-start gap-4">
                  <Avatar name={p.name} photoUrl={p.photoUrl} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-lg font-semibold text-ink truncate">{p.name}</h2>
                      <ChevronRight className="h-5 w-5 text-ink-subtle shrink-0 mt-0.5" aria-hidden="true" />
                    </div>
                    <p className="text-sm text-ink-muted mt-0.5">
                      Room <span className="font-mono font-semibold text-ink">{p.roomNumber}-{p.bedNumber}</span>
                      {' · '}
                      Age <span className="tabular-nums">{p.age}</span>
                      {' · '}
                      {p.gender}
                      {p.bloodGroup ? ` · ${p.bloodGroup}` : ''}
                    </p>
                    <p className="text-sm text-ink-muted mt-1 truncate">
                      Doctor: {p.doctorName || 'Unassigned'}
                      {' · '}
                      Caretaker: {p.caretakerName || 'Unassigned'}
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-line space-y-1.5 text-sm">
                  <div className="flex items-start gap-2">
                    <span className={`font-semibold shrink-0 ${hasAllergies ? 'text-status-alert' : 'text-ink-subtle'}`}>
                      {hasAllergies && <AlertTriangle className="h-4 w-4 inline mr-1 -mt-0.5" aria-hidden="true" />}
                      Allergies:
                    </span>
                    <span className={hasAllergies ? 'text-status-alert font-medium' : 'text-ink-muted'}>
                      {hasAllergies ? p.allergies!.map((a) => `${a.allergen} (${a.severity})`).join(' · ') : 'None recorded'}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-ink-muted truncate">
                      <span className="font-semibold text-teal-deep">Conditions:</span>{' '}
                      {(p.diseases || []).length > 0
                        ? p.diseases!.map((d) => d.name).join(', ')
                        : 'None recorded'}
                    </p>
                    <ActiveText active={p.status === 'Active'} activeLabel="Active" inactiveLabel="Discharged" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Add Resident Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add New Resident"
        subtitle="Record room assignment, emergency contacts, and assigned doctor and caretaker."
        maxWidth="xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-ink mb-1">Full name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Age *</label>
              <input
                type="number"
                required
                min={40}
                max={125}
                value={form.age}
                onChange={(e) => setForm({ ...form, age: e.target.value })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px] tabular-nums"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Gender *</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as Patient['gender'] })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Blood group</label>
              <select
                value={form.bloodGroup}
                onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              >
                <option value="">Unknown</option>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                  <option key={bg} value={bg}>{bg}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Admission date *</label>
              <input
                type="date"
                required
                value={form.admissionDate}
                onChange={(e) => setForm({ ...form, admissionDate: e.target.value })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Room number *</label>
              <input
                type="text"
                required
                value={form.roomNumber}
                onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
                placeholder="e.g. 108"
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Bed number *</label>
              <input
                type="text"
                required
                value={form.bedNumber}
                onChange={(e) => setForm({ ...form, bedNumber: e.target.value })}
                placeholder="e.g. A"
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Emergency contact name *</label>
              <input
                type="text"
                required
                value={form.emergencyContactName}
                onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Emergency contact phone *</label>
              <input
                type="tel"
                required
                value={form.emergencyContactPhone}
                onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Family contact name</label>
              <input
                type="text"
                value={form.familyContactName}
                onChange={(e) => setForm({ ...form, familyContactName: e.target.value })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Family contact phone</label>
              <input
                type="tel"
                value={form.familyContactPhone}
                onChange={(e) => setForm({ ...form, familyContactPhone: e.target.value })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Assigned doctor</label>
              <select
                value={form.doctorId}
                onChange={(e) => setForm({ ...form, doctorId: e.target.value })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              >
                <option value="">Unassigned</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Assigned caretaker</label>
              <select
                value={form.caretakerId}
                onChange={(e) => setForm({ ...form, caretakerId: e.target.value })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 text-[15px]"
              >
                <option value="">Unassigned</option>
                {caretakers.filter((c) => c.active).map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({c.shift})</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-ink mb-1">Resident photo (JPG, PNG, WebP — max 5 MB)</label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                className="w-full text-sm text-ink-muted file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-teal-soft file:text-teal-deep file:font-semibold hover:file:bg-teal-border/40"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-ink mb-1">Care notes</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full rounded-xl border border-line-strong bg-cream-soft px-3.5 py-2.5 text-[15px]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-line">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-11 px-5 rounded-xl border border-line-strong bg-surface text-ink font-semibold text-sm hover:bg-cream"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="h-11 px-6 rounded-xl bg-teal-brand text-white font-semibold text-sm hover:bg-teal-hover disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Resident'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
