import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { Modal } from '../components/Modal';
import type { Doctor } from '../types';

interface DoctorsPageProps {
  onToast: (tone: 'success' | 'error' | 'info', text: string) => void;
}

const EMPTY = { name: '', specialty: '', phone: '', email: '', clinic: '', notes: '' };

export function DoctorsPage({ onToast }: DoctorsPageProps) {
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Doctor | null>(null);
  const [form, setForm] = useState(EMPTY);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ doctors: Doctor[] }>('/api/doctors');
      setDoctors(res.doctors);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load doctors.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      if (editing) {
        await apiRequest(`/api/doctors/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
        onToast('success', 'Doctor record updated.');
      } else {
        await apiRequest('/api/doctors', { method: 'POST', body: JSON.stringify(form) });
        onToast('success', 'Doctor record added.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save doctor.');
    }
  }

  async function handleDelete(d: Doctor) {
    try {
      await apiRequest(`/api/doctors/${d.id}`, { method: 'DELETE' });
      onToast('info', `Removed ${d.name}.`);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to delete doctor.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">
          Doctors are stored as reference records for prescriptions and resident care. They do not log in to MedMinder.
        </p>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm(EMPTY);
            setModalOpen(true);
          }}
          className="h-11 px-5 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Add Doctor
        </button>
      </div>

      {loading ? (
        <div className="h-56 rounded-2xl bg-surface border border-line animate-pulse" />
      ) : doctors.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-line p-10 text-center text-sm text-ink-muted">
          No doctor records added yet.
        </div>
      ) : (
        <div className="rounded-2xl bg-surface border border-line overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-cream-soft border-b border-line text-ink-muted">
                  <th className="py-3.5 px-6 font-semibold">Doctor</th>
                  <th className="py-3.5 px-4 font-semibold">Clinic / Hospital</th>
                  <th className="py-3.5 px-4 font-semibold">Contact</th>
                  <th className="py-3.5 px-4 font-semibold">Notes</th>
                  <th className="py-3.5 px-6 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {doctors.map((d) => (
                  <tr key={d.id} className="hover:bg-cream-soft/60">
                    <td className="py-4 px-6">
                      <p className="font-semibold text-ink">{d.name}</p>
                      <p className="text-xs text-ink-muted">{d.specialty || 'General'}</p>
                    </td>
                    <td className="py-4 px-4 text-ink-muted">{d.clinic || '—'}</td>
                    <td className="py-4 px-4 text-ink-muted">
                      <p>{d.phone || '—'}</p>
                      {d.email && <p className="text-xs">{d.email}</p>}
                    </td>
                    <td className="py-4 px-4 text-ink-muted max-w-xs">{d.notes || '—'}</td>
                    <td className="py-4 px-6 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(d);
                          setForm({
                            name: d.name,
                            specialty: d.specialty,
                            phone: d.phone,
                            email: d.email,
                            clinic: d.clinic,
                            notes: d.notes,
                          });
                          setModalOpen(true);
                        }}
                        aria-label={`Edit ${d.name}`}
                        className="h-9 px-3 rounded-lg border border-line-strong text-xs font-semibold text-ink hover:bg-cream inline-flex items-center gap-1 mr-2"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(d)}
                        aria-label={`Delete ${d.name}`}
                        className="h-9 w-9 rounded-lg text-ink-subtle hover:text-status-alert hover:bg-status-alert-bg inline-flex items-center justify-center align-middle"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Doctor Record' : 'Add Doctor Record'} maxWidth="md">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Doctor name *</label>
            <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Dr. Kavita Rao" className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Specialty</label>
            <input type="text" value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} placeholder="e.g. Cardiology, Geriatrics" className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Phone</label>
              <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Clinic / Hospital</label>
            <input type="text" value={form.clinic} onChange={(e) => setForm({ ...form, clinic: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">Visit notes</label>
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full rounded-xl border border-line-strong bg-cream-soft px-3.5 py-2" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="h-11 px-5 rounded-xl border border-line-strong text-sm font-semibold">Cancel</button>
            <button type="submit" className="h-11 px-6 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover">Save Doctor</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
