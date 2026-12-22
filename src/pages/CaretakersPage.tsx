import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Camera, Pencil, Plus } from 'lucide-react';
import { apiRequest, formatDateDisplay, getTodayLocalIso } from '../api/client';
import { Avatar } from '../components/Avatar';
import { Modal } from '../components/Modal';
import { ActiveText } from '../components/StatusLabel';
import type { Caretaker, ShiftType } from '../types';

interface CaretakersPageProps {
  onToast: (tone: 'success' | 'error' | 'info', text: string) => void;
}

const EMPTY_FORM = {
  name: '',
  email: '',
  phone: '',
  address: '',
  shift: 'Morning' as ShiftType,
  joiningDate: getTodayLocalIso(),
  active: true,
  password: '',
};

export function CaretakersPage({ onToast }: CaretakersPageProps) {
  const [caretakers, setCaretakers] = useState<Caretaker[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Caretaker | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ caretakers: Caretaker[] }>('/api/caretakers');
      setCaretakers(res.caretakers);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load caretakers.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  function openAdd() {
    setEditing(null);
    setForm({ ...EMPTY_FORM, joiningDate: getTodayLocalIso() });
    setPhotoFile(null);
    setModalOpen(true);
  }

  function openEdit(c: Caretaker) {
    setEditing(c);
    setForm({
      name: c.name,
      email: c.email,
      phone: c.phone,
      address: c.address,
      shift: c.shift,
      joiningDate: c.joiningDate,
      active: c.active,
      password: '',
    });
    setPhotoFile(null);
    setModalOpen(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (form.password && form.password.length < 8) {
      onToast('error', 'Password must be at least 8 characters long.');
      return;
    }
    setSaving(true);
    try {
      let targetId: string;
      if (editing) {
        await apiRequest(`/api/caretakers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            name: form.name,
            email: form.email,
            phone: form.phone,
            address: form.address,
            shift: form.shift,
            joiningDate: form.joiningDate,
            active: form.active,
            newPassword: form.password || undefined,
          }),
        });
        targetId = editing.id;
      } else {
        const res = await apiRequest<{ caretaker: Caretaker }>('/api/caretakers', {
          method: 'POST',
          body: JSON.stringify({
            name: form.name,
            email: form.email,
            phone: form.phone,
            address: form.address,
            shift: form.shift,
            joiningDate: form.joiningDate,
            active: form.active,
            password: form.password || undefined,
          }),
        });
        targetId = res.caretaker.id;
      }

      if (photoFile) {
        const fd = new FormData();
        fd.append('photo', photoFile);
        await apiRequest(`/api/caretakers/${targetId}/photo`, { method: 'POST', body: fd });
      }

      onToast('success', editing ? 'Caretaker updated.' : 'Caretaker added.');
      setModalOpen(false);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save caretaker.');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickPhoto(id: string, file: File) {
    try {
      const fd = new FormData();
      fd.append('photo', file);
      await apiRequest(`/api/caretakers/${id}/photo`, { method: 'POST', body: fd });
      onToast('success', 'Caretaker photo updated.');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Photo upload failed.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">
          Manage staff profiles, shift rosters, assigned residents, and optional sign-in passwords.
        </p>
        <button
          type="button"
          onClick={openAdd}
          className="h-11 px-5 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover inline-flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Add Caretaker
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-44 rounded-2xl bg-surface border border-line" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {caretakers.map((c) => (
            <div key={c.id} className="rounded-2xl bg-surface border border-line p-5 space-y-4">
              <div className="flex items-start gap-4">
                <div className="relative">
                  <Avatar name={c.name} photoUrl={c.photoUrl} size="lg" />
                  <label
                    aria-label={`Upload photo for ${c.name}`}
                    className="absolute -bottom-1.5 -right-1.5 h-7 w-7 rounded-md bg-teal-brand text-white border border-surface flex items-center justify-center cursor-pointer hover:bg-teal-hover"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleQuickPhoto(c.id, file);
                      }}
                    />
                  </label>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg font-semibold text-ink truncate">{c.name}</h2>
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="h-9 px-3 rounded-lg border border-line-strong bg-cream-soft text-ink text-xs font-semibold hover:bg-cream inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  </div>
                  <p className="text-sm text-ink-muted mt-0.5">
                    {c.shift} Shift · Joined {formatDateDisplay(c.joiningDate)}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                    <ActiveText active={c.active} />
                    <span className="text-ink-subtle">·</span>
                    <span className={c.hasLogin ? 'text-teal-deep font-medium' : 'text-ink-subtle'}>
                      {c.hasLogin ? 'Login enabled' : 'No login password set'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="text-sm text-ink-muted space-y-1 pt-3 border-t border-line">
                <p><span className="font-medium text-ink">Phone:</span> {c.phone} · <span className="font-medium text-ink">Email:</span> {c.email}</p>
                {c.address && <p><span className="font-medium text-ink">Address:</span> {c.address}</p>}
                <p>
                  <span className="font-medium text-ink">Assigned Residents ({c.assignedPatientCount || 0}):</span>{' '}
                  {c.assignedPatientNames && c.assignedPatientNames.length > 0
                    ? c.assignedPatientNames.join(', ')
                    : 'None yet'}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Caretaker' : 'Add Caretaker'}
        subtitle="Only Admin can create or reset caretaker login passwords."
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-ink mb-1">Full name *</label>
              <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Email (login username) *</label>
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Phone *</label>
              <input type="tel" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Shift *</label>
              <select value={form.shift} onChange={(e) => setForm({ ...form, shift: e.target.value as ShiftType })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5">
                <option value="Morning">Morning</option>
                <option value="Evening">Evening</option>
                <option value="Night">Night</option>
                <option value="Rotating">Rotating</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">Joining date *</label>
              <input type="date" required value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-ink mb-1">Address</label>
              <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-ink mb-1">
                {editing ? 'New login password (optional)' : 'Login password (optional, min 8)'}
              </label>
              <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Minimum 8 characters" className="w-full h-11 rounded-xl border border-line-strong bg-cream-soft px-3.5" />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2.5 cursor-pointer text-sm font-semibold text-ink">
                <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 accent-teal-brand" />
                Active staff member
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-ink mb-1">Photo (JPG, PNG, WebP — max 5 MB)</label>
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} className="w-full text-sm text-ink-muted file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-teal-soft file:text-teal-deep file:font-semibold" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-line">
            <button type="button" onClick={() => setModalOpen(false)} className="h-11 px-5 rounded-xl border border-line-strong text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={saving} className="h-11 px-6 rounded-xl bg-teal-brand text-white text-sm font-semibold hover:bg-teal-hover disabled:opacity-60">
              {saving ? 'Saving...' : 'Save Caretaker'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
