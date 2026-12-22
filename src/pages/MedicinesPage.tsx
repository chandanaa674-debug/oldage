import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, ShieldAlert, Trash2 } from 'lucide-react';
import { apiRequest, daysUntil, formatDateDisplay, getTodayLocalIso } from '../api/client';
import { Modal } from '../components/Modal';
import type { AllergyWarning, AuthUser, Doctor, FoodTiming, Medicine, Patient } from '../types';

interface MedicinesPageProps {
  user: AuthUser;
  onToast: (tone: 'success' | 'error' | 'info', text: string) => void;
}

const EMPTY_FORM = {
  patientId: '',
  name: '',
  dosage: '',
  timingInput: '08:00, 20:00',
  foodTiming: 'After Food' as FoodTiming,
  startDate: getTodayLocalIso(),
  endDate: '',
  expiryDate: '',
  doctorId: '',
  stockQuantity: '30',
  lowStockThreshold: '10',
  instructions: '',
  active: true,
  acknowledgeAllergy: false,
};

export function MedicinesPage({ user, onToast }: MedicinesPageProps) {
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'low' | 'expiring' | 'allergy'>('all');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Medicine | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [liveWarnings, setLiveWarnings] = useState<AllergyWarning[]>([]);
  const [saving, setSaving] = useState(false);

  const isAdmin = user.role === 'admin';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, pRes, dRes] = await Promise.all([
        apiRequest<{ medicines: Medicine[] }>('/api/medicines'),
        apiRequest<{ patients: Patient[] }>('/api/patients'),
        apiRequest<{ doctors: Doctor[] }>('/api/doctors'),
      ]);
      setMedicines(mRes.medicines);
      setPatients(pRes.patients);
      setDoctors(dRes.doctors);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load medicines.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  // Live allergy conflict check whenever resident or medicine name changes
  useEffect(() => {
    if (!modalOpen || !form.patientId || form.name.trim().length < 2) {
      setLiveWarnings([]);
      return;
    }
    const timer = window.setTimeout(() => {
      apiRequest<{ warnings: AllergyWarning[] }>('/api/medicines/allergy-check', {
        method: 'POST',
        body: JSON.stringify({ patientId: form.patientId, medicineName: form.name.trim() }),
      })
        .then((res) => setLiveWarnings(res.warnings))
        .catch(() => setLiveWarnings([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [modalOpen, form.patientId, form.name]);

  const filtered = medicines.filter((m) => {
    if (filterMode === 'low' && m.stockQuantity > m.lowStockThreshold) return false;
    if (filterMode === 'expiring') {
      const d = daysUntil(m.expiryDate);
      if (d === null || d > 30) return false;
    }
    if (filterMode === 'allergy' && (m.allergyWarnings?.length || 0) === 0) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      m.name.toLowerCase().includes(q) ||
      (m.patientName || '').toLowerCase().includes(q) ||
      (m.doctorName || '').toLowerCase().includes(q)
    );
  });

  function openAdd() {
    setEditing(null);
    setLiveWarnings([]);
    setForm({
      ...EMPTY_FORM,
      patientId: patients[0]?.id || '',
      startDate: getTodayLocalIso(),
    });
    setModalOpen(true);
  }

  function openEdit(m: Medicine) {
    setEditing(m);
    setLiveWarnings(m.allergyWarnings || []);
    setForm({
      patientId: m.patientId,
      name: m.name,
      dosage: m.dosage,
      timingInput: m.timing.join(', '),
      foodTiming: m.foodTiming,
      startDate: m.startDate,
      endDate: m.endDate || '',
      expiryDate: m.expiryDate || '',
      doctorId: m.doctorId || '',
      stockQuantity: String(m.stockQuantity),
      lowStockThreshold: String(m.lowStockThreshold),
      instructions: m.instructions,
      active: m.active,
      acknowledgeAllergy: false,
    });
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const timing = form.timingInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (timing.length === 0) {
      onToast('error', 'Enter at least one time in HH:MM format (e.g. 08:00, 20:00).');
      return;
    }
    if (liveWarnings.length > 0 && !form.acknowledgeAllergy) {
      onToast('error', 'Please review the allergy warning and tick confirmation before saving.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        patientId: form.patientId,
        name: form.name.trim(),
        dosage: form.dosage.trim(),
        timing,
        foodTiming: form.foodTiming,
        startDate: form.startDate,
        endDate: form.endDate || null,
        expiryDate: form.expiryDate || null,
        doctorId: form.doctorId || null,
        stockQuantity: Number(form.stockQuantity),
        lowStockThreshold: Number(form.lowStockThreshold),
        instructions: form.instructions.trim(),
        active: form.active,
        acknowledgeAllergy: form.acknowledgeAllergy,
      };
      if (editing) {
        await apiRequest(`/api/medicines/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        onToast('success', 'Medicine updated.');
      } else {
        await apiRequest('/api/medicines', { method: 'POST', body: JSON.stringify(payload) });
        onToast('success', 'Medicine prescription added.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save medicine.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(m: Medicine) {
    try {
      await apiRequest(`/api/medicines/${m.id}`, { method: 'DELETE' });
      onToast('info', `Removed ${m.name}.`);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to remove medicine.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 max-w-sm min-w-[220px]">
            <Search className="h-4 w-4 text-ink-subtle absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search medicine, resident, doctor..."
              className="w-full h-11 rounded-xl border border-line-strong bg-surface pl-10 pr-4 text-[15px]"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-surface border border-line">
            {[
              { id: 'all', label: 'All' },
              { id: 'low', label: 'Low Stock' },
              { id: 'expiring', label: 'Expiring ≤30d' },
              { id: 'allergy', label: 'Allergy Alert' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id as typeof filterMode)}
                className={`px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  filterMode === tab.id ? 'bg-teal-brand text-white' : 'text-ink-muted hover:text-ink hover:bg-cream-soft'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openAdd}
            className="h-11 px-5 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Add Medicine
          </button>
        )}
      </div>

      {loading ? (
        <div className="h-64 rounded-2xl bg-surface border border-line animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-line p-10 text-center text-sm text-ink-muted">
          No medicines match the current filter.
        </div>
      ) : (
        <div className="rounded-2xl bg-surface border border-line overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-cream-soft border-b border-line text-ink-muted">
                  <th className="py-3.5 px-6 font-semibold">Medicine &amp; Safety</th>
                  <th className="py-3.5 px-4 font-semibold">Resident</th>
                  <th className="py-3.5 px-4 font-semibold">Timing &amp; Food</th>
                  <th className="py-3.5 px-4 font-semibold">Doctor</th>
                  <th className="py-3.5 px-4 font-semibold text-right">Stock</th>
                  <th className="py-3.5 px-4 font-semibold">Expiry</th>
                  {isAdmin && <th className="py-3.5 px-6 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((m) => {
                  const isLow = m.stockQuantity <= m.lowStockThreshold;
                  const expDays = daysUntil(m.expiryDate);
                  const isExp = expDays !== null && expDays <= 30;
                  const hasAllergy = (m.allergyWarnings?.length || 0) > 0;
                  return (
                    <tr key={m.id} className="hover:bg-cream-soft/60">
                      <td className="py-4 px-6">
                        <p className="font-semibold text-ink">{m.name}</p>
                        <p className="text-xs text-ink-muted">{m.dosage} · {m.active ? 'Active' : 'Stopped'}</p>
                        {hasAllergy && (
                          <p className="mt-1 text-xs font-semibold text-status-alert flex items-center gap-1">
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            Matches allergy: {m.allergyWarnings!.map((w) => w.allergen).join(', ')}
                          </p>
                        )}
                      </td>
                      <td className="py-4 px-4">
                        <p className="font-medium text-ink">{m.patientName}</p>
                        <p className="text-xs text-ink-muted font-mono">Room {m.roomNumber}-{m.bedNumber}</p>
                      </td>
                      <td className="py-4 px-4">
                        <p className="font-mono tabular-nums text-ink">{m.timing.join(', ')}</p>
                        <p className="text-xs text-ink-muted">{m.foodTiming}</p>
                      </td>
                      <td className="py-4 px-4 text-ink-muted">{m.doctorName || '—'}</td>
                      <td className="py-4 px-4 text-right font-mono tabular-nums">
                        <span className={`font-semibold ${isLow ? 'text-status-alert' : 'text-ink'}`}>
                          {m.stockQuantity}
                        </span>
                        {isLow && <span className="block text-xs text-status-alert font-medium">Low stock</span>}
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <span className={isExp ? 'font-semibold text-status-pending' : 'text-ink-muted'}>
                          {formatDateDisplay(m.expiryDate)}
                        </span>
                        {isExp && (
                          <span className="block text-xs text-status-pending font-medium">
                            {expDays! < 0 ? 'Expired' : `In ${expDays} days`}
                          </span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="py-4 px-6 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            aria-label={`Edit ${m.name}`}
                            className="h-9 px-3 rounded-lg border border-line-strong text-xs font-semibold text-ink hover:bg-cream inline-flex items-center gap-1 mr-2"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(m)}
                            aria-label={`Delete ${m.name}`}
                            className="h-9 w-9 rounded-lg text-ink-subtle hover:text-status-alert hover:bg-status-alert-bg inline-flex items-center justify-center align-middle"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Medicine' : 'Add Prescribed Medicine'}
        subtitle="Enter the exact doctor-prescribed dosage and schedule. MedMinder never suggests or alters doses."
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {liveWarnings.length > 0 && (
            <div role="alert" className="rounded-xl border border-status-alert-border bg-status-alert-bg p-4 space-y-2 text-status-alert">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold">Allergy Conflict Detected</p>
                  <ul className="mt-1 space-y-0.5">
                    {liveWarnings.map((w) => (
                      <li key={w.allergyId}>{w.reason} ({w.severity})</li>
                    ))}
                  </ul>
                </div>
              </div>
              <label className="flex items-start gap-2.5 pt-1 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.acknowledgeAllergy}
                  onChange={(e) => setForm({ ...form, acknowledgeAllergy: e.target.checked })}
                  className="mt-0.5 h-4 w-4 accent-status-alert"
                />
                <span>I have verified this allergy warning with the prescribing doctor and want to record it.</span>
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-ink mb-1">Resident *</label>
              <select
                required
                disabled={Boolean(editing)}
                value={form.patientId}
                onChange={(e) => setForm({ ...form, patientId: e.target.value, acknowledgeAllergy: false })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 disabled:opacity-70"
              >
                <option value="">Select resident</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Room {p.roomNumber}-{p.bedNumber})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Medicine name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value, acknowledgeAllergy: false })}
                placeholder="e.g. Metformin"
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Dosage *</label>
              <input
                type="text"
                required
                value={form.dosage}
                onChange={(e) => setForm({ ...form, dosage: e.target.value })}
                placeholder="e.g. 500 mg tablet"
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Daily times (24h HH:MM, comma-separated) *</label>
              <input
                type="text"
                required
                value={form.timingInput}
                onChange={(e) => setForm({ ...form, timingInput: e.target.value })}
                placeholder="08:00, 20:00"
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Before / after food *</label>
              <select
                value={form.foodTiming}
                onChange={(e) => setForm({ ...form, foodTiming: e.target.value as FoodTiming })}
                className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5"
              >
                <option value="Before Food">Before Food</option>
                <option value="After Food">After Food</option>
                <option value="With Food">With Food</option>
                <option value="Anytime">Anytime</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Start date *</label>
              <input type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">End date (optional)</label>
              <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Prescribing doctor</label>
              <select value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5">
                <option value="">Select doctor</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Batch expiry date</label>
              <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Stock quantity *</label>
              <input type="number" required min={0} value={form.stockQuantity} onChange={(e) => setForm({ ...form, stockQuantity: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 tabular-nums" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Low stock alert threshold</label>
              <input type="number" min={1} value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5 tabular-nums" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-ink mb-1">Administration instructions</label>
              <textarea rows={2} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} className="w-full rounded-xl border border-line-strong bg-cream-soft px-3.5 py-2" />
            </div>
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2.5 cursor-pointer text-sm font-semibold text-ink">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 accent-teal-brand" />
                Active prescription (appears on daily schedule)
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-line">
            <button type="button" onClick={() => setModalOpen(false)} className="h-11 px-5 rounded-xl border border-line-strong text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="h-11 px-6 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover disabled:opacity-60">
              {saving ? 'Saving...' : 'Save Medicine'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
